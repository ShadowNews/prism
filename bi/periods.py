"""Calendar comparisons and the common vocabulary of the monthly reports."""
import calendar
import re
from datetime import date, timedelta

MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
STEMS = 'январ феврал март апрел ма[ейяю] июн июл август сентябр октябр ноябр декабр'.split()
MONTH = re.compile(r'\b('+'|'.join(STEMS)+r')[а-я]*\b(?:\s+((?:19|20)\d\d)\b)?')
# Conservative by design. A recognised date alone must not silently turn an
# unknown business term or an unsupported location into the previous metric.
COMMON = re.compile(
    r'(?:а|в|во|к|ко|год(?:[ауе]|ом)?|г|м|yoy|mom|и|или|с|со|у|на|от|до|за|по|для|из|же|это[тму]?|том|тот|'
    r'уже|ли|что|как[а-я]*|сколько|где|почему|чем|мне|нас|мы|все[йхм]?|весь|вся|теперь|только|еще|'
    r'давай|пожалуйста|можно|был[оаи]?|есть|сейчас|стал[аои]?|составил[аио]?|назад|относительно|'
    r'(?:покаж|вывед|расскаж|посчит|дай|сравн|сопостав|поясн|объясн|подскаж|скажи|разбер|разбор|проверь|'
    r'итог|общ|сумм|средн|количеств|числ|вклад|причин|влия|повлия|измен|менял|динамик|фактор|счет|процент|'
    r'снизи|снижен|упал|паден|вырос|рост|сократил|меньше|больше|увелич|разниц|разрез|показател|'
    r'месяц|ежемесяч|месячн|последн|предыдущ|прошл|годов|текущ|период|данны|значени|отчет|'
    + '|'.join(STEMS)+r')[а-я]*)'
)
DAILY = re.compile(r'\b(?:в день|за день|по дням|среднеднев\w*|календар\w*|на день|длин[ауые] месяц\w*|в сутки|за сутки)\b')


def vocabulary(q, domain, help_text):
    for word in re.findall(r'[^\W\d_]+', q):
        if not (COMMON.fullmatch(word) or domain.fullmatch(word)):
            raise ValueError(f'Не распознано «{word}». {help_text}')


def previous(month, compare='mom'):
    current = date.fromisoformat(month+'-01')
    prior = current.replace(year=current.year-1) if compare=='yoy' else current-timedelta(days=1)
    return prior.isoformat()[:7]


def days(month):
    return calendar.monthrange(*map(int,month.split('-')))[1]


def calendar_values(month, total, prior, compare='mom'):
    base = previous(month,compare)
    count, before = days(month), days(base)
    if prior <= 0:
        raise ValueError('Без положительного значения в базе изменение в процентах не определено.')
    daily, prior_daily = total/count, prior/before
    calendar_part = prior_daily*(count-before)
    return dict(days=count, priorDays=before, priorMonth=base, daily=daily,
                priorDaily=prior_daily, dailyGrowth=100*(daily/prior_daily-1),
                calendarPart=calendar_part, pacePart=total-prior-calendar_part)


def parse_period(q, plan, available, error):
    """Recognise only periods that the selected report can really compare."""
    matches = list(MONTH.finditer(q))
    if (len(matches)>2 or re.search(r'\d',MONTH.sub('',q)) or
            re.search(r'недел|квартал|вчера|сегодня|завтра|полугод|с начала|за (?:весь |этот |прошлый )?год\b|прогноз|час|по дням недели|выходн|позапрошл',q)):
        raise ValueError(error)
    year = re.search(r'год (?:назад|к году)|(?:прошл|предыдущ)\w* год|годов|г/г|yoy',q)
    prev = re.search(r'(?:прошл|предыдущ)\w* месяц|м/м|mom|месяц к месяцу',q)
    if year and prev:
        raise ValueError(error)
    if year or prev:
        plan['compare'] = 'yoy' if year else 'mom'
    if not matches:
        return bool(year or prev)
    numbers = [next(i for i,s in enumerate(STEMS,1) if re.fullmatch(s,m[1])) for m in matches]
    years = [m[2] for m in matches]
    if len(matches)==1:
        target = next((x for x in reversed(available) if int(x[5:])==numbers[0]
                       and (not years[0] or x[:4]==years[0])),None)
        if not target:
            raise ValueError(error)
        plan['month'] = target
        return True
    if not re.search(r'сравн|сопостав|относительно|\bк\b',q):
        raise ValueError(error)
    # A same-month pair needs explicit years, otherwise the intent is ambiguous.
    if numbers[0]==numbers[1] and not all(years):
        raise ValueError(error)
    comparison = 'yoy' if numbers[0]==numbers[1] else 'mom'
    if (year or prev) and comparison!=plan['compare']:
        raise ValueError(error)
    for target in reversed(available):
        base = previous(target,comparison)
        for pair in ((target,base),(base,target)):
            if all(int(x[5:])==num and (not y or x[:4]==y)
                   for x,num,y in zip(pair,numbers,years)):
                plan.update(month=target,compare=comparison)
                return True
    raise ValueError(error)


