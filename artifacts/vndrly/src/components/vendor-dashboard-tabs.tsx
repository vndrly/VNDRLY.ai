import { Pill } from "@/components/work-hub/library/editor-controls";

export function VendorDashboardTabs({value,onValueChange}:{value:string;onValueChange:(value:string)=>void}) {
  return <div className="library-toolbar" data-testid="vendor-dashboard-tabs"><div style={{display:"flex",flexDirection:"row",flexWrap:"wrap",gap:12}}>
    {[['profile','Vendor profile'],['safety','Safety program'],['catalog','Service catalog finder'],['staffing','Staffing'],['history','Ticket history']].map(([key,label])=><Pill key={key} color="brand" solid={value===key} onPress={()=>onValueChange(key)}>{label}</Pill>)}
  </div></div>;
}
