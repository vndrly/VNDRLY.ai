/** Calendar dates stay on their labeled day; timestamp values use the local zone. */
export function formatDate(value:string|number|Date|null|undefined):string {
 if(value==null||value==='')return '—';
 let date:Date;
 const calendar=typeof value==='string'?/^(\d{4})-(\d{2})-(\d{2})$/.exec(value):null;
 if(calendar){const year=Number(calendar[1]),month=Number(calendar[2]),day=Number(calendar[3]);date=new Date(year,month-1,day);if(date.getFullYear()!==year||date.getMonth()!==month-1||date.getDate()!==day)return '—';}
 else date=value instanceof Date?value:new Date(value);
 return Number.isNaN(date.getTime())?'—':date.toLocaleDateString();
}
