"""Read-only public Drinkit snapshot. Monthly amounts are in millions of RUB."""
import periods
import csv
import re
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path

BASE = 'https://dodobrands.io/reports/monthly/'
METRICS = {
    'sales': dict(name='Продажи сети', formula='Валовые продажи всех кофеен за месяц, млн ₽. НДС включён, где применим.',
                  synonyms='Продажи, оборот', owner='Dodo Brands'),
    'stores': dict(name='Кофейни', formula='Число кофеен сети на конец месяца. Изменение учитывает открытия и закрытия.',
                   synonyms='Кофейни, точки', owner='Dodo Brands'),
    'orders': dict(name='Заказы', formula='Изменение числа заказов в действующих кофейнях (Same stores) к выбранному периоду, %.',
                   synonyms='Заказы, трафик', owner='Dodo Brands'),
    'ticket': dict(name='Средний чек', formula='Изменение среднего чека в действующих кофейнях (Same stores) к выбранному периоду, %.',
                   synonyms='Чек', owner='Dodo Brands'),
}
with Path(__file__).with_name('drinkit.csv').open(encoding='utf8') as f:
    ROWS = list(csv.DictReader(f))
MONTHS = [r['month'] for r in ROWS]
DEFAULT = dict(dataset='drinkit',month=MONTHS[-1],metric='sales',compare='mom',view='stores')
DOMAIN = re.compile(
    r'(?:рф|lfl|без|дела|лет|тре[хм]|одного|двух|дали|один|всего|день|дня|дням|сутки|'
    r'(?:работал|кофе[ейн]|точк|точек|заказ|трафик|чек|продаж|оборот|выручк|действующ|новы|открыти|'
    r'сопоставим|старше|моложе|возраст|росси|сеть|сет[ия]|календар|длин|дринкит)[а-я]*)'
)
LIMIT = ('В открытом отчёте доступны продажи сети, число кофеен и динамика заказов и среднего чека. '
         'По отдельным точкам, товарам, прибыли и суммам чеков данных нет.')
PERIOD = 'Выберите один месяц с декабря 2025 по ноябрь 2026 и сравните с предыдущим месяцем или с тем же месяцем год назад.'


def interpret(plan, text):
    if not isinstance(text,str) or len(text)>350 or set(plan)-set(DEFAULT):
        raise ValueError('Проверьте параметры запроса.')
    p = {**DEFAULT,**plan}
    if (p['month'] not in MONTHS or p['metric'] not in list(METRICS)
            or p['compare'] not in ('mom','yoy') or p['view'] not in ('stores','days')):
        raise ValueError('Неизвестный период, показатель или способ сравнения.')
    q = text.lower().replace('ё','е').strip()
    if not q:
        return p,'answer'
    has_period = periods.parse_period(q,p,MONTHS,PERIOD)
    periods.vocabulary(q, DOMAIN, LIMIT)
    if re.search(r'сколько (?:было )?(?:заказ|чек)|(?:точное число|сумма) заказ|выручк[аиу] компании|по (?:точк|кофейн)|на (?:одну )?(?:точк|кофейн)',q):
        raise ValueError(LIMIT)
    if re.search(r'в (?:каких|какой) (?:точк|кофейн)|по отдельн',q):
        raise ValueError('В отчёте нет списка отдельных точек. Доступны итоги сети и сравнение кофеен по возрасту.')
    if re.search(r'(?:количество|число|сколько).*заказ',q) and not re.search(r'измен|динамик|вырос|сниз|упал|процент',q):
        raise ValueError('В отчёте есть только изменение числа заказов в действующих кофейнях. Спросите «Как изменились заказы?»')
    if re.search(r'росси|рф\b|возраст|старше|моложе|lfl|сопоставим',q):
        if not re.search(r'возраст|старше|моложе|lfl|сопоставим',q):
            raise ValueError('По России доступны только годовые изменения по возрасту кофеен. Спросите «Как дела у кофеен старше трёх лет в России?»')
        p.update(compare='yoy',metric='sales',view='stores')
        return p,'cohorts'
    days = periods.DAILY.search(q)
    same = re.search(r'без новых|открыти|новые точк|действующ|новы[ех] кофейн',q)
    check = re.search(r'\bчек',q)
    orders = re.search('заказ|трафик',q)
    sales = re.search('продаж|оборот|выручк|всей сети|вся сеть|по сети',q)
    if (orders or check) and re.search(r'новы[хе]',q):
        raise ValueError('Заказы и чек можно сравнить только в действующих кофейнях.')
    if orders and check:
        raise ValueError('Выберите один показатель — изменение числа заказов или среднего чека.')
    if days and (orders or check or same):
        raise ValueError('За день можно сравнить только средние продажи всей сети.')
    if days:
        p.update(metric='sales',view='days')
    elif same:
        p.update(metric='ticket' if check else 'orders' if orders else 'sales',view='stores')
    elif orders or check:
        p['metric']='ticket' if check else 'orders'
    elif sales or re.search('повлиял|разбер|вклад|причин',q):
        p.update(metric='sales',view='stores')
        if 'продаж' in q and not re.search('почему|повлиял|разбер|вклад|причин|все[йя] сети|по сети|общие|сумм|сколько',q):
            return p,'clarify'
    elif re.search('кофеен|кофейни|точек|точки',q):
        p['metric']='stores'
    elif not has_period:
        raise ValueError(LIMIT)
    return p,'answer'


