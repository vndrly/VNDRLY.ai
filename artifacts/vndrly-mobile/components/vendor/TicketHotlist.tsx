import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {useRateLimitGate} from '@/hooks/use-rate-limit-gate';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {useTicketLiveConnectionStatus as useLiveConnectionStatus} from './TicketLive';
import type {HotlistJobStatus,HotlistBidStatus} from '@workspace/api-client-react';
import type {HotlistJobRow,HotlistBidRow} from '../../../vndrly/src/lib/hotlist-api';
import type {OnboardingProgressRow} from '../../../vndrly/src/lib/onboarding-api';
import {vendorFeatureUnlockMessage,vendorFeatureUnlocked} from '../../../vndrly/src/lib/onboarding-progress-utils';
import CommentsPanel from '@/components/CommentsPanel';
import {hotlistApi,isVendorListResponse,useOnboardingProgress} from './TicketHotlistData';
import {HotlistBox,HotlistText,HotlistAction,HotlistImage,Card,CardContent,CardHeader,CardTitle,Skeleton,Badge,ImagePill,LiveConnectionPill,Flame,MapPin,Calendar,Clock,MessageCircle,PngPillButton,Link,HotlistRuntime,HotlistScope,cn,CARD_INNER_RULE_CLASS,CARD_INNER_TILE_CLASS,CARD_INNER_TILE_CLICKABLE_CLASS,CARD_SUBCARD_META_ICON_CLASS,CARD_TITLE_ICON_CLASS,type PillColor,type ImagePillColor,type LiveConnectionStatus} from './TicketHotlistUI';
import HotlistCatalogFilterBar from './TicketHotlistCatalogFilter';
import {HotlistBidDialog} from './TicketHotlistBidDialog';
export function VendorHotlist({focusedJobId=null,onNavigate}:{focusedJobId?:number|null;onNavigate?:(path:string)=>void}){return <HotlistScope onNavigate={onNavigate}><VendorHotlistBody focusedJobId={focusedJobId}/></HotlistScope>;}
const hotlistSubcardMetaIconProps = {
  className: CARD_SUBCARD_META_ICON_CLASS,
  style: { color: "var(--brand-primary)" },
} as const;

function formatMoney(n: string | number) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  if (!Number.isFinite(v)) return "$-";
  return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function toTitleCase(s: string): string {
  return s
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

// Mirror the `SiteLocationStatus` pattern in
// `artifacts/vndrly/src/components/status-badge.tsx`: typing the color
// map as `Record<HotlistJobStatus | HotlistBidStatus, PillColor>` makes
// adding a value to either OpenAPI enum a compile error here, so the UI
// can never silently fall back to grey for a real status. Runtime grey
// fallback is kept for resilience against malformed payloads only.
const HOTLIST_STATUS_PILL_COLOR: Record<
  HotlistJobStatus | HotlistBidStatus,
  PillColor
> = {
  open: "green",
  pending: "amber",
  awarded: "blue",
  declined: "red",
};

const HOTLIST_STATUS_COLOR: Record<
  HotlistJobStatus | HotlistBidStatus,
  ImagePillColor
> = {
  open: "green",
  pending: "amber",
  awarded: "blue",
  declined: "red",
};

function HotlistStatusPill({ status, className }: { status: HotlistJobStatus | HotlistBidStatus; className?: string }) {
  const color = HOTLIST_STATUS_COLOR[status] ?? "grey";
  return (
    <ImagePill
      color={color}
      className={cn("min-w-[98px] pointer-events-none", className)}
      data-testid={`badge-status-${status}`}
    >
      {toTitleCase(status)}
    </ImagePill>
  );
}

function HotlistBidCountBadge({ count }: { count: number }) {
  return (
    <Badge variant="outline" className="text-xs pointer-events-none">
      {count} bid{count === 1 ? "" : "s"}
    </Badge>
  );
}

/**
 * Task #51 — outline chip (same family as bid count) that opens the job's
 * comment thread. The panel loads every comment on the job, including
 * the viewer's own posts; unread count is a hint only and clears once
 * the thread fetch runs markAllSeen.
 */
function HotlistCommentsLink({
  jobId,
  unreadCount = 0,
  onClick,
}: {
  jobId: number;
  unreadCount?: number;
  onClick: (e: React.MouseEvent) => void;
}) {
  const unread = unreadCount ?? 0;
  const label =
    unread > 0
      ? `${unread} unread comment${unread === 1 ? "" : "s"}`
      : "View comments";
  const text = unread > 0 ? `${unread} comment${unread === 1 ? "" : "s"}` : "Comments";

  return (
    <HotlistAction
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 text-xs text-muted-foreground p-0 bg-transparent border-0",
        "hover:text-[color:var(--brand-primary)] transition-colors cursor-pointer",
        unread > 0 && "font-medium",
      )}
      title={label}
      aria-label={label}
      data-testid={`link-hotlist-comments-${jobId}`}
    >
      <MessageCircle className="w-3 h-3 shrink-0" />
      <HotlistText element="span">{text}</HotlistText>
    </HotlistAction>
  );
}

