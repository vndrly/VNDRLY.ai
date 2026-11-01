from pathlib import Path
import json,csv,hashlib,zipfile,xml.etree.ElementTree as ET,collections
r=Path(__file__).parent
out=r.parents[2]/'outputs/service-catalog-2026-10-30'
d=json.loads((r/'workbook-data.json').read_text(encoding='utf-8'));s=d['summary']
report=f'''# VNDRLY (p)research: generic service catalog

Research date: October 30, 2026, America/Chicago.

## Result

**{s['master_services']:,} generic service concepts**, traced through **{s['included_source_rows']:,} included source records** from **{s['contributing_sources']} contributing documents/pages**. Consolidated **{s['duplicate_source_rows_collapsed']} duplicate or variant records**. **{s['held_rows']} additional extracted records** are held outside the master because their scope is ambiguous, unspecified, a catch-all, or not clearly a service.

This replaces assumptions with source evidence. The user confirmed the previous catalog was quick boilerplate created to build around. Its original workbook is preserved but contributes zero master records.

## Deliverables

- `VNDRLY-generic-service-catalog.xlsx`: Master, Crosswalk, Held, Sources, and ReadMe worksheets.
- `generic-master.csv`: generic service IDs, names, evidence types, source counts, categories and available source units.
- `source-crosswalk.csv`: every included source record mapped to its master ID, retaining original wording, code, category, variant, URL, file and locator.
- `held-for-review.csv`: excluded ambiguous records, with reasons and provenance.
- `duplicate-merges.csv`: all source records belonging to a master concept with more than one source row.
- `source-register.json`: preserved originals, hashes, retrieval times and limitations.
- Original PDFs, Word files and HTML are preserved unchanged in their respective source folders. Converted text/PDF inspection copies are derivatives, not replacements for originals.

## Sources contributing records

| Source | Included records | What it establishes |
|---|---:|---|
| [Aramco drilling and workover](https://www.aramco.com/en/what-we-do/suppliers/contracting-opportunities/drilling-and-workover) | 11 | Operator-published contracting service groups |
| [BPCL refinery catalog](https://www.bharatpetroleum.in/pdf/vendor/Job_category_Registration_Refinery.doc) | 107 | Operator service-registration categories |
| [BPCL other-than-refinery catalog](https://www.bharatpetroleum.in/pdf/vendor/JobCategory_other_than_Refinery.doc) | 152 | Operator service-registration activities |
| [Achilles Global Energy](https://www.achilles.com/app/uploads/2023/06/Global-Energy-Product-Codes-Guide.pdf) | 328 | Energy supplier classification categories |
| [SEQual V6](https://www.sequal.co.uk/wp-content/uploads/2025/03/SEQual-Product-and-Service-Codes-V6-2022-11.pdf) | 326 | Supplier classification service codes |
| [WT Drilling](https://wtdrilling.com/rates/) | 47 | Published vendor rate-sheet entries |
| [Anadarko Dozer and Trucking](https://anadarkodozer.com/oilfield-trucking-services/) | 41 | Published vendor service list and rate-sheet entries |
| [RBC Energy Services](https://www.rbcenergyservices.com/price-list) | 12 | Published waste-disposal and rinse-out service lines |
| [Mongoose Trucking](https://www.mongoose-trucking.com/services/other-services/) | 13 | Published vendor trucking/field-service rate lines |

BPCL is **Bharat Petroleum Corporation Limited**, not BP plc. Anadarko Dozer and Trucking is the service vendor identified by that site, not a claim of an Anadarko Petroleum operator catalog.

## Deduplication and meaning

Each master ID identifies a generic concept. Whitespace, case, punctuation, ampersands and service/services suffixes do not create extra records. Explicitly reviewed equivalent names share one master ID. Reviews also corrected PDF wraps and a truncated pipe-skid label.

Model names, crew counts, capacities and configurations are retained in the original record/variant field instead of manufacturing extra generic concepts. Explicitly operator-staffed equipment remains distinguishable from equipment hire where staffing is unspecified. Engineering, consultancy, installation, maintenance, inspection and decommissioning are distinct activities. Broad versus specific services and bundled scopes remain separate when the source supports a meaningful difference.

For example, rail cargo/freight labels map together. Casing/tubing and tubing/casing running map together. Non-destructive testing and NDT map together. Seismic acquisition, processing and interpretation remain different services.

All normalized master keys are unique. The recorded lexical candidate pairs and cross-source synonyms were reviewed; similarity scores never automatically merge records. This verifies the collected sources under the documented concept rules, not every possible synonym in all future catalogs. Future authentic partner imports should use the same source-preserving crosswalk.

## Limits that matter for using the result

- No complete ExxonMobil, Shell or BP plc billable service master was obtained. Public procurement guides and access context do not count as catalog entries. Direct downloads of the Exxon guide and an AFE reference failed; their URLs/errors remain recorded as context only.
- The two industry catalogs are classifications, not negotiated operator billable catalogs. The source register and every crosswalk row identify this distinction.
- No AFE mapping is invented. Source classification numbers are **not** AFE codes. The master AFE field is deliberately blank.
- Public rate sheets establish real offerings, but their prices may be old and contract-specific. The generic master does not assign universal prices. Missing units stay blank.
- Includes upstream, downstream, industrial and corporate support services actually present in the collected sources. Original categories remain filterable; this is not an upstream-only catalog.
- The claim of 5,000 services in one operator catalog remains unverified. Counts here come from extracted records and reviewed merges, not a target size.
- Original authentic partner files were not located in the workspace/connected-document search. The user-confirmed boilerplate is retained only for reference.
- Originals retain publisher rights. Local preservation does not establish a right to republish entire documents or sell a proprietary taxonomy as VNDRLY-owned.
- This research made no production database changes, catalog imports, assignment changes, commits, pushes or deployments.

## Validation

Original-file SHA-256 checks pass. Every included source row has a preserved original, URL, locator and registered source. Master IDs and source record IDs are unique, with no orphan mappings. PDF extraction checks verified source codes, cited-page label tokens and balanced labels; wrapped entries were visually inspected. Operator sampling checked ten spread rows against the original documents; vendor rows were checked against the preserved pages. Workbook export is independently checked against master IDs/names and crosswalk source labels.

`validation.json`, source-specific verification files, normalization decisions and reproducible builders remain in the package. The workbook is a static research snapshot. Running builders updates this local snapshot only.
'''
(r/'README.md').write_text(report,encoding='utf-8')
out.mkdir(parents=True,exist_ok=True)
for name in ['generic-master.csv','source-crosswalk.csv','held-for-review.csv','README.md']:(out/name).write_bytes((r/name).read_bytes())
xlsx=out/'VNDRLY-generic-service-catalog.xlsx'
ns={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(xlsx) as z:
 assert z.testzip() is None
 shared=[]
 if 'xl/sharedStrings.xml' in z.namelist():
  shared=[''.join(t.itertext()) for t in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('s:si',ns)]
 def sheetrows(name):
  data=[]
  for row in ET.fromstring(z.read(name)).findall('s:sheetData/s:row',ns):
   if int(row.attrib['r'])<5:continue
   vals={}
   for c in row.findall('s:c',ns):
    col=''.join(x for x in c.attrib['r'] if x.isalpha());v=c.find('s:v',ns)
    text=v.text if v is not None else ''
    if c.attrib.get('t')=='s':text=shared[int(text)]
    elif c.attrib.get('t')=='inlineStr':text=''.join(c.find('s:is',ns).itertext())
    vals[col]=text
   if vals.get('A'):data.append(vals)
  return data
 master=sheetrows('xl/worksheets/sheet1.xml');cross=sheetrows('xl/worksheets/sheet2.xml')
 assert [(x['A'],x['B']) for x in master]==[(x['master_service_id'],x['generic_service_name']) for x in d['master']]
 assert [(x['A'],x['C'],x['E']) for x in cross]==[(x['master_service_id'],x['source_id'],x['original_name']) for x in d['crosswalk']]
 assert len(ET.fromstring(z.read('xl/workbook.xml')).findall('s:sheets/s:sheet',ns))==5
qa={'xlsx_zip_integrity':'passed','master_rows_matched':len(master),'crosswalk_rows_matched':len(cross),'sheets':5,'xlsx_sha256':hashlib.sha256(xlsx.read_bytes()).hexdigest()}
(r/'workbook-validation.json').write_text(json.dumps(qa,indent=2),encoding='utf-8')
bundle=out/'VNDRLY-service-catalog-research.zip'
with zipfile.ZipFile(bundle,'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(r.rglob('*')):
  if p.is_file() and '__pycache__' not in p.parts:z.write(p,'research/'+p.relative_to(r).as_posix())
 z.write(xlsx,xlsx.name)
with zipfile.ZipFile(bundle) as z:assert z.testzip() is None
print(json.dumps(qa,indent=2));print('Research bundle',bundle.stat().st_size,'bytes')
