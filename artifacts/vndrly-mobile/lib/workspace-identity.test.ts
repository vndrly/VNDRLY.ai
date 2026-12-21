import {expect,it} from "vitest";
import {workspaceForPath,workspaceMenuKey} from "./workspace-identity";
it('keeps V/PASS selected on direct load and tab navigation',()=>{
 for(const path of ['/fast-pass','/(tabs)/fast-pass']){
  expect(workspaceForPath(path)).toBe('fast-pass');
  expect(workspaceMenuKey(workspaceForPath(path))).toBe('menu-fast-pass');
 }
});
it('identifies Ask V on selection and directly reloaded routes, independently of prior workspace',()=>{
 for(const previous of ['/site-security','/vendor-dashboard','/work-hub','/work-hub/library']){
  expect(workspaceMenuKey(workspaceForPath(previous))).not.toBe('askv');
  for(const path of ['/askv','/(tabs)/askv'])expect(workspaceMenuKey(workspaceForPath(path))).toBe('askv');
 }
});
it('preserves the existing portal identities including contextual Work Hub AskV',()=>{
 expect(workspaceForPath('/gate-admin')).toBe('workflows');
 expect(workspaceForPath('/equipment')).toBe('equipment');
 expect(workspaceMenuKey(workspaceForPath('/gate-admin'))).toBe('menu-workflows');
 expect(workspaceForPath('/site-security')).toBe('gate');
 expect(workspaceForPath('/work-hub/askv')).toBe('work-hub');
 expect(workspaceForPath('/work-hub/library')).toBe('university');
 expect(workspaceForPath('/billing-payroll')).toBe('admin');
 expect(workspaceForPath('/vendor-linked-page')).toBe('admin');
});
