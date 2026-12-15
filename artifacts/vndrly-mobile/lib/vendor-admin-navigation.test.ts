import {describe,expect,it} from 'vitest';
import {vendorAdminNavigation} from './vendor-admin-navigation';
import {isGateReleasePath} from './gate-release';
const c=(en:string)=>en;
describe('vendor Admin navigation',()=>{
 it('retains the existing vendor pages and restored finance, analytics, transfers and reports once',()=>{
  const items=vendorAdminNavigation({admin:true,office:true,vendorId:42,c});
  expect(items.map(item=>item.label)).toEqual(['Vendor Dashboard','Vendor Profile','Services & Rates','Employees','Mapping','Ticket Tracking','Tasks & Crews','Billing','Payroll','Analytics','Import & Export','Reports','Workflows']);
  expect(new Set(items.map(item=>item.key)).size).toBe(items.length);
  expect(new Set(items.map(item=>item.href)).size).toBe(items.length);
  expect(items.every(item=>isGateReleasePath(item.href))).toBe(true);
  expect(items.some(item=>item.href.startsWith('/work-hub'))).toBe(false);
 });
 it('retains office restrictions and does not expose another vendor analytics destination',()=>{
  expect(vendorAdminNavigation({admin:false,office:false,vendorId:42,c})).toEqual([]);
  const restricted=vendorAdminNavigation({admin:true,office:false,vendorId:null,c});
  expect(restricted.some(item=>['billing','payroll','import-export','analytics'].includes(item.key))).toBe(false);
  expect(restricted.map(item=>item.key)).toContain('reports');
 });
});
