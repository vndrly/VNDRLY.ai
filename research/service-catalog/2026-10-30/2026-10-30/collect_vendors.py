from pathlib import Path
from urllib.request import Request, urlopen
from html.parser import HTMLParser
import hashlib, json, datetime

ROOT = Path(__file__).parent / 'vendors'
ROOT.mkdir(parents=True, exist_ok=True)
SOURCES = [
 ('WT', 'WT Drilling', 'Well services rate schedule', 'https://wtdrilling.com/rates/'),
 ('RBC', 'RBC Energy Services', 'Service prices', 'https://www.rbcenergyservices.com/price-list'),
 ('ADT', 'Anadarko Dozer & Trucking', 'Oilfield trucking services and equipment pricing', 'https://anadarkodozer.com/oilfield-trucking-services/'),
 ('MONGOOSE', 'Mongoose Trucking', 'Other services pricing summary', 'https://www.mongoose-trucking.com/services/other-services/'),
]
class Text(HTMLParser):
 def __init__(self):
  super().__init__(); self.parts=[]; self.skip=0
 def handle_starttag(self,t,a):
  if t in ('script','style'): self.skip+=1
  if t in ('p','div','li','h1','h2','h3','h4','h5','br'): self.parts.append('\n')
 def handle_endtag(self,t):
  if t in ('script','style'): self.skip=max(0,self.skip-1)
  if t in ('p','div','li','h1','h2','h3','h4','h5'): self.parts.append('\n')
 def handle_data(self,d):
  if not self.skip: self.parts.append(d)
meta=[]
for sid,publisher,title,url in SOURCES:
 req=Request(url,headers={'User-Agent':'Mozilla/5.0'})
 with urlopen(req,timeout=45) as response:
  data=response.read(); final=response.url
 original=ROOT/f'{sid.lower()}.html'; original.write_bytes(data)
 parser=Text(); parser.feed(data.decode('utf-8',errors='replace'))
 lines=[' '.join(x.split()) for x in ''.join(parser.parts).splitlines() if x.strip()]
 (ROOT/f'{sid.lower()}.txt').write_text('\n'.join(lines),encoding='utf-8')
 meta.append(dict(source_id=sid,publisher=publisher,title=title,source_url=url,final_url=final,
  original_file=f'vendors/{original.name}',sha256=hashlib.sha256(data).hexdigest(),
  retrieved_at_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),
  source_type='vendor_rate_sheet',rights_note='Public factual service labels extracted for research; original document remains publisher copyright. No redistribution license asserted.'))
 print(sid,len(data),len(lines))
(ROOT/'sources.json').write_text(json.dumps(meta,indent=2),encoding='utf-8')
