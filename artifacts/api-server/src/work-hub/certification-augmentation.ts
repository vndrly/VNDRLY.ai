import {and,eq,sql} from "drizzle-orm";
import {vndrlyUCatalog} from "../data/vndrly-u-catalog";
import {db,workHubFormTemplatesTable as templates,workHubFormInstancesTable as instances} from "@workspace/db";
import {AssignmentMetadataSchema,BundleDefinitionSchema,type WorkHubOwner} from "@workspace/api-zod";
import {companyLibraryPeople} from "./library-audience";

/** A company standard follows enrollment in the base certification, including later enrollments. */
export async function companyCertificationAudience(reader:Pick<typeof db,"select">,owner:WorkHubOwner,baseId:string){
  if(vndrlyUCatalog.programs.some(program=>program.id===baseId)||vndrlyUCatalog.courses.some(course=>course.id===baseId)){
    const people=await companyLibraryPeople(reader,owner);
    const assigned=await reader.select({userId:sql<number>`user_id`,sources:sql<string[]>`sources`,courseId:sql<string>`course_id`}).from(sql`vndrly_u_assignments`).where(sql`owner_type=${owner.type} AND owner_id=${owner.id}`);
    return people.filter(person=>assigned.some(row=>row.userId===person.userId&&(row.courseId===baseId||Array.isArray(row.sources)&&row.sources.includes(baseId))));
  }
  const [base]=await reader.select().from(templates).where(and(eq(templates.id,baseId),eq(templates.ownerOrgType,owner.type),eq(templates.ownerOrgId,owner.id))).limit(1);
  const bundle=BundleDefinitionSchema.safeParse(base?.bundleDefinition);
  if(!bundle.success&&(base?.libraryMetadata as any)?.kind!=="training")return [];
  const people=await companyLibraryPeople(reader,owner);
  const assignments=await reader.select({userId:instances.assigneeUserId,templateId:instances.templateId,metadata:instances.assignmentMetadata}).from(instances).innerJoin(templates,eq(templates.id,instances.templateId)).where(and(eq(templates.ownerOrgType,owner.type),eq(templates.ownerOrgId,owner.id)));
  return people.filter(person=>{
    const active=assignments.flatMap(row=>{const parsed=AssignmentMetadataSchema.safeParse(row.metadata);return row.userId===person.userId&&parsed.success&&parsed.data.membershipId===person.membershipId&&!['cancelled','exempted'].includes(parsed.data.status)?[{...row,assignment:parsed.data}]:[];});
    return active.some(row=>row.templateId===baseId||row.assignment.bundleId===baseId)||bundle.success&&bundle.data.entries.length>0&&bundle.data.entries.every(entry=>active.some(row=>row.templateId===entry.templateId&&row.assignment.contentVersion===entry.contentVersion));
  });
}
