/** Original off-page links used by the vendor cards; the web pages remain unchanged. */
export type VendorLinkedPath = `/partners/${number}` | `/billing-settings/${number}/${number}` | `/onboarding/vendor${string}`;
export function vendorLinkedPage(href: unknown): VendorLinkedPath | null {
  if (typeof href !== "string" || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  const url = new URL(href, "https://vendor.invalid");
  if (/^\/partners\/[1-9]\d*$/.test(url.pathname)) {
    if (!Number.isSafeInteger(Number(url.pathname.split("/")[2]))) return null;
    return url.pathname as VendorLinkedPath;
  }
  if (/^\/billing-settings\/[1-9]\d*\/[1-9]\d*$/.test(url.pathname)) {
    if (!url.pathname.split("/").slice(2).every(id => Number.isSafeInteger(Number(id)))) return null;
    return url.pathname as VendorLinkedPath;
  }
  if (url.pathname === "/onboarding/vendor") return (url.pathname + url.search) as VendorLinkedPath;
  return null;
}
