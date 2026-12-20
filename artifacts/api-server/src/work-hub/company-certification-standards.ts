import {and,eq,sql} from "drizzle-orm";
import {randomUUID} from "node:crypto";
import {vndrlyUCatalog} from "../data/vndrly-u-catalog";
import {db,workHubFileLibraryTable as records} from "@workspace/db";
import type {WorkHubOwner} from "@workspace/api-zod";
import type {LibraryTx} from "./library-core";
import {companyCertificationAudience} from "./certification-augmentation";
import {assignRepositoryCourses} from "./repository-certifications";

export async function applyCompanyCertificationStandards(tx:LibraryTx,owner:WorkHubOwner,onlyUserId?:number){
  const standards=await tx.select().from(records).where(and(eq(records.orgType,owner.type),eq(records.orgId,owner.id),eq(records.kind,"vendor_augmentation")));
  let assigned=0;
  for(const standard of standards.filter(row=>row.data.companyWide===true)){
    const people=(await companyCertificationAudience(tx,owner,String(standard.data.baseItemId))).filter(person=>!onlyUserId||person.userId===onlyUserId);
    if(!people.length)continue;
    const ids=(standard.data.courseIds??[]) as string[];
    const canonical=ids.filter(id=>vndrlyUCatalog.courses.some(course=>course.id===id));
    assigned+=await assignRepositoryCourses(tx,owner,ids.filter(id=>!canonical.includes(id)),people,{userId:standard.createdBy},standard.data.renewalMonths as number|null);
    for(const person of people)for(const id of canonical){
      const created=await tx.execute(sql`INSERT INTO vndrly_u_assignments(id,owner_type,owner_id,user_id,course_id,sources,assigned_by) VALUES(${randomUUID()},${owner.type},${owner.id},${person.userId},${id},${JSON.stringify([String(standard.data.baseItemId),`augmentation:${standard.id}`])}::jsonb,${standard.createdBy}) ON CONFLICT(owner_type,owner_id,user_id,course_id) DO NOTHING RETURNING id`);
      assigned+=created.rows.length;
    }
  }
  return assigned;
}

/** Company-only extensions; the shared VNDRLY/U catalog stays unchanged. */
export async function companyCertificationPrograms(reader:Pick<typeof db,"select">,owner:WorkHubOwner){
  const standards=await reader.select().from(records).where(and(eq(records.orgType,owner.type),eq(records.orgId,owner.id),eq(records.kind,"vendor_augmentation")));
  return vndrlyUCatalog.programs.map(program=>({...program,hasCourseAugmentations:standards.some(row=>row.data.definitionOnly&&vndrlyUCatalog.courses.some(course=>course.id===row.data.baseItemId)),companyAugmented:standards.some(row=>row.data.companyWide===true&&row.data.baseItemId===program.id),courseIds:[...new Set([...program.courseIds,...standards.filter(row=>row.data.companyWide===true&&row.data.baseItemId===program.id).flatMap(row=>(row.data.courseIds as string[]??[]).filter(id=>vndrlyUCatalog.courses.some(course=>course.id===id)))])]}));
}
