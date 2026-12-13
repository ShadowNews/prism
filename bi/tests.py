import calendar
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from http.client import HTTPConnection
from threading import Thread
from unittest.mock import patch
import prism
import drinkit
import airport
import build_demo
import scenarios


class Checks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.db = Path(cls.temp.name)/'sample.sqlite'
        prism.seed(cls.db)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def testClarification(self):
        r = prism.respond({'question':'Как изменились продажи в Казани за октябрь?'},self.db)
        self.assertEqual(r['mode'],'clarify')
        self.assertEqual(r['plan']['city'],'Казань')
        self.assertEqual(r['plan']['month'],10)
        self.assertNotIn('totals',r)

    def testDialogue(self):
        p, mode = prism.interpret('Покажи средний чек по категориям за сентябрь',{})
        self.assertEqual(mode,'answer')
        p, _ = prism.interpret('А в Санкт-Петербурге?',p)
        self.assertEqual(p,dict(city='Санкт-Петербург',metric='ticket',month=9,group='category',category=''))
        p, _ = prism.interpret('Теперь по всем городам',p)
        self.assertEqual(p['city'],'')

    def testExamples(self):
        for q,k in [('Почему упала выручка?','revenue'),('Число заказов','orders'),
                    ('Доля возвратов','returns'),('Средний чек по городам','ticket')]:
            self.assertEqual(prism.interpret(q,{})[0]['metric'],k)

    def testUnsupported(self):
        for q in ['Выручка в Туле','Число заказов за неделю','Какая прибыль?','Выручка за 2025',
                  'Продажи кроме Москвы','Выручка за июнь и ноябрь','Заказы в Москве и Казани']:
            with self.subTest(q=q), self.assertRaises(ValueError):
                prism.interpret(q,{})

    def testScope(self):
        for payload in [{'question':'Выручка в Москве'}, {'plan':{'city':'Москва'}}]:
            with self.assertRaises(PermissionError):
                prism.respond(payload,self.db,'Казань')
        r=prism.respond({'question':'Выручка по городам'},self.db,'Казань')
        self.assertEqual({d['segment'] for d in r['grouped']},{'Казань'})
        self.assertEqual(r['totals'][1]['revenue'],23424272)

    def testDemoProfiles(self):
        question = 'Выручка по городам'
        network = prism.respond(dict(profile='network',question=question),self.db)
        city = prism.respond(dict(profile='kazan',question=question),self.db)
        self.assertEqual({d['segment'] for d in network['grouped']},set(prism.CITIES))
        self.assertEqual({d['segment'] for d in city['grouped']},{'Казань'})
        for payload in [
            dict(profile='kazan',question='Выручка в Москве'),
            dict(profile='kazan',plan={'city':'Москва'}),
            dict(profile='kazan',plan={'dataset':'drinkit'}),
        ]:
            with self.subTest(payload=payload), self.assertRaises(PermissionError):
                prism.respond(payload,self.db)
        with self.assertRaises(PermissionError):
            prism.respond(dict(profile='network'),self.db,'Казань')
        with self.assertRaises(ValueError):
            prism.respond(dict(profile='unknown'),self.db)

    def testParameters(self):
        for p in [{'group':'shop'}, {'sql':'SELECT 1'}, {'metric':'profit'}, {'city':'Тула'}, {'month':True}]:
            with self.assertRaises(ValueError):
                prism.report(self.db,p)

    def testDateAndConflictingGroups(self):
        for text in ['Выручка за 2026 год', 'Выручка за 1.10.2026','Заказы за 15 октября',
                     'Заказы за 09/2026','Чек год к году','В Казани по городам',
                     'Выручка в спорте по категориям']:
            with self.subTest(text=text), self.assertRaises(ValueError):
                prism.interpret(text,{})
        self.assertEqual(prism.interpret('Покажи выручку магазинов Казани',{})[0]['city'],'Казань')
        self.assertEqual(prism.interpret('А по всем магазинам в ноябре?',{'city':'Казань'})[0]['city'],'')
        self.assertEqual(prism.interpret('Заказы и средний чек',{})[1],'clarify')
        self.assertEqual(prism.interpret('Заказы и возвраты',{})[1],'clarify')

    def testReadOnly(self):
        with closing(prism.connect(self.db)) as conn:
            self.assertEqual(conn.execute('PRAGMA query_only').fetchone()[0],1)
            with self.assertRaises(sqlite3.OperationalError):
                conn.execute('CREATE TABLE probe(id INTEGER)')

    def testReconciliation(self):
        r=prism.respond({},self.db)
        b,a=r['totals']
        self.assertEqual(a['revenue']-b['revenue'],-20641710)
        volume=(a['orders']-b['orders'])*b['ticket']
        price=a['orders']*(a['ticket']-b['ticket'])
        self.assertAlmostEqual(volume+price,a['revenue']-b['revenue'])
        self.assertEqual(a['orders'],23341)
        self.assertEqual(b['orders'],21816)

    def testAllSlices(self):
        with closing(prism.connect(self.db)) as c:
            rows=c.execute('SELECT * FROM sales_daily').fetchall()
        for m in prism.PERIODS:
            for city in ['']+prism.CITIES:
                for category in ['']+prism.CATEGORIES:
                    selected=[r for r in rows if r['day'][5:7]==f'{m:02}' and
                              (not city or r['city']==city) and (not category or r['category']==category)]
                    count=sum(r['orders'] for r in selected)
                    value=sum(r['paid'] for r in selected)-sum(r['refunded'] for r in selected)
                    result=prism.report(self.db,dict(month=m,city=city,category=category))['totals'][1]
                    self.assertEqual(value,result['revenue'])
                    self.assertEqual(count,result['orders'])
                    self.assertAlmostEqual(value/count,result['ticket'])
                    self.assertAlmostEqual(100*sum(r['returns'] for r in selected)/count,result['returns'])

    def testMissingDay(self):
        broken=self.db.with_name('partial.sqlite')
        prism.seed(broken)
        with closing(sqlite3.connect(broken)) as c,c:
            c.execute("DELETE FROM sales_daily WHERE day='2026-11-12'")
        with self.assertRaises(ValueError):
            prism.report(broken,{})


    def testMissingCell(self):
        broken=self.db.with_name('missing-cell.sqlite')
        prism.seed(broken)
        with closing(sqlite3.connect(broken)) as c,c:
            c.execute("DELETE FROM sales_daily WHERE day='2026-10-12' AND city='Москва' AND category='Спорт'")
        for p in ({},{'city':'Москва'},{'category':'Спорт'},{'city':'Москва','category':'Спорт'}):
            with self.subTest(p=p), self.assertRaises(ValueError):
                prism.report(broken,p)
        self.assertEqual(prism.report(self.db,{},'Казань'),prism.report(broken,{},'Казань'))

    def testDialogueScenarios(self):
        results = scenarios.run(self.db)
        self.assertEqual(results,{'Запросы':(60,60),'Уточнения':(20,20),'Доступ':(20,20),'Нет данных':(20,20)})


