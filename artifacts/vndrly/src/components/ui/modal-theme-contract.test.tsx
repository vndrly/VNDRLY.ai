import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

let resolvedTheme: "light" | "dark" = "light";

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ resolved: resolvedTheme }),
}));

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@workspace/api-client-react", () => ({
  useGetPartner: () => ({ data: null }),
  useGetVendor: () => ({ data: null }),
  getGetPartnerQueryKey: () => [],
  getGetVendorQueryKey: () => [],
}));

afterEach(() => {
  cleanup();
  resolvedTheme = "light";
});

describe("always-dark modal theme contract", () => {
  for (const pageTheme of ["light", "dark"] as const) {
    it(`places legacy unwrapped titles and descriptions in the header on ${pageTheme} pages`, () => {
      resolvedTheme = pageTheme;
      render(<Dialog open><DialogContent><DialogTitle>Edit visit</DialogTitle><DialogDescription>Correct driver details</DialogDescription><form><label>Driver<input /></label></form></DialogContent></Dialog>);
      const header = screen.getByTestId("app-modal-header");
      expect(header.contains(screen.getByText("Edit visit"))).toBe(true);
      expect(header.contains(screen.getByText("Correct driver details"))).toBe(true);
      expect(screen.getByTestId("modal-body").contains(screen.getByRole("textbox"))).toBe(true);
    });
    it(`keeps standard dialogs dark on ${pageTheme} pages with a dark body`, () => {
      resolvedTheme = pageTheme;
      render(
        <Dialog open>
          <DialogContent>
            <DialogTitle>Standard modal</DialogTitle>
            <DialogDescription>Standard description</DialogDescription>
          </DialogContent>
        </Dialog>,
      );

      expect(screen.getByRole("dialog").className).toContain("bg-[#242426]");
      const body = screen.getByTestId("modal-body");
      expect(body.className).toContain("bg-transparent");
      expect(body.style.colorScheme).toBe("dark");
      expect(screen.getByTestId("modal-accent-header").style.display).toBe("none");
    });

    it(`keeps confirmation dialogs dark on ${pageTheme} pages with a dark body`, () => {
      resolvedTheme = pageTheme;
      render(
        <AlertDialog open>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirmation modal</AlertDialogTitle>
              <AlertDialogDescription>Confirmation description</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction>Confirm</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>,
      );

      expect(screen.getByRole("alertdialog").className).toContain("bg-[#242426]");
      const body = screen.getByTestId("modal-body");
      expect(body.className).toContain("bg-transparent");
      expect(body.style.colorScheme).toBe("dark");
      expect(screen.getByTestId("modal-accent-header").style.display).toBe("none");
      const header = screen.getByTestId("app-modal-header");
      expect(header.contains(screen.getByText("Confirmation modal"))).toBe(true);
      expect(header.contains(screen.getByText("Confirmation description"))).toBe(true);
      expect(screen.getByRole("button", { name: "Confirm" }).closest(".modal-safe-footer")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Cancel" }).closest(".modal-safe-footer")).not.toBeNull();
    });
  }
});
