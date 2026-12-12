import { describe, expect, it } from "vitest";
import { gateVoiceNavigation } from "./voice-navigation";

describe("Gate voice navigation", () => {
  it.each([
    ["Go to Gate Dashboard.", "/site-security"],
    ["Please open the Gate Map", "/gate/map"],
    ["Show me Gate Log please", "/gate/history"],
    ["Take me to Gate Entry", "/site-security"],
  ])("opens the page for %s", (spoken, path) => {
    expect(gateVoiceNavigation(spoken)?.path).toBe(path);
  });

  it.each([
    "Open Gate Map for San Roman",
    "Open Gate Map and close this gate",
    "Do not go to Gate Dashboard",
    "Who is on Gate Dashboard?",
  ])("leaves %s to the assistant", spoken => {
    expect(gateVoiceNavigation(spoken)).toBeUndefined();
  });
});

it("opens the renamed Site Security composite by its product name", () => { expect(gateVoiceNavigation("open Site Security")).toEqual({screen:"gate-dashboard",path:"/site-security"}); });
