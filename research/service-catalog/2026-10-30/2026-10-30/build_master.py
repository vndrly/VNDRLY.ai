"""Rebuild research outputs from preserved extracts and explicit reviewed mappings."""
from pathlib import Path
import csv,json,re,hashlib,unicodedata,collections,difflib
ROOT=Path(__file__).parent
def readcsv(p):
 with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def writecsv(name,rows,fields=None):
 with (ROOT/name).open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fields or list(rows[0]),extrasaction='ignore');w.writeheader();w.writerows(rows)
def key(s):
 s=unicodedata.normalize('NFKC',s).lower().replace('&',' and ')
 s=re.sub(r'\bservices?\b','',s)
 s=re.sub(r'[^a-z0-9]+',' ',s)
 return ' '.join(s.split())
def clean(s):return ' '.join(s.split()).strip(' .')
def load(p):return json.loads(p.read_text(encoding='utf-8-sig')) if p.exists() else {}
overrides=load(ROOT/'review-overrides.json')
aliases=overrides.get('aliases',{})
holds=overrides.get('holds',{})
reviews={}
for p in [ROOT/'partners/vendor-review.json',ROOT/'operator/normalization.json',ROOT/'industry/normalization.json']:
 d=load(p)
 if isinstance(d,dict): reviews.update(d.get('mappings',d))
rows=[];held=[]
for group in ['operator','industry','vendors','partners']:
 p=ROOT/group/'extracted-services.csv'
 if not p.exists():continue
 for r in readcsv(p):
  if not r.get('original_name'): continue
  r['original_file']=r['original_file'].replace('research/service-catalog/2026-10-30/','')
  rk=r['source_id']+'|'+r['locator']; codekey=rk+'|'+r.get('source_code','')
  review=reviews.get(codekey,reviews.get(rk,{}))
  if not isinstance(review,dict): review={}
  r['source_record_id']='SRC-'+hashlib.sha256((codekey+'|'+r['original_name']).encode()).hexdigest()[:12].upper()
  r['generic_name']=clean(review.get('generic_name') or r.get('generic_name') or r['original_name'])
  r['source_variant']=review.get('source_variant',r['original_name'])
  r['mapping_reason']=review.get('reason','Source wording retained; whitespace and case normalized for matching.')
  if r['generic_name'].isupper(): r['generic_name']=r['generic_name'].capitalize()
  before_alias=r['generic_name']
  r['generic_name']=aliases.get(before_alias,before_alias)
  if r['generic_name']!=before_alias:r['mapping_reason']+=' Reviewed cross-source synonym: '+before_alias+' -> '+r['generic_name']+'.'
  reason=holds.get(codekey,holds.get(rk,''))
  if review.get('include') is False or review.get('disposition') in ['hold','exclude']:
   reason=review.get('reason','Ambiguous source label')
  if 'exclude pending' in r.get('review_note','').lower():reason=r['review_note']
  if reason:
   r['hold_reason']=reason;held.append(r);continue
  rows.append(r)
groups=collections.defaultdict(list)
for r in rows:groups[key(r['generic_name'])].append(r)
master=[];crosswalk=[]
for k,rs in sorted(groups.items()):
 mid='VMS-'+hashlib.sha256(k.encode()).hexdigest()[:10].upper()
 name=rs[0]['generic_name']
 master.append(dict(master_service_id=mid,generic_service_name=name,
  evidence_types='; '.join(sorted(set(r['source_type'] for r in rs))),
  source_count=len(set(r['source_id'] for r in rs)),source_record_count=len(rs),
  source_categories='; '.join(sorted(set(r['category'] for r in rs))),
  source_ids='; '.join(sorted(set(r['source_id'] for r in rs))),
  source_units='; '.join(sorted(set(r.get('source_unit','') for r in rs)-{''})),
  afe_code='',notes='Variants and original scope retained in crosswalk; source codes are not AFE codes.'))
 for r in rs:crosswalk.append(dict(master_service_id=mid,generic_service_name=name,**{k:v for k,v in r.items() if k!='generic_name'}))
fields=['master_service_id','generic_service_name','source_record_id','source_id','source_type','source_code','original_name','category','source_variant','source_unit','source_url','original_file','locator','mapping_reason']
writecsv('generic-master.csv',master)
writecsv('source-crosswalk.csv',crosswalk,fields)
writecsv('held-for-review.csv',held,['source_record_id','source_id','source_code','original_name','category','source_url','original_file','locator','hold_reason'])
merges=[r for r in crosswalk if len(groups[key(r['generic_service_name'])])>1]
writecsv('duplicate-merges.csv',merges,fields)
sources=[]
for group in ['operator','industry','vendors','partners','context']:
 d=load(ROOT/group/'sources.json')
 if isinstance(d,dict): d=d.get('sources',[])
 for s in d:
  if 'original_file' in s:s['original_file']=s['original_file'].replace('research/service-catalog/2026-10-30/','')
  sources.append(s)
(ROOT/'source-register.json').write_text(json.dumps(sources,indent=2,ensure_ascii=False),encoding='utf-8')
errors=[]
for s in sources:
 if s.get('original_file') and s.get('sha256'):
  p=ROOT/s['original_file']
  if not p.exists(): errors.append('Missing '+str(p));continue
  if hashlib.sha256(p.read_bytes()).hexdigest()!=s['sha256'].lower():errors.append('Hash mismatch '+s['source_id'])
for r in crosswalk:
 if not (ROOT/r['original_file']).exists():errors.append('Missing original for '+r['source_record_id'])
 if not r['source_url'] or not r['locator']:errors.append('Missing provenance '+r['source_record_id'])
 if r['source_id'] not in {s.get('source_id') for s in sources}:errors.append('Unregistered '+r['source_id'])
assert len({m['master_service_id'] for m in master})==len(master)
assert len({key(m['generic_service_name']) for m in master})==len(master)
assert len({r['source_record_id'] for r in crosswalk})==len(crosswalk)
summary=dict(master_services=len(master),included_source_rows=len(crosswalk),held_rows=len(held),
 duplicate_source_rows_collapsed=len(crosswalk)-len(master),contributing_sources=len(set(r['source_id'] for r in crosswalk)),
 sources_by_type=dict(collections.Counter(s.get('source_type','unknown') for s in sources)),
 included_rows_by_source=dict(collections.Counter(r['source_id'] for r in crosswalk)),validation_errors=sorted(set(errors)))
(ROOT/'validation.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
(ROOT/'workbook-data.json').write_text(json.dumps(dict(master=master,crosswalk=crosswalk,held=held,sources=sources,summary=summary),ensure_ascii=False),encoding='utf-8')
# Candidate pairs are review aids, never automatic semantic merges.
pairs=[]
for i,a in enumerate(master):
 ka=key(a['generic_service_name']);ta=set(ka.split())
 for b in master[i+1:]:
  kb=key(b['generic_service_name']);tb=set(kb.split())
  j=len(ta&tb)/len(ta|tb) if ta|tb else 0
  sim=difflib.SequenceMatcher(None,ka,kb).ratio()
  if j>=.65 or sim>=.84:pairs.append(dict(left=a['generic_service_name'],right=b['generic_service_name'],token_overlap=round(j,3),text_similarity=round(sim,3)))
writecsv('duplicate-candidates.csv',pairs,['left','right','token_overlap','text_similarity'])
print(json.dumps(summary,indent=2));print('Candidate pairs',len(pairs))
if errors:raise SystemExit(1)
