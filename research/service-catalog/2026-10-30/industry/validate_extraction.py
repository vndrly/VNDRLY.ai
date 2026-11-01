import pdfplumber,csv,re,json
from pathlib import Path
B=Path('research/service-catalog/2026-10-30/industry'); rows=list(csv.DictReader((B/'extracted-services.csv').open(encoding='utf-8-sig')))
def norm(t):return re.sub(r'[^a-z0-9]','',t.lower())
fail=[];cache={}
for r in rows:
 fn=r['original_file'];page=int(r['locator'].split()[-1]);key=(fn,page)
 if key not in cache:
  with pdfplumber.open(fn) as p:
   x=p.pages[page-1]
   if r['source_id'].startswith('achilles'):cache[key]=[norm(x.crop((70,170,300,785)).extract_text()),norm(x.crop((300,170,525,785)).extract_text())]
   else:cache[key]=[norm(x.extract_text())]
 # Assert every source-name token exists on cited page (multi-column layout breaks whole-phrase order).
 text=''.join(cache[key]); tokens=re.findall(r'[A-Za-z0-9]+',r['original_name'])
 if any(norm(t) not in text for t in tokens):fail.append((r['source_code'],r['original_name']))
print('token failures',fail)
print('duplicate source codes',len(rows)-len({(r['source_id'],r['source_code']) for r in rows}))
print('unbalanced parentheses',[(r['source_code'],r['original_name']) for r in rows if r['original_name'].count('(')!=r['original_name'].count(')')])
