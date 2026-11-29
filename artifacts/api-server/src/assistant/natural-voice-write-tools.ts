import { createHash, createHmac } from "node:crypto";
import { normalizePlateState } from "@workspace/plate-state";
import { SESSION_SECRET, type SessionPayload } from "../lib/session";
import { classifyToolResult } from "./tool-result";

function err(message: string): string {
  return JSON.stringify({ ok: false, error: message });
}
function argsOf(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}
function positiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
/** A transport success alone is not a saved Gate visit receipt. */
function gateReceiptFailure(value: unknown, expectedVisitId?: number): string | null {
  const receipt = argsOf(value);
  if (typeof receipt.status === "number" && receipt.status >= 500)
    return JSON.stringify({ ok: false, status: "outcome_unknown", error: "The Gate server failed while saving. Check the original operation before any retry; do not submit a replacement." });
  const classification = classifyToolResult(JSON.stringify(value) ?? "null", true);
  if (classification === "failure" &&
      (receipt.error || receipt.ok === false || receipt.success === false || receipt.canonicalApplied === false || receipt.status)) {
    return JSON.stringify({ ...receipt, ok: false });
  }
  if (classification !== "success" ||
      !positiveId(receipt.id) || (expectedVisitId !== undefined && receipt.id !== expectedVisitId)) {
    return JSON.stringify({
      ok: false,
      status: "outcome_unknown",
      code: "assistant.action_outcome_unknown",
      error: "The Gate API did not return a valid saved visit receipt. Check the existing operation and visit before retrying; do not submit a new action.",
    });
  }
  return null;
}
export async function verifySavedGateVisit(receipt: Record<string, unknown>, session: SessionPayload, checkout: boolean): Promise<string | null> {
  const savedReceipt = Object.fromEntries(["id", "firstName", "lastName", "siteLocationId", "checkInTime", "checkOutTime", "vehiclePlate", "plateState"].map(key => [key, receipt[key]]));
  const unknown = JSON.stringify({ ok: false, status: "outcome_unknown", visitId: receipt.id,
    savedReceipt,
    error: "The save response arrived, but the current visit could not be verified. Read this visit before any retry; do not submit a replacement." });
  try {
    const current = argsOf(await callNaturalVoiceDomainApi(`/visits/gate/${receipt.id}/receipt`, "GET", {}, session));
    if (gateReceiptFailure(current, receipt.id as number)) return unknown;
    for (const key of ["firstName", "lastName", "siteLocationId", "checkInTime"])
      if (receipt[key] == null || current[key] !== receipt[key]) return unknown;
    for (const key of ["vehiclePlate", "plateState"])
      if ((current[key] ?? null) !== (receipt[key] ?? null)) return unknown;
    if (checkout && (!receipt.checkOutTime || current.checkOutTime !== receipt.checkOutTime)) return unknown;
    return null;
  } catch { return unknown; }
}
function missingCheckInFields(args: Record<string, unknown>): string[] {
  const missing: string[] = [];
  if (typeof args.firstName !== "string" || !args.firstName.trim())
    missing.push("firstName");
  if (typeof args.lastName !== "string" || !args.lastName.trim())
    missing.push("lastName");
  if (!positiveId(args.siteLocationId)) missing.push("siteLocationId");
  const plate = typeof args.vehiclePlate === "string" && args.vehiclePlate.trim();
  const stateProvided = args.plateState != null && String(args.plateState).trim();
  if (plate && (stateProvided || process.env.VNDRLY_REQUIRE_PLATE_STATE === "1") &&
      !normalizePlateState(typeof args.plateState === "string" ? args.plateState : null))
    missing.push("plateState");
  return missing;
}
/** Reuse the real API boundary: assignment, role, geofence, audit, GPS and events. */
export async function callNaturalVoiceDomainApi(
  path: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  input: Record<string, unknown>,
  session: SessionPayload,
  extraHeaders: Record<string, string> = {},
): Promise<Record<string, unknown> | unknown[]> {
  if (!session.userId) return { ok: false, error: "You must be signed in." };
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      ...session,
      iat: session.iat ?? now,
      exp: Math.min(session.exp ?? now + 60, now + 60),
    }),
  ).toString("base64");
  const signature = createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("hex");
  const port = /^\d+$/.test(process.env.PORT ?? "8080")
    ? (process.env.PORT ?? "8080")
    : "8080";
  const {
    confirmed: _confirmed,
    voiceSessionId: _session,
    ...body
  } = input;
  // This flag was set by the typed runtime only after server-owned confirmation.
  // Asset custody's canonical API requires it in addition to version and operation ID.
  if (/^\/implementation-a\/assets\/[^/]+\/(checkout|return|transfer|verify-issued)$/.test(path) || (path === "/implementation-a/subscriptions" && method === "POST"))
    body.confirmed = _confirmed === true;
  const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: {
      ...extraHeaders,
      "Content-Type": "application/json",
      "X-VNDRLY-Source": "askv",
      "X-VNDRLY-Client": "assistant",
      cookie: `vndrly_session=${payload}.${signature}`,
    },
    ...(method !== "GET" ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  if (response.ok && response.status === 204) return { ok: true, status: "applied" };
  const result = (await response.json()) as Record<string, unknown> | unknown[];
  if (!response.ok) {
    const failure = Array.isArray(result) ? {} : result;
    return {
      ok: false,
      error: failure.message ?? failure.error ?? "The action did not complete.",
      code: failure.code,
      status: response.status,
      // Onboarding reports exact missing paths so AskV can repair the saved
      // draft using the canonical validator's result.
      ...(Array.isArray(failure.missing) && failure.missing.every((field) => typeof field === "string")
        ? { missing: failure.missing }
        : {}),
    };
  }
  return result;
}
async function gatekeeper(session: SessionPayload): Promise<boolean> {
  if (session.userId && session.vendorId && session.vendorPeopleId) {
    const { resolveVendorPersonAccess } = await import("../lib/vendor-person-access");
    const access = await resolveVendorPersonAccess(session);
    return Boolean(access && (access.isVendorAdmin || access.operationalRoles.some(role => role === "gatekeeper" || role === "gate_supervisor")));
  }
  return Boolean(
    session.userId &&
    (session.role === "vendor" || (session.role === "field_employee" && session.managedSubcontractor)) &&
    session.vendorId &&
    (session.vendorRole === "gatekeeper" || session.vendorRole === "gate_supervisor"),
  );
}
const GATE_FORM_FIELDS = ["firstName", "lastName", "company", "vehiclePlate", "plateState", "purpose", "notes", "expectedDurationMinutes", "siteLocationId", "hostType", "hostPartnerId", "hostVendorId", "gateStationId", "entryCategory", "latitude", "longitude"] as const;
function gateFormValues(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(GATE_FORM_FIELDS.filter((key) => args[key] != null).map((key) => [key, args[key]]));
}
function writeGuard(
  args: Record<string, unknown>,
  confirmed: boolean,
): string | null {
  if (confirmed && args.confirmed !== true)
    return JSON.stringify({
      ok: false,
      error: "Please confirm the exact action first.",
      requiresConfirmation: true,
    });
  if (typeof args.idempotencyKey !== "string" || !args.idempotencyKey.trim())
    return err("An action idempotency key is required.");
  return null;
}
export async function prepareVisitorCheckIn(input: unknown): Promise<string> {
  const supplied = argsOf(input);
  const state = normalizePlateState(typeof supplied.plateState === "string" ? supplied.plateState : null);
  const args = state ? { ...supplied, plateState: state } : supplied;
  const missing = missingCheckInFields(args);
  const promptField = missing[0] ?? null;
  return JSON.stringify({
    ok: missing.length === 0,
    action: "prepare_visitor_check_in",
    missing,
    draft: args,
    execution: "client",
    intent: { name: "prefill_gate_visit", arguments: { mode: "check-in", values: gateFormValues(args), missing } },
    ...(promptField
      ? {
          recovery: {
            kind: "input",
            promptField,
            offerCamera:
              missing.includes("vehiclePlate") ||
              missing.includes("plateState"),
            reportSystemFailure: false,
          },
        }
      : {}),
  });
}
export async function confirmVisitorCheckIn(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  if (!(await gatekeeper(session)))
    return err("Visitor check-in requires your assigned Gatekeeper account.");
  const args = argsOf(input);
  const guard = writeGuard(args, true);
  if (guard) return guard;
  const missing = missingCheckInFields(args);
  if (missing.length) return err(`Missing ${missing.join(", ")}.`);
  const result = (await callNaturalVoiceDomainApi(
    "/visits/gate/check-in",
    "POST",
    args,
    session,
  )) as Record<string, unknown>;
  const receiptFailure = gateReceiptFailure(result);
  if (receiptFailure) return receiptFailure;
  const readbackFailure = await verifySavedGateVisit(result, session, false);
  if (readbackFailure) return readbackFailure;
  const displayName = [args.firstName, args.lastName]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim())
    .join(" ");
  return JSON.stringify(
    result.error
      ? result
      : {
          ok: true,
          action: "visitor_checked_in",
          visitId: result.id,
          verification: "canonical_readback",
          displayName,
          message: `${displayName} checked in.`,
          responseMode: "concise",
          refresh: ["gate", "visits"],
        },
  );
}
export async function findActiveVisitors(
  input: unknown,
  session?: SessionPayload,
): Promise<string> {
  if (
    !session?.userId ||
    (!["admin", "partner", "vendor"].includes(session.role ?? "") && !(await gatekeeper(session)))
  )
    return err("You cannot view visitor records.");
  const args = argsOf(input);
  const query = new URLSearchParams({ activeOnly: "true", limit: "1000" });
  if (positiveId(args.siteLocationId))
    query.set("siteLocationId", String(args.siteLocationId));
  const result = await callNaturalVoiceDomainApi(
    `/visits?${query}`,
    "GET",
    {},
    session,
  );
  if (!Array.isArray(result)) return JSON.stringify(result);
  const needle =
    typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
  const plate =
    typeof args.vehiclePlate === "string"
      ? args.vehiclePlate.trim().toLowerCase()
      : "";
  const matches = result
    .filter((row) => {
      const r = argsOf(row);
      return (
        (!positiveId(args.visitId) || r.id === args.visitId) &&
        (!plate || String(r.vehiclePlate ?? "").toLowerCase() === plate) &&
        (!needle ||
          [
            r.firstName,
            r.lastName,
            `${r.firstName} ${r.lastName}`,
            r.company,
            r.vehiclePlate,
          ].some((value) =>
            String(value ?? "")
              .toLowerCase()
              .includes(needle),
          ))
      );
    })
    .slice(0, 8)
    .map((row) => {
      const r = argsOf(row);
      return {
        id: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
        company: r.company,
        vehiclePlate: r.vehiclePlate,
        siteLocationId: r.siteLocationId,
        admissionStatus: r.admissionStatus,
      };
    });
  return JSON.stringify({ ok: true, matches, needsChoice: matches.length > 1 });
}

