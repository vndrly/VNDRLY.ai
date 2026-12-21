export type Workspace = "askv" | "university" | "admin" | "work-hub" | "gate" | "equipment" | "workflows" | "fast-pass";
export function workspaceForPath(path:string):Workspace {
 if(path === "/fast-pass" || path === "/(tabs)/fast-pass") return "fast-pass";
 if(path === "/gate-admin") return "workflows";
 if(path === "/equipment" || path.startsWith("/work-hub/assets")) return "equipment";
 if(path === "/admin/tasks-crews") return "admin";
 if(path === "/askv" || path === "/(tabs)/askv") return "askv";
 if(["/work-hub/library","/work-hub/training","/work-hub/course","/work-hub/certifications","/work-hub/my-assignments"].some(page=>path.startsWith(page))) return "university";
 if(["/vendor-admin","/billing-payroll","/import-export","/vendor-dashboard","/vendor-linked-page","/vendor-company","/field-employees","/mapping","/tickets","/tracking","/vendor-catalog","/gate-admin"].some(page=>path===page||path.startsWith(`${page}/`))) return "admin";
 if(path === "/work-hub" || path.startsWith("/work-hub/")) return "work-hub";
 return "gate";
}
export function workspaceMenuKey(workspace:Workspace) {
 return workspace === "askv" ? "askv" : workspace === "university" ? "menu-university" : `menu-${workspace}`;
}
