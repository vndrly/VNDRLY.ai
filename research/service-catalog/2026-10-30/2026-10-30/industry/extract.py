from pathlib import Path
import pdfplumber,re,csv,json,hashlib,datetime
B=Path('research/service-catalog/2026-10-30/industry')
fields=['source_id','source_url','original_file','locator','source_code','original_name','category','source_type']
rows=[];raw=[]
def add(s,url,file,page,code,name,cat):
 d=dict(zip(fields,[s,url,str(file).replace('\\','/'),f'PDF page {page}',code,' '.join(name.split()),cat,'classification']))
 raw.append(d)
 if not re.search(r'\bother\b',name,re.I): rows.append(d)
surl='https://www.sequal.co.uk/wp-content/uploads/2025/03/SEQual-Product-and-Service-Codes-V6-2022-11.pdf'
f=B/'originals/sequal-v6-2022-11.pdf'; cat=''
with pdfplumber.open(f) as pdf:
 for i,p in enumerate(pdf.pages):
  for table in p.extract_tables():
   for r in table:
    if len(r)!=9: continue
    if r[0] and re.fullmatch(r'\d{8}',r[0]):cat=' '.join((r[3] or '').split())
    code=r[4] or ''; name=r[7] or ''
    if re.fullmatch(r'\d{8}',code) and int(code)>=70000000:
     add('sequal-v6',surl,f,i+1,code,name,cat)
# Achilles code anchors, using row backgrounds as geometric boundaries.
f=B/'originals/achilles-global-energy-2022.pdf'; aurl='https://www.achilles.com/app/uploads/2023/06/Global-Energy-Product-Codes-Guide.pdf'
audit=[]
with pdfplumber.open(f) as pdf:
 for i in range(57,78):
  p=pdf.pages[i]
  for x0,x1,dx in [(70,299,120),(300,525,350)]:
   words=[w for w in p.extract_words() if x0<=w['x0']<x1 and 173<=w['top']<780]
   codes=[w for w in words if w['x0']<dx and re.fullmatch(r'3\.\d+\.\d+(?:\.\d+)?',w['text'])]
   desc=[w for w in words if w['x0']>=dx]
   # Assign each text line to nearest code center (codes are vertically centered in wrapped rows).
   groups={w['text']:[] for w in codes}
   for w in desc:
    if codes:
     nearest=min(codes,key=lambda c:abs((c['top']+c['bottom'])/2-(w['top']+w['bottom'])/2))
     groups[nearest['text']].append(w)
   for c in codes:
    code=c['text']; name=' '.join(w['text'] for w in groups[code]); audit.append([i+1,code,name])
    parts=code.split('.')
    if len(parts)==4 and parts[2]!='0' and parts[3]=='0':
     add('achilles-global-energy-2022',aurl,f,i+1,code,name,'.'.join(parts[:2]))
    elif len(parts)==3 and parts[1]=='50' and parts[2]!='00':add('achilles-global-energy-2022',aurl,f,i+1,code,name,'3.50')
for name,data in [('extracted-services.csv',rows),('raw-service-categories.csv',raw)]:
 with (B/name).open('w',newline='',encoding='utf-8-sig') as o:
  w=csv.DictWriter(o,fieldnames=fields);w.writeheader();w.writerows(data)
with (B/'achilles-geometric-audit.csv').open('w',newline='',encoding='utf-8-sig') as o:
 w=csv.writer(o);w.writerow(['page','code','name']);w.writerows(audit)
print('Counts',[(s,sum(r['source_id']==s for r in rows)) for s in set(r['source_id'] for r in rows)])
print('Achilles categories:')
for r in rows:
 if r['source_id'].startswith('achilles'):print(r['source_code'],r['original_name'])

