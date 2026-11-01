from pathlib import Path
from urllib.request import Request,urlopen
import json,hashlib,datetime
root=Path(__file__).parent/'context';root.mkdir(exist_ok=True)
sources=[
 ('EXXON-GUIDE','ExxonMobil','Service confirmation supplier guide','https://corporate.exxonmobil.com/-/media/global/files/procurement/service-confirmation-training-package-supplier-guide.pdf','exxon-service-confirmation-guide.pdf','Explains agreement catalog download; not the actual service master.'),
 ('SHELL-SOURCING','Shell','Sourcing with Shell','https://www.shell.com/business-customers/powering-progress-in-supply-chain/sourcing-with-shell.html','shell-sourcing.html','Supplier sourcing portal information; no public complete service master obtained.'),
 ('BP-SPM','BP','Supplier Performance Management','https://nasupplierhsse.bpglobal.com/Home.aspx','bp-supplier-performance.html','Supplier scope and requirements; not a service catalog.'),
 ('AFE-INTEGRA','Avatar Systems','JIB AFE Categories','https://integrahelp.avatarsystems.net/html/AFEJIBCategories.htm','integra-afe-categories.html','AFE accounting categories are not individual billable services. No AFE mappings inferred.'),
]
out=[]
for sid,pub,title,url,filename,note in sources:
 try:
  with urlopen(Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=45) as r: data=r.read()
  (root/filename).write_bytes(data)
  out.append(dict(source_id=sid,publisher=pub,title=title,source_url=url,original_file='context/'+filename,sha256=hashlib.sha256(data).hexdigest(),retrieved_at_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),source_type='context_only',notes=note))
  print(sid,'preserved')
 except Exception as e:
  out.append(dict(source_id=sid,publisher=pub,title=title,source_url=url,source_type='context_only',notes=note,download_error=str(e)))
  print(sid,type(e).__name__)
(root/'sources.json').write_text(json.dumps(out,indent=2),encoding='utf-8')
