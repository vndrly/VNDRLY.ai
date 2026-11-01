from pathlib import Path
import csv,json,hashlib,datetime,re,collections
B=Path('research/service-catalog/2026-10-30/industry')
corrections={
'3.11.1.0':'Network Installation / Support Services',
'3.12.9.0':'Geological Evaluation Services (Organic Geochemistry, Petrology, Diagenesis, Biostratigraphy, Fluid Characterisation, PVT, Core Analysis, Flooding)',
}
cats={'3.1':'Engineering services','3.2':'Consultancy services','3.3':'Research and development services','3.4':'Exploration and production drilling services','3.5':'Repair / maintenance / refurbishment services','3.6':'Installation services / marine contracting','3.7':'Inspection / control and testing services','3.8':'Transportation / supply / disposal services','3.9':'Surveying / positioning services','3.10':'Engineering services','3.11':'Information systems / information technology / communication services','3.12':'Petroleum technology services','3.13':'Certification and integrity services','3.14':'Financial and insurance services','3.15':'Decommissioning and abandonment services','3.16':'Community services','3.20':'Service station maintenance services','3.50':'Services required for production of aluminium and aluminium products','3.90':'Surveying / positioning services','3.91':'Carbon capture and storage services','3.99':'Supporting services'}
for filename in ['extracted-services.csv','raw-service-categories.csv']:
 with (B/filename).open(encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f)); fields=list(rows[0])
 for r in rows:
  if r['source_id'].startswith('achilles'):
   if r['source_code'] in corrections:r['original_name']=corrections[r['source_code']]
   r['original_name']=r['original_name'].replace('\ufffd','–')
   r['category']=cats.get('.'.join(r['source_code'].split('.')[:2]),r['category'])
  r['category']=r['category'].replace(' [Continued from above]','')
 with (B/filename).open('w',encoding='utf-8-sig',newline='') as f:w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
