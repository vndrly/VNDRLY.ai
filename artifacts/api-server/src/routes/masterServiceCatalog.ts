import { Router } from "express";
import { z } from "zod";
import { getSessionFromRequest } from "../lib/session";
import { createPostgresVendorMarketplaceStore } from "../services/marketplace/vendor-store";
import {
  listMasterCatalog,
  saveMasterSelection,
} from "../services/marketplace/master-catalog";
import { logger } from "../lib/logger";
import { createPostgresPartnerMarketplaceStore } from "../services/marketplace/partner-store";
import { isSemanticMarketplaceEnabled } from "../services/marketplace/feature";

const router = Router();
const selection = z
  .object({
    selected: z.boolean(),
    unitPrice: z.number().finite().min(0).max(9999999999.99).multipleOf(0.01),
    unit: z.enum(["per_hour", "per_day", "per_job", "lump_sum"]),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default("USD"),
    capacity: z.number().int().min(1).max(100000).default(1),
  })
  .strict();
const positiveId = z.coerce.number().int().positive();
const store = createPostgresVendorMarketplaceStore();
const partners = createPostgresPartnerMarketplaceStore();
function ownVendor(
  session: ReturnType<typeof getSessionFromRequest>,
  vendorId: number,
) {
  return (
    !!session?.userId &&
    !session.publicDemo &&
    (session.role === "admin" ||
      (session.role === "vendor" &&
        session.vendorId === vendorId &&
        session.partnerId == null &&
        session.membershipRole === "admin"))
  );
}
router.get("/service-catalog/vendors/:vendorId/profile", async (req, res) => {
  try {
    const session = getSessionFromRequest(req),
      vendorId = positiveId.parse(req.params.vendorId);
    if (
      !session?.userId ||
      session.publicDemo ||
      !["partner", "admin"].includes(session.role ?? "") ||
      !(await partners.authorize(session, session.partnerId ?? 0))
    ) {
      res.status(403).json({ error: "Partner marketplace access required" });
      return;
    }
    const { pool } = await import("@workspace/db");
    const company = (
      await pool.query(
        `select id,name,logo_url as "logoUrl",logo_square_url as "logoSquareUrl",brand_primary_color as "brandPrimaryColor",blurb,business_phone as "businessPhone",hours_of_operation as "hoursOfOperation",operating_radius_miles as "operatingRadiusMiles" from vendors where id=$1`,
        [vendorId],
      )
    ).rows[0];
    const services = (await listMasterCatalog(pool, vendorId)).filter((row) =>
      row.selections.some((selection: any) => selection.active),
    );
    if (!company || !services.length) {
      res.status(404).json({ error: "No published vendor profile" });
      return;
    }
    const {
      id,
      name,
      logoUrl,
      logoSquareUrl,
      brandPrimaryColor,
      blurb,
      businessPhone,
      hoursOfOperation,
      operatingRadiusMiles,
    } = company;
    res.json({
      company: {
        id,
        name,
        logoUrl,
        logoSquareUrl,
        brandPrimaryColor,
        blurb,
        businessPhone,
        hoursOfOperation,
        operatingRadiusMiles,
      },
      services: services.map((row) => ({
        id: row.id,
        name: row.name,
        definition: row.definition,
        rates: row.selections
          .filter((selection: any) => selection.active)
          .map((selection: any) =>
            selection.rate
              ? {
                  unitPrice: selection.rate.unitPrice,
                  unit: selection.rate.unit,
                  currency: selection.rate.currency,
                }
              : null,
          ),
      })),
    });
  } catch (err) {
    handle(err, res);
  }
});
router.get("/service-catalog", async (req, res) => {
  try {
    const session = getSessionFromRequest(req);
    if (!session?.userId || session.publicDemo) {
      res.status(401).json({ error: "Sign in to browse services" });
      return;
    }
    const vendorId = req.query.vendorId
      ? positiveId.parse(req.query.vendorId)
      : null;
    if (
      vendorId &&
      (!ownVendor(session, vendorId) ||
        !(await store.authorize(session, vendorId)))
    ) {
      res.status(403).json({ error: "Vendor catalog access required" });
      return;
    }
    if (
      vendorId &&
      !(await isSemanticMarketplaceEnabled({
        ownerOrgType: "vendor",
        ownerOrgId: vendorId,
      }))
    ) {
      res.status(403).json({ error: "Service marketplace disabled" });
      return;
    }
    const q = z
      .string()
      .max(200)
      .parse(req.query.q ?? "");
    const { pool } = await import("@workspace/db");
    res.json({ items: await listMasterCatalog(pool, vendorId, q) });
  } catch (err) {
    handle(err, res);
  }
});
router.put(
  "/vendors/:vendorId/service-catalog/:serviceId",
  async (req, res) => {
    let client: import("pg").PoolClient | undefined;
    try {
      const session = getSessionFromRequest(req);
      const vendorId = positiveId.parse(req.params.vendorId);
      const serviceId = positiveId.parse(req.params.serviceId);
      const body = selection.parse(req.body);
      if (
        !ownVendor(session, vendorId) ||
        !session?.userId ||
        !(await store.authorize(session, vendorId))
      ) {
        res
          .status(403)
          .json({ error: "Vendor catalog editing access required" });
        return;
      }
      if (
        !(await isSemanticMarketplaceEnabled({
          ownerOrgType: "vendor",
          ownerOrgId: vendorId,
        }))
      ) {
        res.status(403).json({ error: "Service marketplace disabled" });
        return;
      }
      const { pool } = await import("@workspace/db");
      client = await pool.connect();
      await client.query("BEGIN");
      const result = await saveMasterSelection(
        client,
        vendorId,
        serviceId,
        body,
        session.userId,
      );
      await client.query("COMMIT");
      res.json(result);
    } catch (err) {
      if (client) await client.query("ROLLBACK");
      handle(err, res);
    } finally {
      client?.release();
    }
  },
);
function handle(err: unknown, res: import("express").Response) {
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "Check the service and pricing fields" });
    return;
  }
  if ((err as { status?: number }).status === 409) {
    res.status(409).json({ error: "Service changed; refresh the catalog" });
    return;
  }
  logger.error({ err }, "Master service catalog failed");
  res
    .status(503)
    .json({ error: "Service catalog could not be loaded. Please retry." });
}
export default router;