function normalizedGatePlate(value: unknown): string {
  return typeof value === "string"
    ? value.toUpperCase().replace(/[^A-Z0-9]/g, "")
    : "";
}

function normalizedGateText(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function gateHistoryPublicRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    company: row.company,
    vehiclePlate: normalizedGatePlate(row.vehiclePlate),
    plateState:
      typeof row.plateState === "string"
        ? row.plateState.trim().toUpperCase()
        : null,
    purpose: row.purpose,
    notes: row.notes,
    expectedDurationMinutes: row.expectedDurationMinutes,
    siteLocationId: row.siteLocationId,
    siteName: row.siteName,
    hostType: row.hostType,
    hostPartnerId: row.hostPartnerId,
    hostVendorId: row.hostVendorId,
    checkInTime: row.checkInTime,
    checkOutTime: row.checkOutTime,
    recordedByUserId: row.recordedByUserId,
    recordedByName: row.recordedByName,
  };
}

export async function searchGateHistory(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  if (!(await gatekeeper(session)))
    return err("Gate history requires your assigned Gatekeeper account.");
  const args = argsOf(input);
  const query = new URLSearchParams({ limit: "25" });
  if (positiveId(args.siteLocationId))
    query.set("siteLocationId", String(args.siteLocationId));
  if (typeof args.from === "string" && args.from.trim())
    query.set("from", args.from.trim());
  if (typeof args.to === "string" && args.to.trim())
    query.set("to", args.to.trim());
  if (typeof args.vehiclePlate === "string" && normalizedGatePlate(args.vehiclePlate))
    query.set("vehiclePlate", normalizedGatePlate(args.vehiclePlate));
  if (typeof args.plateState === "string" && args.plateState.trim())
    query.set("plateState", args.plateState.trim().toUpperCase());
  if (args.activeOnly === true) query.set("activeOnly", "true");

  const result = await callNaturalVoiceDomainApi(
    `/visits?${query}`,
    "GET",
    {},
    session,
  );
  if (!Array.isArray(result)) return JSON.stringify(result);

  const plate = normalizedGatePlate(args.vehiclePlate);
  const state =
    typeof args.plateState === "string"
      ? args.plateState.trim().toUpperCase()
      : "";
  const firstName = normalizedGateText(args.firstName);
  const lastName = normalizedGateText(args.lastName);
  const company = normalizedGateText(args.company);
  const freeQuery = normalizedGateText(args.query);

  const matches = result
    .map((row) => argsOf(row))
    .filter((row) => {
      if (plate && normalizedGatePlate(row.vehiclePlate) !== plate) return false;
      if (
        state &&
        String(row.plateState ?? "").trim().toUpperCase() !== state
      )
        return false;
      if (firstName && normalizedGateText(row.firstName) !== firstName)
        return false;
      if (lastName && normalizedGateText(row.lastName) !== lastName)
        return false;
      if (company && normalizedGateText(row.company) !== company) return false;
      if (
        freeQuery &&
        ![
          row.firstName,
          row.lastName,
          `${row.firstName ?? ""} ${row.lastName ?? ""}`,
          row.company,
          row.vehiclePlate,
          row.siteName,
        ].some((value) => normalizedGateText(value).includes(freeQuery))
      )
        return false;
      return true;
    })
    .sort((a, b) => {
      const right = Date.parse(String(b.checkInTime ?? "")) || 0;
      const left = Date.parse(String(a.checkInTime ?? "")) || 0;
      return right - left;
    })
    .slice(0, 25)
    .map(gateHistoryPublicRow);

  return JSON.stringify({ ok: true, matches, count: matches.length });
}

