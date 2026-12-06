vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, activeMembershipId: 1 } }) }));
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FilesAndNotes } from "./files-and-notes";
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./files", () => ({ WorkHubFiles: () => <div>Working file library</div> }));
vi.mock("./collaboration", () => ({ HubError: ({ error }: any) => error ? <p role="alert">{error.message}</p> : null }));
vi.mock("@/components/brand-pill-button", () => ({ default: ({ children, tone: _tone, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("@/components/png-pill-rollover", () => ({
  brandImagePillSrc: () => "brand-pill.png",
  PngPillButton: ({ children, activeSrc: _activeSrc, idleSrc: _idleSrc, ...props }: any) => <button {...props}>{children}</button>,
}));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#0f766e", name: "MidCon Solutions" }) }));
vi.mock("@/lib/work-hub-client", async importOriginal => ({ ...await importOriginal<any>(), workHubRequest: mocks.request }));
describe("Files and channel notes", () => {
  beforeEach(() => {
    mocks.request.mockReset();
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init) return {};
      if (path === "/channels") return [{ id: "shared", name: "Shared crew", ownerOrgType: "partner", ownerOrgId: 88 }];
      return [{ id: "note", title: "Safety briefing", body: "Original", version: 4, updatedAt: "2026-09-09T12:00:00Z" }];
    });
  });
  it("keeps channel notes accessible alongside the new file library and uses their owner's versioned contract", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FilesAndNotes/></QueryClientProvider>);
    expect(screen.getByRole("heading", { name: "File Library" }).closest("section")).toBeNull();
    expect(document.querySelector("section[data-work-hub-card]")?.className).toContain("rounded-xl");
    expect(screen.getByRole("tab", { name: "File library" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Working file library")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Channel notes" }));
    expect(screen.getByRole("tab", { name: "Channel notes" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(await screen.findByRole("button", { name: "Edit note" }));
    fireEvent.change(screen.getByLabelText("Note text"), { target: { value: "Updated briefing" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/shared/notes/note", expect.objectContaining({ method: "PATCH" })));
    const call = mocks.request.mock.calls.find(([path, init]) => path === "/channels/shared/notes/note" && init)!;
    expect(JSON.parse(call[1].body)).toMatchObject({ owner: { type: "partner", id: 88 }, expectedVersion: 4, payload: { title: "Safety briefing", body: "Updated briefing" } });
  });

  it("shows recorded upload attribution and leaves unavailable metadata blank", async () => {
    mocks.request.mockResolvedValueOnce([
      { id: "first", fileName: "inspection.pdf", uploaderName: "Example Uploader", contentType: "application/pdf", byteSize: 0, finalizedAt: "2026-09-09T12:00:00Z" },
      { id: "second", fileName: "archive.pdf", contentType: "application/pdf", byteSize: null, finalizedAt: null },
    ]);
    render(<QueryClientProvider client={new QueryClient()}><FilesAndNotes /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("tab", { name: "Existing uploads" }));
    const recorded = (await screen.findByRole("heading", { name: "inspection.pdf" })).closest("article")!;
    expect(recorded.textContent).toContain("Uploaded by Example Uploader");
    expect(recorded.textContent).toContain("0 B");
    expect(recorded.querySelector("time")?.dateTime).toBe("2026-09-09T12:00:00Z");
    const incomplete = screen.getByRole("heading", { name: "archive.pdf" }).closest("article")!;
    expect(incomplete.textContent).not.toContain("Uploaded by");
    expect(incomplete.querySelector("time")).toBeNull();
  });
});
