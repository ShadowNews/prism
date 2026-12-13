"""Reproducible Russian dialogue checks for PRISM. No requests to external services."""
from collections import Counter
import tempfile
from pathlib import Path
import prism


def cases():
    # Keep the gold values independent of the parser and the API's default filters.
    shops = dict(metric='revenue', month=11, city='', category='', group='category')
    cafes = dict(dataset='drinkit', month='2026-11', metric='sales', compare='mom', view='stores')
    for text, changes in [
        ('Какая выручка за ноябрь?', {}),
        ('Сколько заработали на продажах?', {'mode':'clarify'}),
        ('Покажи чистую выручку в Казани за октябрь', dict(city='Казань',month=10)),
        ('Число заказов в Москве', dict(metric='orders',city='Москва')),
        ('Покажи средний чек по городам', dict(metric='ticket',group='city')),
        ('Доля возвратов в сентябре',dict(metric='returns',month=9)),
        ('Сколько покупок было в июле?',dict(metric='orders',month=7)),
        ('Выручка за июнь по категориям',dict(month=6)),
        ('Как изменилась средняя сумма заказа?',dict(metric='ticket')),
        ('Оборот по всем городам',dict(group='city')),
        ('Какой процент заказов вернули?',dict(metric='returns')),
        ('Покажи число заказов по регионам за август',dict(metric='orders',group='city',month=8)),
        ('Сравни выручку ноября и октября',{}),
        ('Оборот Санкт-Петербурга',dict(city='Санкт-Петербург')),
        ('Средний чек за октябрь в Новосибирске',dict(city='Новосибирск',metric='ticket',month=10)),
        ('Почему упала выручка?',dict(mode='analysis')),
        ('Что повлияло на выручку в ноябре?',dict(mode='analysis')),
        ('Разбери снижение оборота в Казани',dict(mode='analysis',city='Казань')),
        ('Сколько было заказов в Екатеринбурге?',dict(metric='orders',city='Екатеринбург')),
        ('Выручка по электронике',dict(category='Электроника',group='city')),
        ('Какая доля возвратов в одежде?',dict(metric='returns',category='Одежда',group='city')),
        ('Средний чек в категории спорт',dict(metric='ticket',category='Спорт',group='city')),
        ('Заказы по категории Дом и сад',dict(metric='orders',category='Дом и сад',group='city')),
        ('Оборот по категории Красота за октябрь',dict(category='Красота',group='city',month=10)),
        ('Сколько заказов оплатили в Питере?',dict(metric='orders',city='Санкт-Петербург')),
        ('Выручка за прошлый месяц',{}),
        ('Сколько заказов вернули в ноябре в процентах?',dict(metric='returns')),
        ('Какой город лидирует по выручке?',dict(group='city')),
        ('В какой категории самый высокий средний чек?',dict(metric='ticket')),
        ('Покажи оборот по категориям в СПб',dict(city='Санкт-Петербург')),
        ('Покажи выручку за ноябрь 2026 года по городам',dict(group='city')),
    ]:
        mode = changes.pop('mode','answer')
        yield 'Уточнения' if mode=='clarify' else 'Запросы', shops, text, (mode, {**shops,**changes})
    for start, text, changes in [
        (dict(city='Казань'), 'А в октябре?', dict(month=10)),
        (dict(city='Москва',metric='orders'), 'Теперь в Казани', dict(city='Казань')),
        (dict(city='Казань',metric='ticket'), 'По всем городам',dict(city='',group='city')),
        (dict(month=9,metric='orders'), 'А средний чек?',dict(metric='ticket')),
        (dict(category='Одежда',group='city'), 'Теперь по категориям',dict(category='',group='category')),
    ]:
        yield 'Запросы', {**shops,**start}, text, ('answer', {**shops,**start,**changes})
    for text, changes in [
        ('Оборот за месяц',{}), ('А в среднем за день?',dict(view='days')),
        ('Сравни с прошлым годом',dict(compare='yoy')),
        ('Как изменился средний чек?',dict(metric='ticket')),
        ('Сколько кофеен в сети?',dict(metric='stores')),
        ('Как изменились заказы в действующих кофейнях?',dict(metric='orders')),
        ('Кофейни по возрасту',dict(mode='cohorts',compare='yoy')),
        ('Покажи продажи всей сети',{}),
        ('Что дали новые точки?',{}),
        ('Как изменилась выручка год к году?',dict(compare='yoy')),
        ('Оборот за декабрь 2025',dict(month='2025-12')),
        ('Сравни оборот за сентябрь и октябрь 2026',dict(month='2026-10')),
        ('Оборот в январе 2026 по сравнению с декабрём 2025',dict(month='2026-01')),
        ('Сравни октябрь 2026 с октябрём 2025',dict(month='2026-10',compare='yoy')),
        ('Сколько точек было в мае?',dict(month='2026-05',metric='stores')),
        ('Как изменился трафик в августе?',dict(month='2026-08',metric='orders')),
        ('Продажи в день в феврале',dict(month='2026-02',view='days')),
        ('А в июле?',dict(month='2026-07')),
        ('Вклад действующих кофеен за апрель',dict(month='2026-04')),
        ('Среднедневная выручка в марте',dict(month='2026-03',view='days')),
        ('Сколько в среднем за сутки в июне?',dict(month='2026-06',view='days')),
        ('Как дела у кофеен старше трёх лет в России?',dict(mode='cohorts',compare='yoy')),
        ('Сравни с предыдущим месяцем',{}),
        ('Заказы год к году в ноябре 2026',dict(metric='orders',compare='yoy')),
        ('Как изменилась сеть по числу кофеен?',dict(metric='stores')),
    ]:
        yield 'Запросы', cafes, text, (changes.pop('mode','answer'), {**cafes,**changes})
    for text, changes in [
        ('Как изменились продажи?',{}), ('Продажи в Казани',dict(city='Казань')),
        ('Покажи продажи за сентябрь',dict(month=9)),
        ('Продажи в Москве в октябре',dict(month=10,city='Москва')),
        ('Продажи по городам',dict(group='city')),
        ('Какие продажи в ноябре?',{}),
        ('Выручка и заказы',{}), ('Средний чек и выручка',{}),
        ('Продажи по категориям за август',dict(month=8)),
        ('Сравни продажи за июнь и июль',dict(month=7)),
    ]:
        yield 'Уточнения', shops, text, ('clarify',{**shops,**changes})
    for text, month in [('Как изменились продажи?',11), ('Продажи в сентябре',9),
                        ('Покажи продажи за май',5), ('Сравни продажи год к году',11),
                        ('А продажи?',11), ('Динамика продаж за август',8),
                        ('Продажи за ноябрь 2026',11), ('Что с продажами в октябре?',10),
                        ('Как изменились продажи в марте?',3)]:
        yield 'Уточнения', cafes, text, ('clarify',{**cafes,'month':f'2026-{month:02}',
                                                     'compare':'yoy' if 'год' in text else 'mom'})
    for city in ('Москве','Санкт-Петербурге','Екатеринбурге','Новосибирске'):
        for template in ('Оборот в {}','Средний чек в {} за октябрь','Продажи в {}',
                         'Выручка в {} по городам','Заказы в {} по категориям'):
            yield 'Доступ', {**shops,'city':'Казань'}, template.format(city), PermissionError
    for start, questions in [
        (cafes, ['Какая конверсия была в октябре?', 'Сколько посетителей было в январе?',
                 'Какой процент посетителей оформил заказ в ноябре?', 'Число сотрудников в мае',
                 'Заказы в Самаре', 'Оборот в Узбекистане', 'Какая прибыль за октябрь?',
                 'Сколько заказов за ноябрь?', 'Продажи 12 октября', 'Средний чек в евро']),
        (shops, ['Конверсия в Казани', 'Сколько посетителей в ноябре?', 'Маржа за ноябрь',
                 'Сколько новых клиентов в октябре?', 'Количество возвратов в Москве',
                 'Выручка в Туле', 'Трафик за октябрь', 'Средний чек в долларах',
                 'Какой процент посетителей оформил заказ?', 'Число заказов за вчера']),
    ]:
        for text in questions:
            yield 'Нет данных', start, text, ValueError


def run(db, verbose=False):
    total, passed = Counter(), Counter()
    for group, plan, question, expected in cases():
        total[group] += 1
        try:
            result = prism.respond(dict(plan=plan,question=question),db,'Казань' if group=='Доступ' else None)
            actual = result['mode'], result['plan']
            if result['mode']=='clarify' and ('totals' in result or 'focus' in result):
                actual = 'Число до уточнения'
        except (ValueError, PermissionError) as error:
            actual = type(error)
        if actual == expected:
            passed[group] += 1
        elif verbose:
            print(group, question, actual)
    return {group:(passed[group],n) for group,n in total.items()}


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as temp:
        db = Path(temp)/'demo.sqlite'
        prism.seed(db)
        scores = run(db,verbose=True)
    for name,(ok,n) in scores.items():
        print(f'{name:12} {ok} / {n}')
    raise SystemExit(any(ok!=n for ok,n in scores.values()))
