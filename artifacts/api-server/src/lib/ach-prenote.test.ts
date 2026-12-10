import { describe, expect, it } from "vitest";
import { buildPrenoteFile, routingNumberValid } from "./ach-prenote";

const company = { name: "Midcon Solutions", ein: "123456789", bankName: "Test Bank", routingNumber: "021000021", accountNumber: "1234567890", accountType: "checking" as const, identification: "COMPANY" };
const employee = { name: "Ada Worker", routingNumber: "111000025", accountNumber: "987654321", accountType: "savings" as const, identification: "42" };

describe("ACH prenote", () => {
  it("checks the ABA routing checksum", () => {
    expect(routingNumberValid("021000021")).toBe(true);
    expect(routingNumberValid("111000025")).toBe(true);
    expect(routingNumberValid("021000022")).toBe(false);
    expect(routingNumberValid("12345678")).toBe(false);
  });

  it("builds a zero-amount prenote with 94-character records", () => {
    const file = buildPrenoteFile(company, [employee], new Date("2026-12-10T15:04:00Z"));
    const lines = file.trimEnd().split("\n");
    expect(lines.every((line) => line.length === 94)).toBe(true);
    expect(lines.length % 10).toBe(0);
    expect(lines[0].slice(0, 4)).toBe("101 ");
    expect(lines[1].slice(0, 4)).toBe("5200");
    expect(lines[2].slice(0, 3)).toBe("628");
    expect(lines[3].slice(0, 3)).toBe("633");
    expect(lines[2].slice(29, 39)).toBe("0000000000");
    expect(lines[3].slice(29, 39)).toBe("0000000000");
    expect(lines[1].slice(53, 63)).toBe("PRENOTE   ");
    expect(file).not.toContain("9876543210");
  });
});