export async function resolveGateCheckInCandidate(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  if (!(await gatekeeper(session)))
    return err("Gate candidate resolution requires your assigned Gatekeeper account.");
  const args = argsOf(input);
  const vehiclePlate = normalizedGatePlate(args.vehiclePlate);
  const historyInput = vehiclePlate
    ? {
        vehiclePlate,
        plateState: args.plateState,
      }
    : {
        firstName: args.firstName,
        lastName: args.lastName,
        company: args.company,
        siteLocationId: args.siteLocationId,
      };
  const searched = JSON.parse(
    await searchGateHistory(historyInput, session),
  ) as { error?: string; matches?: Array<Record<string, unknown>> };
  if (searched.error || !searched.matches) return JSON.stringify(searched);

  const states = [
    ...new Set(
      searched.matches
        .map((row) =>
          typeof row.plateState === "string"
            ? row.plateState.trim().toUpperCase()
            : "",
        )
        .filter(Boolean),
    ),
  ];
  if (vehiclePlate && !args.plateState && states.length > 1 &&
      (process.env.VNDRLY_REQUIRE_PLATE_STATE === "1" || !args.firstName || !args.lastName)) {
    return JSON.stringify({
      ok: false,
      confidence: "ambiguous",
      candidates: searched.matches.slice(0, 8),
      clarification: {
        field: "plateState",
        prompt: "Which plate state should I use?",
        options: states,
      },
    });
  }

  const candidate = searched.matches[0] ?? null;
  const draft: Record<string, unknown> = {};
  const provenance: Record<string, string> = {};
  const explicitFields = [
    "firstName",
    "lastName",
    "company",
    "vehiclePlate",
    "plateState",
    "purpose",
    "notes",
    "expectedDurationMinutes",
    "siteLocationId",
    "gateStationId",
    "destinationGateId",
    "destinationId",
    "hostType",
    "hostPartnerId",
    "hostVendorId",
    "entryCategory",
    "latitude",
    "longitude",
  ] as const;
  for (const field of explicitFields) {
    if (args[field] == null || args[field] === "") continue;
    draft[field] =
      field === "vehiclePlate" ? normalizedGatePlate(args[field]) : args[field];
    provenance[field] = "explicit";
  }

  if (candidate) {
    const historicalFields = [
      "firstName",
      "lastName",
      "company",
      "siteLocationId",
    ] as const;
    for (const field of historicalFields) {
      if (draft[field] != null || candidate[field] == null) continue;
      draft[field] = candidate[field];
      provenance[field] = "most_recent_authorized_visit";
    }
    if (!draft.vehiclePlate && candidate.vehiclePlate) {
      draft.vehiclePlate = normalizedGatePlate(candidate.vehiclePlate);
      provenance.vehiclePlate = "most_recent_authorized_visit";
    }
    if (!draft.plateState && states.length === 1) {
      draft.plateState = states[0];
      provenance.plateState = vehiclePlate
        ? "unique_authorized_plate_history"
        : "most_recent_authorized_visit";
    }
  }

  const missing = missingCheckInFields(draft);
  const clarification = missing[0]
    ? {
        field: missing[0],
        prompt: `Please provide ${missing[0]}.`,
      }
    : null;
  const confidence = candidate
    ? vehiclePlate || (args.firstName && args.lastName && args.company)
      ? "high"
      : "medium"
    : "none";

  return JSON.stringify({
    ok: true,
    confidence,
    candidates: candidate ? [candidate] : [],
    draft,
    provenance,
    missing,
    clarification,
    execution: "client",
    intent: {
      name: "prefill_gate_visit",
      arguments: {
        mode: "check-in",
        values: gateFormValues(draft),
        provenance,
        missing,
      },
    },
  });
}

