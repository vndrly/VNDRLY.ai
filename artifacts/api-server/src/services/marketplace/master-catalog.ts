import { subjectFingerprint } from "../service-matching/candidates";

type Vocabulary = {
  name: string;
  definition: string;
  category: string;
  aliases: string[];
};
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function catalogSearchMatches(row: Vocabulary, query: string) {
  const text = normalize(
    [row.name, row.definition, row.category, ...row.aliases].join(" "),
  );
  return normalize(query)
    .split(" ")
    .filter(Boolean)
    .every((word) => text.includes(word));
}
export function catalogLineageEquivalent(
  a: { name: string; description?: string | null; category?: string | null },
  b: { name: string; description?: string | null; category?: string | null },
) {
  return (
    a.name === b.name &&
    (a.description ?? null) === (b.description ?? null) &&
    (a.category ?? null) === (b.category ?? null)
  );
}

export async function matchSavedCatalogLineage(workTypeId: number) {
  const { pool } = await import("@workspace/db");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (
      await client.query(
        `select id,name,description,category,source_work_type_id from work_types where id=$1 for share`,
        [workTypeId],
      )
    ).rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return false;
    }
    const sources = (
      await client.query(
        `select w.id,w.name,w.description,w.category,m.canonical_service_id,m.evidence from work_types w
      join service_mappings m on m.work_type_id=w.id and m.status='active' and m.superseded_at is null
      join canonical_services s on s.id=m.canonical_service_id and s.active
      where (w.id=$1 or w.partner_id is null) and w.id<>$2 and w.name=$3`,
        [row.source_work_type_id, workTypeId, row.name],
      )
    ).rows;
    const identities = [
      ...new Set(
        sources
          .filter(
            (source) =>
              catalogLineageEquivalent(row, source) &&
              source.evidence?.serviceMatching?.subjectFingerprint ===
                subjectFingerprint({
                  subjectType: "partner_work_type",
                  subjectId: source.id,
                  name: source.name,
                  description: source.description,
                  category: source.category,
                }),
          )
          .map((source) => source.canonical_service_id),
      ),
    ];
    if (identities.length !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    const result = await mapCatalogSubject(
      client,
      {
        subjectType: "partner_work_type",
        subjectId: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
      },
      identities[0],
      null,
      "verified-catalog-lineage",
    );
    await client.query("COMMIT");
    return result?.status === "active";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export function canonicalSeed(row: {
  id: number;
  name: string;
  category: string;
  description: string | null;
}) {
  if (
    /playwright|e522|\btest\b|probe|verification|\bqa\b/i.test(
      `${row.name} ${row.category}`,
    )
  )
    return null;
  const name =
    row.name === "Directional Drilling Services"
      ? "Directional Drilling"
      : row.name;
  const definition =
    row.description && !/^(per |lump sum$|equipment$)/i.test(row.description)
      ? row.description
      : `${name}: ${row.category}. Scope and deliverables are specified in the partner catalog and accepted offer.`;
  return {
    code: normalize(name).replace(/ /g, "_").slice(0, 99),
    name,
    category: row.category,
    definition,
  };
}
export function advertisedRate(
  partner: { unitPrice: string; unit: string; currency: string } | null,
  fallback: Record<string, unknown> | null,
) {
  if (partner) return partner;
  if (
    !fallback ||
    !Number.isFinite(Number(fallback.unitPrice)) ||
    Number(fallback.unitPrice) < 0 ||
    !fallback.unit
  )
    return null;
  return {
    unitPrice: Number(fallback.unitPrice).toFixed(2),
    unit: String(fallback.unit),
    currency: String(fallback.currency ?? "USD"),
  };
}
export interface CatalogQuery {
  query<T extends Record<string, any> = Record<string, any>>(
    sql: string,
    values?: any[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

/** Every mapping writer uses the same subject lock and preserves prior decisions. */
export async function mapCatalogSubject(
  client: CatalogQuery,
  subject: {
    subjectType: "partner_work_type" | "vendor_capability";
    subjectId: number;
    name: string;
    description: string | null;
    category?: string;
  },
  canonicalId: number,
  actor: number | null,
  process: string,
) {
  await client.query(`select pg_advisory_xact_lock(hashtextextended($1,0))`, [
    `service-mapping:${subject.subjectType}:${subject.subjectId}`,
  ]);
  const { rows } = await client.query(
    `select * from service_mappings where subject_type=$1 and subject_id=$2 order by mapping_version desc for update`,
    [subject.subjectType, subject.subjectId],
  );
  const fingerprint = subjectFingerprint(subject);
  if (rows[0]?.evidence?.serviceMatching?.subjectFingerprint === fingerprint)
    return rows[0];
  if (rows.length) return null; // A changed/reviewed subject needs explicit review, never an automatic remap.
  return (
    await client.query(
      `insert into service_mappings(subject_type,subject_id,work_type_id,vendor_capability_id,canonical_service_id,status,confidence,explanation,evidence,model_version,mapping_version,actor_user_id,actor_process,reviewed_at)
    values($1,$2,$3,$4,$5,'active',1,$6,$7::jsonb,'explicit-catalog-selection-v1',1,$8,$9,now()) returning *`,
      [
        subject.subjectType,
        subject.subjectId,
        subject.subjectType === "partner_work_type" ? subject.subjectId : null,
        subject.subjectType === "vendor_capability" ? subject.subjectId : null,
        canonicalId,
        "Explicit master service selection or verified catalog lineage; original company wording retained.",
        JSON.stringify({
          serviceMatching: { subjectFingerprint: fingerprint },
        }),
        actor,
        process,
      ],
    )
  ).rows[0];
}

/** Advertised prices fill missing associations only. They never overwrite a partner's negotiated rate. */
export async function associateCatalogPrices(
  client: CatalogQuery,
  vendorId?: number,
) {
  const rows = (
    await client.query(
      `select c.id,c.vendor_id,c.default_rate_card,c.capacity,m.canonical_service_id from vendor_capabilities c
    join service_mappings m on m.vendor_capability_id=c.id and m.status='active' and m.superseded_at is null
    where c.active and ($1::int is null or c.vendor_id=$1)`,
      [vendorId ?? null],
    )
  ).rows;
  let inserted = 0;
  for (const c of rows) {
    const rate = advertisedRate(null, c.default_rate_card);
    if (!rate) continue;
    const demands = (
      await client.query(
        `select w.id,w.partner_id from work_types w join service_mappings m on m.work_type_id=w.id
      where w.partner_id is not null and m.status='active' and m.superseded_at is null and m.canonical_service_id=$1`,
        [c.canonical_service_id],
      )
    ).rows;
    for (const w of demands) {
      const result = await client.query(
        `insert into vendor_partner_service_offers(vendor_capability_id,partner_id,work_type_id,unit_price,unit,currency,capacity,notes,commercial_conditions)
        values($1,$2,$3,$4,$5,$6,$7,'Published vendor catalog rate','Advertised rate; specific scope and terms require mutual acceptance.')
        on conflict(vendor_capability_id,partner_id,work_type_id) do nothing`,
        [
          c.id,
          w.partner_id,
          w.id,
          rate.unitPrice,
          rate.unit,
          rate.currency,
          c.capacity,
        ],
      );
      inserted += result.rowCount ?? 0;
    }
  }
  return inserted;
}

export async function retainClassifiedAlias(
  client: CatalogQuery,
  mappingId: number,
) {
  await client.query(
    `insert into canonical_service_aliases(canonical_service_id,alias,provenance)
    select m.canonical_service_id,coalesce(w.name,c.name),case when m.subject_type='partner_work_type' then 'partner_usage' else 'vendor_usage' end
    from service_mappings m left join work_types w on w.id=m.work_type_id left join vendor_capabilities c on c.id=m.vendor_capability_id
    where m.id=$1 and m.status='active' and m.superseded_at is null and not exists(
      select 1 from canonical_service_aliases a where a.canonical_service_id=m.canonical_service_id and lower(a.alias)=lower(coalesce(w.name,c.name)))`,
    [mappingId],
  );
}

export async function listMasterCatalog(
  client: CatalogQuery,
  vendorId: number | null,
  query = "",
) {
  const rows = (
    await client.query(
      `select s.id,s.code,s.name,s.category,s.definition,
    coalesce((select jsonb_agg(distinct a.alias) from canonical_service_aliases a where a.canonical_service_id=s.id and a.active),'[]'::jsonb) aliases,
    coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active,'rate',c.default_rate_card,'capacity',c.capacity))
      from vendor_capabilities c join service_mappings m on m.vendor_capability_id=c.id and m.status='active' and m.superseded_at is null
      where c.vendor_id=$1 and m.canonical_service_id=s.id),'[]'::jsonb) selections
    from canonical_services s where s.active order by s.name,s.id`,
      [vendorId],
    )
  ).rows;
  return rows.filter((row) => catalogSearchMatches(row as Vocabulary, query));
}

export async function ensureVerifiedServiceArea(
  client: CatalogQuery,
  vendorId: number,
) {
  await client.query(`select pg_advisory_xact_lock(hashtextextended($1,0))`, [
    `marketplace-area:${vendorId}`,
  ]);
  return client.query(
    `insert into vendor_service_areas(vendor_id,address,latitude,longitude,radius_miles,coordinate_provenance,verified_at)
    select id,physical_address,latitude,longitude,operating_radius_miles,'saved_vendor_geocoded_base',geocoded_at from vendors
    where id=$1 and physical_address is not null and geocoded_at<=now() and latitude between -90 and 90 and longitude between -180 and 180
      and not(latitude=0 and longitude=0) and operating_radius_miles>0
      and not exists(select 1 from vendor_service_areas where vendor_id=$1 and vendor_capability_id is null and active)`,
    [vendorId],
  );
}

export async function saveMasterSelection(
  client: CatalogQuery,
  vendorId: number,
  serviceId: number,
  body: {
    selected: boolean;
    unitPrice: number;
    unit: string;
    currency: string;
    capacity: number;
  },
  actor: number,
) {
  await client.query(`select pg_advisory_xact_lock(hashtextextended($1,0))`, [
    `vendor-master:${vendorId}:${serviceId}`,
  ]);
  const service = (
    await client.query(
      `select * from canonical_services where id=$1 and active for share`,
      [serviceId],
    )
  ).rows[0];
  if (!service)
    throw Object.assign(new Error("Service no longer available"), {
      status: 409,
    });
  let capability = (
    await client.query(
      `select c.* from vendor_capabilities c join service_mappings m on m.vendor_capability_id=c.id
    where c.vendor_id=$1 and m.canonical_service_id=$2 and m.status='active' and m.superseded_at is null order by c.id limit 1 for update of c`,
      [vendorId, serviceId],
    )
  ).rows[0];
  const rate = JSON.stringify({
    unitPrice: body.unitPrice,
    unit: body.unit,
    currency: body.currency,
  });
  if (capability) {
    await client.query(
      `update vendor_capabilities set active=$2,default_unit=$3,default_rate_card=$4::jsonb,capacity=$5,updated_at=now() where id=$1`,
      [capability.id, body.selected, body.unit, rate, body.capacity],
    );
    // Only rows explicitly generated from the published default follow default changes.
    await client.query(
      `update vendor_partner_service_offers set active=$2,unit_price=$3,unit=$4,currency=$5,capacity=$6,version=version+1,updated_at=now(),updated_by_id=$7
      where vendor_capability_id=$1 and source_vendor_work_type_id is null and notes='Published vendor catalog rate'`,
      [
        capability.id,
        body.selected,
        body.unitPrice,
        body.unit,
        body.currency,
        body.capacity,
        actor,
      ],
    );
  } else if (body.selected) {
    capability = (
      await client.query(
        `insert into vendor_capabilities(vendor_id,name,description,default_unit,default_rate_card,capacity,created_by_id,evidence)
      values($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb) returning *`,
        [
          vendorId,
          service.name,
          service.definition,
          body.unit,
          rate,
          body.capacity,
          actor,
          JSON.stringify({ masterCatalogSelection: serviceId }),
        ],
      )
    ).rows[0];
    await mapCatalogSubject(
      client,
      {
        subjectType: "vendor_capability",
        subjectId: capability.id,
        name: capability.name,
        description: capability.description,
      },
      serviceId,
      actor,
      "vendor-master-selection",
    );
  }
  await associateCatalogPrices(client, vendorId);
  // Use an existing verified service base; never manufacture geocoding or
  // silently claim coverage for an address that has not been verified.
  await ensureVerifiedServiceArea(client, vendorId);
  return { capabilityId: capability?.id ?? null, selected: body.selected };
}
