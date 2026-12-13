import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GateSurfaceNotice, GateSurfaceNotices } from "./gate-surface-notice";
afterEach(cleanup);
it("omits notices from the page tree without removing operational controls", () => {
 render(<GateSurfaceNotices.Provider value={false}><GateSurfaceNotice><p role="alert">Gate watch could not be loaded. Please retry.</p></GateSurfaceNotice><button>Assume Watch</button></GateSurfaceNotices.Provider>);
 expect(screen.queryByRole("alert")).toBeNull();
 expect(screen.queryByText(/Gate watch could/)).toBeNull();
 expect(screen.getByRole("button", { name: "Assume Watch" })).toBeTruthy();
});
it("retains existing notices on other surfaces", () => {
 render(<GateSurfaceNotice><p role="alert">Existing notice</p></GateSurfaceNotice>);
 expect(screen.getByRole("alert").textContent).toBe("Existing notice");
});