rows=list(csv.DictReader((B/'extracted-services.csv').open(encoding='utf-8-sig')))
# Names remain source-derived; only explicit synonym/orthography equivalences are harmonized.
canonical={
'3.4.34.0':'Well Fracturing Services','71131000':'Well Fracturing Services',
'3.4.32.0':'Well Perforating Services','71122000':'Well Perforating Services',
'3.7.1.0':'Non-Destructive Testing (NDT) Services','73121614':'Non-Destructive Testing (NDT) Services',
'3.5.23.0':'Machining Services','73181000':'Machining Services',
'3.50.04':'Powder Coating Services','73181119':'Powder Coating Services',
'3.8.19.0':'Rail Cargo Transport','78101600':'Rail Cargo Transport',
'3.8.20.0':'Intermodal Cargo Transport','78101900':'Intermodal Cargo Transport',
'3.2.24.0':'Marine Consultancy Services','81103008':'Marine Consultancy Services',
'3.14.21.0':'Accounting Audit Services','84111600':'Accounting Audit Services',
'3.5.34.0':'Drilling Equipment Maintenance and Repair',
'3.4.13.0':'Well Workover Services',
'3.1.6.0':'Pipeline Engineering Services',
'3.1.12.0':'Telecommunication Engineering Services',
'3.1.4.0':'Equipment / Mechanical Engineering Services',
'3.1.5.0':'Electrical / Control Instrumentation Engineering Services',
'3.1.7.0':'Subsea / Diving / ROV Technology Engineering Services',
'3.5.9.0':'Diving / ROV / Submersible Maintenance Operations',
'3.6.3.0':'Diving / ROV / Submersible Installation Operations',
'3.7.7.0':'Diving / ROV Inspection Operations',
'3.15.1.0':'Decommissioning Project Management Services',
'3.15.5.0':'Decommissioning Cutting Services',
'3.15.7.0':'Decommissioning Waste Management Services',
'3.15.8.0':'Decommissioning Integrity / Legislation Services',
'78102100':'Pipeline Transportation Services',
'78141600':'Transport Inspection Services',
'3.99.18.0':'Temporary Technical Personnel Services',
'3.99.19.0':'Temporary Administrative Personnel Services',
'3.2.5.0':'Personnel / Training System Consultancy',
}
canonical.update({'3.1.2.0': 'Steel / Construction / Architectural Engineering Services', '3.1.3.0': 'Process / Utilities / Piping / HVAC Engineering Services', '3.1.11.0': 'Weight Control Engineering Services', '3.1.13.0': 'Material Technology / Anti-Corrosion / Surface Protection Engineering Services', '3.1.14.0': 'Marine Technology / Hydrodynamic / Aerodynamic Engineering Services', '3.1.15.0': 'Fire and Gas Protection System Engineering Services', '3.1.26.0': 'Deepwater Subsea Systems Engineering Services', '3.1.32.0': 'Cathodic Protection Engineering Services', '3.1.33.0': 'Nitrogen Unit Engineering Services', '3.1.34.0': 'Well Construction Engineering Services', '3.2.15.0': 'Warranty Surveyor Consultancy Services', '3.5.1.0': 'Steel / Piping / Mechanical Maintenance Services', '3.5.2.0': 'Electrical / Instrument Maintenance Services', '3.5.3.0': 'Ventilation / Heating / Sanitary Maintenance Services', '3.5.5.0': 'Insulation Maintenance Services', '3.5.11.0': 'Generator Maintenance Services', '3.5.18.0': 'Safety / Protection / Security / Firefighting System Maintenance Services', '3.6.10.0': 'Subsea Pipeline Protection Installation Services', '3.6.13.0': 'Mooring System Installation Services', '3.4.46.0': 'Pipeline Transportation Services', '3.13.30.0': 'Asset Integrity Management Services'})
ambiguous=['3.4.1.0','3.6.4.0','3.6.6.0','3.6.9.0','3.8.1.0','3.8.2.0','3.8.4.0','3.8.17.0','3.8.18.0','3.8.22.0','3.8.27.0','3.8.28.0','3.8.29.0','3.8.30.0','3.11.12.0','3.99.6.0','3.99.28.0','3.99.35.0','71122900','76122400','81111700','81111900','84121500','84131700','84131800','84141700','86141600','86141700','90111800','95121814']
umbrella=['3.15.2.0','3.15.3.0','3.15.4.0','3.15.6.0','71170000','76000000','80120000','84000000','86000000']
normal={}
for r in rows:
 code=r['source_code']; name=r['original_name']; disposition='include'; reason='Source service label retained; whitespace normalized only.'
 generic=canonical.get(code,name.rstrip('.'))
 if code in canonical:reason='Source-supported synonym, spelling correction, or parent-category qualifier; original label retained in source records.'
 if code in ambiguous:disposition='exclude';reason='Equipment, institution, fee, or insufficiently specified service label; preserved in source extract but not asserted as a generic service.'
 if code in umbrella:disposition='exclude';reason='Umbrella/category heading rather than a sufficiently specific service entry.'
 normal['|'.join([r['source_id'],r['locator'],code])]={'generic_name':generic,'disposition':disposition,'reason':reason}
(B/'normalization.json').write_text(json.dumps(normal,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
retrieved=datetime.datetime.now(datetime.timezone.utc).isoformat()
sources=[]
for sid,filename,url,title in [
('achilles-global-energy-2022','achilles-global-energy-2022.pdf','https://www.achilles.com/app/uploads/2023/06/Global-Energy-Product-Codes-Guide.pdf','Achilles Global Energy Product and Service Code Guide, version 1.0, 2022'),
('sequal-v6','sequal-v6-2022-11.pdf','https://www.sequal.co.uk/wp-content/uploads/2025/03/SEQual-Product-and-Service-Codes-V6-2022-11.pdf','SEQual Product and Service Codes, version 6, November 2022')]:
 f=B/'originals'/filename
 sources.append({'source_id':sid,'title':title,'source_url':url,'original_file':str(f).replace('\\','/'),'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'bytes':f.stat().st_size,'retrieved_at_utc':retrieved,'source_type':'classification','extracted_service_rows':sum(r['source_id']==sid for r in rows),'access':'Public direct PDF download','rights':'Source document copyright retained. Public availability is not a redistribution license; source preserved locally for research. Extract contains factual service labels/codes, not descriptive narrative.','limitations':'Supplier qualification classification, not operator AFE/rate-card/billable service master. No rates, units, or operator adoption inferred.'})
sources[1]['discovery']='Official https://www.sequal.co.uk/buyers/resources/ currently links this V6 PDF. Older V4 and alternate V7 URLs returned 404; no replacement invented.'
(B/'sources.json').write_text(json.dumps(sources,indent=2)+'\n',encoding='utf8')
print('Extract',len(rows),'include',sum(v['disposition']=='include' for v in normal.values()),'exclude',sum(v['disposition']=='exclude' for v in normal.values()))
