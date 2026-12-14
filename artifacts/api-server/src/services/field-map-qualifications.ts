import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { evaluateMapQualificationEvidence } from "./gate-map-compliance";

type Worker = {employeeId:number;ticketId?:number;activeTicket?:{ticketId:number}|null};
export type FieldMapQualification = {color:"green"|"amber"|"red"|"unknown";reasons:string[];evaluatedAt:string};
/** Input is the already authorized map projection, not a client-supplied worker list. */
export async function withFieldMapQualifications<T extends Worker>(workers:T[]):Promise<Array<T & {qualification:FieldMapQualification}>> {
  if (!workers.length) return [];
  const at = new Date();
  const pairs = workers.map(worker=>({employee_id:worker.employeeId,ticket_id:worker.ticketId ?? worker.activeTicket?.ticketId ?? null}));
  const result = await db.execute(sql`
    select vp.id as employee_id,t.id as ticket_id,
      coalesce(w.required_certifications,'{}') || coalesce(w.blocking_certifications,'{}') as required,
      coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'expirationDate',c.expiration_date,'verified',c.vendor_verified_at is not null))
        from employee_certifications c where c.employee_id=vp.id and c.deleted_at is null),'[]'::jsonb) as certificates,
      coalesce((select jsonb_agg(jsonb_build_object('programId',a.program_id,'progress',a.progress)) from vndrly_u_certifications a where a.owner_type='vendor' and a.owner_id=t.vendor_id and a.user_id=vp.user_id),'[]'::jsonb) as awards,
      coalesce((select jsonb_agg(jsonb_build_object('details',l.details,'verified',l.verified_at is not null)) from employee_licenses l where l.employee_id=vp.id and l.deleted_at is null),'[]'::jsonb) as licenses
    from jsonb_to_recordset(${JSON.stringify(pairs)}::jsonb) requested(employee_id integer,ticket_id integer)
    join tickets t on t.id=requested.ticket_id
    join vendor_people vp on vp.id=requested.employee_id and vp.vendor_id=t.vendor_id and vp.is_active=true and vp.deleted_at is null
    join work_types w on w.id=t.work_type_id
    where t.field_employee_id=vp.id or exists(select 1 from ticket_crew tc where tc.ticket_id=t.id and tc.employee_id=vp.id and tc.removed_at is null)
  `);
  const rows = result.rows as Array<{employee_id:number;ticket_id:number;required:string[];certificates:Array<{name:string;expirationDate:string|null;verified:boolean}>;awards:Array<{programId:string;progress:any}>;licenses:Array<{details:Record<string,any>;verified:boolean}>}>;
  return workers.map(worker=>{
    const ticketId=worker.ticketId ?? worker.activeTicket?.ticketId;
    const row=rows.find(row=>row.employee_id===worker.employeeId && row.ticket_id===ticketId);
    return {...worker,qualification:{...(row ? evaluateMapQualificationEvidence(row,at)
      : {color:"unknown" as const,reasons:["Current job qualification evidence unavailable"]}),evaluatedAt:at.toISOString()}};
  });
}
