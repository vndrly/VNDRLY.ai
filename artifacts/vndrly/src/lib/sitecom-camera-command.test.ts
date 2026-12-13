import { expect, it } from "vitest";
import { isSiteComCameraCommand } from "./sitecom-camera-command";
it("routes explicit camera commands while preserving visitor dictation", () => {
  for (const text of ["Switch to camera 6", "V, mute all audio", "Listen to cam 2", "Camera 3", "Please select camera 1"]) expect(isSiteComCameraCommand(text), text).toBe(true);
  for (const text of ["Bob Camera", "Camera company, red truck", "Here to inspect cameras", "Yes", "Texas"]) expect(isSiteComCameraCommand(text), text).toBe(false);
});