class CoffeeChecks(unittest.TestCase):
    def ask(self, text='', **opts):
        return prism.respond(dict(plan=dict(dataset='drinkit',**opts),question=text))

    def testCalendar(self):
        r=self.ask('А в среднем за день?')['focus']
        self.assertEqual((r['sales'],r['prior'],r['stores'],r['priorStores']), (1176,1233,287,278))
        self.assertAlmostEqual(r['daily'],39.2)
        self.assertAlmostEqual(r['dailyGrowth'],-1.44,places=2)
        self.assertAlmostEqual(r['pacePart']+r['calendarPart'],-57)

    def testAllMonths(self):
        self.assertEqual(len(set(drinkit.MONTHS)),12)
        for month in drinkit.MONTHS:
            for c in ('mom','yoy'):
                r=self.ask(month=month,compare=c)['focus']
                self.assertEqual(r['diff'],r['existing']+r['added']+r['residual'])
                self.assertLessEqual(abs(r['residual']),1)
                self.assertLessEqual(abs(r['growth']-100*(r['sales']/r['prior']-1)),1.6)
                self.assertGreater(r['stores'],r['priorStores'])
        self.assertEqual([x['yearlyStores'] for x in self.ask()['series']],
                         [59,62,73,79,85,90,99,106,117,126,133,139])

    def testChartMatchesComparison(self):
        for comparison,base in [('mom','monthly'),('yoy','yearly')]:
            series=self.ask('А в среднем за день?',compare=comparison)['series']
            self.assertEqual([row['month'] for row in series],drinkit.MONTHS)
            for row,raw in zip(series,drinkit.ROWS):
                with self.subTest(month=row['month'],compare=comparison):
                    year,month=map(int,row['month'].split('-'))
                    prevYear,prevMonth=(year-1,month) if comparison=='yoy' else (
                        (year,month-1) if month>1 else (year-1,12))
                    self.assertEqual(row['priorMonth'],f'{prevYear}-{prevMonth:02d}')
                    self.assertEqual(row['priorStores'],int(raw[base+'Stores']))
                    self.assertEqual(row['prior'],int(raw[base+'Sales']))
                    self.assertAlmostEqual(row['daily'],int(raw['sales'])/calendar.monthrange(year,month)[1])
                    self.assertAlmostEqual(row['priorDaily'],row['prior']/calendar.monthrange(prevYear,prevMonth)[1])
                    focus=self.ask(month=row['month'],compare=comparison)['focus']
                    for key in ('prior','priorStores','daily','priorDaily','priorMonth'):
                        self.assertEqual(row[key],focus[key])

    def testPublishedCalendarExample(self):
        rows = self.ask()['series']
        self.assertEqual(sum((r['sales']-r['prior'])*(r['daily']-r['priorDaily'])<0 for r in rows),0)

    def testYear(self):
        r=self.ask('Сравни с прошлым годом')['focus']
        self.assertEqual((r['prior'],r['existing'],r['added'],r['growth']),(392,185,599,200.1))
        self.assertEqual((r['ru2Count'],r['ru2Ticket']),(14,-0.4))

    def testQuestion(self):
        self.assertEqual(self.ask('Как изменились продажи?')['mode'],'clarify')
        self.assertEqual(self.ask('Кофейни по возрасту')['mode'],'cohorts')
        self.assertEqual(self.ask('А в сентябре?',metric='ticket')['plan']['metric'],'ticket')
        for question in ('Продажи в Казани','Прибыль за март','Заказы за ноябрь 2025','Цена латте'):
            with self.assertRaises(ValueError):
                self.ask(question)

    def testReadOnly(self):
        with closing(drinkit.database()) as db, self.assertRaises(sqlite3.OperationalError):
            db.execute('DELETE FROM drinkit')
        with self.assertRaises(PermissionError):
            prism.respond(dict(plan=dict(dataset='drinkit')),scope='Казань')
        with self.assertRaises(ValueError):
            self.ask(compare='invalid')


    def testUnseenPhrases(self):
        for q in ['Сколько точек работало в июле?', 'А по числу точек?']:
            self.assertEqual(self.ask(q)['plan']['metric'],'stores')
        for q in ['Сколько было заказов в ноябре?', 'В каких кофейнях продажи выросли?',
                  'Оборот за октябрь и ноябрь', 'Средний чек в новых точках', 'Заказы в новых кофейнях', 'Сравни январь и май',
                  'Выручка за 5 мая 2026 года','Что с затратами за март?', 'Продажи в Минске',
                  'Сравни октябрь 2026 с октябрем 2024']:
            with self.subTest(q=q),self.assertRaises(ValueError):
                self.ask(q)
        self.assertEqual(self.ask('Сравни февраль и март 2026',compare='yoy')['plan']['compare'],'mom')
        self.assertEqual(self.ask('Сколько точек было в январе 2026?')['focus']['stores'],157)


