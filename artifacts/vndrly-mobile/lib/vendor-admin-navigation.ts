import type {AppNavigationItem} from "./app-navigation";
export function vendorAdminNavigation({admin,office,vendorId,c}:{admin:boolean;office:boolean;vendorId:number|null|undefined;c:(en:string,es:string)=>string}):AppNavigationItem[] {
  const item=(key:string,href:string,label:string,icon:string):AppNavigationItem=>({key,href,label,icon,kind:"standard"});
  return admin ? [
    item("vendor-dashboard", "/vendor-dashboard", c("Vendor Dashboard", "Panel del proveedor"), "settings"),
    item("vendor-company", "/vendor-company", c("Vendor Profile", "Perfil del proveedor"), "briefcase"),
    item("vendor-catalog", "/vendor-catalog", c("Services & Rates", "Servicios y tarifas"), "shopping-bag"),
    item("field-employees", "/field-employees", c("Employees", "Empleados"), "users"),
    item("mapping", "/mapping", c("Mapping", "Mapeo"), "map"),
    item("tickets", "/tickets", c("Ticket Tracking", "Seguimiento de tickets"), "file-text"),
    item("tasks-crews", "/admin/tasks-crews", c("Tasks & Crews", "Tareas y cuadrillas"), "users"),
    ...(office ? [
      item("billing", "/billing-payroll?section=billing", c("Billing", "Facturación"), "file-text"),
      item("payroll", "/billing-payroll?section=payroll", c("Payroll", "Nómina"), "dollar-sign"),
    ] : []),
    ...(vendorId ? [item("analytics", "/vendor-admin?section=analytics", c("Analytics", "Análisis"), "bar-chart-2")] : []),
    ...(office ? [item("import-export", "/import-export", c("Import & Export", "Importar y exportar"), "repeat")] : []),
    item("reports", "/vendor-admin?section=reports", c("Reports", "Informes"), "book-open"),
    item("gate-admin", "/gate-admin", c("Workflows", "Flujos"), "list"),
  ] : [];
}
