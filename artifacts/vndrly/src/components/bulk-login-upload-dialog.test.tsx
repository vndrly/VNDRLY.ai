import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BulkLoginUploadDialog, { parseBulkLoginCsv } from "./bulk-login-upload-dialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: { defaultValue?: string }) => values?.defaultValue ?? key }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({
    primary: "#00a9c8",
    accent: "#00a9c8",
    logoUrl: null,
    logoSquareUrl: null,
    name: "MidCon Solutions",
    isOrgBranded: true,
  }),
}));

// Lock in the contract between the CSV the admin uploads and the rows
// we send to POST /api/field-employees/bulk-login. Drift here corrupts
// the per-row error mapping users rely on to fix their CSV.

describe("parseBulkLoginCsv", () => {
  const header = "firstName,lastName,email,password,language";
  it("collects exactly the five agreed fields and preserves separate names", () => {
    const { rows, fileError } = parseBulkLoginCsv(`${header}\nAlice,Rivera,ALICE@example.com,Password123,en`);
    expect(fileError).toBeNull();
    expect(rows[0]).toEqual({ rowNumber: 1, firstName: "Alice", lastName: "Rivera", email: "alice@example.com", password: "Password123", language: "en", parseError: undefined });
  });
  it.each(["employeeId,email,password,displayName,language", "firstName,lastName,email,password", `${header},employeeId`, "firstName,firstName,email,password,language"])("rejects obsolete, extra or missing columns: %s", columns => {
    expect(parseBulkLoginCsv(`${columns}\nAlice,Rivera,alice@example.com,Password123,en`).fileError).toMatch(/exactly/);
  });
  it.each([
    [",Rivera,alice@example.com,Password123,en", /First name/],
    ["Alice,,alice@example.com,Password123,en", /Last name/],
    ["Alice,Rivera,invalid,Password123,en", /email/i],
    ["Alice,Rivera,alice@example.com,short,en", /8 characters/],
    ["Alice,Rivera,alice@example.com,Password123,fr", /Language/],
  ])("validates each required value: %s", (row, error) => {
    expect(parseBulkLoginCsv(`${header}\n${row}`).rows[0].parseError).toMatch(error);
  });
  it("accepts BOM, header formatting, reordered fields and language casing", () => {
    const { rows, fileError } = parseBulkLoginCsv("\uFEFFLast Name,FIRST_NAME,EMAIL,Password,Language\nRivera,Alice,alice@example.com,Password123,ES");
    expect(fileError).toBeNull();
    expect(rows[0]).toMatchObject({ firstName: "Alice", lastName: "Rivera", language: "es", parseError: undefined });
  });
  it("preserves passwords and skips empty rows", () => {
    const { rows } = parseBulkLoginCsv(`${header}\nAlice,Rivera,alice@example.com, Password123 ,en\n,,,,\n`);
    expect(rows).toHaveLength(1);
    expect(rows[0].password).toBe(" Password123 ");
  });
  it("rejects empty files", () => expect(parseBulkLoginCsv("").fileError).toMatch(/empty/i));
});
it("uses a minicard button for the CSV template download", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BulkLoginUploadDialog visible />
    </QueryClientProvider>,
  );

  fireEvent.click(screen.getByTestId("button-open-bulk-login-upload"));
  const download = await screen.findByTestId("button-download-bulk-login-template");
  expect(download.classList.contains("vendor-mini-card-button")).toBe(true);
  expect(download.querySelector("img")).toBeNull();
});
