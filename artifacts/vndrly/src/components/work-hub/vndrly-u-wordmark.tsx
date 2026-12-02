/** Compact supplied artwork, bounded independently of utility CSS. */
export function VndrlyUWordmark() {
  return <span style={{ display: "inline-flex", width: 112, maxWidth: "100%", height: 20, flexShrink: 1, verticalAlign: "middle", overflow: "hidden" }}>
    <img src={`${import.meta.env.BASE_URL}images/vndrly-u-wordmark.png`} alt="VNDRLY/U"
      style={{ display: "block", position: "static", width: "100%", height: "100%", maxWidth: "100%", objectFit: "contain", objectPosition: "left center" }} />
  </span>;
}
