import csv,json,re,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[4]
OUT=pathlib.Path(__file__).resolve().parent
INV={r['id']:r for r in csv.DictReader((ROOT/'research/safety-program/2026-10-31/library-inventory/inventory.csv').open(encoding='utf-8-sig'))}
def base(fid):
 r=INV[fid]
 return dict(familyId=fid,title=r['title'],description=f"Complete original VNDRLY {fid} guided training with six taught lessons, two worked cases and 26 individually answered questions.",purpose=r['purpose_and_oil_gas_value'],audience=['Workers','Supervisors','Company leaders','Safety program owners'],practicalBoundary=r['learning_objectives_and_assessment']+' Written learning does not confer practical competence, a provider credential, employer authorization or Partner/site readiness.',sources=[dict(title='Inventory research reference '+str(i+1),url=u.strip()) for i,u in enumerate(r['source_urls'].split('; '))])
def save(c):
 t=c['training'];qs=t['questions'];ids=[q['id'] for q in qs];coverage=[q for s in t['guided']['steps'] for q in s['questionIds']]
 assert len(qs)==26 and len(set(ids))==26 and sorted(ids)==sorted(coverage)
 assert len(t['lessons'])==10 and len(t['guided']['steps'])==10
 assert all(len(q['options'])==3 and len(q['correctOptionIds'])==1 for q in qs)
 assert set(ids)==set(t['guided']['explanations'])
 (OUT/(c['familyId']+'.json')).write_text(json.dumps(c,ensure_ascii=False,indent=2),encoding='utf-8')
 print(c['familyId'],sum(len(l['body'].split()) for l in t['lessons']),'body words',flush=True)
def build_l03():
 d=ROOT/'research/safety-program/2026-10-31/course-review/L03-stop-work-and-safe-restart'
 text=(d/'course.md').read_text(encoding='utf-8-sig');key=(d/'assessment-key.md').read_text(encoding='utf-8-sig')
 sections=dict((m.group(1),m.group(2).strip()) for m in re.finditer(r'^## (.+)\n([\s\S]*?)(?=^## |\Z)',text,re.M))
 c=base('L03');lessons=[];questions=[];explanations={};steps=[]
 def add(suffix,title,body,qids=[]):
  lid='L03_'+suffix;lessons.append(dict(id=lid,title=title,body=body,fileIds=[],links=[]));steps.append(dict(lessonId=lid,questionIds=qids))
 intro='Work through this native guided course in order. Six lesson checks and twenty final questions retain your first answers and acknowledged corrections. Completion requires all 26 answered correctly or acknowledged remediation. First-answer and remediated scores remain separate. All cases are fictional. This course teaches safe intervention and restart judgment; it does not authorize technical work or restart. The original review-edition paper passing rule has been replaced by this guided completion rule.\n\n'
 start=sections['Start here'];start=re.sub(r'### How to take the course[\s\S]*?(?=This is instruction)', '### How to take the guided course\n\nRead each taught lesson, answer its check, study both worked scenarios and answer the final twenty questions. Explanations appear through the guided feedback; all 26 questions require correct answers or acknowledged remediation. Your first answers remain separate from corrections.\n\n',start)
 add('intro','Start here — stop work and safe restart',intro+start)
 for n in range(1,7):
  title=next(k for k in sections if k.startswith('Lesson '+str(n)+' |'));body,check=sections[title].split('### Knowledge check '+str(n))
  m=re.search(r'\n([\s\S]*?)\n\nA\. ([\s\S]*?)\n\nB\. ([\s\S]*?)\n\nC\. ([\s\S]*?)\n\n\*\*Answer: ([ABC])\.\*\* ([\s\S]*)',check)
  assert m,(n,check)
  qid='L03_check'+str(n);questions.append(dict(id=qid,prompt=m[1].strip(),options=[dict(id=x,label=m[i+2].strip()) for i,x in enumerate('abc')],multiple=False,correctOptionIds=[m[5].lower()]));explanations[qid]=m[6].strip();add('lesson'+str(n),title,body.strip(),[qid])
 casebody=''
 for n in [1,2]:
  title=next(k for k in sections if k.startswith('Decision exercise '+str(n)))
  feedback=re.search(r'^### Exercise '+str(n)+r' \|[^\n]*\n([\s\S]*?)(?=^### |^## |\Z)',key,re.M)[1]
  casebody+='## '+title+'\n\n'+sections[title]+'\n\n### Worked solution\n\n'+feedback+'\n\n'
 add('scenarios','Two applied cases with worked solutions',casebody)
 assessment=sections['Final assessment | Complete before reading the key']
 for n,chunk in enumerate(re.split(r'^### \d+\. .+\n',assessment,flags=re.M)[1:],1):
  m=re.search(r'([\s\S]*?)\n\nA\. ([\s\S]*?)\n\nB\. ([\s\S]*?)\n\nC\. ([\s\S]*?)(?=\n\n---|\Z)',chunk.strip())
  assert m,(n,chunk)
  answer=re.search(r'^### '+str(n)+r'\. ([ABC]) \|[^\n]*\n([\s\S]*?)(?=^### |^## |\Z)',key,re.M)
  qid='L03_final'+str(n);questions.append(dict(id=qid,prompt=m[1].strip(),options=[dict(id=x,label=m[i+2].strip()) for i,x in enumerate('abc')],multiple=False,correctOptionIds=[answer[1].lower()]));explanations[qid]=answer[2].strip()
 add('assessment','Final assessment','Answer all twenty questions. Your original choices remain visible in the training record. Read and explicitly acknowledge any corrective explanation before continuing.',[f'L03_final{n}' for n in range(1,21)])
 finish=sections['Finish the written course'];finish=finish[finish.index('### Practical evaluation'):]
 add('finish','Completion and separate practical qualification','Completion requires all 26 questions answered correctly or acknowledged remediation; first-answer and remediated scores remain separate.\n\n'+finish)
 c['training']=dict(lessons=lessons,questions=questions,guided=dict(steps=steps,explanations=explanations),completionMode='both',passingPercent=100,allowRetries=True,maximumAttempts=10,refresherDays=None);save(c)
