from pathlib import Path
import json
B=Path('research/service-catalog/2026-10-30/industry')
patch={
'3.1.2.0':'Steel / Construction / Architectural Engineering Services',
'3.1.3.0':'Process / Utilities / Piping / HVAC Engineering Services',
'3.1.11.0':'Weight Control Engineering Services',
'3.1.13.0':'Material Technology / Anti-Corrosion / Surface Protection Engineering Services',
'3.1.14.0':'Marine Technology / Hydrodynamic / Aerodynamic Engineering Services',
'3.1.15.0':'Fire and Gas Protection System Engineering Services',
'3.1.26.0':'Deepwater Subsea Systems Engineering Services',
'3.1.32.0':'Cathodic Protection Engineering Services',
'3.1.33.0':'Nitrogen Unit Engineering Services',
'3.1.34.0':'Well Construction Engineering Services',
'3.2.15.0':'Warranty Surveyor Consultancy Services',
'3.5.1.0':'Steel / Piping / Mechanical Maintenance Services',
'3.5.2.0':'Electrical / Instrument Maintenance Services',
'3.5.3.0':'Ventilation / Heating / Sanitary Maintenance Services',
'3.5.5.0':'Insulation Maintenance Services',
'3.5.11.0':'Generator Maintenance Services',
'3.5.18.0':'Safety / Protection / Security / Firefighting System Maintenance Services',
'3.6.10.0':'Subsea Pipeline Protection Installation Services',
'3.6.13.0':'Mooring System Installation Services',
'3.4.46.0':'Pipeline Transportation Services',
'3.13.30.0':'Asset Integrity Management Services'
}
p=B/'normalization.json'; n=json.loads(p.read_text(encoding='utf8')); changes=[]
for key,v in n.items():
 code=key.split('|')[-1]
 if code in patch:
  prior=v['generic_name'];v['generic_name']=patch[code]
  v['reason']=('Equivalent pipeline transport / asset-integrity concept; original label retained.' if code in ['3.4.46.0','3.13.30.0'] else 'Source parent classification supplies explicit engineering, consultancy, maintenance, or installation scope; retained to prevent false equivalence with execution or other lifecycle services.')
  changes.append({'key':key,'prior_generic_name':prior,**v})
p.write_text(json.dumps(n,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
(B/'scope-review-changes.json').write_text(json.dumps(changes,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
# Keep repeatable finalization consistent with this reviewed patch.
f=B/'finalize.py';t=f.read_text(encoding='utf8');marker='ambiguous=['
t=t.replace(marker,'canonical.update('+repr(patch)+')\n'+marker,1);f.write_text(t,encoding='utf8')
print('Updated',len(changes),'generic names; dispositions unchanged.')
print('Provision and Operation retained separately:',[v['generic_name'] for k,v in n.items() if k.endswith('|71123001') or k.endswith('|71123002')])
