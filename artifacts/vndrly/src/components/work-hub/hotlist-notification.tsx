import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { getListWorkTypesQueryKey, useListWorkTypes } from "@workspace/api-client-react";
import { MapPin } from "lucide-react";
import { useLocation } from "wouter";
import { HotlistBidDialog } from "@/components/hotlist-bid-dialog";
import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";
import { hotlistApi, isVendorListResponse, type HotlistJobRow } from "@/lib/hotlist-api";
import { getOpenStreetMapTile, getOsmTile, MAP_TILE_SIZE } from "@/lib/maps";
import { vendorFeatureUnlocked } from "@/lib/onboarding-progress-utils";
import type { NotificationRow } from "@/lib/notifications-api";
import { WorkHubMiniCardButton } from "./chrome";

const previewJob: HotlistJobRow = {
  id: -1,
  partnerId: -1,
  partnerName: "Mesa Field Energy",
  title: "H2S monitoring and standby",
  description: "Provide H2S monitoring and a standby crew during site operations.",
  locationAddress: "Mesa Field, near Midland, TX",
  latitude: 31.991,
  longitude: -102.082,
  deadline: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  estimatedDurationDays: 3,
  status: "open",
  createdAt: new Date().toISOString(),
  distanceMiles: 32,
};

type HotlistActions = { markRead: ReactNode; close: ReactNode };

