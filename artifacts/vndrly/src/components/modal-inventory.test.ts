import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function productionTsxFiles(directory = srcRoot): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return productionTsxFiles(path);
    if (!entry.name.endsWith(".tsx") || /\.(test|spec)\.tsx$/.test(entry.name)) return [];
    return [path];
  });
}

// Match JSX opening tags, not CSS selector strings such as closest('[role="dialog"]').
const hasDialogRole = (source: string) => /<[A-Za-z][^>]*\brole\s*=\s*["']dialog["']/.test(source);

function sourceFor(relativePath: string): string {
  return readFileSync(resolve(srcRoot, relativePath), "utf8");
}

function relativePath(path: string): string {
  return relative(srcRoot, path).replaceAll("\\", "/");
}

describe("production modal inventory", () => {
  it("distinguishes actual dialog elements from selectors used to inspect existing dialogs", () => {
    expect(hasDialogRole('<section\n role="dialog" aria-modal="true">')).toBe(true);
    expect(hasDialogRole("heading.closest('[role=\"dialog\"]')")).toBe(false);
  });
  it("keeps page theme state out of shared and custom modal chrome", () => {
    const themeIndependentFiles = [
      "components/ui/dialog.tsx",
      "components/ui/alert-dialog.tsx",
      "components/ui/sheet.tsx",
      "components/notification-send-to-dialog.tsx",
      "components/notifications-modal.tsx",
    ];

    for (const file of themeIndependentFiles) {
      expect(sourceFor(file), file).not.toContain('from "@/hooks/use-theme"');
    }
  });

  it("limits hand-authored dialog roles to the documented helpers and notification preview", () => {
    const actual = productionTsxFiles()
      .filter((file) => hasDialogRole(readFileSync(file, "utf8")))
      .map(relativePath)
      .sort();

    expect(actual).toEqual([
      "components/plate-state-picker.tsx",
      "components/public-askv.tsx",
      "components/work-hub/notification-tree.tsx",
    ]);
    expect(sourceFor("components/public-askv.tsx")).toContain('aria-modal="false"');
    expect(sourceFor("components/plate-state-picker.tsx")).toContain('aria-haspopup="dialog"');
  });

  it("opts the Find Vendor sheet into modal chrome without changing navigation", () => {
    expect(sourceFor("pages/ticket-detail.tsx")).toMatch(/<SheetContent[^>]*\bmodalChrome\b/);
    expect(sourceFor("components/ui/sidebar.tsx")).not.toContain("modalChrome");
  });

  it("requires bare dialogs to render shared headers or labeled photo-viewer chrome", () => {
    const bareDialogFiles = productionTsxFiles().filter((file) => {
      const source = readFileSync(file, "utf8");
      return /<DialogContent[\s\S]{0,300}?\bbare\b/.test(source);
    });

    expect(bareDialogFiles.map(relativePath).sort()).toEqual([
      "components/assistant-panel.tsx",
      "components/change-password-modal.tsx",
      "components/employee-dialog-content.tsx",
      "components/gate-assume-watch-flyout.tsx",
      "components/mini-card-dialog-content.tsx",
      "components/notification-send-to-dialog.tsx",
      "components/notifications-modal.tsx",
      "components/work-hub/email-connection-wizard.tsx",
      "components/work-hub/visitor-notification-detail.tsx",
    ]);
    for (const file of bareDialogFiles) {
      const source = readFileSync(file, "utf8");
      if (relativePath(file) === "components/work-hub/visitor-notification-detail.tsx") {
        // The photo lightbox uses its image label and a dismiss control instead of company chrome.
        expect(source).toContain('className="hub-visitor-photo-header"');
        expect(source).toContain("<DialogTitle>{photo.label}</DialogTitle>");
        expect(source).toContain('<ModalDismissButton label="Close"');
      } else if (relativePath(file) === "components/work-hub/email-connection-wizard.tsx") {
        // The compact email wizard supplies its labeled heading and description directly.
        expect(source).toContain('className="hub-email-connection-heading"');
        expect(source).toContain("<DialogTitle>");
        expect(source).toContain("<DialogDescription>");
        expect(source).toContain("<Button onClick={() => { setOpen(false); reset(); }}>Close</Button>");
      } else {
        expect(source, relativePath(file)).toContain("<AppModalHeader");
      }
    }
  });
});
