"""Validate resource coverage, authored content and local file references."""
import collections, hashlib, html, json, pathlib, re
from urllib.parse import unquote, urlsplit
from build_library import ROOT, items, authored

errors=[]
counts=collections.Counter()
for x in items:
    i=x['id'];a=authored[i]
    for resource in ['policy','form','training','evidence-examples']:
        for suffix in ['md','html']:
            p=ROOT/i/(resource+'.'+suffix)
            if not p.is_file():errors.append('Missing '+str(p));continue
            counts[suffix]+=1
        md=(ROOT/i/(resource+'.md')).read_text(encoding='utf-8')
        if len(md.split())<250:errors.append(i+' unusually short '+resource)
        if re.search(r'\b(TODO|TBD|FIXME)\b',md):errors.append(i+' unfinished authoring marker')
        if resource in ['policy','training']:
            for c in a['controls']:
                if c not in md:errors.append(i+' missing tailored control in '+resource)
        if resource in ['policy','training','evidence-examples']:
            for key in ['scenario','response']:
                if a[key] not in md:errors.append(i+' missing case content '+resource)
        if resource=='training':
            for q in ['Q1.','Q2.','Q3.','Q4.','Q5.','A1.','A2.','A3.','A4.','A5.','Practical demonstration','remediation']:
                if q.lower() not in md.lower():errors.append(i+' missing training element '+q)
        if resource=='evidence-examples':
            for stage in ['## 0%','## 25%','## 50%','## 75%','## 100%','SYNTHETIC TRAINING EXAMPLES ONLY']:
                if stage not in md:errors.append(i+' missing evidence stage '+stage)
    form=(ROOT/i/'form.html').read_text(encoding='utf-8')
    for element in ['exportRecord()','importRecord(this)','Not verified','<form id="record">','type="file"']:
        if element not in form:errors.append(i+' missing form function '+element)
    if not (ROOT/i/'form.csv').is_file():errors.append(i+' missing CSV form')

link_count=0
for path in [*ROOT.glob('*.md'),*ROOT.glob('*.html'),*ROOT.glob('*/*.md'),*ROOT.glob('*/*.html')]:
    if path.parent.name in ['authoring','verification']:continue
    text=path.read_text(encoding='utf-8')
    targets=re.findall(r'\]\(([^)]+)\)',text) if path.suffix=='.md' else re.findall(r'href="([^"]+)"',text)
    for target in targets:
        target=html.unescape(target)
        if urlsplit(target).scheme or target.startswith('#'):continue
        target=unquote(target.split('#')[0].split('?')[0])
        link_count+=1
        resolved=(path.parent/target).resolve()
        if resolved==ROOT/'validation.json':continue  # Written by this validation run.
        if not resolved.is_file():errors.append(str(path.relative_to(ROOT))+': broken local link '+target)

register=json.loads((ROOT/'resource-register.json').read_text(encoding='utf-8'))
if len(register['resources'])!=236:errors.append('Resource register count mismatch')
if len(authored)!=59 or len(items)!=59:errors.append('Family coverage mismatch')
controls=[c for a in authored.values() for c in a['controls']]
if len(set(controls))!=295:errors.append('Missing or duplicate family-specific control')
cases=[a['scenario'] for a in authored.values()]
if len(set(cases))!=59:errors.append('Duplicate or missing family-specific case')
manifest=[]
for path in sorted(ROOT.rglob('*')):
    if path.is_file() and path.suffix in ['.md','.html','.csv','.json','.py'] and path.name not in ['validation.json','file-manifest.json'] and '__pycache__' not in str(path):
        manifest.append({'path':str(path.relative_to(ROOT)).replace('\\','/'),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
(ROOT/'file-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
result={'status':'passed' if not errors else 'failed','families':59,'primary_resources':236,'editable_markdown_resources':counts['md'],'html_resources':counts['html'],'csv_forms':59,'unique_family_specific_controls':len(set(controls)),'unique_teaching_cases':len(set(cases)),'knowledge_questions':295,'answer_key_entries':295,'worked_credit_stages':295,'local_links_checked':link_count,'errors':errors,'scope':'Authoring completeness, content structure and local links. This is not legal, engineering, medical or independent operational approval. Browser checks are recorded separately when performed.'}
browser_path=ROOT/'verification/browser-checks.json'
if browser_path.is_file():
    browser=json.loads(browser_path.read_text(encoding='utf-8'))
    result['browser_forms']={'status':browser['status'],'representative_families_tested':len(browser['results']),'report':'verification/browser-checks.json'}
(ROOT/'validation.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
print(json.dumps(result,indent=2))
raise SystemExit(1 if errors else 0)
