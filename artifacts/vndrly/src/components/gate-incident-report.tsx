import {ShieldAlert} from "lucide-react";
import { useState } from "react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import SafetyReportPage from "@/pages/safety-report";

const incidentShield = `${import.meta.env.BASE_URL}images/status-shield-red.png`;

export function GateIncidentReport({ siteId, stationId, sites, gates, onSubmitted, mini = false }: { mini?: boolean; siteId: string; stationId?: string; sites: {id:number;name:string}[]; gates?: {id:string;siteId:number;name:string}[]; onSubmitted?: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    {mini ? <SiteComMiniButton className="ml-auto shrink-0" active icon={<ShieldAlert aria-hidden="true" />} aria-label="Report incident" title="Report incident" data-gate-report-incident onClick={() => setOpen(true)} /> : <ProfileActionButton className="ml-auto shrink-0" data-gate-report-incident onClick={() => setOpen(true)}>
      <img src={incidentShield} alt="" width={24} height={24} style={{ display: "block", flexShrink: 0, width: 24, height: 24, objectFit: "contain" }} />Report incident
    </ProfileActionButton>}
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" modalChrome data-native-gate-incident="1" className="!w-full sm:!max-w-xl">
        <SheetHeader><SheetTitle className="flex items-center gap-2"><ShieldAlert size={20}/>Report incident</SheetTitle>
          <SheetDescription>Submit a safety report to start the safety response process.</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto p-4">
          {open && <SafetyReportPage embedded nativeGateIncident initialSiteId={siteId} initialGateId={stationId} siteOptions={sites} gateOptions={gates} onSubmitted={() => { setOpen(false); onSubmitted?.(); }} />}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}
