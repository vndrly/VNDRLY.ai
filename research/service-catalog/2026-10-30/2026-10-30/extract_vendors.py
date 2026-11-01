from pathlib import Path
import csv,json,re
ROOT=Path(__file__).parent/'vendors'
sources={x['source_id']:x for x in json.loads((ROOT/'sources.json').read_text())}
rows=[]; exclusions=[]
def add(sid,line,name,category,generic='',unit=''):
 s=sources[sid]
 rows.append(dict(source_id=sid,source_url=s['source_url'],original_file=s['original_file'],locator=f'{sid.lower()}.txt line {line}; section {category}',source_code='',original_name=name,category=category,source_type='vendor_rate_sheet',generic_name=generic or name,source_unit=unit))
for sid in sources:
 lines=(ROOT/f'{sid.lower()}.txt').read_text(encoding='utf-8').splitlines()
 cat=''; active=False
 for n,line in enumerate(lines,1):
  if sid=='WT':
   if line in ['WORKOVER RIG/COMPLETION RIG RATES','ROUSTABOUT CREW LABOR RATES','CONSTRUCTION EQUIPMENT RATES','OIL SPILL EQUIPMENT RATES']: cat=line
   if '$' not in line: continue
   name=re.split(r'\s*=|\s+–\s+(?=\$)',line)[0].strip()
   if any(w in name for w in ['Pipe dope','Overnight','Absorbent','Cell-U-Sorb','Oil Gator','Salvage Bags','Dump Truck Liners']):
    exclusions.append(dict(source_id=sid,locator=f'wt.txt line {n}',original_name=name,reason='Consumable/material or reimbursable crew expense, not a service.')); continue
   generic={'Rig Time':'Workover/completion rig operating time','Crew Foreman':'Roustabout crew foreman','Crew Labor':'Roustabout crew labor','Truck & tools':'Roustabout truck and tools','Travel Time':'Roustabout travel time','Welder Time':'Welding labor','Rig Field Supervisor (If requested)':'Workover/completion rig supervision','Field Superintendent for Supervision (If requested)':'Field superintendent supervision'}.get(name,name)
   unit='hour' if '/hr' in line else ('day' if '/day' in line else '')
   if '/hr' in line and '/day' in line: unit='hour or day'
   add(sid,n,name,cat,generic,unit)
  elif sid=='ADT':
   if n<40 and line in ['Water Hauling','Mud Hauling','Vacuum Trucking','Dirt & Rock Hauling','Winch Truck Services'] and lines[n-2]!=line:
    add(sid,n,line,'Oilfield trucking services',{'Vacuum Trucking':'Vacuum truck service','Winch Truck Services':'Winch truck service'}.get(line,line))
   if line in ['Heavy Equipment','Trucking Services','Oilfield Services','Roustabout Services']: cat=line
   if line=='Heavy Equipment': active=True
   if line=='GET MORE INFORMATION': active=False
   if not active or not ('$' in line or '– Get Pricing' in line): continue
   name=re.split(r'\s*[–-]\s*(?:\$|Get Pricing)',line)[0].strip()
   generic={'2 Man Crew With Truck':'Roustabout crew with truck, 2 persons','3 Man Crew With Truck':'Roustabout crew with truck, 3 persons','4 Man Crew With Truck':'Roustabout crew with truck, 4 persons','Experienced Welder':'Welding labor','84″ Drum Roller & Operator':'Drum roller with operator, 84 inch','84″ Pad Foot Roller & Op.':'Padfoot roller with operator, 84 inch'}.get(name,name)
   add(sid,n,name,cat,generic,'hour' if '/hr' in line else ('day' if '/day' in line else ('barrel' if '/BBL' in line else '')))
  elif sid=='MONGOOSE':
   if ': $' not in line: continue
   name=line.split(': $')[0]; add(sid,n,name,'Trucking and field services',name,'hour')
  elif sid=='RBC':
   if line.startswith('Disposal Services'): cat='Disposal services'
   if line=='Rinse Out Services': cat='Rinse out services'
   wanted=['Clean Flow-back/Fresh Water','Dirty Water/Flow-back','Gel/Water Mixtures ***','Water Based Drilling Fluids','Tank Bottoms/Basic Sediments','Oil/Synthetic Based Drilling Fluids','Fluids Hauled in Vacuum Trucks Containing Heavier Material ****','Other Fluid Waste Transported in Lidded/Sealed Containers','Vacuum Truck Tank','ISO Tank','Lidded/Sealed or Trailer Dump Truck\u200b','500 Barrel Frac-Tank']
   if line not in wanted: continue
   name=line.rstrip('*\u200b ').strip()
   add(sid,n,line,cat,f'{cat}: {name}','barrel' if cat=='Disposal services' else 'hour')
with (ROOT/'extracted-services.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
with (ROOT/'exclusions.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(exclusions[0]));w.writeheader();w.writerows(exclusions)
print('Extracted',len(rows),'excluded',len(exclusions))
