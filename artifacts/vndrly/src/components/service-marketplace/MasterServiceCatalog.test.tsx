import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import MasterServiceCatalog from "./MasterServiceCatalog";
const writes: any[] = [];
beforeEach(async () => {
  writes.length = 0;
  await i18n.changeLanguage("en");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        writes.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ selected: true }));
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 1,
              name: "Gatekeeping",
              definition: "Vehicle admission at staffed entrances",
              category: "Security",
              aliases: ["Perimeter security", "Site presence"],
              selections: [],
            },
          ],
        }),
      );
    }),
  );
});
function mount() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MasterServiceCatalog vendorId={7} />
    </QueryClientProvider>,
  );
}
describe("master catalog selection", () => {
  it("finds a service by an alias and saves its checked selection and price", async () => {
    mount();
    await screen.findByText("Gatekeeping");
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "site presence" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Your advertised price"), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Services" }));
    await waitFor(() =>
      expect(writes).toEqual([
        {
          selected: true,
          unitPrice: 45,
          unit: "per_hour",
          currency: "USD",
          capacity: 1,
        },
      ]),
    );
    await screen.findByRole("status");
  });
  it("does not submit an empty advertised price as zero", async () => {
    mount();
    await screen.findByText("Gatekeeping");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Save Services" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Enter a valid price",
    );
    expect(writes).toEqual([]);
  });
});
