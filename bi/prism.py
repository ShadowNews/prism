"""PRISM — локальный стенд. Только стандартная библиотека Python."""
import argparse
import airport
import drinkit
import periods
import calendar
import json
import random
import re
import sqlite3
import webbrowser
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'demo.sqlite'
WEB = ROOT / 'web'
CITIES = ['Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск']
DEMO_PROFILES = {
    'network': dict(name='Руководитель сети', city=None),
    'kazan': dict(name='Руководитель города', city='Казань'),
}
CATEGORIES = ['Электроника', 'Одежда', 'Дом и сад', 'Спорт', 'Красота']
MONTHS = periods.MONTHS
DOMAIN = re.compile(
    r'(?:спб|сад|санкт|дол[яюи]|самый|магазинов|магазинам|'
    r'(?:москв|петербург|питер|казан|новосибирск|екатеринбург|город|регион|категори|сет[ияь]|целом|'
    r'электроник|одежд|дом|спорт|красот|выруч|оборот|заказ|покуп|чек|возврат|верну|'
    r'продаж|заработал|чист|опла|высок|лидир|максимал)[а-я]*)'
)
PERIODS = list(range(11, 5, -1))
METRICS = {
    'revenue': dict(name='Выручка', unit='₽', formula='Оплаченные продажи − сумма возвратов',
                    sql='SUM(paid - refunded)', owner='Финансы', synonyms='Чистая выручка, оборот'),
    'orders': dict(name='Заказы', unit='', formula='Количество оплаченных заказов, включая возвращённые',
                   sql='SUM(orders)', owner='Продажи', synonyms='Число заказов, покупки'),
    'ticket': dict(name='Средний чек', unit='₽', formula='Выручка после возвратов / все оплаченные заказы',
                   sql='1.0 * SUM(paid - refunded) / NULLIF(SUM(orders), 0)', owner='Продажи', synonyms='Средняя сумма заказа'),
    'returns': dict(name='Возвраты', unit='%', formula='Количество возвращённых заказов / все оплаченные заказы × 100',
                    sql='100.0 * SUM(returns) / NULLIF(SUM(orders), 0)', owner='Сервис', synonyms='Доля возвратов'),
}
SOURCE = 'sales_daily'
AS_OF = '01.12.2026, 09:00 МСК'


def seed(db):
    """Отдельный этап подготовки синтетической витрины до запуска HTTP."""
    rng = random.Random(737)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute('CREATE TABLE sales_daily(day TEXT, city TEXT, category TEXT, orders INTEGER, '
                     'paid INTEGER, returns INTEGER, refunded INTEGER, PRIMARY KEY(day, city, category))')
        rows = []
        for m in range(5, 12):
            for d in range(1, calendar.monthrange(2026, m)[1]+1):
                day = date(2026, m, d)
                traffic = rng.uniform(.86, 1.14) * (1.21 if day.weekday() >= 5 else 1)
                traffic *= (.91 + d / 160) * [0,0,0,0,0,.84,.88,.95,.9,.95,1,1.08][m]
                for i, city in enumerate(CITIES):
                    for j, cat in enumerate(CATEGORIES):
                        count = round([2.15,1.48,.9,.83,.68][i] * [24,31,20,16,19][j]
                                      * traffic * rng.uniform(.75,1.25))
                        price = [16000,6000,6900,5500,3150][j] * rng.uniform(.82,1.18)
                        if m == 11:
                            price *= ([.46,.65,.79,.78,.85][i] if j == 0 else .98)
                        returned = min(count, int(count * rng.uniform(.01,.065 if m != 11 else .078)+rng.random()))
                        rows.append((day.isoformat(),city,cat,count,round(count*price),returned,round(returned*price)))
        conn.executemany('INSERT INTO sales_daily VALUES (?,?,?,?,?,?,?)', rows)


def connect(db):
    conn = sqlite3.connect(db.resolve().as_uri()+'?mode=ro', uri=True)
    conn.execute('PRAGMA query_only=ON')
    conn.row_factory = sqlite3.Row
    return conn


def validate(plan, scope=None):
    if not isinstance(plan, dict):
        raise ValueError('Ожидается набор фильтров.')
    options = dict(metric=list(METRICS), month=PERIODS, city=['']+CITIES,
                   category=['']+CATEGORIES, group=['category','city'])
    if set(plan)-set(options):
        raise ValueError('Неизвестный параметр.')
    p = {}
    for key, values in options.items():
        v = plan.get(key, values[0])
        if type(v) is not type(values[0]) or v not in values:
            raise ValueError('Недопустимый фильтр или метрика.')
        p[key] = v
    if scope:
        if p['city'] and p['city'] != scope:
            raise PermissionError('Вам доступны данные только по городу ' + scope + '.')
        p['city'] = scope
    return p