export async function prepareVisitorCheckOut(
  input: unknown,
  session?: SessionPayload,
): Promise<string> {
  const found = JSON.parse(await findActiveVisitors(input, session)) as {
    error?: string;
    matches?: unknown[];
    needsChoice?: boolean;
  };
  if (found.error || !found.matches) return JSON.stringify(found);
  return JSON.stringify({
    ok: found.matches.length > 0,
    action: "prepare_visitor_check_out",
    matches: found.matches,
    needsChoice: found.needsChoice,
    missing: found.matches.length ? [] : ["visit"],
    execution: "client",
    intent: { name: "prefill_gate_visit", arguments: { mode: "check-out", matches: found.matches, missing: found.matches.length ? [] : ["visit"] } },
  });
}
export async function confirmVisitorCheckOut(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  if (!(await gatekeeper(session)))
    return err("Visitor check-out requires your assigned Gatekeeper account.");
  const args = argsOf(input);
  const guard = writeGuard(args, true);
  if (guard) return guard;
  if (!positiveId(args.visitId)) return err("A valid visitId is required.");
  const result = (await callNaturalVoiceDomainApi(
    `/visits/gate/${args.visitId}/check-out`,
    "POST",
    args,
    session,
  )) as Record<string, unknown>;
  const receiptFailure = gateReceiptFailure(result, args.visitId);
  if (receiptFailure) return receiptFailure;
  if (!result.checkOutTime) {
    // Legacy callers may select an inner gate. That ends an area visit, not the
    // property visit; never announce a property checkout for that receipt.
    return JSON.stringify({ ok: false, status: "outcome_unknown", visitId: result.id,
      error: "Property checkout is not confirmed. Read this visit's movements: an inner Gate departure may have been saved. Do not repeat the action." });
  }
  const readbackFailure = await verifySavedGateVisit(result, session, true);
  if (readbackFailure) return readbackFailure;
  const displayName = [result.firstName, result.lastName]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim())
    .join(" ") || "Visitor";
  return JSON.stringify(
    result.error
      ? result
      : {
          ok: true,
          action: "visitor_checked_out",
          visitId: result.id,
          verification: "canonical_readback",
          displayName,
          message: `${displayName} checked out.`,
          responseMode: "concise",
          refresh: ["gate", "visits"],
        },
  );
}

