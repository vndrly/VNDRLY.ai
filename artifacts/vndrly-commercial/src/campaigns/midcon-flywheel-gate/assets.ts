export const CAMPAIGN_ASSET_PATHS = {
  "capture-staffed-entry": "campaigns/midcon-flywheel-gate/captures/staffed-entry.png",
  "capture-plate-ocr": "campaigns/midcon-flywheel-gate/captures/plate-ocr.png",
  "capture-live-roster": "campaigns/midcon-flywheel-gate/captures/live-roster.png",
  "capture-gate-log": "campaigns/midcon-flywheel-gate/captures/gate-log.png",
  "capture-exports": "campaigns/midcon-flywheel-gate/captures/exports.png",
  "footage-gate-arrival": "campaigns/midcon-flywheel-gate/footage/gate-arrival.mp4",
  "footage-field-crew": "campaigns/midcon-flywheel-gate/footage/field-crew.mp4",
  "footage-active-site": "campaigns/midcon-flywheel-gate/footage/active-site.mp4",
  "footage-site-wide": "campaigns/midcon-flywheel-gate/footage/site-wide.mp4",
  "brand-flywheel-pill": "attached_assets/pills/pill_flywheel_blue.png",
  "brand-flywheel-square": "attached_assets/button-palette/900x229_flywheel_blue_square-v2.png",
  "brand-flywheel-askv": "attached_assets/askv/AskV_VNDRLY_flywheel_Blue_v1.png",
  "brand-midcon-pill": "attached_assets/pills/pill_midcon_blue.png",
  "brand-midcon-square": "attached_assets/button-palette/900x229_midcon_blue_square-v2.png",
  "brand-midcon-askv": "attached_assets/askv/AskV_VNDRLY_midcon_Blue_v1.png",
} as const;

export type CampaignAssetId = keyof typeof CAMPAIGN_ASSET_PATHS;

export function resolveCampaignAsset(id: CampaignAssetId): string {
  const path = CAMPAIGN_ASSET_PATHS[id];
  if (path.startsWith("campaigns/")) return `${import.meta.env.BASE_URL}${path}`;
  return `${import.meta.env.BASE_URL}../../../${path}`;
}
