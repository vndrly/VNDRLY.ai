"""Render the original authored content into editable and offline-readable resources."""
import csv, hashlib, html, importlib.util, json, pathlib, re, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
INV = ROOT.parent / 'library-inventory'
spec = importlib.util.spec_from_file_location('authored', ROOT / 'authoring/content.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
authored = module.CONTENT
raw = json.loads((INV / 'inventory-data.json').read_text(encoding='utf-8'))
items = [dict(zip(raw['schema'], row)) for row in raw['items']]
sources = {x['id']:x for x in json.loads((INV/'source-register.json').read_text(encoding='utf-8'))['sources']}
CATEGORIES = {'L':('Leadership and worker participation',15), 'H':('Hazard identification and controls',25),
 'C':('Competence and authorization',20), 'E':('Equipment and operational readiness',15),
 'I':('Incident response and learning',15), 'R':('Emergency preparedness and improvement',10)}
VERSION='1.0'
DATE='2026-10-31'
CSS='''body{font:16px/1.6 system-ui,sans-serif;color:#183447;background:#f4f7f9;margin:0}main{max-width:1080px;margin:auto;padding:32px;background:white}h1,h2,h3{line-height:1.25}h1{color:#123a51}h2{border-top:1px solid #ccd7dd;padding-top:22px}a{color:#005f87}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #b8c8d1;text-align:left;padding:9px;vertical-align:top}th{background:#edf3f6}nav{padding:12px;background:#eef4f7}label{display:block;margin:16px 0;font-weight:600}textarea,input,select{display:block;width:100%;box-sizing:border-box;padding:9px;font:inherit;border:1px solid #8ca2ae;border-radius:4px}textarea{min-height:80px}button{padding:10px 18px;margin:8px;font:inherit;background:#123a51;color:white;border:0;border-radius:5px}blockquote{border-left:4px solid #d47e2a;padding:6px 16px;background:#fff7ee}li{margin:6px 0}.notice{background:#fff2dd;padding:14px}.small{font-size:14px;color:#405b6b}@media print{body,main{background:white;padding:0}nav,button,.noprint{display:none}h2,h3{break-after:avoid}tr,li,label{break-inside:avoid}textarea,input{border:1px solid #aaa}a{color:inherit;text-decoration:none}}'''

def inline(t):
    t=html.escape(t)
    t=re.sub(r'\[([^\]]+)\]\(([^)]+)\)',lambda m:'<a href="'+(m[2] if 'library-inventory' in m[2] else m[2].replace('.md','.html'))+'">'+m[1]+'</a>',t)
    t=re.sub(r'\*\*([^*]+)\*\*',r'<strong>\1</strong>',t)
    t=re.sub(r'`([^`]+)`',r'<code>\1</code>',t)
    return t

def render(md):
    out=[]; paragraph=[]; inlist=False; table=[]
    def flush_p():
        if paragraph:out.append('<p>'+inline(' '.join(paragraph))+'</p>');paragraph.clear()
    def flush_l():
        nonlocal inlist
        if inlist:out.append('</ul>');inlist=False
    def flush_t():
        if not table:return
        out.append('<table>')
        for n,row in enumerate(table):
            if re.fullmatch(r'[\s|:\-]+',row):continue
            cells=row.strip().strip('|').split('|');tag='th' if n==0 else 'td'
            out.append('<tr>'+''.join('<'+tag+'>'+inline(c.strip())+'</'+tag+'>' for c in cells)+'</tr>')
        out.append('</table>');table.clear()
    for line in md.splitlines():
        if line.startswith('|'):
            flush_p();flush_l();table.append(line);continue
        flush_t()
        if not line.strip():flush_p();flush_l();continue
        m=re.match(r'^(#{1,6}) (.*)',line)
        if m:flush_p();flush_l();out.append(f'<h{len(m[1])}>'+inline(m[2])+f'</h{len(m[1])}>');continue
        if line.startswith('- '):
            flush_p()
            if not inlist:out.append('<ul>');inlist=True
            out.append('<li>'+inline(line[2:])+'</li>');continue
        if line.startswith('> '):flush_p();flush_l();out.append('<blockquote>'+inline(line[2:])+'</blockquote>');continue
        paragraph.append(line)
    flush_p();flush_l();flush_t()
    return '\n'.join(out)

def page(title, body, back='../index.html', extra=''):
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html.escape(title)+'</title><style>'+CSS+'</style><main><nav><a href="'+back+'">Library index</a> · <a href="../PROGRAM-RULES.html">Program rules</a></nav>'+body+'<p class="small">Original VNDRLY Library · v1.0 · 2026-10-31 · No data is submitted by this offline page.</p></main>'+extra+'</html>'

def write_resource(folder, name, md):
    (folder/(name+'.md')).write_text(md,encoding='utf-8')
    (folder/(name+'.html')).write_text(page(md.splitlines()[0].lstrip('# '),render(md)),encoding='utf-8')

def links(i):
    return f'[Policy]({i}/policy.md) · [Form]({i}/form.md) · [Training]({i}/training.md) · [Evidence examples]({i}/evidence-examples.md)'

def heading(x, kind):
    return (f'# VNDRLY {x["id"]} — {x["title"]}: {kind}\n\n'
      f'**Resource:** VNDRLY-{x["id"]}-{kind.upper().replace(" ","-")} · **Version:** {VERSION} · **Authored:** {DATE}\n\n'
      f'**Category:** {CATEGORIES[x["category"]][0]} ({CATEGORIES[x["category"]][1]}% fixed category share). '
      f'**Applicability:** {x["applicability"]}. **Inventory priority:** {x["priority"]}.\n\n'
      '[Policy](policy.md) · [Form](form.md) · [Training](training.md) · [Evidence examples](evidence-examples.md) · [Program rules](../PROGRAM-RULES.md)\n\n')

def references(x):
    out='\n## Research traceability\n\nThis resource is original VNDRLY writing, informed by the following research references. It does not reproduce their manuals or claim their endorsement. Company-specific limits were not adopted as universal technical rules.\n\n'
    for sid in x['sources']:
        s=sources[sid]
        out+=f'- [{sid}: {s["company"]} — {s["title"]}]({s["url"]}). Evidence classification: {s["class"]}.\n'
    out+='\nSource date, scope, access depth, reuse limits and public-evidence gaps remain recorded in the [research source register](../../library-inventory/source-register.md). These references explain provenance; they do not confer reuse rights on external materials.\n'
    return out

def fields_for(x):
    fields = [a.strip().rstrip('.') for a in re.split(r',|;| and ',x['form_fields']) if a.strip()]
    return list(dict.fromkeys(fields))

COMMON_FIELDS = ['Vendor legal entity','Record ID','Requirement ID and policy version','Service and task scope',
 'Location and governing jurisdiction','Covered workforce/assets and relevant Partner','Record date and time',
 'Accountable owner and contact','Preparer and role','Applicable technical/site procedure and revision',
 'Relevant limits/acceptance criteria and approved source','Evidence references and access permissions',
 'Validity/next review date and reason','Change/expiry/revocation triggers','Privacy/redaction classification']

def policy(x,a):
    t=heading(x,'policy')
    t+='> Authored company-program policy for adoption and adaptation. It is not an operational permit, engineering design, medical instruction or competency certificate. Apply the approved task/site procedure and governing requirements before hazardous work.\n\n'
    t+='## Purpose and commitment\n\n'+x['purpose_and_oil_gas_value']+' The adopting Vendor will implement the controls below for its actual scope and provide evidence that they are used. Paperwork alone does not authorize work.\n\n'
    t+='## Responsibilities\n\n- Company leader: approve this policy, provide resources and resolve escalated gaps.\n- Program owner/supervisor: translate it into applicable work instructions, verify prerequisites and keep records current.\n- Workers: follow assessed limits, report concerns and stop when required controls are absent or uncertain.\n- Competent technical persons: approve specialist methods, assess performance and make technical decisions only within their qualifications.\n- VNDRLY reviewer: assess company evidence and record a scope-specific decision. Partner: separately verify job/site conditions and authorizations.\n\n'
    t+='## Required practice\n\n'+''.join(f'- **Control {n}:** {c}\n' for n,c in enumerate(a['controls'],1))
    t+='\n## Before starting, during work and after work\n\nBefore the activity, the supervisor confirms applicability, current instructions, capable people and the required controls using the linked form. During the activity, workers monitor the controls and stop or escalate changes. After the activity, the owner records results and defects, verifies any required handback, and routes unresolved findings to an accountable person with a due date and interim controls.\n\n'
    t+='## Stop and escalation case\n\n'+a['scenario']+' **Required response:** '+a['response']+' Record the condition and the decision. Only the designated operating/site authority may authorize restart after the relevant safeguards are verified. A company maturity review does not clear this hold.\n\n'
    t+='## Competence and implementation\n\n'+x['learning_objectives_and_assessment']+' Use the linked lesson for understanding and the assessment record for task-specific evaluation. Provide external qualified training or licensing when the role requires it.\n\n'
    t+='## Records, assurance and improvement\n\n'+x['vendor_evidence']+' Use the form to capture actual results, not predicted results. Preserve originals and version history, protect confidential information, and follow the retention schedule established from legal, contractual and risk requirements. Do not invent a retention period.\n\nThe program owner samples implementation after introduction, after material change or failure, and on the scheduled risk-based review. A suitable reviewer checks records and/or observes relevant work. Later follow-up must address the effectiveness question, not just whether an action was marked complete. Review sampling is proportionate to scope and cannot hide an unsampled high-risk activity.\n\n'
    t+='## Adoption record\n\n| Approval item | Vendor completion |\n|---|---|\n| Adopting legal entity and service/jurisdiction scope | Enter entity and bounded scope |\n| Accountable owner and deputy | Enter named roles/people |\n| Competent technical review where required | Enter reviewer, competence and decision |\n| Governing/site instructions mapped and conflicts resolved | Enter references and resolutions |\n| Approval and effective date | Enter authorized approval and date |\n| Worker communication and comprehension check | Enter evidence reference |\n| Review date/triggers and retention basis | Enter justified schedule and sources |\n\nAdoption is incomplete until the relevant entries and supporting decisions are made. This blank adoption block is a working control, not evidence of a signature or approval.\n'
    return t+references(x)

def form(x,a):
    t=heading(x,'form')+'## Completion instructions\n\nUse this editable record for actual work or company review. Enter factual results and attach traceable evidence. Select **Fail** or **Not verified** when a safeguard is absent or unknown; explain N/A and obtain the applicable approval. A signed record does not replace a site permit or technical authorization. Copy the repeated tables for additional tasks, assets, workers or observations.\n\n'
    t+='## Record and scope\n\n| Field | Entry |\n|---|---|\n'+''.join('| '+f+' |  |\n' for f in COMMON_FIELDS)
    t+='\n## Family-specific record\n\n| Field | Factual entry / evidence reference |\n|---|---|\n'+''.join('| '+f+' |  |\n' for f in fields_for(x))
    t+='\n## Required-control check — repeat for each relevant task/person/asset\n\n| Control | Result: Pass / Fail / Not verified / N/A | Observation and evidence | Checker and time |\n|---|---|---|---|\n'+''.join('| '+c+' |  |  |  |\n' for c in a['controls'])
    t+='\n## Finding, action and return/review decision — repeat as needed\n\n| Finding/failed control | Immediate safe action and restrictions | Owner and due date | Completion evidence | Verifier and result | Effectiveness question, date and result |\n|---|---|---|---|---|---|\n|  |  |  |  |  |  |\n\n'
    t+='## Authorization, review and privacy\n\n| Decision field | Entry |\n|---|---|\n| Operating/site authorization required and decision-maker |  |\n| Work status: Held / Authorized within scope / Complete / Not applicable |  |\n| Limits, handover and outstanding controls |  |\n| Worker briefing and comprehension result |  |\n| Preparer declaration: factual and complete within stated scope |  |\n| Employer/technical/site approval: name, role, scope, decision and date |  |\n| VNDRLY company reviewer: name, competence and conflicts/independence |  |\n| Review status, assigned date and due date |  |\n| Scope and sample reviewed; findings and limitations |  |\n| Evidence credit supported: 0 / 25 / 50 / 75 / 100%; rationale |  |\n| Validity, expiry and next review trigger |  |\n| Appeal/correction reference and alternate reviewer if escalated |  |\n| Authorized sharing/redactions and restricted original location |  |\n\nPending evidence earns no new credit. Do not record medical diagnoses or another Partner’s confidential material in broadly shared fields. Employer/site authorization and VNDRLY maturity review are separate decisions.\n'
    return t

def interactive_form(x,a):
    body=render(heading(x,'form'))
    body+='<div class="notice">Editable offline form. Nothing is sent to VNDRLY. Export your record before closing; reopening a downloaded HTML page does not automatically restore it. Import the exported JSON to continue. Site/technical authorization remains separate.</div><div class="noprint"><button type="button" onclick="window.print()">Print / save PDF</button><button type="button" onclick="exportRecord()">Export completed record</button><label>Import a saved record<input type="file" accept="application/json" onchange="importRecord(this)"></label></div><form id="record">'
    num=0
    for section,fs in [('Record and scope',COMMON_FIELDS),('Family-specific record',fields_for(x))]:
        body+='<h2>'+section+'</h2>'
        for f in fs:
            num+=1;body+='<label for="f'+str(num)+'">'+html.escape(f)+'</label><textarea id="f'+str(num)+'" name="f'+str(num)+'" aria-label="'+html.escape(f)+'"></textarea>'
    body+='<h2>Control checks</h2>'
    for n,c in enumerate(a['controls'],1):
        body+='<h3>Control '+str(n)+'</h3><p>'+html.escape(c)+'</p><label>Result<select name="c'+str(n)+'"><option>Not verified</option><option>Pass</option><option>Fail</option><option>N/A — requires rationale and review</option></select></label><label>Observation, evidence, checker and time<textarea name="ce'+str(n)+'"></textarea></label>'
    for n,f in enumerate(['Findings and immediate safe actions; task/asset/person restrictions','Action owners, due dates and completion evidence','Operating/site decision, limits, authorized decision-maker and date','Worker briefing and comprehension; handover and unresolved controls','Technical checks and scope-specific competent approval','VNDRLY reviewer identity, competence, independence and review due date','Review sample, evidence checked, supported credit, rationale and limitations','Effectiveness question, follow-up date, observed result and reopen decision','Validity/expiry, renewal and changed-scope triggers','N/A rationale, approval and scope; appeal/correction record','Privacy, authorized sharing, restricted originals and retention basis'],1):
        body+='<label>'+html.escape(f)+'<textarea name="r'+str(n)+'"></textarea></label>'
    body+='</form><p>Preparer and approver names typed here are record entries, not verified electronic signatures. Exported records may contain sensitive information; store and share through authorized channels.</p>'
    js='''<script>
const family=FAMILY;
function exportRecord(){const values=Object.fromEntries(new FormData(document.getElementById('record')));const obj={resource:'VNDRLY-'+family+'-FORM',version:'1.0',exportedAt:new Date().toISOString(),values};const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='VNDRLY-'+family+'-completed-record.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
async function importRecord(input){try{const obj=JSON.parse(await input.files[0].text());if(obj.resource!=='VNDRLY-'+family+'-FORM'||obj.version!=='1.0'||typeof obj.values!=='object'||!obj.values)throw Error('Different resource or unsupported version.');const form=document.getElementById('record');for(const [k,v]of Object.entries(obj.values)){const el=form.elements.namedItem(k);if(el&&typeof v==='string')el.value=v;}alert('Record imported. Review every entry before use.');}catch(e){alert('Import failed: '+e.message);}}
</script>'''.replace('FAMILY',json.dumps(x['id']))
    return page('VNDRLY '+x['id']+' editable form',body,extra=js)

def training(x,a):
    t=heading(x,'training')
    t+='## Audience, purpose and learning outcomes\n\nFor affected workers, supervisors and the accountable program owner. Specialist learners remain limited to their assessed roles. '+x['purpose_and_oil_gas_value']+'\n\nBy the end, learners must explain the five controls, identify the failure in the case, choose the safe response, demonstrate their assigned actions and distinguish implementation from effectiveness evidence.\n\n'
    t+='## Facilitator preparation\n\nRead the policy and current applicable task/site instructions. Verify your competence to teach the topic. Establish an accessible language and delivery method, a safe practice environment and any required specialist assessor. Use tabletop discussion or safe simulation for dangerous conditions; never introduce live energy, a hazardous atmosphere, a fall or an actual emergency to teach this lesson. There is no fixed completion time: continue until understanding is demonstrated.\n\n'
    t+='## Lesson — what to do and why\n\n'
    for n,c in enumerate(a['controls'],1):
        t+=f'### {n}. Required behavior\n\n{c}\n\nAsk the learner to identify who performs this control in their actual work and what current record or physical check would demonstrate it. If they cannot identify either, resolve the gap before treating the control as implemented.\n\n'
    t+='## Worked teaching case\n\n**Situation:** '+a['scenario']+'\n\n**Safe decision and explanation:** '+a['response']+' The missing safeguard or authority must be resolved before reliance on the activity. Report and record the concern; do not substitute a favorable maturity score for readiness.\n\n**A meaningful implementation record:** '+a['record']+'\n\n**What a suitable observer checks:** '+a['observation']+'\n\n**Later evidence of effectiveness:** '+a['followup']+' This is bounded evidence, not proof that every task or site is safe.\n\n'
    t+='## Learner exercise and knowledge check\n\n- Q1. In the teaching case, what is missing, uncertain or being wrongly assumed? Explain why the activity or conclusion cannot proceed as proposed.\n- Q2. What should happen next? Name the accountable operating/site role and explain when work or approval may resume.\n- Q3. What specific evidence would support implementation and what extra check would support reviewed implementation?\n- Q4. What later evidence would support effectiveness, and what result would make you reopen the action?\n- Q5. Does completing this lesson, uploading a form or appealing a decision itself authorize the task or earn full maturity credit? Explain the company/site review boundary.\n\n'
    t+='## Facilitator answer key\n\n- A1. The unsafe condition is described by the case: '+a['scenario']+' The learner must identify the specific gap rather than blame an individual or assume a signature resolves it.\n- A2. '+a['response']+' The designated employer/technical/site authority must verify the applicable readiness conditions; VNDRLY review is company evidence review.\n- A3. '+a['record']+' Reviewed implementation additionally needs: '+a['observation']+'\n- A4. '+a['followup']+' Reopen if the required control fails, the evidence is invalid or the reviewed scope changes beyond its coverage.\n- A5. No. Completion is evidence for review only. Credit follows the verified 0/25/50/75/100 progression; operating and Partner/site authorizations remain separate. An appeal alone restores neither credit nor readiness.\n\n'
    t+='## Practical demonstration / observation checklist\n\n'+x['learning_objectives_and_assessment']+' This lesson alone is not a certificate or an assessment of hazardous technical execution. Use qualified provider/practical evaluation where required.\n\n| Demonstration item | Observed evidence | Meets / Needs practice / Not assessed | Assessor and date |\n|---|---|---|---|\n'
    for c in a['controls']:t+='| Learner demonstrates or explains their assigned part: '+c+' |  |  |  |\n'
    t+='| Recognizes the teaching-case failure and applies the safe response without prompting |  |  |  |\n| Respects role limits, escalation and stop conditions |  |  |  |\n\n'
    t+='## Assessment decision and learning record\n\nThe learner must answer all five questions correctly in substance after feedback and show every applicable assigned demonstration without an unresolved critical error. A written answer cannot substitute for required practical performance. Mark unavailable/unobserved activities **Not assessed**, not passed. Record learner identity, language/support, lesson version, instructor and assessor competence, questions/results, demonstration evidence, deficiencies, remediation, reassessment and the separate employer authorization decision.\n\nIf understanding is incomplete, reteach the specific gap and reassess using a changed scenario. Restrict affected work until prerequisites are verified. Record attendance separately from knowledge, practical competence and authorization. Renewal follows actual issuer/legal/client requirements and changed-task or performance triggers.\n'
    return t

def evidence(x,a):
    i=x['id']; t=heading(x,'evidence examples')
    t+='> SYNTHETIC TRAINING EXAMPLES ONLY. Every company, worker, signature, identifier, date, event and review decision below is fictional. These are original VNDRLY worked examples, not real Vendor submissions, company-use research, operating approvals or changes to any live score. Do not submit them as your company evidence.\n\n'
    t+=f'## Defined example scope\n\nFictional entity: **Example {i} Services — SYNTHETIC**. One bounded practice illustrated by the case below, not automatic credit for every service or subtopic in this family. Owner: fictional Dana Vale. Supervisor/technical role: fictional Avery Cole, with relevant competence assumed solely for the example. Company reviewer: fictional Morgan Reed, authorized for the stated evidence review and independent of its preparation. Partner site authority, where needed: fictional Rowan Park. No real credentials or signatures are asserted.\n\n'
    t+='**Case:** '+a['scenario']+'\n\n**Required response:** '+a['response']+'\n\n'
    t+='## 0% — insufficient evidence; no credit\n\n**Submission, August 1, 2026:** blank checklist and an unsupported message saying the activity is compliant. The case-specific gap remains unresolved.\n\n**Reviewer decision:** insufficient evidence, not automatically a confirmed company-wide safety failure. No owner-approved practice or implementation is established. Keep any actual affected operational work held through its proper authority.\n\n**Improvement task:** adopt the policy within actual scope, name the owner, implement its controls, provide the completed form and obtain appropriate review. An upload or lesson click alone does not change credit.\n\n'
    t+='## 25% — documented practice and accountable owner\n\n**Adoption record, August 3, 2026:** Example '+i+' Services adopts VNDRLY-'+i+' policy v1.0 for the bounded case activity; fictional Dana Vale approves resources and names fictional Avery Cole as implementation lead. Relevant technical/site instructions must be mapped before work. The five policy controls are incorporated in the work instructions. Owner schedules implementation review for September 8, 2026, and workers receive an understood briefing with comprehension recorded.\n\n**Reviewer decision:** documented practice and ownership demonstrated for the illustrated criterion. Implementation has not yet been demonstrated, so no higher credit. This fictional adoption record grants no actual work authority.\n\n'
    t+='## 50% — current implementation record\n\n**Completed synthetic form extract, September 8, 2026:**\n\n| Field | Completed fictional entry |\n|---|---|\n'
    base={'Entity':f'Example {i} Services — SYNTHETIC','Record ID':f'SYN-{i}-01','Policy version':f'VNDRLY-{i} v1.0','Record owner':'Fictional Dana Vale','Prepared by':'Fictional Avery Cole','Scope':'Bounded teaching-case practice only; governing/site details must be verified before real use','Privacy':'Synthetic; contains no real worker or client information'}
    for k,v in {**base,**a['values']}.items():t+=f'| {k} | {v} |\n'
    t+='\n**Record of work and control response:** '+a['record']+'\n\n**Actual recorded response in this fictional case:** '+a['response']+' An unmet technical/operating prerequisite remains a hold; recording the hold demonstrates control use, not technical completion of the held work.\n\n**Reviewer decision:** current evidence supports the illustrated implementation step. It is not yet reviewed field implementation or sustained effectiveness. References in this example describe the fictional case record; none is a claim that an external certificate or attachment exists.\n\n'
    t+='## 75% — reviewed or observed implementation\n\n**Observation report, September 22, 2026:** fictional Morgan Reed reviews the completed record and interviews the owner; fictional Avery Cole provides role-specific explanation. A suitably qualified observer is used for technical assessment. Method: record trace plus safe observation/simulation, with no live hazardous test introduced.\n\n**Specific observed evidence:** '+a['observation']+'\n\n| Review check | Synthetic recorded finding |\n|---|---|\n| Identity and scope | Entity, record and bounded case activity match; no credit for other services inferred |\n| Control use | Safe response and control ownership are explained and supported by the completed record |\n| Review competence | Reviewer role/limits checked; technical judgments require the relevant specialist |\n| Worker understanding | Interview explains case-specific stop and escalation action |\n| Limitations | Single bounded case; broader population and specialist operation not certified |\n\n**Reviewer decision:** appropriate review supports the illustrated implemented practice. Future effectiveness has not yet been demonstrated. A safe simulation supports only what it can validly test; it cannot certify unperformed hazardous operations.\n\n'
    t+='## 100% — follow-up effectiveness for the defined criterion\n\n**Follow-up report, October 20, 2026:** '+a['followup']+'\n\n**Effectiveness question:** did the implemented response prevent recurrence of the specific control gap within the sampled, defined work and detect relevant changes before exposure?\n\n**Synthetic reviewer conclusion:** the follow-up supports effectiveness for this bounded criterion when read with the earlier documented, implemented and reviewed evidence. Any remaining unverified subtopic, worker, asset or service is outside this decision. This is illustrative reasoning, not automatic full-family credit and not a prediction of future incidents.\n\n**Next review:** on changed scope, control failure, evidence expiry/revocation, or the risk-based review date assigned by the responsible reviewer. The example does not invent a universal annual validity period. Retain original observations and reopen if later evidence contradicts the conclusion.\n\n'
    t+='## Rejection, renewal and appeal examples\n\n- **Copied example:** uploading this synthetic record for a real Vendor is rejected as non-authentic evidence.\n- **Mismatched external certificate:** request identity, scope, issuer and validity clarification; accept a genuine equivalent only toward the requirements it actually supports.\n- **Expired evidence:** remove affected credit when its support expires and create a renewal task; preserve history and assess readiness separately. A pending renewal earns no new credit.\n- **Verified control failure:** reassess only the affected credit with reasons; incident occurrence alone is not an automatic maturity deduction and incident history remains.\n- **Appeal:** record the disputed finding and supporting evidence, give a documented decision, and escalate unresolved disputes to another authorized reviewer. Filing alone restores neither credit nor readiness.\n\n'
    return t

def build():
    if set(authored)!=set(x['id'] for x in items):raise ValueError('Authored content does not match all 59 inventory IDs')
    register=[]
    for x in items:
        i=x['id'];a=authored[i];folder=ROOT/i;folder.mkdir(exist_ok=True)
        if len(a['controls'])!=5:raise ValueError(i+' needs 5 distinct authored controls')
        for name,fn in [('policy',policy),('form',form),('training',training),('evidence-examples',evidence)]:
            write_resource(folder,name,fn(x,a));register.append({'family':i,'title':x['title'],'category':x['category'],'type':name,'version':VERSION,'markdown':f'{i}/{name}.md','html':f'{i}/{name}.html','status':'Authored; company adoption and applicable technical/site approvals separate'})
        (folder/'form.html').write_text(interactive_form(x,a),encoding='utf-8')
        with (folder/'form.csv').open('w',encoding='utf-8-sig',newline='') as f:
            w=csv.writer(f);w.writerow(['section','field_or_control','entry','result','evidence','owner_or_checker','date_or_due'])
            for label in COMMON_FIELDS+fields_for(x):w.writerow(['record',label,'','','','',''])
            for c in a['controls']:w.writerow(['control',c,'','Not verified','','',''])
            for k in ['Finding','Immediate safe action and restriction','Action','Completion verification','Effectiveness follow-up','Operating/site authorization','VNDRLY review and credit rationale','Expiry/renewal trigger','Appeal and sharing decision']:w.writerow(['decision',k,'','','','',''])
    (ROOT/'resource-register.json').write_text(json.dumps({'authored':DATE,'version':VERSION,'families':59,'resources':register},indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    with (ROOT/'resource-register.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(register[0]));w.writeheader();w.writerows(register)
    index='# VNDRLY original safety Library\n\n59 requirement families · 236 authored resources · Version 1.0 · October 31, 2026\n\n[Start here](README.md) · [Program rules](PROGRAM-RULES.md) · [Service/module selector](SERVICE-MODULES.md) · [Resource register](resource-register.csv)\n\nOriginal company-program materials, editable forms, actual lessons with answer keys and practical-assessment records, and fictional five-stage evidence examples. These are offline authored resources, not an application deployment or operational authorization. Forms support local export/import and printing; no information is sent to VNDRLY.\n\n'
    for c,(title,weight) in CATEGORIES.items():
        index+=f'## {title} — {weight}% category share\n\n| Family | Resource links |\n|---|---|\n'
        for x in items:
            if x['category']==c:index+=f'| {x["id"]} — {x["title"]} | {links(x["id"])} |\n'
        index+='\n'
    (ROOT/'index.md').write_text(index,encoding='utf-8')
    (ROOT/'index.html').write_text(page('VNDRLY original safety Library',render(index),back='index.html').replace('href="../PROGRAM-RULES.html"','href="PROGRAM-RULES.html"'),encoding='utf-8')
    for name in ['README','PROGRAM-RULES','SERVICE-MODULES']:
        text=(ROOT/(name+'.md')).read_text(encoding='utf-8')
        (ROOT/(name+'.html')).write_text(page('VNDRLY '+name,render(text),back='index.html').replace('href="../PROGRAM-RULES.html"','href="PROGRAM-RULES.html"'),encoding='utf-8')
    return register

if __name__=='__main__':build()
