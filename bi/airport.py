"""Changi Airport passenger movements. Public snapshot, thousands of passengers."""
import csv
from pathlib import Path
import re

import periods

SOURCE = 'https://www.changiairport.com/en/corporate/about-us/traffic-statistics.html'
AS_OF = '20.11.2026'
METRICS = {
    'passengers': dict(name='Пассажиры за месяц', owner='Changi Airport Group',
                       formula='Пассажиропоток аэропорта за календарный месяц, тыс. пассажиров.',
                       synonyms='Пассажиропоток, пассажиры'),
    'daily': dict(name='В среднем за день', owner='Changi Airport Group',
                  formula='Пассажиропоток за месяц делим на число календарных дней этого месяца.',
                  synonyms='Пассажиров в день, среднесуточный поток'),
}
DOMAIN = re.compile(
    r'(?:день|дня|дней|дням|сутки|знак|знаки|разные|разная|разных|когда|где|прошло|рамках|чанги|changi|'
    r'(?:пассажир|поток|нагрузк|среднесуточ|аэропорт|календар|длин|расход|разошл|направлен)[а-я]*)'
)
PERIOD = 'Выберите месяц с февраля 2025 по октябрь 2026. Сравнение идёт с предыдущим месяцем.'
LIMIT = 'Доступен пассажиропоток Чанги за месяц и в среднем за день. Данных о рейсах, часах и терминалах нет.'
DEFAULT = dict(dataset='airport', month='2026-02', metric='passengers')


def read_snapshot():
    with Path(__file__).with_name('changi.csv').open(encoding='utf8') as f:
        rows = list(csv.DictReader(f))
    months = [r['month'] for r in rows]
    if (not months or months[0]!='2025-01' or months[-1]!='2026-10' or
            any(periods.previous(b)!=a for a,b in zip(months,months[1:]))):
        raise ValueError('Нарушена последовательность месяцев в данных аэропорта.')
    data = {r['month']:int(r['passengers_thousands']) for r in rows}
    if min(data.values())<=0:
        raise ValueError('Требуются положительные значения пассажиропотока.')
    return data


def comparisons():
    data = read_snapshot()
    rows = []
    for month in list(data)[1:]:
        total, prior = data[month], data[periods.previous(month)]
        values = periods.calendar_values(month,total,prior)
        growth = 100*(total/prior-1)
        rows.append(dict(month=month,passengers=total,prior=prior,growth=growth,
                         opposite=growth*values['dailyGrowth']<0,**values))
    return rows


def respond(plan,question):
    if (set(plan)-set(DEFAULT) or not isinstance(question,str) or len(question)>350):
        raise ValueError('Проверьте параметры запроса.')
    series = comparisons()
    months = [r['month'] for r in series]
    p = {**DEFAULT,**plan}
    if p['month'] not in months or p['metric'] not in list(METRICS):
        raise ValueError(PERIOD)
    q = question.strip().lower().replace('ё','е')
    mode = 'answer'
    selection = periods.month_search(q,series,{'passengers':'пассажир|поток'})
    if selection:
        p.update(month=selection['months'][0],metric=selection['metric'])
    elif q:
        period = periods.parse_period(q,p,months,PERIOD)
        if p.pop('compare','mom')!='mom':
            raise ValueError(PERIOD)
        periods.vocabulary(q, DOMAIN, LIMIT)
        if re.search(r'разошл|расходятся|разные знаки|разных направлен|в какие месяц',q):
            mode = 'opposites'
        elif periods.DAILY.search(q) or 'среднесуточ' in q:
            p['metric'] = 'daily'
        elif re.search('пассажир|поток|за месяц|нагрузк',q):
            p['metric'] = 'passengers'
        elif not period:
            raise ValueError(LIMIT)
    focus = next(r for r in series if r['month']==p['month'])
    return dict(plan=p,mode=mode,series=series,focus=focus,selection=selection,source=SOURCE,asOf=AS_OF,
                oppositeCount=sum(r['opposite'] for r in series))
