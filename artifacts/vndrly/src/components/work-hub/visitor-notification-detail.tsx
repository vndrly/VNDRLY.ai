import { useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Image } from "lucide-react";
import { ModalDismissButton } from "@/components/modal-dismiss-button";
import ContentPaneBackLink from "@/components/content-pane-back-link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { type VisitorDetail, visitsApi } from "@/lib/visits-api";
import { WorkHubMiniCardButton } from "./chrome";
import { formatCallTime } from "./calls";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
import { demoVisitRecord } from "./demo-visit-data";
export { demoVisitRecord } from "./demo-visit-data";
type Photo = { label: string; url: string };

function visitPhotos(visit: VisitorDetail): Photo[] {
  const photos: Photo[] = [];
  const add = (label: string, path: string | null | undefined) => {
    if (!path) return;
    const url = path.startsWith("/objects/") ? `${base}/api/storage${path}`
      : path.startsWith("/api/storage/objects/") ? `${base}${path}` : null;
    if (url && !photos.some(photo => photo.url === url)) photos.push({ label, url });
  };
  add("Entrance photo", visit.vehiclePhotoUrl);
  add("Tag photo", visit.platePhotoUrl);
  for (const image of visit.gateCapture?.images ?? []) {
    const label = image.phase === "exit" ? "Exit photo" : image.kind === "vehicle" ? "Entrance photo" : "Tag photo";
    add(label, image.objectPath);
  }
  return photos;
}

export function VisitorNotificationDetail({ visitId, sample, fallback, date }: {
  visitId: number | null;
  sample: boolean;
  fallback: string;
  date: ReactNode;
}) {
  const [openPhotos, setOpenPhotos] = useState<{ items: Photo[]; index: number } | null>(null);
  const photoTrigger = useRef<HTMLButtonElement>(null);
  const photo = openPhotos?.items[openPhotos.index];
  const query = useQuery({
    queryKey: ["visit", visitId],
    queryFn: () => visitsApi.get(visitId!),
    enabled: visitId !== null && !sample,
    retry: false,
  });
  const visit = query.data;
  const fields = sample ? [
    ["First name", "Taylor"], ["Last name", "Brooks"], ["Company", "Mesa Supply Demo"],
    ["Plate", "DEMO-418"], ["Plate issuing state", "Texas"], ["Purpose", "Delivery"],
    ["Site", "Mesa Field"], ["Check-in gate", "North gate"], ["Check-in time", "7:42 AM"],
    ["On watch at check-in", "Morgan Ellis"],
    ["Checkout gate", "South gate"], ["Checkout time", "8:13 AM"], ["On watch at checkout", "Casey Lane"],
  ] : visit ? [
    ["First name", visit.firstName], ["Last name", visit.lastName], ["Company", visit.company],
    ["Plate", visit.vehiclePlate], ["Plate issuing state", visit.plateState], ["Purpose", visit.purpose],
    ["Site", visit.siteName], ["Check-in gate", visit.checkInGateName],
    ["Check-in time", visit.checkInTime ? formatCallTime(visit.checkInTime) : null],
    ["On watch at check-in", visit.checkInWatchName],
    ["Checkout gate", visit.checkOutGateName],
    ["Checkout time", visit.checkOutTime ? formatCallTime(visit.checkOutTime) : null],
    ["On watch at checkout", visit.checkOutWatchName],
  ] : [];
  const photos = sample ? [
    { label: "Entrance photo", url: `${base}/demo/visit-entrance.png` },
    { label: "Tag photo", url: `${base}/demo/visit-tag.png` },
    { label: "Exit photo", url: `${base}/demo/visit-exit.png` },
  ] : visit ? visitPhotos(visit) : [];
  const photoGroups = new Map<string, Photo[]>();
  for (const entry of photos) {
    photoGroups.set(entry.label, [...(photoGroups.get(entry.label) ?? []), entry]);
  }
  return (
    <>
      {fields.length ? (
        <section className="hub-ticket-fact-sheet" aria-label="Visit record">
          <dl>
            {fields.filter(([, value]) => value).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>
      ) : <p>{fallback}</p>}
      {date}
      {!!photos.length && <div className="hub-visitor-photo-links" role="group" aria-label="Visit photos">
        {[...photoGroups].map(([label, items]) => (
          <WorkHubMiniCardButton key={label} onClick={event => {
            photoTrigger.current = event.currentTarget;
            setOpenPhotos({ items, index: 0 });
          }}>
            <Image size={16} aria-hidden="true" />{label}
          </WorkHubMiniCardButton>
        ))}
      </div>}
      <Dialog open={openPhotos !== null} onOpenChange={open => { if (!open) setOpenPhotos(null); }}>
        {photo && openPhotos && <DialogContent bare hideClose className="hub-visitor-photo-dialog" aria-describedby={undefined}
          accentHeaderStyle={{ display: "none" }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            photoTrigger.current?.focus();
          }}>
          <div className="hub-visitor-photo-header">
            <DialogTitle>{photo.label}</DialogTitle>
            <ModalDismissButton label="Close" onClick={() => setOpenPhotos(null)} />
          </div>
          <img src={photo.url} alt={sample ? `Demo ${photo.label.toLowerCase()}` : photo.label} />
          {openPhotos.items.length > 1 && (
            <div className="hub-visitor-photo-pagination">
              <WorkHubMiniCardButton disabled={openPhotos.index === 0}
                onClick={() => setOpenPhotos({ ...openPhotos, index: openPhotos.index - 1 })}>Previous</WorkHubMiniCardButton>
              <span>{openPhotos.index + 1} of {openPhotos.items.length}</span>
              <WorkHubMiniCardButton disabled={openPhotos.index === openPhotos.items.length - 1}
                onClick={() => setOpenPhotos({ ...openPhotos, index: openPhotos.index + 1 })}>Next</WorkHubMiniCardButton>
            </div>
          )}
        </DialogContent>}
      </Dialog>
    </>
  );
}

export function DemoVisitRecordPage() {
  return (
    <div className="current-theme-page current-theme-legacy">
      <ContentPaneBackLink href="/work-hub/chat" />
      <h1>Gate Log</h1>
      <Card>
        <CardHeader><CardTitle>Sample visit {demoVisitRecord.number}</CardTitle></CardHeader>
        <CardContent>
          <VisitorNotificationDetail visitId={null} sample fallback="" date={null} />
        </CardContent>
      </Card>
    </div>
  );
}
