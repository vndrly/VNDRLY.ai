// Exact transport-free web API record shapes for native catalog and Hotlist consumers.
import type {HotlistJobStatus,HotlistBidStatus} from "@workspace/api-client-react";
export type HotlistJobRow = {
  convertedTicketId?: number | null;
  id: number;
  partnerId: number;
  partnerName?: string | null;
  partnerLogoUrl?: string | null;
  partnerLogoSquareUrl?: string | null;
  workTypeId?: number | null;
  title: string;
  description: string | null;
  locationAddress: string;
  latitude: number | null;
  longitude: number | null;
  deadline: string | null;
  estimatedDurationDays: number | null;
  status: HotlistJobStatus;
  awardedBidId?: number | null;
  awardedVendorId?: number | null;
  createdAt: string;
  deletedAt?: string | null;
  bidCount?: number;
  distanceMiles?: number;
  outOfRadius?: boolean;
  myBid?: HotlistBidRow | null;
  // Task #495 — only present on the vendor-facing list. Indicates this
  // vendor's relationship tier with the job's posting partner. Used by
  // the UI to gate the Bid CTA: only "approved" vendors can place bids.
  myTier?: "approved" | "unapproved" | "pre_onboarded";
  // Task #51 — count of unread comments on this job's thread for the
  // signed-in viewer. Server-computed; clears once the user opens the
  // job detail (which calls markAllSeen on its comments fetch) and the
  // hotlist list re-fetches.
  unreadCommentCount?: number;
};

export type HotlistBidRow = {
  id: number;
  jobId: number;
  vendorId: number;
  vendorName?: string | null;
  amountUsd: string;
  etaDays: number | null;
  notes: string | null;
  status: HotlistBidStatus;
  createdAt: string;
  /**
   * The (job.partner ↔ bid.vendor) partner_vendor_relationships.status.
   * `null` means unaffiliated. Returned by the partner-facing job
   * detail endpoint so the bid list can show preferred/approved badges
   * and decide whether to hide unaffiliated bids by default.
   */
  relationshipStatus?: "preferred" | "approved" | null;
  // Task #847 — eligibility annotation mirroring the Direct Award
  // candidate dropdown contract (Task #502). Returned only by the
  // partner-facing job detail endpoint so the bid list can grey out
  // bidders who would be rejected at award time and explain why.
  distanceMiles?: number | null;
  operatingRadiusMiles?: number | null;
  inRadius?: boolean;
  compliancePassed?: boolean;
  eligible?: boolean;
  ineligibleReason?:
    | "vendor_no_operating_area"
    | "job_not_geocoded"
    | "vendor_out_of_radius"
    | "missing_coi_document"
    | "missing_insurance_expiration"
    | "expired_insurance"
    | "missing_federal_tax_id"
    | null;
  ineligibleMessage?: string | null;
};

export type HotlistJobDetail = HotlistJobRow & {
  bids: HotlistBidRow[];
  unaffiliatedCount?: number;
  totalBidCount?: number;
};

export type VendorListResponse = {
  jobs: HotlistJobRow[];
  reason?: string;
  vendor?: { latitude: number | null; longitude: number | null; operatingRadiusMiles: number | null } | null;
  // Returned when the vendor's work-type catalog is non-empty. The
  // hotlist UI uses this to render a "filtered" pill and a "show all"
  // escape hatch (which sets `includeAll=1`).
  catalog?: {
    size: number;
    filteredCount: number;
    includeAll: boolean;
  };
};

export interface OnboardingProgressRow {
  id: number;
  orgType: "partner" | "vendor" | "field_employee";
  partnerId?: number | null;
  vendorId?: number | null;
  vendorPeopleId?: number | null;
  currentStep: string;
  completedSteps: string[];
  skippedSteps: string[];
  payload: Record<string, unknown>;
  startedAt: string;
  completedAt?: string | null;
  updatedAt: string;
}

