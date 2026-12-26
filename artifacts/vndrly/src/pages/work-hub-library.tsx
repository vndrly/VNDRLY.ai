import catalogMetadata from "@/lib/vndrly-u-catalog-metadata.json";

import TrainingPromotion from "@/components/work-hub/library/training-promotion";
import TrainingSummaryCard from "@/components/work-hub/training-summary-card";
import { VndrlyUWordmark } from "@/components/work-hub/vndrly-u-wordmark";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { isWorkHubAdmin } from "@/lib/work-hub-client";
import {
  WorkHubSurface,
  WorkHubPageHeading,
} from "@/components/work-hub/chrome";
import LibraryWorkspace from "@/components/work-hub/library";
import {certificationProgramById} from '@workspace/api-zod/certification-program-links';
import { z } from "zod/v4";
import "@/components/current-theme-page.css";
import "@/components/work-hub/library/library-theme.css";
import "@/components/work-hub/library/training-surface.css";
const OwnerAssignment = lazy(() => import("@/components/work-hub/library/owner-assignment"));
const LibraryDetail = lazy(() => import("@/components/work-hub/library/library-detail"));
const CatalogCoursePage = lazy(() => import("@/components/work-hub/library/vndrly-u-catalog").then(module => ({default: module.CatalogCoursePage})));
const BundleDetail = lazy(() => import("@/components/work-hub/library/bundle-detail"));
const CertificationProgramReference = lazy(() => import("@/components/work-hub/library/certification-program-reference"));
const EmployeeResponse = lazy(() => import("@/components/work-hub/library/employee-response"));
export default function LibraryPage({
  kind = "library",
  id,
}: {
  kind?: "library" | "bundle" | "training" | "checklist" | "assignment" | "course";
  id?: string;
}) {
  const { t } = useTranslation(),
    { user } = useAuth(),
    program = kind === 'bundle' && id ? certificationProgramById(id) : undefined,
    valid =
      id === undefined ||
      !!program ||
      (kind === "course" && /^VUC\d{3}-C\d+$/.test(id ?? "")) ||
      z.uuid().safeParse(id).success;
  return (
    <WorkHubSurface>
      <div className="current-theme-page library-page space-y-4">
        <WorkHubPageHeading
          module="tasks"
          showIcon={Boolean(id && ["training", "checklist"].includes(kind))}
          backFallbackOnEmpty={Boolean(id)}
          backFallbackHref={kind==='bundle'?'/vndrly-u?tab=certifications':'/vndrly-u?tab=training'}
          title={id && ["training", "checklist"].includes(kind)
            ? t("workHubLibrary.assignedWork")
            : <VndrlyUWordmark pageHeading />}
        />
        <Suspense fallback={<div role="status" className="library-loading-panel">Loading training view…</div>}>
        {!valid ? (
          <p>{t("workHubLibrary.invalidLink")}</p>
        ) : kind === "course" && id ? (
          <CatalogCoursePage key={id} id={id} />
        ) : program ? (
          <CertificationProgramReference program={program} />
        ) : kind === "assignment" && id ? (
          <OwnerAssignment key={id} instanceId={id} />
        ) : kind === "bundle" && id ? (
          <BundleDetail key={id} itemId={id} />
        ) : id && ["training", "checklist"].includes(kind) ? (
          <EmployeeResponse key={id} instanceId={id} />
        ) : id ? (
          <LibraryDetail key={id} itemId={id} />
        ) : (
          <LibraryWorkspace promotion={<TrainingPromotion/>} summary={<TrainingSummaryCard referenceCatalog={catalogMetadata} />} canManage={isWorkHubAdmin(user)} signedInName={user?.displayName ?? ""} />
        )}
        </Suspense>
      </div>
    </WorkHubSurface>
  );
}
