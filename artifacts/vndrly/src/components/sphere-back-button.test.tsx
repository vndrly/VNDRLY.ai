import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import SphereBackButton from "./sphere-back-button";

describe("SphereBackButton", () => {
  it("grows on hover without lifting", () => {
    render(
      <button type="button" className="group" aria-label="Back">
        <SphereBackButton />
      </button>,
    );

    const chrome = screen.getByTestId("sphere-back-circle");
    expect(chrome.className).toContain("sphere-button");
    expect(chrome.getAttribute("data-back-style")).toBe("true");
    const styles = readFileSync(resolve(process.cwd(), "src/components/sphere-back-button.css"), "utf8");
    expect(styles).toContain(':is(button, a):hover .sphere-button[data-back-style=true] { transform: scale(1.1); }');
    expect(chrome.className).not.toContain("translate-y");
  });
});