def database():
    conn=sqlite3.connect(':memory:')
    conn.row_factory=sqlite3.Row
    columns=list(ROWS[0])
    schema=', '.join(k+(' TEXT' if k in ('month','file') else ' NUMERIC') for k in columns)
    conn.execute('CREATE TABLE drinkit ('+schema+', PRIMARY KEY(month))')
    conn.executemany('INSERT INTO drinkit VALUES ('+','.join('?'*len(columns))+')',
                     [tuple(r.values()) for r in ROWS])
    conn.commit()
    conn.execute('PRAGMA query_only=ON')
    return conn


def search_rows():
    for raw in ROWS:
        sales, prior = int(raw['sales']),int(raw['monthlySales'])
        yield dict(month=raw['month'],sales=sales,stores=int(raw['stores']),
                   growth=float(raw['momGrowth']),
                   **periods.calendar_values(raw['month'],sales,prior))


def respond(plan,question):
    if not isinstance(question,str) or len(question)>350:
        raise ValueError('Проверьте параметры запроса.')
    selection = periods.month_search(question,search_rows(),{
        'sales':'продаж|оборот|выручк', 'stores':'кофеен|кофейн|точек|точк'})
    if selection:
        p,_ = interpret(plan,'')
        daily = selection['metric']=='daily'
        p.update(month=selection['months'][0],compare='mom',view='days' if daily else 'stores',
                 metric='sales' if daily else selection['metric'])
        mode = 'answer'
    else:
        p,mode = interpret(plan,question)
    if mode=='clarify':
        return dict(plan=p,mode=mode)
    prefix = p['compare']
    base = 'monthly' if prefix=='mom' else 'yearly'
    trend = (f'SELECT month, sales, stores, yearlySales, yearlyStores,\n'
             f'       {base}Sales AS prior, {base}Stores AS priorStores,\n'
             f'       {prefix}Orders AS orders, {prefix}Ticket AS ticket\nFROM drinkit ORDER BY month')
    sql = (f'SELECT *, {base}Sales AS prior, {base}Stores AS priorStores,\n'
           f'       {prefix}Growth AS growth, {prefix}Same AS existing,\n'
           f'       {prefix}New AS added, {prefix}Rate AS rate,\n'
           f'       {prefix}Orders AS orders, {prefix}Ticket AS ticket\nFROM drinkit WHERE month = ?')
    with closing(database()) as conn:
        series = [dict(x) for x in conn.execute(trend)]
        r = dict(conn.execute(sql,[p['month']]).fetchone())
    for row in series:
        row.update(periods.calendar_values(row['month'],row['sales'],row['prior'],prefix))
    r.update(periods.calendar_values(r['month'],r['sales'],r['prior'],prefix))
    diff = r['sales']-r['prior']
    residual = diff-r['existing']-r['added']
    if abs(residual)>1 or abs((1+r['orders']/100)*(100+r['ticket'])-100-r['rate'])>.25:
        raise ValueError('Не удалось сверить вклады или динамику. Проверьте первоисточник.')
    end = date.fromisoformat(f"{p['month']}-{r['days']}")
    r.update(diff=diff,residual=residual,
             source=BASE+r['file'],asOf=end.strftime('%d.%m.%Y'))
    return dict(plan=p,mode=mode,focus=r,series=series,selection=selection,
                queries={'Показатели и вклады':sql,'Ряд за 12 месяцев':trend})