function HotlistJobMetaBadges({
  job,
  onOpenComments,
}: {
  job: HotlistJobRow;
  onOpenComments: (e: React.MouseEvent) => void;
}) {
  return (
    <>
      <HotlistBidCountBadge count={job.bidCount ?? 0} />
      <HotlistCommentsLink
        jobId={job.id}
        unreadCount={job.unreadCommentCount}
        onClick={onOpenComments}
      />
    </>
  );
}

function HotlistCommentsSection({ jobId }: { jobId: number }) {
  return (
    <HotlistBox element="div"
      id={`hotlist-comments-${jobId}`}
      className="border-t pt-3 mt-3"
      data-testid={`section-hotlist-comments-${jobId}`}
    >
      <CommentsPanel
        source="hotlist"
        parentId={jobId}

      />
    </HotlistBox>
  );
}

function HotlistHeader({
  subtitle,
  action,
  liveStatus,
  liveTestId,
}: {
  subtitle: string;
  action?: React.ReactNode;
  // Task #666 — optional so the loading-state HotlistHeader instances
  // (which mount before any SSE state exists) can render without
  // showing a misleading pill. Each role view threads its own
  // liveStatus through once the page is past the loading skeleton.
  liveStatus?: LiveConnectionStatus;
  liveTestId?: string;
}) {
  return (
    <CardHeader className="hotlist-section-header">
      <HotlistBox element="div" className="flex w-full flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Flame className={CARD_TITLE_ICON_CLASS} style={{ color: "var(--brand-primary)" }} />
          Hotlist
          {/* Live pill sits LEFT-aligned next to the title per the
              global Live-indicator placement doctrine. */}
          {liveStatus && (
            <LiveConnectionPill
              appearance="subtle"
              status={liveStatus}
              testId={liveTestId ?? "hotlist-live-connection-pill"}
            />
          )}
        </CardTitle>
        <HotlistBox element="div" className="hotlist-header-actions ml-auto flex items-center justify-end gap-2">
          {action}
        </HotlistBox>
      </HotlistBox>
      <HotlistText element="p" className="text-xs text-muted-foreground">{subtitle}</HotlistText>
    </CardHeader>
  );
}

