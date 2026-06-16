import { Storage } from "@google-cloud/storage";

/** Shared Google Cloud Storage client (Application Default Credentials or key file). */
export function createGcsClient(): Storage {
  const projectId =
    process.env.GCS_PROJECT_ID ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCP_PROJECT ??
    undefined;
  return new Storage(projectId ? { projectId } : undefined);
}