class AirportChecks(unittest.TestCase):
    def ask(self, text='', **opts):
        return prism.respond(dict(plan=dict(dataset='airport',**opts),question=text))

    def testComparison(self):
        r=self.ask('А в среднем за день в феврале 2026?')
        self.assertEqual(r['plan']['metric'],'daily')
        a=r['focus']
        self.assertEqual((a['passengers'],a['prior'],a['days'],a['priorDays']),(5540,5970,28,31))
        self.assertAlmostEqual(a['growth'],-7.2,places=2)
        self.assertAlmostEqual(a['dailyGrowth'],2.74,places=2)
        self.assertAlmostEqual(a['daily']-a['priorDaily'],5.28,places=2)
        self.assertTrue(a['opposite'])

    def testAllComparisons(self):
        report=self.ask('В какие месяцы динамика разная?')
        self.assertEqual(report['mode'],'opposites')
        self.assertEqual(len(report['series']),21)
        self.assertEqual(report['oppositeCount'],7)
        data = airport.read_snapshot()
        for row in report['series']:
            total,base = data[row['month']],data[row['priorMonth']]
            self.assertAlmostEqual(row['calendarPart']+row['pacePart'],total-base)
            # Published figures have 3 significant digits, i.e. +/- 5 thousand.
            for x,y in [(total+5,base-5),(total-5,base+5)]:
                daily = x*row['priorDays']-y*row['days']
                self.assertEqual(row['opposite'],(x-y)*daily<0)
        self.assertEqual(self.ask('А в марте 2025?')['focus']['passengers'],5620)
        self.assertEqual(self.ask('А в марте?')['focus']['passengers'],6100)
        self.assertEqual(self.ask('Сравни январь 2026 с декабрем 2025')['focus']['prior'],6340)

    def testNoAccess(self):
        payload={'plan':{'dataset':'airport'}}
        with self.assertRaises(PermissionError):
            prism.respond(payload,scope='Казань')
        with self.assertRaises(PermissionError):
            prism.respond({**payload,'profile':'kazan'})

    def testNoGuess(self):
        for q in ['А в январе 2025?', 'За ноябрь 2026', 'А сколько рейсов в октябре?',
                  'А в Домодедово?', 'Сравни с прошлым годом', 'Средняя загрузка по часам',
                  'Сколько пассажиров за 3 февраля?', 'В феврале 2024?', 'А в терминале 3?']:
            with self.subTest(q=q),self.assertRaises(ValueError):
                self.ask(q)
        with self.assertRaises(ValueError):
            self.ask(metric='revenue')


