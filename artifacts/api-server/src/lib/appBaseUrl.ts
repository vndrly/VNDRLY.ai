/** Canonical web app base URL for links in emails, PDFs, and redirects. */
export function getAppBaseUrl(): string {
  const raw =
    process.env.APP_BASE_URL ??
    process.env.WEB_APP_URL ??
    process.env.PUBLIC_APP_URL ??
    "";
  if (raw.trim().length > 0) {
    return raw.replace(/\/$/, "");
  }
  const port = process.env.WEB_PORT ?? process.env.VNDRLY_WEB_PORT ?? "23539";
  return `http://localhost:${port}`;
}

export function getAppHostname(): string {
  try {
    return new URL(getAppBaseUrl()).hostname;
  } catch {
    return "localhost";
  }
}