export function HotlistNotificationDetails({ notification, vendorId, preview, actions, error }: {
  notification: NotificationRow;
  vendorId: number;
  preview: boolean;
  actions: HotlistActions;
  error: ReactNode;
}) {
  if (preview) return <HotlistResponse job={previewJob} workType="H2S services" radius={75} canBid preview actions={actions} error={error} />;
  const match = notification.link?.match(/^\/\?hotlistJob=([1-9]\d*)(?:[&#]|$)/);
  const id = match ? Number(match[1]) : null;
  return id && Number.isSafeInteger(id)
    ? <LiveHotlistResponse jobId={id} vendorId={vendorId} notification={notification} actions={actions} error={error} />
    : <HotlistResponse fallback={notification.body?.trim() || notification.title} actions={actions} error={error} />;
}

function LiveHotlistResponse({ jobId, vendorId, notification, actions, error }: {
  jobId: number;
  vendorId: number;
  notification: NotificationRow;
  actions: HotlistActions;
  error: ReactNode;
}) {
  const list = useQuery({
    queryKey: ["hotlist", "list", "vendor", vendorId, true],
    queryFn: () => hotlistApi.list({ includeAll: true }),
    retry: false,
  });
  const { progress, loading } = useOnboardingProgress();
  const vendorList = list.data && isVendorListResponse(list.data) ? list.data : undefined;
  const job = vendorList?.jobs.find(item => item.id === jobId);
  const workTypes = useListWorkTypes({ query: { queryKey: getListWorkTypesQueryKey(), enabled: !!job?.workTypeId, retry: false } });
  const workType = workTypes.data?.find(item => item.id === job?.workTypeId)?.name;
  if (!job) return <HotlistResponse fallback={notification.body?.trim() || notification.title} actions={actions} error={error} />;

  return <HotlistResponse
    job={job}
    workType={workType}
    radius={vendorList?.vendor?.operatingRadiusMiles}
    canBid={!loading && job.status === "open" && !job.outOfRadius && job.myTier === "approved" && vendorFeatureUnlocked(progress, "hotlist_bid_area")}
    contactHref={`/?hotlistJob=${job.id}#comment-thread`}
    actions={actions}
    error={error}
  />;
}

function HotlistResponse({ job, workType, radius, canBid, contactHref, preview = false, actions, fallback, error }: {
  job?: HotlistJobRow;
  workType?: string;
  radius?: number | null;
  canBid?: boolean;
  contactHref?: string;
  preview?: boolean;
  actions: HotlistActions;
  fallback?: string;
  error: ReactNode;
}) {
  const [, navigate] = useLocation();
  const deadline = job?.deadline?.slice(0, 10);
  const deadlineDate = deadline ? new Date(`${deadline}T00:00:00Z`) : null;
  return (
      <div className="hub-notification-detail-body hub-hotlist-detail-body">
        {job ? (
          <div className="hub-hotlist-response">
            <div className="hub-hotlist-company">
              {job.partnerLogoSquareUrl ? <img src={job.partnerLogoSquareUrl} alt="" /> : (
                <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 29h26M11 29l5-21 5 21M13 22h6M6 13.5 25 2M8 12.5l-2 9.5" />
                  <path d="M24 2c2-.5 4 1 4 3.5v7h-3.5V8l-2-4.5z" fill="currentColor" />
                  <path d="M27 12.5V29" />
                  <circle cx="6" cy="24" r="2" />
                </svg>
              )}
              <div>
                {job.partnerName && <p>{job.partnerName}</p>}
                <h3>{job.title}</h3>
              </div>
            </div>
            {job.description && <p>{job.description}</p>}
            <dl className="hub-hotlist-facts">
              {workType && <div><dt>Work type</dt><dd>{workType}</dd></div>}
              {deadline && deadlineDate && Number.isFinite(deadlineDate.getTime()) && (
                <div>
                  <dt>Bid deadline</dt>
                  <dd><time dateTime={deadline}>{deadlineDate.toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" })}</time></dd>
                </div>
              )}
              {job.locationAddress && <div><dt>Site</dt><dd>{job.locationAddress}</dd></div>}
              {(job.distanceMiles != null || radius != null) && (
                <div>
                  <dt>Distance and radius</dt>
                  <dd>{[job.distanceMiles != null ? `${job.distanceMiles} mi away` : null, radius != null ? `${radius} mi radius` : null].filter(Boolean).join(" · ")}</dd>
                </div>
              )}
            </dl>
            {contactHref && (
              <div><WorkHubMiniCardButton onClick={() => navigate(contactHref)}>Contact</WorkHubMiniCardButton></div>
            )}
            {job.latitude != null && Number.isFinite(job.latitude) && Math.abs(job.latitude) <= 90 &&
              job.longitude != null && Number.isFinite(job.longitude) && Math.abs(job.longitude) <= 180 && (
              <HotlistLocation key={`${job.latitude},${job.longitude}`} latitude={job.latitude} longitude={job.longitude} />
            )}
          </div>
        ) : <p>{fallback}</p>}
        {error}
        <div className="hub-hotlist-actions" role="group" aria-label="Hotlist actions">
          {actions.markRead}
          {job && canBid && (
            <HotlistBidDialog
              key={job.id}
              job={job}
              preview={preview}
              trigger={<WorkHubMiniCardButton data-tone="blue">{job.myBid ? "Update bid" : "Make a bid"}</WorkHubMiniCardButton>}
            />
          )}
          {actions.close}
        </div>
      </div>
  );
}

function HotlistLocation({ latitude, longitude }: { latitude: number; longitude: number }) {
  const [tile, setTile] = useState(() => getOsmTile(latitude, longitude));
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const destination = encodeURIComponent(`${latitude},${longitude}`);
  const mapbox = tile.url.startsWith("https://api.mapbox.com/");

  return (
    <div className="hub-hotlist-map">
      {!imageUnavailable && (
        <div className="hub-hotlist-map-thumbnail">
          <div className="hub-hotlist-map-image">
            <img
              src={tile.url}
              alt="Street map around the job location"
              onError={() => {
                if (mapbox) setTile(getOpenStreetMapTile(latitude, longitude));
                else setImageUnavailable(true);
              }}
            />
            <MapPin
              aria-hidden="true"
              style={{ left: `${tile.offsetX / MAP_TILE_SIZE * 100}%`, top: `${tile.offsetY / MAP_TILE_SIZE * 100}%` }}
            />
          </div>
        </div>
      )}
      <div className="hub-hotlist-directions">
        <p>{latitude.toFixed(5)}, {longitude.toFixed(5)}</p>
        <span>Get directions</span>
        <a href={`https://maps.apple.com/?daddr=${destination}&dirflg=d`} target="_blank" rel="noopener noreferrer">Apple Maps</a>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`} target="_blank" rel="noopener noreferrer">Google Maps</a>
        {!imageUnavailable && (
          <div className="hub-hotlist-map-attribution">
            {mapbox && <><a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener noreferrer">© Mapbox</a>{" · "}</>}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
          </div>
        )}
      </div>
    </div>
  );
}