def month_search(q, rows, columns):
    """Select an extreme from the monthly series and describe the exact range used.

    The caller has already checked the role, source and initial plan. Only allow
    full series, one explicit year, and a single known metric. Never drop a filter.
    """
    q = q.lower().replace('ё','е')
    if not re.search(r'когда|месяц',q):
        return
    growth = re.search(r'вырос|рост|упал|снизил|снижен|паден',q)
    maximum = bool(re.search(r'максим|сам\w+ (?:высок|больш)|больше всего|выше всего|пик|наибольш',q))
    minimum = bool(re.search(r'миним|сам\w+ (?:низк|мал)|меньше всего|ниже всего|наименьш',q))
    if not (maximum or minimum or growth and 'сильнее всего' in q):
        return
    error = 'Для поиска укажите один показатель и при необходимости год. Можно спросить о максимуме или минимуме за доступные месяцы.'
    years = re.findall(r'\b20\d\d\b',q)
    if (len(years)>1 or re.search(r'\d',re.sub(r'\b20\d\d\b','',q))
            or MONTH.search(q) or maximum and minimum):
        raise ValueError(error)
    # Scope and time modifiers are intentionally narrower than ordinary queries.
    vocabulary(q,re.compile(
        r'(?:когда|всего|выше|ниже|сильнее|пик|день|сутки|'
        r'(?:сам|высок|низк|мал|больш|наибольш|наименьш|максим|миним|'
        r'среднесуточ|дринкит|сеть|сети|чанги|аэропорт|'+
        '|'.join(pattern for pattern in columns.values())+r')[а-я]*)'),error)
    if re.search(r'предыдущ|прошл|последн|с начала|к году|год к|год назад|годов|годом|yoy|г/г|за год|весь год|разрез|относительно|сравн|сопостав|период|с 20|до 20|текущ',q):
        raise ValueError(error)
    found = [key for key,pattern in columns.items() if re.search(r'\b(?:'+pattern+')',q)]
    if len(found)!=1:
        raise ValueError(error)
    key = found[0]
    daily = DAILY.search(q) or 'среднесуточ' in q
    if 'средн' in q and not daily:
        raise ValueError('Для среднего за день уточните «в среднем за день».')
    if key=='stores' and (daily or growth):
        raise ValueError('Можно сравнить число кофеен на конец каждого месяца.')
    if daily:
        key = 'daily'
    candidates = [r for r in rows if not years or r['month'][:4]==years[0]]
    if len(candidates)<2:
        raise ValueError('В указанном году для поиска нужно не менее двух доступных месяцев.')
    if growth:
        if minimum or re.search(r'вырос|рост',q) and re.search(r'упал|снизил|снижен|паден',q):
            raise ValueError(error)
        maximum = bool(re.search(r'вырос|рост',q))
        label = 'Наибольший рост' if maximum else 'Наибольшее снижение'
        label += ' к предыдущему месяцу, %'
        column = 'dailyGrowth' if daily else 'growth'
    else:
        label = 'Максимум' if maximum else 'Минимум'
        column = key
    extreme = (max if maximum else min)(r[column] for r in candidates)
    if growth and (extreme<=0 if maximum else extreme>=0):
        raise ValueError('В доступных месяцах нет такого изменения.')
    winners = [r['month'] for r in candidates if r[column]==extreme]
    return dict(metric=key, label=label, months=winners, first=candidates[0]['month'],
                last=candidates[-1]['month'], count=len(candidates))