function VendorHotlistBody({ focusedJobId }: { focusedJobId: number | null }) {
  const { user } = useAuth();
  const {hash}=useContext(HotlistRuntime);
  const { progress: onboardingProgress } = useOnboardingProgress();
  const qc = useQueryClient();
  // Task #727 — vendors see only jobs that match their work-type catalog
  // by default. The "Show all" pill flips includeAll=1 so the API
  // returns the full list. We key this into the queryKey so toggling
  // off the filter actually refetches instead of pulling from cache.
  const [includeAll, setIncludeAll] = useState(() => focusedJobId != null && hash === "#comment-thread");
  const listKey = ["hotlist", "list", "vendor", user?.vendorId, includeAll];
  // Task #699 — see PartnerHotlist for the gate rationale; same shape.
  const [rateLimitedState, setRateLimitedState] = useState(false);
  const { data, isLoading, error: listError } = useQuery({
    queryKey: listKey,
    queryFn: () => hotlistApi.list({ includeAll }),
    enabled: !rateLimitedState,
    retry: (failureCount: number, err: unknown) => {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) return false;
      return failureCount < 3;
    },
  });
  const { rateLimited } = useRateLimitGate(listError, "hotlist.rate_limited");
  useEffect(() => {
    setRateLimitedState(rateLimited);
  }, [rateLimited]);
  // Task #666 — same live ticket-feed pill the partner view shows.
  // Vendors care about ticket lifecycle just as much (their own bids
  // get awarded → become tickets), so on a hello-with-gap we re-fetch
  // their hotlist so any status flips that landed while we were
  // offline catch up immediately.
  const vendorId = user?.vendorId;
  const refetchVendorHotlist = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["hotlist", "list", "vendor", vendorId] });
  }, [qc, vendorId]);
  const liveStatus = useLiveConnectionStatus({
    url: "/api/tickets/events",
    helloEventName: "ticket.hello",
    onHelloWithGap: refetchVendorHotlist,
  });
  const [commentsFocusJobId, setCommentsFocusJobId] = useState<number | null>(
    focusedJobId != null && hash.startsWith("#comment-")
      ? focusedJobId
      : null,
  );
  useEffect(() => {
    if (focusedJobId != null && hash.startsWith("#comment-")) {
      setCommentsFocusJobId(focusedJobId);
    }
  }, [focusedJobId]);

  if (isLoading) {
    return (
      <Card data-testid="hotlist-section">
        <HotlistHeader
          subtitle="Open jobs near you"
          liveStatus={rateLimited ? "reconnecting" : liveStatus}
          liveTestId="hotlist-vendor-live-connection-pill"
        />
        <CardContent><Skeleton className="h-16 w-full" /></CardContent>
      </Card>
    );
  }

  if (!data || !isVendorListResponse(data)) return <Card data-testid="hotlist-section">
    <HotlistHeader subtitle="Open jobs near you" liveStatus={rateLimited ? "reconnecting" : liveStatus} liveTestId="hotlist-vendor-live-connection-pill" />
    <CardContent><HotlistText element="p" role="alert">Unable to load Hotlist jobs. Use refresh to try again.</HotlistText></CardContent>
  </Card>;

  if (data.reason === "missing_operating_area" || !data.vendor || data.vendor.operatingRadiusMiles == null || data.vendor.latitude == null) {
    return (
      <Card data-testid="hotlist-section">
        <HotlistHeader
          subtitle="Open jobs near you"
          liveStatus={rateLimited ? "reconnecting" : liveStatus}
          liveTestId="hotlist-vendor-live-connection-pill"
        />
        <CardContent>
          <HotlistBox element="div" className="text-center py-6 space-y-2">
            <HotlistText element="p" className="text-sm">Set your operating area to see Hotlist jobs.</HotlistText>
            <Link href="/#vendor-profile">
              <PngPillButton color="brand" data-testid="link-set-operating-area">Set Operating Area</PngPillButton>
            </Link>
          </HotlistBox>
        </CardContent>
      </Card>
    );
  }

  const inRadius = data.jobs.filter((j) => !(j as any).outOfRadius);
  const outOfRadius = data.jobs.filter((j) => (j as any).outOfRadius);
  // Task #727 — only show the filter UI when there's a non-empty
  // catalog. With an empty catalog the API returns the full list with
  // no filter applied (so the pill would be misleading).
  const catalogActive = !!data.catalog && data.catalog.size > 0;
  const filteredCount = data.catalog?.filteredCount ?? 0;
  return (
    <Card data-testid="hotlist-section">
      <HotlistHeader
        subtitle={`Open jobs within ${data.vendor.operatingRadiusMiles} miles`}
        liveStatus={rateLimited ? "reconnecting" : liveStatus}
        liveTestId="hotlist-vendor-live-connection-pill"
        action={catalogActive ? (
          <HotlistCatalogFilterBar
            includeAll={includeAll}
            filteredCount={filteredCount}
            onShowAll={() => setIncludeAll(true)}
            onFilter={() => setIncludeAll(false)}
          />
        ) : null}
      />
      <CardContent>
        {inRadius.length === 0 && outOfRadius.length === 0 ? (
          <HotlistText element="p" className="text-sm text-muted-foreground text-center py-6">No open jobs right now.</HotlistText>
        ) : (
          <HotlistBox element="div" className="space-y-3">
            {inRadius.length === 0 ? (
              <HotlistText element="p" className="text-sm text-muted-foreground text-center py-3">No open jobs in your operating area right now.</HotlistText>
            ) : (
              inRadius.map((j) => (
                <VendorJobCard
                  key={j.id}
                  job={j}
                  onboardingProgress={onboardingProgress}
                  isFocused={focusedJobId === j.id}
                  commentsFocus={commentsFocusJobId === j.id}
                  onOpenComments={() => setCommentsFocusJobId(j.id)}
                />
              ))
            )}
            {outOfRadius.length > 0 && (
              <HotlistBox element="details" className={cn(CARD_INNER_TILE_CLASS, "p-0")} data-testid="section-out-of-radius" open={outOfRadius.some((j) => focusedJobId === j.id)}>
                <HotlistBox element="summary" className="cursor-pointer px-3 py-2 text-xs text-muted-foreground hover:bg-muted/40">
                  Show {outOfRadius.length} job{outOfRadius.length === 1 ? "" : "s"} outside your radius
                </HotlistBox>
                <HotlistBox element="div" className="space-y-2 p-2 border-t">
                  {outOfRadius.map((j) => (
                    <VendorJobCard
                      key={j.id}
                      job={j}
                      onboardingProgress={onboardingProgress}
                      radiusMiles={data.vendor!.operatingRadiusMiles!}
                      isFocused={focusedJobId === j.id}
                      commentsFocus={commentsFocusJobId === j.id}
                      onOpenComments={() => setCommentsFocusJobId(j.id)}
                    />
                  ))}
                </HotlistBox>
              </HotlistBox>
            )}
          </HotlistBox>
        )}
      </CardContent>
    </Card>
  );
}

