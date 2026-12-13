"""Generate the GitHub Pages demo from public Drinkit data, with no server at runtime."""
import argparse
import json
from pathlib import Path
import shutil
import re
import drinkit
from periods import MONTHS

ROOT = Path(__file__).parent
WEB = ROOT / 'web'
TARGET = ROOT.parent / 'docs'
QUESTIONS = (
    'Как изменились продажи?', 'А в среднем за день?', 'Оборот за месяц',
    'Сравни с прошлым годом', 'Сравни с прошлым месяцем',
    'Когда продажи были максимальными?', 'Когда продажи были минимальными?',
    'Покажи продажи всей сети', 'Почему упали продажи?', 'Сколько кофеен?',
    'Как изменились заказы?', 'Как изменился средний чек?',
    'Как дела у кофеен старше трёх лет в России?', 'Продажи', 'Заказы',
    'Средний чек', 'Кофейни', 'Продажи за день', 'Продажи за месяц',
    'Выручка', 'Оборот', 'Год к году', 'Какие продажи?', 'Продажи сети',
    'Сколько было кофеен?', 'Сколько кофеен в сети?', 'Покажи выручку',
    'Когда было больше всего кофеен?', 'В каком месяце продажи были максимальными?',
    'Когда продажи за день были максимальными?', 'Кофейни по возрасту',
)


def snapshot():
    data = dict(config=dict(months=MONTHS, coffee=drinkit.METRICS, profiles={}),
                default=drinkit.DEFAULT, series={}, focus={}, queries={}, prompts={})
    # One series per comparison and one focus row per month. No private databases.
    for compare in ('mom','yoy'):
        data['focus'][compare] = {}
        for month in drinkit.MONTHS:
            result = drinkit.respond(dict(compare=compare,month=month),'')
            data['series'][compare] = result['series']
            data['queries'][compare] = result['queries']
            data['focus'][compare][month] = result['focus']
    # Preserve the Python interpreter's plan changes, including follow-up questions.
    for question in QUESTIONS:
        result = drinkit.respond({},question)
        other = drinkit.respond(dict(metric='ticket',compare='yoy',view='days',month=drinkit.MONTHS[0]),question)
        changes = {key:value for key,value in result['plan'].items() if other['plan'][key]==value}
        key = question.lower().strip('?! .').replace('ё','е')
        data['prompts'][key] = dict(mode=result['mode'],changes=changes,selection=result.get('selection'))
    return data


def build(dest):
    dest.mkdir(parents=True,exist_ok=True)
    (dest/'.nojekyll').touch()
    html = (WEB/'index.html').read_text(encoding='utf8')
    html = html.replace('href="/','href="./').replace('src="/','src="./')
    for asset in re.findall(r'(?:src|href)="\./([^"]+)"',html)+['vendor/lat.woff2','vendor/cyr.woff2']:
        path=dest/asset
        path.parent.mkdir(parents=True,exist_ok=True)
        if path.suffix=='.css':
            path.write_text((WEB/asset).read_text(encoding='utf8').replace('url(/','url(./'),encoding='utf8')
        else:
            shutil.copyfile(WEB/asset,path)
    html = html.replace('<script defer src="./app.js">','<script defer src="./demo.js"></script>\n<script defer src="./app.js">')
    html = html.replace('PRISM · Обзор продаж','PRISM · Демо на данных Дринкита')
    (dest/'index.html').write_text(html,encoding='utf8')
    payload=json.dumps(snapshot(),ensure_ascii=False,separators=(',',':'),allow_nan=False)
    adapter=(ROOT/'demo'/'demo.js').read_text(encoding='utf8')
    (dest/'demo.js').write_text(adapter.replace('null /*SNAPSHOT*/',payload),encoding='utf8')
    for license in (WEB/'vendor').rglob('*'):
        if license.is_file() and not license.suffix:
            out=dest/license.relative_to(WEB)
            out.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(license,out)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--dest',type=Path,default=TARGET)
    build(parser.parse_args().dest)
