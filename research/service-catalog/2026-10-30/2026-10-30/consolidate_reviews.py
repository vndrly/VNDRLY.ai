from pathlib import Path
import json
r=Path(__file__).parent
a=json.loads((r/'operator-cross-source-review.json').read_text(encoding='utf-8-sig'))
b=json.loads((r/'partners/cross-source-review.json').read_text(encoding='utf-8-sig'))
aliases=dict(b['aliases']);aliases.update(a['aliases'])
# Preserve narrower source scope rather than treating broad and specific work as synonyms.
aliases.pop('Well Testing Services (Surface and Downhole)',None)
aliases.pop('Rope Access Work Positioning Service',None)
aliases['Well Management / Construction Services']='Well Construction Management Services'
for name in list(aliases):
 seen={name}; target=aliases[name]
 while target in aliases and aliases[target]!=target and target not in seen:
  seen.add(target);target=aliases[target]
 aliases[name]=target
(r/'review-overrides.json').write_text(json.dumps({'aliases':aliases,'holds':{},'review_notes':['Accepted independently reviewed equivalent labels. Broader/narrower services and service bundles retained separately.','User confirmed on 2026-10-30 that the previous catalog was a quick boilerplate to build around. It is excluded as evidence.']},indent=2),encoding='utf-8')
p=r/'partners/vendor-review.json';v=json.loads(p.read_text(encoding='utf-8-sig'))
for k,x in v.items():
 if k.startswith('WT|wt.txt line 73;'):
  x['source_variant']='Ford F-550; optional gooseneck trailer (separately priced in original row)'
  x['reason']='Generic truck hire retained; optional gooseneck configuration preserved from the same original source row.'
p.write_text(json.dumps(v,indent=2,ensure_ascii=False),encoding='utf-8')
print('Consolidated',len(aliases),'reviewed aliases')