def interpret(question, plan, scope=None):
    p = validate(plan, scope)
    if not isinstance(question,str) or len(question)>350:
        raise ValueError('Вопрос должен быть короче 351 символа.')
    q = question.lower().strip().replace('ё','е')
    if not q:
        return p, None
    if re.search(r'\b(?:кроме|исключая|без|только не|не в|яндекс|долларах|евро)\b',q):
        raise ValueError('Демо не поддерживает исключения и смену валюты.')
    # A default month must not stand in for an explicit day or full year.
    if (re.search(r'\d',periods.MONTH.sub('',q)) or
            any(m[2] and m[2]!='2026' for m in periods.MONTH.finditer(q)) or
            re.search(r'год к году|за (?:весь |этот )?год|год назад|годов|квартал|недел|вчера|сегодня|декабр|начал\w* года|прогноз|прибыл|план|марж|расход|остатк|скидк|себестоим|прошл\w* год|позапрошл|сумм\w* возврат|в рублях.*возврат|возврат.*в рублях',q)):
        raise ValueError('Демо поддерживает целые месяцы с июня по ноябрь 2026 и четыре метрики из каталога.')
    periods.vocabulary(q, DOMAIN, 'Попробуйте выручку, заказы, средний чек или долю возвратов.')
    if re.search(r'числ\w* возврат|количеств\w* возврат|сколько.*(?:верну|возврат)',q) and not re.search('процент|дол[яюи]|%',q):
        raise ValueError('Для возвратов доступна доля в процентах. Спросите «Какая доля возвратов?»')
    explicit = set()
    found = False
    for key, names, aliases, reset in [
        ('month', list(range(1,13)), ['январ','феврал','март','апрел',r'\bма[йеяю]', 'июн','июл','август','сентябр','октябр',r'ноябр|последн\w* месяц','декабр'],None),
        ('city', CITIES, ['москв',r'петербург|питер|\bспб\b','казан','екатеринбург','новосибирск'],r'все[хм]?\s+(?:город|регион|магазин)'),
        ('category', CATEGORIES, ['электроник','одежд',r'\bдом[ау]?\b|сад\b','спорт','красот'],r'все[хм]?\s+категори')]:
        hits = [n for n,pattern in zip(names,aliases) if re.search(pattern,q)]
        if len(hits)>1:
            if key=='month' and len(hits)==2 and abs(hits[0]-hits[1])==1 and 'сравн' in q:
                hits=[max(hits)]
            else:
                raise ValueError('Выберите одно значение каждого фильтра. Сравнение идёт с предыдущим месяцем.')
        if hits:
            p[key] = hits[0]
            explicit.add(key)
            found = True
        elif reset and re.search(reset,q):
            p[key] = ''
            found = True
    if re.search('прошл\\w* месяц|предыдущ\\w* месяц',q) and not re.search('сравн|относительно',q):
        p['month'] = 11
        found = True
    # Validate an explicit city before any grouping can clear that filter.
    validate(p, scope)
    if re.search(r'по (?:всем )?(?:город|регион)|разрезе (?:город|регион)|како\w* город', q):
        if 'city' in explicit:
            raise ValueError('Укажите один город или попросите сравнение по городам.')
        p.update(group='city',city='')
        found = True
    elif re.search(r'по (?:всем )?категориям|разрезе категори|како\w* категори',q):
        if 'category' in explicit:
            raise ValueError('Укажите одну категорию или попросите сравнение по категориям.')
        p.update(group='category',category='')
        found = True
    elif p[p['group']]:
        p['group'] = 'city' if p['group']=='category' else 'category'
    p = validate(p, scope)
    patterns = dict(revenue='выруч|оборот',orders='заказ|покуп',ticket='чек|средн\\w* сумм',returns='возврат|верну')
    metrics = [k for k,pat in patterns.items() if re.search(pat,q)]
    if ('ticket' in metrics or 'returns' in metrics) and not re.search(r'\bи\b.*(?:заказ|чек|возврат)',q):
        metrics = [k for k in metrics if k!='orders']
    if len(metrics)>1 or (not metrics and 'продаж' in q):
        return p, 'clarify'
    if metrics:
        p['metric']=metrics[0]
    elif not found and not re.search('почему|снижени|разбери|причин|динамик|сравни|изменил',q):
        raise ValueError('Не удалось определить вопрос. Попробуйте «Покажи выручку в Казани за октябрь».')
    return p, 'analysis' if re.search('почему|повлия|вклад|разбери|причин|фактор|за счет',q) else 'answer'


