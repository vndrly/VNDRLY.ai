import { expect, it } from "vitest";
import {
  emptyTicketRouting,
  ticketRoutingProblems,
  canTransitionTicketRouting,
} from "./ticket-routing";
it("preserves customer references and separates GL from service codes", () => {
  const d = emptyTicketRouting();
  d.fields.partnerTrackingNumber = "0001";
  d.fields.glCode = "2100-105";
  d.fields.serviceCode = "GATE-01";
  expect(JSON.parse(JSON.stringify(d)).fields).toMatchObject({
    partnerTrackingNumber: "0001",
    glCode: "2100-105",
    serviceCode: "GATE-01",
  });
});
it("reconciles a multiwell allocation and rejects duplicate full charges", () => {
  const d = emptyTicketRouting();
  d.fields.serviceCode="SEC-001"; d.serviceBinding={partnerWorkTypeId:1,canonicalServiceId:1,mappingVersion:1,catalogSourceHash:"fixture",code:"SEC-001"};
  d.allocations = ["26DC0028", "26DC0027", "26DC0022", "26DC0021"].map(
    (afe) => ({
      lineItemId: null,
      well: "Pad",
      afe,
      costCenter: "",
      glCode: "",
      serviceCode: "",
      amountCents: 131525,
    }),
  );
  expect(ticketRoutingProblems(d, 526100, [], false)).toEqual([]);
  d.allocations[0].amountCents = 526100;
  expect(ticketRoutingProblems(d, 526100, [], false)).toContain(
    "Allocation amounts must equal the ticket total",
  );
});
it("does not confuse print preparation, field approval, receipt and payment", () => {
  const d = emptyTicketRouting();
  expect(canTransitionTicketRouting(d, "payment_issued")).toBe(false);
  d.stage = "received";
  d.profile.route = "ticket_first";
  expect(canTransitionTicketRouting(d, "invoice_approved")).toBe(false);
  expect(canTransitionTicketRouting(d, "ticket_approved")).toBe(true);
  d.stage = "ticket_approved";
  expect(canTransitionTicketRouting(d, "payment_issued")).toBe(false);
  d.profile.route = "self_billing";
  expect(canTransitionTicketRouting(d, "payment_issued")).toBe(true);
});
it("requires confirmed profile fields, valid line ownership and field verification", () => {
  const d = emptyTicketRouting();
  d.fields.serviceCode="SEC-001"; d.serviceBinding={partnerWorkTypeId:1,canonicalServiceId:1,mappingVersion:1,catalogSourceHash:"fixture",code:"SEC-001"};
  d.profile.requiredFields = ["afe"];
  d.profile.signatureRequired = true;
  d.allocations = [
    {
      lineItemId: 9,
      well: "",
      afe: "A1",
      costCenter: "",
      glCode: "",
      serviceCode: "",
      amountCents: 1,
    },
  ];
  expect(ticketRoutingProblems(d, 1, [8], false)).toEqual([
    "AFE is required",
    "Partner field verification is required",
    "An allocation refers to a line outside this ticket",
  ]);
});

it("requires a real catalog binding and partner-required tax jurisdiction before submission readiness",()=>{
  const d=emptyTicketRouting();d.profile.taxJurisdictionRequired=true;
  expect(ticketRoutingProblems(d,0,[],false,null)).toEqual(["Partner catalog service match needs review","Tax jurisdiction must be resolved"]);
  d.fields.serviceCode="SEC-001";d.serviceBinding={partnerWorkTypeId:1,canonicalServiceId:1,mappingVersion:1,catalogSourceHash:"fixture",code:"SEC-001"};
  expect(ticketRoutingProblems(d,0,[],false,"Oklahoma / County")).toEqual([]);
});
