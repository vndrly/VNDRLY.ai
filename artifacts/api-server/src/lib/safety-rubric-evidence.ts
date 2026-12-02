import {createHash} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {workHubFormTemplatesTable as templates,workHubFormInstancesTable as instances,employeeCertificationsTable as certificates,vendorPeopleTable as people,vendorsTable} from '@workspace/db';
import {db} from '@workspace/db';
import {projectSafetyMaturity,type WorkHubOwner} from '@workspace/api-zod';
import {companyRequiredTraining,trainingCatalog} from './company-required-training';
export async function collectSafetyRubricEvidence(owner:WorkHubOwner){
 const training=await companyRequiredTraining(db,owner);
 const [events,actions,assessment]=await Promise.all([
 db.execute(sql`SELECT id,title,is_high_potential,is_stop_work,status FROM safety_events WHERE ${owner.type==='vendor'?sql`vendor_id=${owner.id}`:sql`partner_id=${owner.id}`} AND status IN ('submitted','under_review','resolved') ORDER BY created_at`),
 db.execute(sql`SELECT a.id,a.title,a.due_date,a.status,a.verified_at,a.event_id FROM safety_corrective_actions a JOIN safety_events e ON e.id=a.event_id WHERE ${owner.type==='vendor'?sql`e.vendor_id=${owner.id}`:sql`e.partner_id=${owner.id}`} ORDER BY a.id`),
 db.execute(sql`SELECT assessment FROM safety_maturity_assessments WHERE org_type=${owner.type} AND org_id=${owner.id}`)
 ]);
 const base=projectSafetyMaturity(assessment.rows[0]?.assessment);const floor=base.categories.find(c=>c.id==='competence')?.points??0;
 const current=Math.max(floor,training.required?10*training.completed/training.required:0);
 const gaps=new Map<string,number>();for(const r of training.requirements)if(!r.completed)gaps.set(r.familyId,(gaps.get(r.familyId)??0)+1);
 const courses=[...gaps].map(([familyId,remaining])=>{const item=training.items.get(familyId);return {familyId,title:trainingCatalog.curriculum.find(c=>c.id===familyId)?.title??familyId,remaining,href:item?`/work-hub/library/${item.record.id}`:'/work-hub/library?tab=certifications',deltaPoints:training.provisional||!item?null:Math.max(0,Math.max(floor,10*Math.min(training.required,training.completed+remaining)/Math.max(1,training.required))-current),effortMinutes:null};});
 const [librarySources,credentialSources,fleetSources]=await Promise.all([
 db.execute(sql`SELECT md5(coalesce(jsonb_agg(jsonb_build_object('id',t.id,'version',t.current_version,'metadata',t.library_metadata-'content'-'fileSnapshots') ORDER BY t.id)::text,'')) AS fingerprint FROM ${templates} t WHERE t.owner_org_type=${owner.type} AND t.owner_org_id=${owner.id}`),
 owner.type==='vendor'?db.execute(sql`SELECT md5(coalesce(jsonb_agg(jsonb_build_object('record',to_jsonb(c),'current',c.vendor_verified_at IS NOT NULL AND c.expiration_date>=CURRENT_DATE) ORDER BY c.id)::text,'')) AS fingerprint FROM ${certificates} c JOIN ${people} p ON p.id=c.employee_id WHERE p.vendor_id=${owner.id}`):Promise.resolve({rows:[]}),
 owner.type==='vendor'?db.execute(sql`SELECT md5(coalesce(fleet_ops_state::text,'')) AS fingerprint FROM ${vendorsTable} WHERE id=${owner.id}`):Promise.resolve({rows:[]})
 ]);
 const assignmentSources=await db.execute(sql`SELECT md5(coalesce(jsonb_agg(jsonb_build_object('id',i.id,'version',i.template_version,'assignment',i.assignment_metadata) ORDER BY i.id)::text,'')) AS fingerprint FROM ${instances} i JOIN ${templates} t ON t.id=i.template_id WHERE t.owner_org_type=${owner.type} AND t.owner_org_id=${owner.id}`);
 const evidenceSources={library:librarySources.rows[0]?.fingerprint,credentials:credentialSources.rows[0]?.fingerprint,fleet:fleetSources.rows[0]?.fingerprint,assignments:assignmentSources.rows[0]?.fingerprint};
 const facts={evidenceSources,required:training.required,completed:training.completed,provisional:training.provisional,requirements:training.requirements.map(r=>({userId:r.userId,membershipId:r.membershipId,familyId:r.familyId,completed:r.completed,contentVersion:r.contentVersion})),events:events.rows,actions:actions.rows};
 const groupFingerprints=Object.fromEntries(['leadership','participation','identification','controls','training','improvement','coordination'].map(group=>[group,createHash('sha256').update(JSON.stringify(group==='training'?{requirements:facts.requirements,curriculum:training.curriculum,credentials:evidenceSources.credentials,assignments:evidenceSources.assignments}:{sources:evidenceSources,events:facts.events,actions:facts.actions,services:training.services})).digest('hex')]));
 return {groupFingerprints,training:courses,fingerprint:createHash('sha256').update(JSON.stringify(facts)).digest('hex'),coverage:{required:training.required,completed:training.completed,provisional:training.provisional},critical:events.rows.filter(e=>(e.is_stop_work||e.is_high_potential)&&(e.status!=='resolved'||actions.rows.some(a=>Number(a.event_id)===Number(e.id)&&!a.verified_at))).map(e=>({id:`event:${e.id}`,title:`Review ${String(e.title)}`,reason:e.is_stop_work?'Unresolved stop-work event. Verify the required controls.':'Open high-potential event. Assess and verify controls.',href:`/safety/${e.id}`})),overdue:actions.rows.filter(a=>!a.verified_at&&a.due_date&&new Date(String(a.due_date)).getTime()<Date.now()).map(a=>({id:`action:${a.id}`,title:`Verify corrective action: ${String(a.title)}`,reason:'The recorded due date has passed and closure is not verified.',href:`/safety/${a.event_id}`}))};
}
export type RubricEvidenceContext=Awaited<ReturnType<typeof collectSafetyRubricEvidence>>;
