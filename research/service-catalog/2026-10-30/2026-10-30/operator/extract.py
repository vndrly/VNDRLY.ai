import pathlib,json,csv,re,html,hashlib,datetime
base=pathlib.Path('research/service-catalog/2026-10-30/operator'); orig=base/'originals'
rows=[]; sources=[]
def source(sid,file,url,title,scope):
 b=(orig/file).read_bytes(); sources.append(dict(source_id=sid,source_url=url,title=title,publisher='Aramco' if sid.startswith('aramco') else 'Bharat Petroleum Corporation Limited (BPCL; not BP plc)',original_file='operator/originals/'+file,sha256=hashlib.sha256(b).hexdigest(),bytes=len(b),retrieved_at_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),source_type='operator_service_list',scope=scope,publication_date='Not stated in document; retrieved from current official supplier page',license_note='Publicly accessible; rights retained by publisher. Research preservation; no redistribution license asserted.'))
 return sources[-1]
def add(s,name,loc,cat,review=''):
 rows.append(dict(source_id=s['source_id'],source_url=s['source_url'],original_file=s['original_file'],locator=loc,source_code='',original_name=name,category=cat,source_type='operator_service_list',review_note=review))
s=source('aramco-drilling-workover','aramco-drilling-workover.html','https://www.aramco.com/en/what-we-do/suppliers/contracting-opportunities/drilling-and-workover','Drilling & Workover contracting opportunities','Eleven published opportunity groups; explicitly non-exhaustive, no rates or AFE codes.')
h=(orig/'aramco-drilling-workover.html').read_text(encoding='utf8'); block=re.search(r'<ol>\s*<li>Rigs.*?</ol>',h,re.S).group()
for i,n in enumerate(re.findall(r'<li>(.*?)</li>',block,re.S),1):add(s,html.unescape(re.sub('<[^>]+>','',n)),f'Drilling & Workover ordered list item {i}','Drilling & Workover')
s=source('bpcl-refinery','Job_category_Registration_Refinery.doc','https://www.bharatpetroleum.in/pdf/vendor/Job_category_Registration_Refinery.doc','Category for Registration - Refinery','Complete 112 service-category rows, no rates or AFE codes. Includes corporate support services.')
for r in json.loads((orig/'Job_category_Registration_Refinery.doc.rows.json').read_text(encoding='utf-8-sig'))[1:]:
 add(s,r['cells'][0].strip(),f"page {r['page']}; table {r['table']}; row {r['row']}",'Refinery')
s=source('bpcl-other-than-refinery','JobCategory_other_than_Refinery.doc','https://www.bharatpetroleum.in/pdf/vendor/JobCategory_other_than_Refinery.doc','Broad Head - Categories of Works for Registration (Other Than Refinery)','Detailed activities under category headings. Ambiguous product-only/context-dependent labels retained for review, not invented into services.')
cat=''; ambiguous={'PVC water tank','High Mast Towers','Programmable Logic Controller','Conveyor System','Geysers','Aviation Equipment','LPG Bottling Plant Equipment','Weigh Bridge','Pollution Control Equipment','C&F','SCADA and Telecommunication system','Security / CISF','Borewell'}
for r in json.loads((orig/'JobCategory_other_than_Refinery.doc.rows.json').read_text(encoding='utf-8-sig')):
 c=r['cells']
 if len(c)==1:
  if c[0].strip():cat=c[0].strip()
  continue
 sub=c[0].strip().replace('\x0c','')
 for i,n in enumerate(c[-1].split('\r'),1):
  n=n.strip()
  if not n:continue
  review=''
  if n in ambiguous:review='Ambiguous equipment/category label; exclude from service master pending context review.'
  elif n.startswith('AMC') or 'for above works' in n:review='Context-dependent activity: retain category scope in generic label; do not merge across equipment categories.'
  add(s,n,f"page {r['page']}; table {r['table']}; row {r['row']}; description item {i}",cat+' > '+sub,review)
with (base/'extracted-services.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
(base/'sources.json').write_text(json.dumps(sources,indent=2),encoding='utf8')
print('Rows',len(rows));print({s['source_id']:sum(r['source_id']==s['source_id'] for r in rows) for s in sources});print('Ambiguous',sum('Ambiguous' in r['review_note'] for r in rows))
