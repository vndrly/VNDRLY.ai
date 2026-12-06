import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AssistantMarkdown } from "@/components/assistant-markdown";

describe("AssistantMarkdown links", () => {
  it("opens private attachments through the authenticated storage endpoint", () => {
    render(<AssistantMarkdown text="[Layout.pdf](/objects/uploads/11111111-1111-4111-8111-111111111111)" />);
    const link=screen.getByRole("link",{name:"Layout.pdf"});
    expect(link.getAttribute("href")).toBe("/api/storage/objects/uploads/11111111-1111-4111-8111-111111111111");
    expect(link.getAttribute("target")).toBe("_blank");
  });
  it("renders bills-to-pay slug as an internal link", () => {
    render(<AssistantMarkdown text="[Open bills to pay](bills-to-pay)" />);
    const link = screen.getByRole("link", { name: "Open bills to pay" });
    expect(link.getAttribute("href")).toBe("/bills-to-pay");
    expect(link.className).toContain("var(--brand-primary)");
  });

  it("unwraps bold-wrapped markdown links", () => {
    render(
      <AssistantMarkdown text="**[Open Bills to Pay](/bills-to-pay)**" />,
    );
    expect(screen.getByRole("link", { name: "Open Bills to Pay" })).toBeTruthy();
  });
});
