import wordmark from "@/assets/vndrly-u-wordmark.png?inline";

/** Supplied artwork with separate page-heading and compact card sizes. */
export function VndrlyUWordmark({ pageHeading = false }: { pageHeading?: boolean } = {}) {
  return <span style={{ display: "inline-flex", width: pageHeading ? 177 : 112, maxWidth: "100%", height: pageHeading ? 24 : 20, flexShrink: 1, verticalAlign: "middle", overflow: "hidden" }}>
    <img src={wordmark} alt="VNDRLY/U"
      style={{ display: "block", position: "static", width: "100%", height: "100%", maxWidth: "100%", objectFit: "contain", objectPosition: "left center" }} />
  </span>;
}

