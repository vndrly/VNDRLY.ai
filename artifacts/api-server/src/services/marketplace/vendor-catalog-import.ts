import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { catalogImportInput, parsePartnerCatalog, planPartnerCatalog, type CatalogImportReport, type CatalogImportRow } from "./partner-catalog-import";

type VendorCatalogImportReport = Omit<CatalogImportReport, "rows"> & { rows: (Omit<CatalogImportRow, "workTypeId"> & { capabilityId?: number })[] };

/** Supplier items become capabilities, never buyer work types or negotiated prices. */
export async function importVendorCatalog(vendorId: number, actorId: number, input: z.infer<typeof catalogImportInput>, classify: (id: number) => Promise<void>, actorRole = "vendor"): Promise<VendorCatalogImportReport> {
  const parsed = parsePartnerCatalog(input.sourceBase64);
  const { db, vendorCapabilitiesTable: capabilities, assistantActionAuditTable: audit } = await import("@workspace/db");
  const result: VendorCatalogImportReport = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`vendor-catalog-import:${vendorId}`}, 0))`);
    const [previous] = await tx.select({ id: audit.id, output: audit.toolOutput }).from(audit).where(and(
      eq(audit.vendorId, vendorId), eq(audit.targetType, "vendor-catalog-import"), eq(audit.targetId, parsed.hash), eq(audit.resultStatus, "completed"))).limit(1);
    if (previous) return { ...(previous.output as VendorCatalogImportReport), importId: previous.id, replayed: true };
    const existing = await tx.select().from(capabilities).where(eq(capabilities.vendorId, vendorId));
    const rows = planPartnerCatalog(parsed.rows.map(row => ({ ...row, code: row.identifiers?.supplierPartNumber || (row.original.code ?? "").trim() })), existing.map(row => {
      const source = row.evidence?.catalogSource as { code?: string; category?: string } | undefined;
      return { id: row.id, name: row.name, category: source?.category ?? "Uncategorized", description: row.description, unit: row.defaultUnit, code: source?.code };
    }));
    for (const row of rows) if (row.name.length > 200 || row.description.length > 2000 || row.unit.length > 50) {
      row.outcome = "conflict"; row.reason = "Source exceeds service field limits; original retained for review";
    }
    if (input.mode === "import") {
      for (const row of rows.filter(row => row.outcome === "new")) {
        const [saved] = await tx.insert(capabilities).values({ vendorId, name: row.name, description: row.description || null,
          defaultUnit: row.unit || null, capacity: 1, active: true, createdById: actorId,
          evidence: { catalogSource: { sourceHash: parsed.hash, fileName: input.fileName, row: row.row, code: row.code, category: row.category, identifiers: row.identifiers, original: row.original } },
        }).returning({ id: capabilities.id });
        row.workTypeId = saved.id; row.outcome = "created";
      }
    }
    const linkedIds = new Map(rows.filter(row => row.workTypeId).map(row => [row.name.trim().toLowerCase(), row.workTypeId!]));
    for (const row of rows) if (row.outcome === "duplicate" && !row.workTypeId) row.workTypeId = linkedIds.get(row.name.trim().toLowerCase());
    // Convert the generic planner's identity before exposing/persisting supplier results.
    const report = { sourceHash: parsed.hash, fileName: input.fileName, rows: rows.map(({ workTypeId, ...row }) => ({ ...row, ...(workTypeId ? { capabilityId: workTypeId } : {}) })),
      created: rows.filter(row => row.outcome === "created").length, duplicates: rows.filter(row => row.outcome === "duplicate").length, conflicts: rows.filter(row => row.outcome === "conflict").length };
    if (input.mode === "preview") return report;
    const [saved] = await tx.insert(audit).values({ userId: actorId, actorRole, vendorId, clientSurface: "vendor-catalog", inputMode: "file",
      provider: "canonical", toolName: "vendor_catalog_import", actionType: "catalog-import", targetType: "vendor-catalog-import", targetId: parsed.hash,
      toolInput: { fileName: input.fileName, sourceBase64: input.sourceBase64, sourceHash: parsed.hash, encoding: "utf-8" }, toolOutput: report, resultStatus: "completed" }).returning({ id: audit.id });
    return { ...report, importId: saved.id };
  });
  if (input.mode === "import" && !("replayed" in result && result.replayed)) {
    for (const row of result.rows) if (row.outcome === "created" && "capabilityId" in row && typeof row.capabilityId === "number") await classify(row.capabilityId);
  }
  return result;
}