class SearchChecks(unittest.TestCase):
    def ask(self,dataset,text):
        return prism.respond(dict(plan=dict(dataset=dataset),question=text))

    def testExtremes(self):
        for dataset,question,month,metric,count in [
            ('drinkit','Когда продажи за день были самыми высокими?', '2026-10','daily',12),
            ('drinkit','В каком месяце была максимальная выручка?', '2026-10','sales',12),
            ('drinkit','Когда было меньше всего кофеен?', '2025-12','stores',12),
            ('drinkit','В каком месяце продажи сильнее всего упали?', '2026-01','sales',12),
            ('airport','В каком месяце было больше всего пассажиров?', '2025-12','passengers',21),
            ('airport','Когда в среднем за день было меньше всего пассажиров?', '2025-03','daily',21),
            ('airport','В каком месяце 2026 года был максимальный пассажиропоток?', '2026-03','passengers',10),
        ]:
            with self.subTest(question=question):
                r=self.ask(dataset,question)
                self.assertEqual(r['focus']['month'],month)
                self.assertEqual(r['selection']['count'],count)
                self.assertEqual(r['selection']['metric'],metric)
                self.assertEqual(r['selection']['months'],[month])
                self.assertEqual(r['plan']['metric'],'sales' if dataset=='drinkit' and metric=='daily' else metric)
                if metric=='daily' and dataset=='drinkit':
                    self.assertEqual(r['plan']['view'],'days')

    def testMissingFilter(self):
        for dataset,question in [
            ('drinkit','Когда продажи были максимальными в Москве?'),
            ('drinkit','Когда было больше всего кофеен в 2025 году?'),
            ('drinkit','Когда средний чек был самым высоким?'),
            ('drinkit','Когда был максимальный оборот и минимум кофеен?'),
            ('airport','Когда пассажиропоток был минимальным в 2024 году?'),
            ('airport','Когда было меньше всего пассажиров в терминале 1?'),
        ]:
            with self.subTest(question=question), self.assertRaises(ValueError):
                self.ask(dataset,question)


