import TrainingSummaryCard from "@/components/work-hub/training-summary-card";
import OwnerAssignment from "@/components/work-hub/library/owner-assignment";
import { VndrlyUWordmark } from "@/components/work-hub/vndrly-u-wordmark";
import React from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { isWorkHubAdmin } from "@/lib/work-hub-client";
import {
  WorkHubSurface,
  WorkHubPageHeading,
} from "@/components/work-hub/chrome";
import LibraryWorkspace from "@/components/work-hub/library";
import LibraryDetail from "@/components/work-hub/library/library-detail";
import {CatalogCoursePage} from "@/components/work-hub/library/vndrly-u-catalog";
import BundleDetail from "@/components/work-hub/library/bundle-detail";
import CertificationProgramReference from '@/components/work-hub/library/certification-program-reference';
import {certificationProgramById} from '@workspace/api-zod/certification-program-links';
import EmployeeResponse from "@/components/work-hub/library/employee-response";
import { z } from "zod/v4";
import "@/components/current-theme-page.css";
import "@/components/work-hub/library/library-theme.css";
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
      z.uuid().safeParse(id).success ||
      (kind === "bundle" && id === "new");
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
        {valid && !id && kind === "library" && <TrainingSummaryCard />}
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
          <LibraryWorkspace canManage={isWorkHubAdmin(user)} signedInName={user?.displayName ?? ""} />
        )}
      </div>
    </WorkHubSurface>
  );
}
