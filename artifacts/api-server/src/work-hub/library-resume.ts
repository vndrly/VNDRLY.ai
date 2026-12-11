import {and,eq,inArray,sql} from 'drizzle-orm';
import {db,workHubFormSubmissionsTable as submissions} from '@workspace/db';
import {type LibraryActor} from './library-core';
import {employeeChecklist} from './library-assignments';
import {catalogTrainingState} from './catalog-training';
import onlineInstruction from '../data/online-instruction.json';

export type ResumableCourse = {title:string;href:string;lastWorkedAt:string};
export function latestResumableCourse(courses:ResumableCourse[]) {
  return courses.filter(course=>Number.isFinite(Date.parse(course.lastWorkedAt)))
    .sort((a,b)=>Date.parse(b.lastWorkedAt)-Date.parse(a.lastWorkedAt))[0]??null;
}

/** Both sources enforce the signed-in user and active company/membership. */
export async function resumeLibraryCourse(actor:LibraryActor) {
  const [personal,catalog]=await Promise.all([employeeChecklist(actor),catalogTrainingState(actor)]);
  const active=personal.items.filter(item=>item.kind==='training' &&
    (item.assignment.status==='in_progress'||item.examPending));
  const history=active.length?await db.select({instanceId:submissions.instanceId,
    lastWorkedAt:sql<string>`max(${submissions.submittedAt})`}).from(submissions)
    .where(and(eq(submissions.submittedById,actor.userId),inArray(submissions.instanceId,active.map(item=>item.instanceId))))
    .groupBy(submissions.instanceId):[];
  const candidates:ResumableCourse[]=history.flatMap(row=>{
    const item=active.find(item=>item.instanceId===row.instanceId);
    return item?[{title:item.title,href:item.href,lastWorkedAt:new Date(row.lastWorkedAt).toISOString()}]:[];
  });
  for(const row of catalog.assignments) {
    const id=String(row.courseId),course=catalog.courses.find(course=>course.id===id);
    const instruction=onlineInstruction.courses.find(course=>course.id===id);
    const saved=(row.progress as {instruction?:{version:string;updatedAt:string}}|null)?.instruction;
    if(!course||course.completedAt||course.percent>=100||!saved||!instruction||saved.version!==instruction.version)continue;
    candidates.push({title:course.title,href:`/work-hub/course/${encodeURIComponent(id)}?resume=1`,lastWorkedAt:saved.updatedAt});
  }
  return {course:latestResumableCourse(candidates)};
}
