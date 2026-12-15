import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Original decision scenarios mapped to the existing H01-H10 authored chapters.
// These assess online knowledge; equipment demonstrations remain separately assessed.
const rows=[
['H01','A wastewater pit is being agitated next to a delivery point. Who may be exposed?','Nearby support workers as well as process workers','Only the person operating the agitator','Nobody outdoors','Exposure follows release pathways, not job titles.'],
['H01','A driver cannot smell a previously noticeable odor. What establishes clearance?','The site monitoring and authorized clearance process','The disappearance of odor','A second person also smelling nothing','Smell is unreliable and cannot establish a safe atmosphere.'],
['H01','A sour-service pipe shows damage before maintenance. What should a worker do?','Report and hold dependent work for qualified assessment','Hammer it to check strength','Tighten it while it leaks','Containment damage can create a release; workers do not improvise repairs.'],
['H01','A crew is above a low spot and assumes H2S cannot reach them. Is that sound?','No; release conditions and air movement still require assessment','Yes; H2S always stays below them','Yes; height replaces monitoring','Density alone cannot predict a safe boundary.'],
['H02','A monitor alarms before a posted exposure reference is reached. What governs the worker response?','The assigned alarm and evacuation plan','Waiting for the reference concentration','Waiting for symptoms','An exposure reference is not permission to delay a protective alarm response.'],
['H02','An eight-hour average is low after a brief high exposure. What follows?','Short-duration constraints still need separate evaluation','Every short exposure is acceptable','The average cancels the alarm','Time averaging does not erase a ceiling or short-duration constraint.'],
['H02','A worker feels better after suspected exposure. What is appropriate?','Obtain the appropriate medical response and report the exposure','Return immediately because symptoms resolved','Delete the incident entry','Improvement does not establish that medical evaluation is unnecessary.'],
['H02','What does the NIOSH 100 ppm IDLH value mean for an unqualified worker?','A severe hazard reference, not an entry authorization','Permission to work below 100 without controls','The universal setting for every personal alarm','IDLH is not a universal alarm setting or a safe-entry threshold.'],
['H03','A trained worker transfers to an unfamiliar facility. What must be resolved before dependent work?','Its actual alarms, routes, equipment and response authority','Only the old certificate date','Nothing if the equipment looks familiar','General training does not supply facility-specific arrangements.'],
['H03','A closed-system job changes to opening a vessel. What is the next decision?','Stop for reassessment of the changed release potential','Use the unchanged briefing automatically','Let schedule pressure decide','Changed scope can invalidate previous controls and authorization.'],
['H03','An H2S course is complete. Does that alone authorize permit-space entry?','No; the actual entry program and authorization still apply','Yes; every atmospheric hazard is covered','Yes if the worker signs a waiver','A course credential does not replace permit-space requirements.'],
['H03','The escape route briefing is missing. Which response fits the worker role?','Resolve it with the responsible site authority before dependent work','Invent a route while starting work','Use a route from another facility','Unresolved protective arrangements require resolution, not assumptions.'],
['H04','Burning sour gas leaves no H2S response on one sensor. What remains relevant?','Sulfur dioxide and other combustion hazards','No atmospheric hazards','Only visible smoke','Combustion can produce sulfur dioxide; one sensor does not assess all hazards.'],
['H04','A required ventilation control fails during a task. What should happen?','Stop affected work and obtain authorized reassessment','Continue with a coworker watching','Increase the personal alarm setting','A failed required control invalidates reliance on the original arrangement.'],
['H04','Which is a preferable control when approved for the task?','Preventing release through an engineered closed arrangement','Relying only on worker smell','Choosing PPE before considering source control','The control hierarchy addresses the source before relying solely on PPE.'],
['H04','A worker proposes igniting a leak to remove H2S. What is appropriate?','Reject the improvised action and activate the site response','Approve it if a personal detector is ready','Try it from farther away','Ignition creates additional hazards and is not a worker improvisation.'],
['H05','A detector fails its prescribed response check. What should the worker do?','Remove it from reliance and obtain approved correction or replacement','Use it because its screen turns on','Silence the fault and start work','An illuminated display does not prove sensor response.'],
['H05','What does a bump or functional check establish?','Response to the specified test challenge under its procedure','A complete calibration in every case','A guarantee that the work atmosphere is safe','Functional checks and calibration have different purposes.'],
['H05','Clothing covers the detector inlet. What matters?','The monitored air must reach the sensor as instructed','Only whether the display is visible','Whether a phone receives readings','Placement and unobstructed sampling are part of the monitoring system.'],
['H05','A remote phone display loses connection. How should the worker respond?','Follow the failure arrangement and verify required local protection','Assume the last displayed value is current','Treat signal loss as zero gas','Communications loss is not a measurement or clearance.'],
['H06','An escape-only respirator is available. What is its boundary?','Escape as trained, not searching or rescue entry','Rescue entry if the trip is short','Routine work until its supply ends','Escape equipment does not authorize rescue or ordinary work in the hazard.'],
['H06','Does a user seal check replace a required fit test?','No; they serve different purposes','Yes if performed twice','Yes with a supervisor watching','A donning seal check does not create a fit-test record.'],
['H06','A worker has only read generic respirator instructions. Is equipment competence established?','No; actual-device training and applicable prerequisites are required','Yes for every facepiece','Yes if another worker owns the same model','Reading is not a demonstrated device-specific skill.'],
['H06','Can a knowledge exam establish medical clearance for respirator use?','No; the applicable respiratory program determines prerequisites','Yes at a high enough score','Yes if the worker has no symptoms','Knowledge results do not establish medical suitability.'],
['H07','The normal muster route is declared unsafe during an alarm. What should the worker use?','The approved safe alternate under the response plan','The normal route regardless of the hazard','The shortest route without assessment','Use trained arrangements and a safe approved alternate.'],
['H07','A coworker collapses inside a potentially contaminated area. What is the safe worker action?','Activate trained rescue from safety without unprotected entry','Run in while holding breath','Send an untrained buddy inside','Unprotected rescue can create additional casualties.'],
['H07','At muster, a coworker is missing. What should be reported?','Their last confirmed location and the uncertainty','An invented current location','That they must have left the site','Report facts; a last-known location is not a current confirmed position.'],
['H07','An alarm stops while the crew is leaving. What does that establish?','No all-clear; continue the planned protective response','Automatic permission to return','Proof that gas dispersed','Silence may result from device failure and is not authorized clearance.'],
['H08','A supervisor says the area is probably fine after an event. What is required for return?','Designated all-clear and renewed work authorization','Informal reassurance alone','A vote among the crew','Restart follows the designated authority and verified readiness.'],
['H08','The peak reading was not observed. How should it be recorded?','Not observed, with device identity for authorized record retrieval','Zero','A guessed value matching yesterday','Preserve factual uncertainty rather than invent measurements.'],
['H08','An incident reveals a worker misunderstood an alarm. What should follow?','Targeted refresher and reassessment before dependent work','Only resetting the detector','Waiting until the next annual date','Demonstrated gaps can trigger earlier retraining.'],
['H08','A detector is repaired after an incident. Is the job automatically ready?','No; reassess the full work and protective arrangement','Yes; repair closes every issue','Yes if production needs it','Repairing one component does not establish full restart readiness.'],
['H09','The assigned escape unit is locked away but the detector is ready. Is the arrangement complete?','No; resolve access and suitability before dependent work','Yes; detection provides breathing protection','Yes if the cabinet is nearby','Detection and breathing protection have different functions.'],
['H09','A worker changes from a facepiece to a hood. What must be verified?','Actual model instructions, applicable prerequisites and demonstrated use','Only the previous facepiece result','Only the hood color','Device changes require the relevant equipment-specific preparation.'],
['H09','How should nominal escape-device duration be treated?','A device limitation, not guaranteed time to remain in danger','A safe work allowance','A reason to delay withdrawal','Protection duration depends on the actual equipment and use; withdraw promptly as trained.'],
['H09','A training escape unit has a damaged seal. What is appropriate?','Stop the demonstration and obtain suitable training equipment','Award the endorsement from a description','Use it because it contains no gas','Never invent a performance result when equipment is unsuitable.'],
['H10','A learner dons correctly but goes to an unsafe route. Is integrated response demonstrated?','No; route, protection and accountability must also be demonstrated','Yes; donning is the only criterion','Yes if the response is fast','Integrated response includes movement and reporting, not donning alone.'],
['H10','After reaching safety with escape-only equipment, may a worker return to search?','No; activate the trained response and remain accountable','Yes if supply remains','Yes with another untrained worker','Escape-only equipment does not authorize a rescue search.'],
['H10','When may protection be removed during an actual escape?','Only according to the trained device and site safe-area instructions','As soon as the alarm is quiet','Whenever it feels uncomfortable','Do not improvise removal while still in the affected area.'],
['H10','What belongs in the post-escape report?','Observed warning, location, people unaccounted for and equipment used','An unsupported declaration that the area is clear','Only the time the worker went home','Accurate reporting supports accountability and controlled recovery.'],
];
export function h2sDefinitions(catalog){
 const source=readFileSync(new URL('../certifications-115/catalog-materials/VUC003.md',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const checks=[];
 for(const m of source.matchAll(/### (H\d{2}-L\d)\n\n([\s\S]*?)(?=\n### |\n## |$)/g)){
  const options=[...m[2].matchAll(/^([A-D])\. (.+)$/gm)];if(options.length!==4)continue;
  const key=source.match(new RegExp('\\*\\*'+m[1]+': ([A-D]) [^\n]+\n\n([^\n]+)'));assert(key,m[1]);
  checks.push({id:m[1],prompt:m[2].split('\n\n')[0],options:options.map(x=>x[2]),answer:key[1].charCodeAt(0)-65,feedback:key[2]});
 }
 assert.equal(checks.length,16);
 const courses=[];
 for(const c of catalog.courses.filter(c=>/^(VUC003|VUC051)-/.test(c.id))){
  const sessions=c.content.training.lessons.map((l,i)=>{
   const domain=l.title.match(/^(H\d{2}) —/)?.[1];
   const mapped=domain?checks.filter(q=>q.id.startsWith(domain)).map(q=>({...q,id:c.id+'-'+q.id})):[];
   // H09/H10 use the original equipment/response cases as formative decisions.
   if(domain&&!mapped.length)for(const [j,r] of rows.filter(r=>r[0]===domain).slice(0,2).entries())mapped.push({id:c.id+'-'+domain+'-L'+j,prompt:r[1],options:r.slice(2,5),answer:0,feedback:r[5]});
   return {id:c.id+'-S'+(i+1),title:l.title,minutes:Math.max(2,Math.ceil(l.body.split(/\s+/).length/150)+mapped.length),objective:'Explain the decisions in this section and apply them within the worker role. Online study does not record a hands-on equipment endorsement.',instruction:l.body,checks:mapped};
  });
  courses.push({id:c.id,title:c.title,sessions});
 }
 const exams=['VUC003','VUC051'].map(programId=>({programId,passingPercent:80,questions:rows.filter(r=>programId==='VUC051'||!['H09','H10'].includes(r[0])).map((r,i)=>{
  const correct=i%3,options=r.slice(2,5);for(let n=0;n<correct;n++)options.unshift(options.pop());
  return {id:programId+'-F'+String(i+1).padStart(2,'0'),domain:r[0],prompt:r[1],options,correct,explanation:r[5]};
 })}));
 assert.equal(courses.length,10);assert.equal(exams[0].questions.length,32);assert.equal(exams[1].questions.length,40);
 return {courses,exams};
}
