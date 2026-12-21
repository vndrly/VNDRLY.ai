import type { PoolClient } from 'pg';

/** Cancel pending routing while preserving each visit and its movement history. */
export async function cancelPendingGateArrivals(client: PoolClient, siteId: number, gateId: string, actorId: number) {
  await client.query(
    `UPDATE site_visits v
     SET gate_movements = v.gate_movements || jsonb_build_array(jsonb_build_object(
       'operationId', gen_random_uuid(), 'kind', 'route', 'gateId', g.id,
       'gateName', g.name, 'area', '', 'destinationGateId', NULL,
       'destination', 'remain', 'at', now(), 'actorId', $3::int,
       'note', 'Pending arrival canceled because destination gate became inactive'))
     FROM gate_stations g
     WHERE v.site_location_id=$1 AND v.check_out_time IS NULL
       AND v.gate_movements->-1->>'destinationGateId'=$2::text
       AND g.id=v.gate_station_id`,
    [siteId, gateId, actorId],
  );
}