function requiredText(args: Record<string, unknown>, key: string): string | null {
  const value = typeof args[key] === "string" ? args[key].trim() : "";
  return value || null;
}

async function gateOperation(
  action: string,
  path: string,
  method: "POST" | "PATCH",
  input: unknown,
  session: SessionPayload,
  message: string,
  apiInput?: Record<string, unknown>,
): Promise<string> {
  const args = argsOf(input);
  const guard = writeGuard(args, true);
  if (guard) return guard;
  let body = apiInput ?? args;
  if (action === "paid_travel_started" || action === "gate_shift_assumed") {
    // Canonical duty endpoints require a UUID. Keep the trusted approval key
    // stable across retries; never create a fresh operation for a retry.
    const key = String(args.idempotencyKey);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const hex = createHash("sha256").update(JSON.stringify(["askv-gate", action, session.userId, session.vendorId, session.partnerId, key])).digest("hex");
    const operationId = uuid.test(key) ? key : `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    body = { ...body, idempotencyKey: operationId };
  }
  const result = await callNaturalVoiceDomainApi(path, method, body, session, { "Idempotency-Key": String(args.idempotencyKey ?? "") });
  return JSON.stringify(Array.isArray(result) || (result as Record<string, unknown>).error ? result : {
    ok: true, action, message, responseMode: "concise", refresh: ["gate", "work-hub", "notifications"], result,
  });
}

export async function startPaidTravel(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input); const stationId = requiredText(args, "stationId");
  if (!stationId || !requiredText(args, "workHubShiftId")) return err("Which assigned Gate shift should I start?");
  return gateOperation("paid_travel_started", `/gate-change-over/${stationId}/work-sessions/start`, "POST", { ...args, source: "askv" }, session, "Paid travel started.");
}

export async function assumeGateShift(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input); const stationId = requiredText(args, "stationId");
  if (!stationId) return err("Which Gate should I assume?");
  return gateOperation("gate_shift_assumed", `/gate-change-over/${stationId}/duty/assume`, "POST", { ...args, source: "askv" }, session, "Gate shift assumed.");
}

export async function setGateCoverageStatus(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input); const stationId = requiredText(args, "stationId");
  if (!stationId) return err("Which Gate should I update?");
  if (!requiredText(args, "reason")) return err("What is the reason for changing Gate coverage?");
  return gateOperation("gate_coverage_updated", `/implementation-a/workforce/gates/${stationId}/coverage-status`, "PATCH", args, session, "Gate coverage updated.");
}

export async function admitGateVisit(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input);
  if (!positiveId(args.visitId)) return err("Which pending Gate visit should I admit?");
  return gateOperation("gate_visit_admitted", `/visits/gate/${args.visitId}/admit`, "POST", args, session, "Gate visit admitted.", {});
}

export async function recoverGateWatch(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input); const stationId = requiredText(args, "stationId"); const expectedShiftId = requiredText(args, "expectedShiftId");
  if (!stationId || !expectedShiftId) return err("Which Gate watch should I recover?");
  const reason = requiredText(args, "reason");
  if (!reason) return err("What is the reason or resolution for recovering this watch?");
  return gateOperation("gate_watch_recovered", `/gate-change-over/${stationId}/recover`, "POST", args, session, "Gate watch recovered.", {
    expectedShiftId, reason, acknowledged: true, ...(positiveId(args.targetMembershipId) ? { targetMembershipId: args.targetMembershipId } : {}),
  });
}

export async function deliverGateReport(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input);
  if (!Array.isArray(args.recipientUserIds) || !args.recipientUserIds.length) return err("Who should receive the report?");
  const { confirmed: _confirmed, idempotencyKey: _idempotencyKey, ...reportRequest } = args;
  return gateOperation("gate_report_sent", "/gate-report/deliver", "POST", args, session, "Secure report links sent.", reportRequest);
}

export async function reconcileStaleGateVisit(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input);
  if (!positiveId(args.visitId)) return err("Which Gate visit should I reconcile?");
  if (!requiredText(args, "reason")) return err("Why is this vehicle confirmed off site?");
  return gateOperation("gate_visit_reconciled", `/visits/gate/${args.visitId}/resolve-stale`, "POST", args, session, "Gate visit reconciled.");
}

export async function reverseGateReconciliation(input: unknown, session: SessionPayload): Promise<string> {
  const args = argsOf(input);
  if (!positiveId(args.visitId) || !requiredText(args, "reconciliationId")) return err("Which reconciliation should I reverse?");
  if (!requiredText(args, "reason")) return err("Why should this reconciliation be reversed?");
  return gateOperation("gate_reconciliation_reversed", `/visits/gate/${args.visitId}/reconciliations/${args.reconciliationId}/reverse`, "POST", args, session, "Gate reconciliation reversed.");
}

export async function setTicketLifecycle(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  const args = argsOf(input);
  const guard = writeGuard(args, false);
  if (guard) return guard;
  if (
    !session.userId ||
    !["admin", "vendor", "field_employee"].includes(session.role ?? "")
  )
    return err("You cannot update tickets.");
  if (!positiveId(args.ticketId)) return err("A valid ticketId is required.");
  const endpoints: Record<string, string> = {
    en_route: "en-route",
    on_location: "on-location",
    on_site: "check-in",
    work_complete: "check-out",
    off_site: "check-out",
  };
  const endpoint =
    typeof args.phase === "string" ? endpoints[args.phase] : undefined;
  if (!endpoint) return err("Unknown lifecycle phase.");
  const result = (await callNaturalVoiceDomainApi(
    `/tickets/${args.ticketId}/${endpoint}`,
    "POST",
    {
      ...args,
      ...(endpoint === "check-out" ? { workCompleted: true } : {}),
    },
    session,
  )) as Record<string, unknown>;
  return JSON.stringify(
    result.error
      ? result
      : { ok: true, ticketId: args.ticketId, refresh: ["tickets", "crew-map"] },
  );
}
export async function closeTicketForReview(
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  const args = argsOf(input);
  const guard = writeGuard(args, true);
  if (guard) return guard;
  if (
    !session.userId ||
    !["admin", "vendor", "field_employee"].includes(session.role ?? "")
  )
    return err("You cannot close tickets.");
  if (!positiveId(args.ticketId)) return err("A valid ticketId is required.");
  const current = (await callNaturalVoiceDomainApi(
    `/tickets/${args.ticketId}`,
    "GET",
    {},
    session,
  )) as Record<string, unknown>;
  if (current.error) return JSON.stringify(current);
  const status =
    current.status ??
    (current.ticket as Record<string, unknown> | undefined)?.status;
  if (typeof status !== "string")
    return err("The current ticket state could not be verified.");
  const submit = ["completed", "pending_review", "kicked_back"].includes(
    status,
  );
  const result = (await callNaturalVoiceDomainApi(
    `/tickets/${args.ticketId}/${submit ? "submit" : "check-out"}`,
    "POST",
    { ...args, workCompleted: false },
    session,
  )) as Record<string, unknown>;
  return JSON.stringify(
    result.error
      ? result
      : {
          ok: true,
          ticketId: args.ticketId,
          status: submit ? "submitted" : "pending_review",
          refresh: ["tickets", "crew-map"],
        },
  );
}
export async function draftSafetyReport(input: unknown): Promise<string> {
  const args = argsOf(input);
  const missing: string[] = [];
  if (typeof args.title !== "string" || !args.title.trim())
    missing.push("title");
  if (!positiveId(args.siteLocationId)) missing.push("siteLocationId");
  if (
    ![
      "near_miss",
      "unsafe_condition",
      "unsafe_act",
      "injury",
      "property_damage",
      "observation",
    ].includes(String(args.eventType))
  )
    missing.push("eventType");
  const draft = Object.fromEntries(
    ["title", "description", "eventType", "siteLocationId", "ticketId"]
      .filter((key) => args[key] != null)
      .map((key) => [key, args[key]]),
  );
  const query = new URLSearchParams();
  if (positiveId(args.siteLocationId))
    query.set("siteLocationId", String(args.siteLocationId));
  if (positiveId(args.ticketId)) query.set("ticketId", String(args.ticketId));
  return JSON.stringify({
    ok: missing.length === 0,
    action: "draft_safety_report",
    submitted: false,
    missing,
    draft,
    ...(missing.length === 0
      ? {
          execution: "client",
          intent: {
            name: "prefill_draft",
            arguments: {
              form: "safety-report",
              values: JSON.stringify(draft),
              path: `/safety-report?${query}`,
            },
          },
        }
      : {}),
  });
}