function VendorJobCard({
  job,
  onboardingProgress,
  radiusMiles,
  isFocused,
  commentsFocus,
  onOpenComments,
}: {
  job: HotlistJobRow;
  onboardingProgress?: OnboardingProgressRow | null;
  radiusMiles?: number;
  isFocused?: boolean;
  commentsFocus?: boolean;
  onOpenComments: () => void;
}) {
  const {navigate,scrollTo}=useContext(HotlistRuntime);
  const { t } = useTranslation();
  const [commentsOpen, setCommentsOpen] = useState(!!commentsFocus);

  useEffect(() => {
    if (isFocused) scrollTo(`hotlist-job-${job.id}`);
  }, [isFocused]);
  useEffect(() => {
    if (commentsFocus) setCommentsOpen(true);
  }, [commentsFocus]);
  useEffect(() => {
    if (!commentsOpen) return;
    const timer = setTimeout(() => scrollTo(`section-hotlist-comments-${job.id}`), 150);
    return () => clearTimeout(timer);
  }, [commentsOpen, job.id]);
  const outOfRadius = !!(job as any).outOfRadius;
  const onboardingBidLocked = !vendorFeatureUnlocked(
    onboardingProgress,
    "hotlist_bid_area",
  );
  const onboardingUnlock = vendorFeatureUnlockMessage(
    onboardingProgress,
    "hotlist_bid_area",
  );
  const myTier: "approved" | "unapproved" | "pre_onboarded" = (job as any).myTier ?? "pre_onboarded";
  const tierBlocked = myTier !== "approved";

  return (
    <HotlistBox element="div"
      className={cn(
        CARD_INNER_TILE_CLICKABLE_CLASS,
        "group overflow-hidden p-0",
        outOfRadius && "opacity-60",
      )}
      data-testid={`hotlist-job-${job.id}`}
    >
      <HotlistBox element="div" className="p-3 flex items-center gap-3">
      <HotlistBox element="div" className="flex-1 min-w-0">
        <HotlistBox element="div" className="flex items-center gap-2 flex-wrap">
          <HotlistText element="span" className="hotlist-job-title font-medium truncate transition-[color,text-shadow]">{job.title}</HotlistText>
          {job.partnerLogoUrl ? (
            <HotlistImage
              src={job.partnerLogoUrl}
              alt={job.partnerName ?? "Partner"}
              className="h-[23px] w-auto max-w-[100px] object-contain shrink-0"
              data-testid={`img-partner-logo-${job.id}`}
            />
          ) : (
            job.partnerName && <HotlistText element="span" className="text-xs text-muted-foreground">· {job.partnerName}</HotlistText>
          )}
          {job.distanceMiles != null && (
            <Badge variant="outline" className={`text-xs ${outOfRadius ? "border-amber-400 text-amber-700" : ""}`}>{job.distanceMiles} mi</Badge>
          )}
          <HotlistJobMetaBadges
            job={job}
            onOpenComments={(e) => {
              e.stopPropagation();
              setCommentsOpen(true);
              onOpenComments();
            }}
          />
        </HotlistBox>
        <HotlistBox element="div" className="flex flex-wrap gap-3 text-xs text-muted-foreground mt-1">
          <HotlistText element="span" className="flex items-start gap-1"><MapPin {...hotlistSubcardMetaIconProps} />{job.locationAddress}</HotlistText>
          {job.deadline && <HotlistText element="span" className="flex items-start gap-1"><Calendar {...hotlistSubcardMetaIconProps} />{job.deadline}</HotlistText>}
          {job.estimatedDurationDays != null && <HotlistText element="span" className="flex items-start gap-1"><Clock {...hotlistSubcardMetaIconProps} />{job.estimatedDurationDays}d</HotlistText>}
        </HotlistBox>
        {job.description && <HotlistText element="p" className="text-xs text-muted-foreground mt-1 line-clamp-2">{job.description}</HotlistText>}
        {outOfRadius && (
          <HotlistText element="p" className="text-xs text-amber-700 mt-1" data-testid={`text-out-of-radius-${job.id}`}>
            Outside your operating radius ({job.distanceMiles} mi away{radiusMiles ? `, limit ${radiusMiles} mi` : ""}). Increase your radius to bid.
          </HotlistText>
        )}
        {!outOfRadius && onboardingBidLocked && onboardingUnlock && (
          <HotlistText element="p" className="text-xs text-amber-700 mt-1" data-testid={`text-onboarding-bid-locked-${job.id}`}>
            {t("onboardingProgress.hotlistBidLocked")}{" "}
            <HotlistAction
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={(e: {stopPropagation:()=>void}) => {
                e.stopPropagation();
                navigate(onboardingUnlock.href);
              }}
            >
              {t("onboardingProgress.continueSetup")}
            </HotlistAction>
          </HotlistText>
        )}
        {!outOfRadius && !onboardingBidLocked && tierBlocked && (
          <HotlistText element="p" className="text-xs text-amber-700 mt-1" data-testid={`text-tier-blocked-${job.id}`}>
            Only approved vendors can bid on hotlist jobs. Reach out to {job.partnerName ?? "the partner"} to request approval.
          </HotlistText>
        )}
        {job.myBid && (
          <HotlistBox element="div" className="text-xs mt-1"><HotlistText element="span" className="text-muted-foreground">Your bid:</HotlistText> <HotlistText element="span" className="font-semibold">{formatMoney(job.myBid.amountUsd)}</HotlistText> <HotlistStatusPill status={job.myBid.status} className="w-[100px]" /></HotlistBox>
        )}
      </HotlistBox>
      {outOfRadius ? (
        <PngPillButton disabled className="mr-2" data-testid={`button-bid-disabled-${job.id}`}>Out of radius</PngPillButton>
      ) : onboardingBidLocked ? (
        <PngPillButton
          disabled
          className="mr-2"
          data-testid={`button-bid-onboarding-locked-${job.id}`}
        >
          {t("onboardingProgress.finishSetupFirst")}
        </PngPillButton>
      ) : tierBlocked ? (
        <PngPillButton disabled className="mr-2" data-testid={`button-bid-blocked-${job.id}`}>Approval needed</PngPillButton>
      ) : (
      <HotlistBidDialog job={job} trigger={<PngPillButton color="brand" className="mr-2" data-testid={`button-bid-${job.id}`}>{job.myBid ? "Update Bid" : "Bid"}</PngPillButton>} />
      )}
      </HotlistBox>
      {commentsOpen && (
        <HotlistBox element="div" className={cn(CARD_INNER_RULE_CLASS, "px-3 pb-3")}>
          <HotlistCommentsSection jobId={job.id} />
        </HotlistBox>
      )}
    </HotlistBox>
  );
}
