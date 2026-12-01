import { useState } from "react";
import StatusShield from "@/components/status-shield";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import SafetyReportPage from "@/pages/safety-report";

export function GateIncidentReport({ siteId, stationId, sites, gates, onSubmitted }: { siteId: string; stationId?: string; sites: {id:number;name:string}[]; gates?: {id:string;siteId:number;name:string}[]; onSubmitted?: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <ProfileActionButton className="ml-auto shrink-0" data-gate-report-incident onClick={() => setOpen(true)}>
      <StatusShield status="red" label="" />Report incident
    </ProfileActionButton>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" modalChrome data-native-gate-incident="1" className="!w-full sm:!max-w-xl">
        <SheetHeader><SheetTitle>Report incident</SheetTitle>
          <SheetDescription>Submit a safety report to start the safety response process.</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto p-4">
          {open && <SafetyReportPage embedded nativeGateIncident initialSiteId={siteId} initialGateId={stationId} siteOptions={sites} gateOptions={gates} onSubmitted={() => { setOpen(false); onSubmitted?.(); }} />}
        </div>
      </SheetContent>
    </Sheet>
  </>;
}
