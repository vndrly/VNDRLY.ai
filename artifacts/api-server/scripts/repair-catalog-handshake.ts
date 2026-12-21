import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import pg from "pg";
import {
  canonicalSeed,
  mapCatalogSubject,
  associateCatalogPrices,
  ensureVerifiedServiceArea,
  type CatalogQuery,
} from "../src/services/marketplace/master-catalog";
import { subjectFingerprint } from "../src/services/service-matching/candidates";

const VENDORS = [1054, 1113, 1114, 1115];
const PARTNERS = [566, 607, 614];
const fingerprint = (rows: unknown) =>
  createHash("sha256").update(JSON.stringify(rows)).digest("hex");
async function invariants(c: CatalogQuery) {
  const result: Record<string, string> = {};
  for (const [key, table, where] of [
    ["tickets", "tickets", "true"],
    ["legacyPrices", "vendor_work_types", "true"],
    ["relationships", "partner_vendor_relationships", "true"],
    ["people", "vendor_people", "true"],
  ])
    result[key] = fingerprint(
      (
        await c.query(
          `select to_jsonb(t) row from ${table} t where ${where} order by id`,
        )
      ).rows,
    );
  return result;
}
/** Approved CompanyGo + MidCon repair: inserts only, no historical rewrites. */
export async function repairCatalogHandshake(c: CatalogQuery, apply: boolean) {
  await c.query("BEGIN");
  try {
    await c.query(
      `select pg_advisory_xact_lock(hashtextextended('catalog-handshake-repair-v1',0))`,
    );
    const before = await invariants(c);
    const existingMappings = (
      await c.query(
        `select * from service_mappings order by mapping_version desc`,
      )
    ).rows;
    const existingConcepts = new Map(
      (
        await c.query(`select id,code from canonical_services where active`)
      ).rows.map((row) => [row.code, row.id]),
    );
    const existingAliases = new Set(
      (
        await c.query(
          `select canonical_service_id,lower(alias) label from canonical_service_aliases`,
        )
      ).rows.map((row) => `${row.canonical_service_id}:${row.label}`),
    );
    const mapSubject: typeof mapCatalogSubject = async (
      client,
      subject,
      ...rest
    ) => {
      const existing = existingMappings.find(
        (row) =>
          row.subject_type === subject.subjectType &&
          row.subject_id === subject.subjectId,
      );
      if (existing) {
        if (
          existing.status !== "active" ||
          existing.canonical_service_id !== rest[0] ||
          existing.evidence?.serviceMatching?.subjectFingerprint !==
            subjectFingerprint(subject)
        )
          throw new Error(
            `Existing mapping decision changed for ${subject.subjectType}:${subject.subjectId}; preserve it and review the repair.`,
          );
        return existing;
      }
      return mapCatalogSubject(client, subject, ...rest);
    };
    const base = (
      await c.query(
        `select id,name,category,description from work_types where partner_id is null and id between 1 and 51 order by id`,
      )
    ).rows;
    const seeds = new Map<number, number>();
    const changes = {
      concepts: 0,
      aliases: 0,
      mappings: 0,
      capabilities: 0,
      partnerRates: 0,
      verifiedAreas: 0,
      warwickCatalogAdded: false,
      preserved: [] as string[],
    };
    const concept = async (row: {
      code: string;
      name: string;
      category: string;
      definition: string;
    }) => {
      if (existingConcepts.has(row.code))
        return existingConcepts.get(row.code) as number;
      const inserted = await c.query(
        `insert into canonical_services(code,name,category,definition) values($1,$2,$3,$4) on conflict(code) do nothing returning id`,
        [row.code, row.name, row.category, row.definition],
      );
      changes.concepts += inserted.rowCount ?? 0;
      const id = (
        await c.query(
          `select id from canonical_services where code=$1 and active`,
          [row.code],
        )
      ).rows[0]?.id as number;
      existingConcepts.set(row.code, id);
      return id;
    };
    const alias = async (serviceId: number, name: string) => {
      const key = `${serviceId}:${name.toLowerCase()}`;
      if (existingAliases.has(key)) return;
      const r = await c.query(
        `insert into canonical_service_aliases(canonical_service_id,alias,provenance) select $1,$2,'platform'
        where not exists(select 1 from canonical_service_aliases where canonical_service_id=$1 and lower(alias)=lower($2))`,
        [serviceId, name],
      );
      changes.aliases += r.rowCount ?? 0;
      existingAliases.add(key);
    };
    for (const row of base) {
      const seed = canonicalSeed(row as never);
      if (!seed) continue;
      const canonicalId = await concept(seed);
      if (!canonicalId) continue;
      seeds.set(row.id, canonicalId);
      await mapSubject(
        c,
        {
          subjectType: "partner_work_type",
          subjectId: row.id,
          name: row.name,
          description: row.description,
          category: row.category,
        },
        canonicalId,
        null,
        "approved-master-catalog-bootstrap",
      );
      await alias(canonicalId, row.name);
    }
    const gateId = await concept({
      code: "gatekeeping",
      name: "Gatekeeping",
      category: "Gate Operations",
      definition:
        "Staffed site entrance and exit control, driver/vehicle admission, visitor records, gate watch and shift handover. Includes gate attendant coverage and perimeter security or site presence when the work is entrance/access control; excludes armed guarding, camera-only monitoring, general labor and fence construction.",
    });
    for (const name of [
      "Gatekeeping",
      "Gatekeeper coverage",
      "Gate attendant coverage",
      "Perimeter security",
      "Site presence",
    ])
      await alias(gateId, name);
    const targetWork = (
      await c.query(
        `select id,partner_id,name,category,description,source_work_type_id from work_types where partner_id=any($1) order by id`,
        [PARTNERS],
      )
    ).rows;
    const selected = (
      await c.query(
        `select s.*,w.partner_id,w.name,w.category,w.description,w.source_work_type_id from vendor_work_types s join work_types w on w.id=s.work_type_id where s.vendor_id=any($1) order by s.id`,
        [VENDORS],
      )
    ).rows;
    const resolution = new Map(seeds);
    for (const row of targetWork) {
      let canonicalId = seeds.get(row.source_work_type_id);
      if (/^(gatekeeping|gate attendant coverage)$/i.test(row.name))
        canonicalId = gateId;
      if (
        !canonicalId &&
        row.partner_id === 614 &&
        row.id >= 576361 &&
        row.id <= 576374
      ) {
        const seed = canonicalSeed({
          id: row.id,
          name: row.name,
          category: row.category,
          description: null,
        });
        if (seed) canonicalId = await concept(seed);
      }
      if (!canonicalId) continue;
      resolution.set(row.id, canonicalId);
      const mapped = await mapSubject(
        c,
        {
          subjectType: "partner_work_type",
          subjectId: row.id,
          name: row.name,
          description: row.description,
          category: row.category,
        },
        canonicalId,
        null,
        "approved-companygo-midcon-repair",
      );
      if (mapped) changes.mappings++;
      await alias(canonicalId, row.name);
    }
    // Warwick lacked a gatekeeping catalog row entirely. Add that demand without
    // fabricating a signed rate or changing its already-approved relationship.
    let warwick = targetWork.find(
      (w) =>
        w.partner_id === 607 &&
        /^(gatekeeping|gatekeeper coverage)$/i.test(w.name),
    );
    if (!warwick) {
      warwick = (
        await c.query(
          `insert into work_types(partner_id,name,category,description) values(607,'Gatekeeping','Gate Operations','Staffed site entrance and exit control, watch and handover.') returning *`,
        )
      ).rows[0];
      changes.warwickCatalogAdded = true;
    }
    await mapSubject(
      c,
      {
        subjectType: "partner_work_type",
        subjectId: warwick.id,
        name: warwick.name,
        description: warwick.description,
        category: warwick.category,
      },
      gateId,
      null,
      "approved-companygo-midcon-repair",
    );
    for (const row of selected) {
      const canonicalId = resolution.get(row.work_type_id);
      if (!canonicalId) continue;
      let cap = (
        await c.query(
          `select c.* from vendor_capabilities c join service_mappings m on m.vendor_capability_id=c.id and m.status='active' and m.superseded_at is null where c.vendor_id=$1 and m.canonical_service_id=$2 order by c.id limit 1`,
          [row.vendor_id, canonicalId],
        )
      ).rows[0];
      if (!cap) {
        cap = (
          await c.query(
            `insert into vendor_capabilities(vendor_id,name,description,default_unit,default_rate_card,evidence)
          values($1,$2,$3,$4,$5::jsonb,$6::jsonb) returning *`,
            [
              row.vendor_id,
              row.name,
              row.description,
              row.unit,
              JSON.stringify(
                row.unit_price == null
                  ? null
                  : {
                      unitPrice: Number(row.unit_price),
                      unit: row.unit,
                      currency: row.currency,
                    },
              ),
              JSON.stringify({
                catalogHandshakeRepair: { sourceVendorWorkTypeId: row.id },
              }),
            ],
          )
        ).rows[0];
        await mapCatalogSubject(
          c,
          {
            subjectType: "vendor_capability",
            subjectId: cap.id,
            name: cap.name,
            description: cap.description,
          },
          canonicalId,
          null,
          "approved-companygo-midcon-repair",
        );
        changes.capabilities++;
      }
      if (row.unit_price != null && row.unit && row.partner_id) {
        const result = await c.query(
          `insert into vendor_partner_service_offers(vendor_capability_id,partner_id,work_type_id,source_vendor_work_type_id,unit_price,unit,currency,notes)
          values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(vendor_capability_id,partner_id,work_type_id) do nothing`,
          [
            cap.id,
            row.partner_id,
            row.work_type_id,
            row.id,
            row.unit_price,
            row.unit,
            row.currency,
            row.notes,
          ],
        );
        changes.partnerRates += result.rowCount ?? 0;
      }
    }
    for (const vendorId of VENDORS) {
      changes.partnerRates += await associateCatalogPrices(c, vendorId);
      changes.verifiedAreas +=
        (await ensureVerifiedServiceArea(c, vendorId)).rowCount ?? 0;
    }
    const after = await invariants(c);
    for (const key of Object.keys(before)) {
      if (before[key] !== after[key])
        throw new Error(`Repair changed protected ${key}`);
      changes.preserved.push(key);
    }
    const counts = (
      await c.query(
        `select (select count(*) from canonical_services)::int concepts,(select count(*) from service_mappings where status='active')::int mappings,(select count(*) from vendor_capabilities where vendor_id=any($1))::int capabilities,(select count(*) from vendor_partner_service_offers o join vendor_capabilities c on c.id=o.vendor_capability_id where c.vendor_id=any($1))::int rates`,
        [VENDORS],
      )
    ).rows[0];
    changes.mappings =
      Number(counts.mappings) -
      existingMappings.filter((row) => row.status === "active").length;
    await c.query(apply ? "COMMIT" : "ROLLBACK");
    return { applied: apply, changes, counts, before, after };
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const apply = process.argv.includes("--apply");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    console.log(
      JSON.stringify(await repairCatalogHandshake(client, apply), null, 2),
    );
  } finally {
    await client.end();
  }
}