def report(db, p, scope=None):
    p = validate(p,scope)
    month = p['month']
    filters = ['day >= ?', 'day < ?']
    args = [f'2026-{month-1:02}-01', f'2026-{month+1:02}-01']
    for key in ('city','category'):
        if p[key]:
            filters.append(key+' = ?')
            args.append(p[key])
    # Limit the slice to the expected domain. Its primary key makes each
    # (day, city, category) unique, so a count per day proves full coverage.
    cells = 1
    for key, values in (('city',CITIES),('category',CATEGORIES)):
        if not p[key]:
            filters.append(key+' IN ('+', '.join('?'*len(values))+')')
            args.extend(values)
            cells *= len(values)
    exprs = ',\n       '.join(v['sql']+' AS '+k for k,v in METRICS.items())
    queries = {}
    with closing(connect(db)) as conn:
        def aggregate(label, dimension):
            sql = (f'SELECT substr(day,1,7) AS period, {dimension} AS segment,\n       COUNT(orders + paid + returns + refunded) AS cells,\n       {exprs}\n'
                   f'FROM {SOURCE}\nWHERE ' + ' AND '.join(filters) + '\nGROUP BY 1, 2 ORDER BY 1, 2')
            queries[label] = sql
            return [dict(row) for row in conn.execute(sql,args)]
        totals = aggregate('Итоги', "'Итого'")
        daily = aggregate('Динамика','day')
        grouped = aggregate('Разрез',p['group'])
    if len(totals)!=2:
        raise ValueError('Недостаточно данных для сравнения.')
    for i, row in enumerate(totals):
        days = [d for d in daily if d['period']==row['period']]
        parts = [d for d in grouped if d['period']==row['period']]
        required = {date(2026,month-1+i,d).isoformat()
                    for d in range(1,calendar.monthrange(2026,month-1+i)[1]+1)}
        if {d['segment'] for d in days if d['cells']==cells} != required or any(
            row[k]!=sum(d[k] for d in data) for k in ('revenue','orders') for data in (days,parts)):
            raise ValueError('Данные неполные или суммы не сошлись. Ответ приостановлен.')
    return dict(plan=p, totals=totals, daily=daily, grouped=grouped, queries=queries, args=args,
                source=SOURCE, asOf=AS_OF, scope=scope)


def respond(data, db=DB, scope=None):
    if not isinstance(data,dict):
        raise ValueError('Неверный формат.')
    if 'profile' in data:
        profile = data['profile']
        if scope:
            raise PermissionError('В этом режиме профиль задан при запуске.')
        if not isinstance(profile,str) or profile not in DEMO_PROFILES:
            raise ValueError('Неизвестный демонстрационный профиль.')
        scope = DEMO_PROFILES[profile]['city']
    plan=data.get('plan',{})
    if isinstance(plan,dict) and plan.get('dataset') in ('drinkit','airport'):
        if scope:
            raise PermissionError('В этом режиме доступна только витрина города.')
        source = airport if plan['dataset']=='airport' else drinkit
        return source.respond(plan,data.get('question',''))
    p, mode = interpret(data.get('question',''),data.get('plan',{}),scope)
    if mode=='clarify':
        return dict(plan=p,mode=mode)
    return dict(**report(db,p,scope),mode=mode)


def local_font_css():
    """Only request Gilroy weights installed alongside the dashboard."""
    rules = []
    for weight, variant in enumerate(('Regular','Medium','Semibold','Bold','Extrabold'), 4):
        path = f'vendor/gilroy/{variant}.woff2'
        if (WEB / path).is_file():
            rules.append(f'@font-face{{font-family:Gilroy;src:local("Gilroy-{variant}"),'
                         f'url(/{path}) format("woff2");font-weight:{weight*100};font-display:swap}}\n')
    return ''.join(rules).encode()


class PrismServer(ThreadingHTTPServer):
    # Browsers request the dashboard scripts, logo and fonts in parallel.
    request_queue_size = 64


class Handler(BaseHTTPRequestHandler):
    def send(self,data,kind='application/json',status=200):
        if not isinstance(data,bytes):
            data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-store' if 'woff2' not in kind else 'max-age=86400')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/api/config':
            return self.send(dict(metrics=METRICS,months=MONTHS, periods=PERIODS,
                                  coffee=None if self.server.scope else drinkit.METRICS,
                                  airport=None if self.server.scope else airport.METRICS,
                                  cities=[self.server.scope] if self.server.scope else CITIES,
                                  categories=CATEGORIES,scope=self.server.scope,
                                  profiles={} if self.server.scope else DEMO_PROFILES))
        file = (WEB / ('index.html' if path=='/' else path[1:])).resolve()
        mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png',
              '.woff2':'font/woff2','.svg':'image/svg+xml'}
        if file.is_relative_to(WEB) and file.is_file() and file.suffix in mime:
            data = file.read_bytes()
            if file == WEB / 'style.css':
                data = local_font_css() + data
            return self.send(data,mime[file.suffix])
        self.send_error(404)

    def do_POST(self):
        if self.path!='/api/report' or self.headers.get_content_type()!='application/json':
            return self.send_error(400)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<8192:
                return self.send_error(400)
            self.send(respond(json.loads(self.rfile.read(n)),DB,self.server.scope))
        except (ValueError,PermissionError) as err:
            self.send(dict(error=str(err)),status=403 if isinstance(err,PermissionError) else 400)
        except sqlite3.Error:
            self.send(dict(error='Не удалось прочитать витрину.'),status=500)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8731)
    parser.add_argument('--city',choices=CITIES)
    parser.add_argument('--open',action='store_true')
    options=parser.parse_args()
    if not DB.exists():
        seed(DB)
    server=PrismServer(('127.0.0.1',options.port),Handler)
    server.scope=options.city
    url=f'http://127.0.0.1:{options.port}/'
    print('PRISM',url,flush=True)
    if options.open:
        webbrowser.open(url)
    server.serve_forever()
