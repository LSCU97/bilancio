"""Crea src/core/tax/comuni.txt dagli elenchi ufficiali delle addizionali comunali (www1.finanze.gov.it, file CSV per anno).
Uso: python3 scripts/comuni.py 2025=elenco2025.csv 2026=elenco2026.csv
Riga: codice;nome;provincia;aliquote del primo anno;aliquote del secondo ("=" se uguali).
Aliquote: "0.8", oppure per scaglioni "0.3/0.5/0.8"; "@12000" soglia di esenzione; "*" esenzioni per casi particolari."""
import csv, re, sys

BRACKETS = {1: [None], 3: [28000, 50000, None], 4: [15000, 28000, 50000, None]}
SMALL = {'di', 'del', 'della', 'dei', 'degli', 'delle', 'dello', 'da', 'dal', 'in', 'con', 'e', 'ed', 'al', 'alla', 'allo', 'ai', 'alle', 'nel', 'nella', 'sul', 'sulla', 'sull', 'sopra', 'a', 'la', 'per', 'dell', 'd', 'l', 'all', 'nell', 'dall'}

ACCENTS = dict(zip('aeiou', 'àèìòù'))
def name(s):
    s = re.sub(r"(?<=\w)([AEIOU])'(?=[ \-/.)]|$)", lambda m: ACCENTS[m[1].lower()], s)  # FORLI' -> Forlì
    ws = re.split(r"([ '\-./()]+)", re.sub(r'\s+', ' ', s).strip().lower())
    return ''.join(w if i % 2 or (i and w in SMALL and i + 1 < len(ws)) else w[:1].upper() + w[1:] for i, w in enumerate(ws))

def threshold(s):
    s = re.sub(r',\d{1,2}\b.*$', '', s.strip()); return int(re.sub(r'\D', '', s))

def parse(row):
    rates, flat, exempt, special = [], None, 0, ''
    for i in range(8, 32, 2):
        r, t = row[i].strip(), re.sub(r'\s+', ' ', row[i + 1]).strip().lower()
        if not r: continue
        if r == '0*': return '0'
        v = float(('0' + r if r[0] == ',' else r).replace(',', '.'))
        if t.startswith('esenzione'):
            m = re.fullmatch(r'esenzione per redditi imponibili fino a euro ([\d.,]+)', t)
            if m: exempt = threshold(m[1])
            else: special = '*'
        elif 'aliquota unica' in t: flat = v
        else: rates.append(v)
    if not rates: rates = [flat or 0]
    assert len(rates) in BRACKETS, row
    assert rates == sorted(rates) and all(0 <= x <= 1.2 for x in rates), row
    if len(set(rates)) == 1: rates = rates[:1]
    return '/'.join(f'{x:g}' for x in rates) + (f'@{exempt}' if exempt else '') + special

out = {}
years = [a.split('=') for a in sys.argv[1:]]
for y, path in years:
    for row in list(csv.reader(open(path, encoding='utf-8-sig').read().splitlines(), delimiter=';'))[1:]:
        try: v = parse(row)
        except AssertionError as e: print('da controllare', y, e, file=sys.stderr); v = '?'
        out.setdefault(row[0], [name(row[1]), row[2], {}])[2][y] = v
a, b = years[0][0], years[1][0]
lines = [f"{k};{n};{p};{r.get(a, '-')};{'=' if r.get(a) == r.get(b) else r.get(b, '-')}" for k, (n, p, r) in sorted(out.items(), key=lambda x: x[1][0])]
open('src/core/tax/comuni.txt', 'w', encoding='utf-8').write('\n'.join(lines))
print(len(lines), 'comuni')
