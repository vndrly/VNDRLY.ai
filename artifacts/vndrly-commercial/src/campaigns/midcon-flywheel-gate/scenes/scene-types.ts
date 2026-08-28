import type { MIDCON_FLYWHEEL_GATE_CAMPAIGN } from "../campaign";

export type CampaignPalette = typeof MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette;
export interface SceneProps {
  palette: CampaignPalette;
  captures: Record<"staffed" | "ocr" | "roster" | "log" | "exports", string>;
  footage: Record<"arrival" | "crew" | "activeSite" | "wide", string>;
}
