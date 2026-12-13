"""Build the reviewed Dec 2025 – Nov 2026 snapshot from Dodo Brands reports.

Optional dependency: pypdfium2. Supply a directory of original PDF files
named report-monthly-nov-2026.pdf etc. No network access at runtime.
"""
import csv
from pathlib import Path
import re
import sys
import pypdfium2 as pdf

MONTHS = 'jan feb mar apr may june july aug sep oct nov dec'.split()
FIELDS = ('month file page countries sales stores monthlySales monthlyStores yearlySales yearlyStores '
          'momGrowth momSame momNew momOrders momTicket momRate '
          'yoyGrowth yoySame yoyNew yoyOrders yoyTicket yoyRate').split()
FIELDS += [f'ru{i}{field}' for i in range(3) for field in ('Count','Orders','Ticket','Sales')]


def read(path):
    with pdf.PdfDocument(path) as doc:
        def page(number):
            p = doc[number % len(doc)]
            return ' '.join(p.get_textpage().get_text_bounded().split())
        return page(4), page(-2), page(-1), len(doc)-1


def stores(text):
    # Four 13-month rows in Store Count. Drinkit is the third.
    block = re.search(r'(?:\b\d{2,4} ){52}(?=[A-Z][a-z]{2}-\d\d)',text)
    if not block or 'Drinkit' not in text:
        raise ValueError('Store Count layout changed')
    return list(map(int,block[0].split()))[26:39]


def extract(directory):
    # The PDF reading order interleaves series on some monthly charts.
    # Two November charts provide the whole history in unambiguous rows.
    history = [stores(read(directory / f'report-monthly-nov-{year}.pdf')[0])
               for year in (2025, 2026)]
    if history[0][-1] != history[1][0]:
        raise ValueError('Store count mismatch')
    previous = None
    for n in range(11,23):
        filename = f'report-monthly-{MONTHS[n%12]}-{2025+n//12}.pdf'
        counts, sales, lfl, page = read(directory / filename)
        if 'DRINKIT: Sales Evolution' not in sales or 'R U S S I A' not in lfl:
            raise ValueError(filename)
        month = f'{2025+n//12}-{n%12+1:02d}'
        i = n - 10
        shops = history[0][i], history[1][i-1], history[1][i]
        first, second = sales.split('Month over Month',1)
        yoy, mom, tail = re.split(r'(?:[+-][\d.]+% ){3}', first+' ', maxsplit=2)
        def amounts(part):
            return [int(v.strip('()').replace(',','')) * (-1 if '(' in v else 1)
                    for v in part.split()[:4]]
        year, total, ysame, ynew = amounts(yoy)
        before, *values = amounts(mom)
        values.remove(total)
        msame, mnew = values
        growth = re.findall(r'([+-][\d.]+)%',first)
        mo, mt, mr, yo, yt, yr = re.findall(r'([+-][\d.]+)%',second)[-6:]
        groups = re.findall(r'yrs old (\d+) ([-\d.]+)% ([-\d.]+)% ([-\d.]+)%',lfl)
        if len(groups)!=3 or (previous and previous != (before,shops[-2])):
            raise ValueError('Inconsistent months or missing cohorts in '+filename)
        previous = total,shops[-1]
        yield [month,filename,page,4 if 'Azerbaijan' in sales else 3,total,shops[-1],
               before,shops[-2],year,shops[0],growth[5],msame,mnew,mo,mt,mr,
               growth[2],ysame,ynew,yo,yt,yr,*sum(groups,())]


if __name__ == '__main__':
    rows = list(extract(Path(sys.argv[1])))
    with Path(__file__).with_name('drinkit.csv').open('w',newline='',encoding='utf8') as out:
        csv.writer(out,lineterminator='\n').writerows([FIELDS,*rows])
