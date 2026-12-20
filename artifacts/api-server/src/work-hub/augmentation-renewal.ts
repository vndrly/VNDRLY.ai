import {and,eq,inArray,sql} from "drizzle-orm";
import {db,workHubFormTemplatesTable as templates,workHubFormInstancesTable as instances} from "@workspace/db";
import {AssignmentMetadataSchema,BundleDefinitionSchema,type WorkHubOwner} from "@workspace/api-zod";
import {vndrlyUCatalog} from "../data/vndrly-u-catalog";
/** Dates are recorded by assessors as calendar days, so cycle boundaries use the same precision. */
export async function augmentationRenewalStarts(reader:Pick<typeof db,"select">,owner:WorkHubOwner,baseId:string){
 const starts:Record<string,string>={};
 const add=(user:number,value:unknown)=>{if(typeof value!=="string"&&!(value instanceof Date))return;const date=new Date(value);if(!Number.isFinite(date.getTime()))return;date.setUTCHours(0,0,0,0);const key=String(user),next=date.toISOString();if(!starts[key]||starts[key]<next)starts[key]=next;};
 const program=vndrlyUCatalog.programs.find(item=>item.id===baseId),course=vndrlyUCatalog.courses.find(item=>item.id===baseId);
 if(program||course){
  const rows=await reader.select({userId:sql<number>`user_id`,assignedAt:sql<Date>`assigned_at`,progress:sql<any>`progress`}).from(sql`vndrly_u_assignments`).where(sql`owner_type=${owner.type} AND owner_id=${owner.id} AND course_id IN (${sql.join((program?.courseIds??[baseId]).map(id=>sql`${id}`),sql`,`)})`);
  for(const row of rows){add(row.userId,row.assignedAt);add(row.userId,row.progress?.instruction?.startedAt);}
  if(program){const awards=await reader.select({userId:sql<number>`user_id`,progress:sql<any>`progress`}).from(sql`vndrly_u_certifications`).where(sql`owner_type=${owner.type} AND owner_id=${owner.id} AND program_id=${baseId}`);for(const row of awards){const award=row.progress?.profileRecord??row.progress?.credential;if(award?.expiresAt){add(row.userId,award.awardedAt);if(Date.parse(award.expiresAt)<=Date.now())add(row.userId,award.expiresAt);}}}
  return starts;
 }
 if(!/^[0-9a-f-]{36}$/i.test(baseId))return starts;
 const [base]=await reader.select().from(templates).where(and(eq(templates.id,baseId),eq(templates.ownerOrgType,owner.type),eq(templates.ownerOrgId,owner.id))).limit(1);
 const bundle=BundleDefinitionSchema.safeParse(base?.bundleDefinition),ids=bundle.success?bundle.data.entries.map(item=>item.templateId):[baseId];
 if(!ids.length)return starts;
 const rows=await reader.select({userId:instances.assigneeUserId,metadata:instances.assignmentMetadata}).from(instances).where(inArray(instances.templateId,ids));
 for(const row of rows){if(row.userId===null)continue;const parsed=AssignmentMetadataSchema.safeParse(row.metadata);if(!parsed.success||["cancelled","exempted"].includes(parsed.data.status))continue;add(row.userId,parsed.data.assignedAt);if(parsed.data.refresherDueAt&&Date.parse(parsed.data.refresherDueAt)<=Date.now())add(row.userId,parsed.data.refresherDueAt);}
 return starts;
}
