import pathlib,csv,json,re,collections
p=pathlib.Path('research/service-catalog/2026-10-30/operator'); rows=list(csv.DictReader((p/'extracted-services.csv').open(encoding='utf-8-sig')))
def clean(n):
 n=re.sub(r'\s+',' ',n).strip().replace(' & ',' and ')
 if n==n.upper():n=n.lower().capitalize()
 n=re.sub(r'\bjobs\b','services',n,flags=re.I)
 n=re.sub(r'\bworks\b','services',n,flags=re.I)
 for a,b in [('MAINTENACE','maintenance'),('maintenace','maintenance'),('woks','services'),('Hydro carbon','Hydrocarbon'),('hydro carbon','hydrocarbon'),('Airconditioning','Air conditioning'),('House keeping','Housekeeping')]:n=n.replace(a,b)
 return n.rstrip('.')
fix={0:'Rig services — onshore and offshore oil and gas drilling, workover and water well drilling',5:'Downhole equipment and tool rental',34:'General cleaning and housekeeping services',35:'Tank cleaning and sludge removal',36:'Desilting services',38:'Instrumentation services',59:'Horticulture services',62:'Pest control services',68:'Tanker operation at jetty',70:'Jeep and minibus rental — air-conditioned and non-air-conditioned',71:'Economy car rental — air-conditioned and non-air-conditioned',72:'Premium vehicle rental — cars, utility vehicles and minibuses',73:'Air compressor rental',74:'Crane rental',77:'Inspection services',84:'Waterproofing services',86:'Cathodic protection services',94:'Cable television services',96:'Lift services',104:'Advertising services',112:'Photography services',114:'Insurance services',132:'Civil works maintenance and repair, site clearing and termite treatment',156:'Low-tension electrical works maintenance and repair',163:'Equipment rental',164:'Forklift rental',169:'Instrumentation maintenance and repair',171:'Terminal and tank farm automation maintenance and repair',172:'Truck and tank wagon loading automation',173:'Truck and tank wagon loading automation maintenance and repair',177:'Computer and IT equipment maintenance and repair',179:'Laboratory instrument maintenance and repair',191:'Structural steel fabrication services',213:'Equipment maintenance and repair',223:'Fire and safety system maintenance and repair',228:'Non-IBR piping maintenance and repair',231:'IBR piping maintenance and repair',240:'Interior decoration consultancy',257:'Ultrasonic inspection services',269:'Aviation fuel management system services',282:'Communication system maintenance and repair',283:'Software maintenance',284:'Event management services — exhibitions, conferences, seminars, product launches and meetings'}
merges={142:34,144:34,147:35,150:36,168:38,288:59,143:62,122:68,253:77,126:84,274:86,95:94,204:96,270:104,249:112,278:114,200:191}
hold={19:'Unspecified miscellaneous civil scope.',41:'Mixed miscellaneous mechanical/piping catch-all; retain original bundle pending scope review.',65:'Unspecified miscellaneous carpentry scope.',66:'Miscellaneous office assistance catch-all.',75:'Barrier jobs lacks enough scope to define a service.',155:'Equipment/product-only label; service action not stated.',176:'Other IT equipment catch-all.'}
for i,r in enumerate(rows):
 if 'Ambiguous' in r['review_note']:hold[i]='Equipment-only or ambiguous category label; service action not stated.'
out={}
for i,r in enumerate(rows):
 j=merges.get(i,i); name=fix.get(j,clean(rows[j]['original_name']))
 reason='Exact source service label normalized for typography; scope and bundles preserved.'
 if i in fix:reason='Source-grounded name normalization; category context supplies scope where needed; no added service.'
 if i in merges:reason=f"Synonym/equivalent service merged with source row {j}; substantive scope retained."
 if i in hold:reason=hold[i]
 out[r['source_id']+'|'+r['locator']]=dict(generic_name=name,disposition='hold' if i in hold else 'include',reason=reason,source_row_index=i)
(p/'normalization.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
print('include',sum(v['disposition']=='include' for v in out.values()),'hold',len(hold),'unique generic',len({v['generic_name'].casefold() for v in out.values() if v['disposition']=='include'}))