class DistributionChecks(unittest.TestCase):
    def testOptionalFonts(self):
        with tempfile.TemporaryDirectory() as root, patch.object(prism,'WEB',Path(root)):
            self.assertEqual(prism.local_font_css(), b'')
            font = Path(root) / 'vendor/gilroy/Bold.woff2'
            font.parent.mkdir(parents=True)
            font.touch()
            rules = prism.local_font_css()
            self.assertEqual(rules.count(b'@font-face'), 1)
            self.assertIn(b'url(/vendor/gilroy/Bold.woff2)', rules)
            self.assertIn(b'font-weight:700', rules)

    def testPagesSnapshot(self):
        data = build_demo.snapshot()
        self.assertEqual(len(data['series']['mom']),12)
        month = data['focus']['mom']['2026-11']
        self.assertEqual(month['diff'],-57)
        self.assertAlmostEqual(month['daily'],39.2)
        self.assertEqual(data['prompts']['как изменились продажи']['mode'],'clarify')

    def testFixedCityServer(self):
        class QuietHandler(prism.Handler):
            def log_message(self,*args):
                pass

        with tempfile.TemporaryDirectory() as temp, patch.object(prism,'DB',Path(temp)/'demo.sqlite'):
            prism.seed(prism.DB)
            with prism.ThreadingHTTPServer(('127.0.0.1',0),QuietHandler) as server:
                server.scope = 'Казань'
                worker = Thread(target=server.serve_forever,args=(.01,),daemon=True)
                worker.start()
                try:
                    def request(payload=None):
                        with closing(HTTPConnection(*server.server_address,timeout=5)) as http:
                            if payload is None:
                                http.request('GET','/api/config')
                            else:
                                http.request('POST','/api/report',json.dumps(payload),
                                             headers={'Content-Type':'application/json'})
                            response = http.getresponse()
                            return response.status, json.loads(response.read())

                    status,config = request()
                    self.assertEqual(status,200)
                    self.assertEqual(config['cities'],['Казань'])
                    self.assertEqual(config['profiles'],{})
                    self.assertIsNone(config['coffee'])
                    self.assertIsNone(config['airport'])
                    for payload,expected in [
                        ({'plan':{'dataset':'airport'}},403),
                        ({'plan':{'dataset':'drinkit'}},403),
                        ({'profile':'network'},403),
                        ({'question':'Выручка в Москве по городам'},403),
                        ({'question':'Выручка за 2026 год'},400),
                        ({'question':'Выручка за 1.10.2026'},400),
                    ]:
                        with self.subTest(payload=payload):
                            status,data=request(payload)
                            self.assertEqual(status,expected)
                            self.assertEqual(set(data),{'error'})
                    status,report = request({'question':'Выручка за октябрь по городам'})
                    self.assertEqual(status,200)
                    self.assertEqual(report['plan']['city'],'Казань')
                    self.assertEqual({row['segment'] for row in report['grouped']},{'Казань'})
                finally:
                    server.shutdown()
                    worker.join(timeout=3)


if __name__=='__main__':
    unittest.main()
