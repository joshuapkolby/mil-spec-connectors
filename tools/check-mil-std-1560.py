"""Compare every MIL-DTL-38999 insert on the site with the contact tables in MIL-STD-1560C.

Usage: pdftotext -layout MIL-STD-1560C.pdf std1560.txt
       python3 tools/check-mil-std-1560.py std1560.txt
The PDF is on https://assist.dla.mil. It is not kept in this repository.
"""
import collections, json, os, re, sys

TOLERANCE = 0.0015  # inches; the tables are printed to 0.001
# Misprints in the standard. The note on each layout explains what is drawn instead.
MISPRINTS = {'H32', 'H55', 'J37', '389-II-16-35', '389-II-22-32', '389-II-22-34', '389-II-22-36', '389-II-22-55', '389-II-24-61'}

here = os.path.dirname(os.path.abspath(__file__))
html = open(os.path.join(here, '..', 'index.html'), encoding='utf8').read()
layouts = json.loads(re.search(r'<script[^>]*id="db"[^>]*>(.*?)</script>', html, re.S)[1])['layouts']
pages = open(sys.argv[1], encoding='utf8', errors='replace').read().split('\f')

number = r'([+\-]?\s?\d*\.\s?\d+)\s*\(?\s*(-?\s?[\d.]+)\s*\)'  # one table row has a missing bracket
row = re.compile(r'(?<!\S)([A-Za-z]{1,2}|\d{1,3})\s+' + number + r'\s+' + number)
value = lambda s: float(re.sub(r'\s', '', s))
tables = collections.defaultdict(dict)
for page in pages:
    m = re.search(r'\(?Insert\s+arrangement\s+\(?(\d+)\s*-\s*(\d+)(?: or [\d-]+)?\)', page, re.I)
    if not m:
        continue
    name = f'{int(m[1])}-{int(m[2])}'
    metric = re.search(r'mm\s+mm\s+\(inches\)', page)  # a few tables print inches in the brackets
    for r in row.finditer(page):
        x, y = (value(r[3]), value(r[5])) if metric else (value(r[2]), value(r[4]))
        tables[name].setdefault(r[1], []).append((x, y))

shell = dict(zip('ABCDEFGHJ', range(9, 26, 2)))
match, noted, wrong = [], [], []
for key, l in layouts.items():
    if not l['src'].startswith('MIL-STD-1560C'):
        continue
    if key == '389-II-20-41':  # drawn on three contact circles in the standard, with no table; compared by eye
        continue
    name = key[7:] if key.startswith('389-II-') else f'{shell[key[0]]}-{int(key[1:])}'
    table = tables.get(name, {})
    site = {p[0]: (p[1] / l['scale'], -p[2] / l['scale']) for p in l['pts']}
    diff = [i for i in set(site) | set(table)
            if i not in site or i not in table or len(set(table[i])) != 1
            or max(abs(a - b) for a, b in zip(site[i], table[i][0])) > TOLERANCE]
    (match if not diff else noted if key in MISPRINTS and l.get('note') and len(diff) <= 2 else wrong).append((key, sorted(diff)))
print(f'{len(match)} inserts match, {len(noted)} match except for a noted misprint, {len(wrong)} do not match')
for item in noted + wrong:
    print(' ', *item)
sys.exit(bool(wrong))
