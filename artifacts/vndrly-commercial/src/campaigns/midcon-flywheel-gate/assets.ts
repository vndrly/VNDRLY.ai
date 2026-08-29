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
  "brand-flywheel-pill": "campaigns/midcon-flywheel-gate/brands/flywheel-pill.png",
  "brand-flywheel-square": "campaigns/midcon-flywheel-gate/brands/flywheel-square.png",
  "brand-flywheel-askv": "campaigns/midcon-flywheel-gate/brands/flywheel-askv.png",
  "brand-midcon-pill": "campaigns/midcon-flywheel-gate/brands/midcon-pill.png",
  "brand-midcon-square": "campaigns/midcon-flywheel-gate/brands/midcon-square.png",
  "brand-midcon-askv": "campaigns/midcon-flywheel-gate/brands/midcon-askv.png",
  "brand-vndrly-logo": "campaigns/midcon-flywheel-gate/brands/vndrly-logo-v7.png",
  "brand-midcon-logo": "campaigns/midcon-flywheel-gate/brands/midcon-solutions-icon.png",
  "brand-flywheel-logo": "campaigns/midcon-flywheel-gate/brands/flywheel-energy-icon.png",
  "audio-scratch-voiceover": "campaigns/midcon-flywheel-gate/audio/voiceover.wav",
  "audio-original-music": "campaigns/midcon-flywheel-gate/audio/music.wav",
} as const;

export type CampaignAssetId = keyof typeof CAMPAIGN_ASSET_PATHS;

export function resolveCampaignAsset(id: CampaignAssetId): string {
  const path = CAMPAIGN_ASSET_PATHS[id];
  return `${import.meta.env.BASE_URL}${path}`;
}
