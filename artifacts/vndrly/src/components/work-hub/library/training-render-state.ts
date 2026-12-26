import catalog from "@/lib/vndrly-u-catalog-metadata.json";
import { isWorkHubAdmin } from "@/lib/work-hub-client";
import type { RepositoryData, useRepository } from "../repository-client";

/** Render the training controls before private repository records arrive. */
export function trainingRenderState(data: RepositoryData | undefined | null, user: ReturnType<typeof useRepository>["user"]): RepositoryData {
  if (data) return data;
  const canManage = isWorkHubAdmin(user);
  return {
    certifications: [], completedCertifications: [], displayGroups: [], profileGroups: [],
    overallPercent: 0, overallCompleted: 0, overallTotal: 0,
    bonusScore: 0, bonusCompleted: 0, bonusRequired: 0,
    canAdmin: canManage, canManageTraining: canManage, canAssessTraining: canManage, canAssignTravel: false,
    folders: [], trips: [], expenses: [], templates: [], travelTemplates: [], renewalSources: [],
    options: { people: [], groups: [], positions: [], accountTypes: [] }, creators: [], travelGrants: [], augmentations: [],
    courses: catalog.courses.map(course => ({ ...course, version: 0, kind: "training" as const })),
    certificationOptions: catalog.programs.map(program => ({ id: program.id, title: program.title, kind: "bundle" as const })),
    certificationCourses: [],
  };
}
