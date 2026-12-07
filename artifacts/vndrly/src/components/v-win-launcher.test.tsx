import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VWinLauncher } from "./v-win-launcher";
import desktopRelease from "../../../vwin-desktop/release.json";

vi.mock("@/components/sidebar-button", () => ({ default: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => <button onClick={onClick}>{children}</button> }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("downloads the complete Windows installer without opening the web player", () => {
  const popup = vi.spyOn(window, "open").mockImplementation(() => null);
  let download: HTMLAnchorElement | undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { download = this; });
  render(<VWinLauncher />);
  fireEvent.click(screen.getByRole("button", { name: "V/WIN" }));
  expect(popup).not.toHaveBeenCalled();
  expect(download?.href).toBe(`https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-${desktopRelease.version}/VWIN-Setup-${desktopRelease.version}.exe`);
  expect(download?.download).toBe(`VWIN-Setup-${desktopRelease.version}.exe`);
});
