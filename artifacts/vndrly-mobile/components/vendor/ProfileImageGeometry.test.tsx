import { describe, it, expect } from "vitest";
import { profileImageGeometry } from "./ProfileImageGeometry";
describe("web logo output geometry", () => {
  it("caps main output while preserving aspect ratio without upscaling", () => {
    expect(profileImageGeometry(2400, 1200, false)).toMatchObject({
      outWidth: 1024,
      outHeight: 512,
    });
    expect(profileImageGeometry(120, 60, false)).toMatchObject({
      outWidth: 120,
      outHeight: 60,
    });
  });
  it("outputs a 512 square and bounds a dragged crop inside source", () => {
    expect(
      profileImageGeometry(1200, 600, true, 2, { x: 99999, y: -99999 }),
    ).toMatchObject({
      outWidth: 512,
      outHeight: 512,
      side: 300,
      x: 900,
      y: 0,
      needsCrop: true,
    });
  });
  it("skips crop UI for the web two-percent tolerance", () => {
    expect(profileImageGeometry(1000, 1000, true).needsCrop).toBe(false);
    expect(profileImageGeometry(1001, 1000, true).needsCrop).toBe(false);
    expect(profileImageGeometry(1100, 1000, true).needsCrop).toBe(true);
  });
  it("rejects invalid images", () => {
    expect(() => profileImageGeometry(0, 500, true)).toThrow(
      "Image has no dimensions",
    );
  });
});
