import { MIDCON_FLYWHEEL_GATE_SCRIPT } from "./script";

export const MIDCON_FLYWHEEL_GATE_SCENES = [
  { id: "problem", durationMs: 15_000, claim: "KNOW WHO IS ON SITE." },
  { id: "answer", durationMs: 17_000, claim: "ONE GATE. ONE LIVE RECORD." },
  { id: "verified-entry", durationMs: 26_000, claim: "SECONDS TO CHECK IN." },
  { id: "live-awareness", durationMs: 20_000, claim: "REAL-TIME ACCOUNTABILITY." },
  { id: "intelligence", durationMs: 24_000, claim: "FROM ARRIVAL TO ANSWERS." },
  { id: "pilot-close", durationMs: 18_000, claim: "APPROVE THE PILOT." },
] as const;

export type MidconFlywheelGateSceneId = (typeof MIDCON_FLYWHEEL_GATE_SCENES)[number]["id"];

export interface CampaignScene {
  readonly id: MidconFlywheelGateSceneId;
  readonly durationMs: number;
  readonly claim: string;
  readonly voiceover: string;
}

export interface CampaignDefinition {
  readonly slug: string;
  readonly title: string;
  readonly durationMs: number;
  readonly palette: {
    readonly flywheelBlue: string;
    readonly midconBlue: string;
    readonly vendorlyAmber: string;
  };
  readonly scenes: readonly CampaignScene[];
}

const voiceoverByScene = new Map(MIDCON_FLYWHEEL_GATE_SCRIPT.map((scene) => [scene.id, scene.voiceover]));

function getVoiceover(sceneId: MidconFlywheelGateSceneId): string {
  const voiceover = voiceoverByScene.get(sceneId);
  if (voiceover === undefined) {
    throw new Error(`Midcon Flywheel Gate script is missing voiceover for scene: ${sceneId}`);
  }
  return voiceover;
}

export const MIDCON_FLYWHEEL_GATE_CAMPAIGN: CampaignDefinition = {
  slug: "midcon-flywheel-gate",
  title: "Mid Consolutions × Flywheel Energy — VNDRLY.ai Gate",
  durationMs: 120_000,
  palette: {
    flywheelBlue: "#005DAA",
    midconBlue: "#0B4F7C",
    vendorlyAmber: "#F5A623",
  },
  scenes: MIDCON_FLYWHEEL_GATE_SCENES.map((scene) => ({
    ...scene,
    voiceover: getVoiceover(scene.id),
  })),
};
