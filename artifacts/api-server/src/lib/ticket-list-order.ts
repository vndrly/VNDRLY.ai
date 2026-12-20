import { asc, desc, sql, type SQLWrapper } from "drizzle-orm";

type Columns = Record<"id"|"updated"|"created"|"site"|"vendor"|"person"|"status"|"approved",SQLWrapper>;
/** Stable database ordering is applied before LIMIT/OFFSET. */
export function ticketListOrder(sortBy:string|undefined,sortDir:string|undefined,allHistory:boolean,c:Columns) {
  if(!sortBy)return [desc(allHistory?c.updated:c.created),desc(c.id)];
  const ascending=sortDir==='asc';
  const order=ascending?asc:desc;
  if(sortBy==='daysWaiting')return [ascending?sql`${c.approved} desc nulls last`:sql`${c.approved} asc nulls last`,desc(c.id)];
  const text=({site:c.site,vendor:c.vendor,fieldEmployee:c.person,status:c.status} as Record<string,SQLWrapper>)[sortBy];
  if(text)return [ascending?sql`lower(${text}) asc nulls last`:sql`lower(${text}) desc nulls last`,desc(c.id)];
  const column=({ticket:c.updated,created:c.created,number:c.id} as Record<string,SQLWrapper>)[sortBy]??c.updated;
  return [order(column),desc(c.id)];
}