def build(fid,data):
 c=base(fid);r=INV[fid];lessons=[];qs=[];ex={};steps=[]
 def lesson(suffix,title,body,qids=[]):
  lid=f'{fid}_{suffix}';lessons.append(dict(id=lid,title=title,body=body,fileIds=[],links=[]));steps.append(dict(lessonId=lid,questionIds=qids))
 def question(suffix,prompt,good,bad1,bad2,why):
  qid=f'{fid}_{suffix}';offset=len(qs)%3;opts=[bad1,bad2];opts.insert(offset,good)
  assert all(len(o)<=300 for o in opts),(fid,suffix,opts)
  qs.append(dict(id=qid,prompt=prompt,options=[dict(id=x,label=v) for x,v in zip('abc',opts)],multiple=False,correctOptionIds=['abc'[offset]]));ex[qid]=why;return qid
 rows=[]
 for line in data.strip().split('\n'):
  if not line.strip():continue
  row=[x.strip() for x in line.split('||')];assert len(row)==10,(fid,len(row),row);rows.append(row)
 assert len(rows)==6
 lesson('intro','Start here — '+c['title'],f'''# {fid}: {c['title']}

{r['purpose_and_oil_gas_value']} This course teaches the decisions needed to implement that purpose in field operations. It covers {r['policy_scope'].lower()} The examples involve fictional oilfield crews and companies; none is a real incident record or evidence of a company's implementation.

Read six substantive lessons, answer each attached knowledge check, then study two applied cases and answer the twenty final questions. Every question has three choices and one correct answer. The course records the first answer separately from any correction. Completion requires all 26 answered correctly or acknowledged remediation, including reading the specific explanation for each correction. A remediated result must never replace the original score. There is no speed requirement: take the time needed to explain the decision in your own words.

The audience includes workers who recognize gaps, supervisors who coordinate work and program owners who maintain the system. Each has a different decision boundary. An observer may report an uncertain safeguard without personally being qualified to repair it. A supervisor may coordinate a hold without being the person authorized to clear a technical prerequisite. Learn both the action and the limit on that action.

Company evidence review, practical competence and job/site authorization are separate judgments. A favorable company maturity score does not release an unsafe assignment. These lessons supply original instruction and fictional worked examples; actual technical methods, operating limits, legal applicability and authorizations must come from the competent employer/site sources. Unknown required conditions remain unverified. Do not invent a value, signature, expiry date or successful observation to fill a blank.''')
 finalids=[]
 for n,row in enumerate(rows,1):
  title,teach,scene,good,bad1,bad2,evidence,why,gap,fix=row
  qid=question('check'+str(n),scene+' What should happen next?',good,bad1,bad2,why)
  body=f'''## {title}

{teach}

### Worked oilfield example

{scene} The decision is to {good[0].lower()+good[1:].rstrip('.')}.

{why} This is a decision about the described conditions, rather than a conclusion that every related activity is unsafe. Identify which people and assignments depend on the unresolved point. Maintain the relevant restriction while the responsible person checks the facts; avoid spreading an unsupported approval to another crew or task.

### What the record must show

Useful evidence would be: {evidence} Record what was actually checked and the scope of that check. Distinguish the observation from an opinion about it. A record of the decision should allow the next responsible person to tell what is accepted, what remains unresolved and whose authority is needed. If a check has not occurred, state that it is pending. Do not convert a planned check into a completed result.

### A later challenge to the decision

During follow-up, the reviewer finds that {gap[0].lower()+gap[1:].rstrip('.')}. The appropriate correction is to {fix[0].lower()+fix[1:].rstrip('.')}. This additional fact changes what can be relied on. Preserve the earlier record and add the correction with its reason; quietly rewriting history would hide how the gap arose. Confirm that anyone relying on the earlier status receives the changed restriction before the next affected assignment.

### Applying the distinction

An implementation record and a later effectiveness check answer different questions. The first shows whether the required action occurred within the stated scope. The second examines whether its intended protection works during relevant later work. Neither an unrelated credential nor a completed form answers both questions. In this example, the follow-up should return to the actual gap described above, rather than simply asking whether the file now looks complete. A genuine unknown must remain visible until resolved by appropriate evidence.'''
  lesson('lesson'+str(n),'Lesson '+str(n)+' — '+title,body,[qid])
  finalids.append(question('final'+str(3*n-2),'For '+title.lower()+', which record best supports an implemented decision?',evidence,'A signed attendance page with no task or decision details.','A copied fictional example represented as an observed result.',why+' The selected record identifies the relevant action and its scope. Attendance and fictional material do not establish implementation.'))
  finalids.append(question('final'+str(3*n-1),'A later review finds: '+gap+' Which response addresses that specific gap?',fix,'Keep the earlier status because the original form was approved.','Delete the earlier record so no inconsistency remains.',why+' The new finding must be addressed and the original decision preserved. Approval cannot make a later contradictory fact disappear.'))
  finalids.append(question('final'+str(3*n),'Consider this proposed response: '+bad1+' Why is the taught response preferable?',why,'The original response is acceptable whenever the schedule is tight.','Company course completion automatically supplies any missing authority.',why+' Scheduling pressure and a written course result cannot supply the missing safeguard or decision authority.'))
 cases=''
 for k,indices in enumerate([(0,1,2),(3,4,5)],1):
  a,b,d=[rows[i] for i in indices]
  cases+=f'''## Applied scenario {k}: an incomplete decision chain

{a[2]} At the handover, a second issue is identified: {b[8]} The receiving supervisor has the earlier record but does not yet have evidence that the new issue was resolved. A colleague proposes the following shortcut: {d[4]} Work is due to begin on the next shift, so the supervisor needs a defensible decision that protects people and preserves a clear history.

### Worked solution — immediate decision

The first response is: {a[3]} The reason is specific: {a[7]} Determine which assignment depends on that unresolved condition. Tell the affected people the restriction and who is coordinating resolution. If there is an immediate exposure, move to a safe position and use the established warning or emergency route rather than completing records first. The supervisor must not use a favorable overall company score as a substitute for this missing decision.

### Worked solution — resolve the additional issue

For the handover finding, the next action is: {b[9]} The supporting record should show: {b[6]} This is important because {b[7][0].lower()+b[7][1:]} The receiving shift needs the actual status, not an assurance that someone intends to finish the check later. Identify the responsible role and obtain acknowledgment of the restriction. If the required authority or expertise is unavailable, the affected assignment remains unready; unrelated authorized work may be considered only after its interfaces are checked.

### Worked solution — reject the shortcut and verify the result

The proposed shortcut fails because {d[7][0].lower()+d[7][1:]} The suitable decision is: {d[3]} Evidence for review would include: {d[6]} Separate correction of the immediate problem from confirmation that the change works in later comparable conditions. A reviewer should check the actual control used and the scope represented by the evidence. If the same weakness recurs, reopen the issue and retain both the original decision and the new observation.

### What can be concluded

This solution establishes a bounded route from an identified gap to evidence and responsible acceptance. It does not establish that an assessment, clinical decision, technical test or employer authorization actually happened in a real company. The fictional case teaches how to decide and what to verify. Actual release remains with the designated employer/site authority after the applicable prerequisites are met.

'''
  finalids.append(question('final'+str(18+k),f'Applied scenario {k}: which response resolves the additional handover issue?',b[9],'Proceed on the earlier status and correct the record afterward.','Ask the receiving shift to sign away the unresolved concern.',b[7]+' A handover must convey the unresolved condition, and release depends on its appropriate resolution.'))
 lesson('scenarios','Two applied scenarios and fully worked solutions',cases)
 lesson('assessment','Final assessment — twenty questions','Answer each question individually. Apply the taught decisions to the facts given. Your first choices are retained. If an answer is wrong, read the specific explanation and explicitly acknowledge the corrected answer. A corrected score records learning after feedback; it does not overwrite the first-answer result. All twenty final questions and all six lesson checks must be completed.',finalids)
 lesson('finish','Finish — separate practical qualification',f'''## Written completion and what it proves

Completion requires all 26 answered correctly or acknowledged remediation. Both first-answer and remediated scores remain separate. Completing the guided course is evidence that you worked through its knowledge and decision questions; it is not an observed practical performance result, a legal license, a provider certification or an employer authorization. Training evidence contributes to review within its scope and validity, rather than automatically establishing the whole company program.

## What needs separate assessment

{r['learning_objectives_and_assessment']} An appropriate assessor must have the knowledge and practical experience relevant to the role being judged. The employer must identify the applicable task standard, arrange safe supervised practice and evaluate performance against that standard. Use simulation for judgment and communication where appropriate; never create hazardous exposure to make a demonstration realistic. Record whether each item was observed, met the standard, needed practice or was not assessed. A gap needs feedback, additional practice and reassessment before authorization is expanded.

The assessment should test recognition of an abnormal condition as well as routine performance. A person who can repeat a procedure but cannot identify when to stop has not demonstrated the whole task. Employer authorization should state the person, tasks, equipment or site limits, required supervision and the basis for the decision. Applicable legal, issuer, client and change-trigger requirements govern validity; this course invents no universal renewal period.

## Before actual work

Confirm current local instructions, reporting routes, emergency arrangements and the person who can resolve an operating hold. If assigned work exceeds your assessed scope, say so before accepting it. The Partner's job/site readiness decision remains separate from the company's evidence review. Preserve real records through the authorized process and protect personal information. The fictional examples in this course must never be submitted as evidence that your company performed the actions described.''')
 c['training']=dict(lessons=lessons,questions=qs,guided=dict(steps=steps,explanations=ex),completionMode='both',passingPercent=100,allowRetries=True,maximumAttempts=10,refresherDays=None);save(c)
if __name__=='__main__':build_l03()
