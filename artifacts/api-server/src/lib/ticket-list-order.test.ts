import {expect,it} from "vitest";
import {sql} from "drizzle-orm";
import {PgDialect} from "drizzle-orm/pg-core";
import {ticketListOrder} from "./ticket-list-order";
const c={id:sql.raw('id'),created:sql.raw('created'),updated:sql.raw('updated'),site:sql.raw('site'),vendor:sql.raw('vendor'),person:sql.raw('person'),status:sql.raw('status'),approved:sql.raw('approved')};
const order=(key:string|undefined,direction='desc',history=true)=>ticketListOrder(key,direction,history,c).map(value=>new PgDialect().sqlToQuery(value).sql).join(', ');
it('orders dates and tracking numbers distinctly with stable pagination ties',()=>{
 expect(order('created')).toBe('created desc, id desc');expect(order('created','asc')).toBe('created asc, id desc');
 expect(order('ticket')).toBe('updated desc, id desc');expect(order('number','asc')).toBe('id asc, id desc');
 expect(order(undefined)).toBe('updated desc, id desc');expect(order(undefined,'desc',false)).toBe('created desc, id desc');
});
it('sorts names case-insensitively and keeps missing names last',()=>{
 expect(order('site','asc')).toBe('lower(site) asc nulls last, id desc');expect(order('fieldEmployee')).toBe('lower(person) desc nulls last, id desc');
 expect(order('daysWaiting')).toBe('approved asc nulls last, id desc');
});
