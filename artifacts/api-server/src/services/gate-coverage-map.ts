import {pool} from "@workspace/db";
import type {SessionPayload} from "../lib/session";
import {ChangeOverError,listChangeOverSites,listChangeOverStations,requireChangeOverAccess} from "./gate-change-over";
import { workforceOnCall } from "./workforce-roster";
import { createGateArrivalsService } from "./gate-arrivals";
import { WorkdaySnapshotSchema } from "@workspace/api-zod";
import type { GateMapPin } from "./gate-map-pins";
import type { GateMapVehicle } from "@workspace/api-zod";
import {shiftTiming,type WorkLocation} from "./gate-post-policy";
import { z } from "zod";
import { readMapCredentialCompliance } from "./gate-map-compliance";
import { workDeviceIds } from "./native-operations-policy";
import { gateStaffDrives, latestGateStaffMotion } from "./gate-staff-drives";
const demoLocation=z.object({synthetic:z.literal(true),sampleBatch:z.literal("gatego-static-map-2026-10-30"),userId:z.number().int(),label:z.string(),location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracy:z.number().nonnegative(),capturedAt:z.string().datetime()})});
export async function readGateCoverageMap(s:SessionPayload,at=new Date(), readVehicles = (session: SessionPayload, siteId: number) => createGateArrivalsService().map(session, siteId), phoneMotion=false, routeUserId?:number){
 if(!s.userId||!s.vendorId)throw new ChangeOverError(403,"gate_map.company_required","Active vendor company required");
 const c=await pool.connect();try{
 const actor=(await c.query("SELECT m.role,vp.vendor_role FROM user_org_memberships m JOIN users u ON u.id=m.user_id LEFT JOIN vendor_people vp ON vp.id=m.vendor_people_id AND vp.vendor_id=m.vendor_id AND vp.is_active=true AND vp.deleted_at IS NULL WHERE m.id=$1 AND m.user_id=$2 AND m.vendor_id=$3 AND m.org_type='vendor' AND u.suspended_at IS NULL AND u.session_version=$4",[s.activeMembershipId,s.userId,s.vendorId,s.sv])).rows[0];if(!actor)throw new ChangeOverError(403,"gate_map.membership_required","Current membership required");
 const companyAdmin=actor.role==="admin";const companyOverview=companyAdmin||["office","both","gate_supervisor"].includes(actor.vendor_role??actor.role);const sites=await listChangeOverSites(s);const gates:any[]=[];const supervisorSites:number[]=[];
 const linkedSites=(await c.query("SELECT id,gate_link_id,site_radius_meters FROM site_locations WHERE id=ANY($1::int[])",[sites.map(site=>site.id)])).rows;const linkGroups=new Map(linkedSites.map(site=>[site.id,site.gate_link_id]));
 for(const site of sites){const access=await requireChangeOverAccess(c,s,site.id);if(access.supervisor)supervisorSites.push(site.id);const stations=(await listChangeOverStations(s,site.id,"history")).filter(station=>station.active!==false||(station.latitude!=null&&station.longitude!=null));gates.push(...stations.map(station=>({...station,siteId:site.id,siteName:site.name,partnerName:site.partnerName,linkGroupId:linkGroups.get(site.id)??null,siteLatitude:site.latitude,siteLongitude:site.longitude,siteRadiusMeters:linkedSites.find(row=>row.id===site.id)?.site_radius_meters,canManage:access.supervisor})));}
 const duties=(await c.query("SELECT d.*,g.site_id,g.name AS gate_name,u.display_name,u.email,sh.title AS shift_title,sh.starts_at AS scheduled_start,sh.ends_at AS scheduled_end FROM gate_duty_sessions d JOIN gate_stations g ON g.id=d.station_id JOIN users u ON u.id=d.user_id LEFT JOIN work_hub_shifts sh ON sh.id=d.work_hub_shift_id WHERE g.site_id=ANY($1::int[]) AND (d.post_coverage->>'vendorId' IS NULL OR (d.post_coverage->>'vendorId')::int=$3) AND d.started_at <= $2 AND (d.ended_at IS NULL OR d.ended_at>$2) AND EXISTS(SELECT 1 FROM user_org_memberships m WHERE m.user_id=d.user_id AND m.vendor_id=$3 AND m.org_type='vendor') ORDER BY d.started_at",[sites.map(site=>site.id),at,s.vendorId])).rows;
 const members=(await c.query(`SELECT DISTINCT ON(u.id) u.id,u.display_name,u.email,vp.phone,vp.vendor_role,vp.roles,m.role AS membership_role,
 EXISTS(SELECT 1 FROM managed_subcontractor_worker_sponsorships ms WHERE ms.worker_user_id=u.id AND ms.sponsor_vendor_id=$1 AND ms.status='active') AS vendor_managed,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',crew.id,'name',crew.name) ORDER BY crew.name,crew.id) FROM work_hub_crew_members cm JOIN work_hub_crews crew ON crew.id=cm.crew_id WHERE cm.user_id=u.id AND crew.owner_org_type='vendor' AND crew.owner_org_id=$1 AND crew.status='active' AND ($3::boolean OR EXISTS(SELECT 1 FROM work_hub_crew_members mine WHERE mine.crew_id=crew.id AND mine.user_id=$2))),'[]'::jsonb) AS staff_groups,
 p.native_operations,EXISTS(SELECT 1 FROM work_hub_devices device WHERE device.user_id=u.id AND device.owner_org_type='vendor' AND device.owner_org_id=$1 AND device.device_class IN('phone','tablet') AND device.revoked_at IS NULL) AS app_installed FROM users u JOIN user_org_memberships m ON m.user_id=u.id LEFT JOIN vendor_people vp ON vp.id=m.vendor_people_id AND vp.vendor_id=m.vendor_id AND vp.is_active=true AND vp.deleted_at IS NULL LEFT JOIN work_hub_device_preferences p ON p.user_id=u.id AND p.owner_org_type='vendor' AND p.owner_org_id=$1 WHERE m.vendor_id=$1 AND m.org_type='vendor' AND u.suspended_at IS NULL ORDER BY u.id,m.id`,[s.vendorId,s.userId,companyAdmin])).rows;
 const memberIds=members.map(employee=>employee.id);
 const clocks=(await c.query("SELECT DISTINCT ON(worker_user_id) worker_user_id,tool_output FROM (SELECT DISTINCT ON(target_id) id,tool_output,tool_output->>'workerUserId' AS worker_user_id FROM assistant_action_audit WHERE vendor_id=$1 AND partner_id IS NULL AND target_type='workday' AND tool_output->>'workerUserId'=ANY($2::text[]) AND created_at<=$3 ORDER BY target_id,id DESC) latest ORDER BY worker_user_id,(tool_output->'summary'->>'endedAt' IS NULL) DESC,id DESC",[s.vendorId,memberIds.map(String),at])).rows;
 const callEvents=(await c.query("SELECT DISTINCT ON(user_id) user_id,payload,created_at FROM work_hub_user_events WHERE user_id=ANY($1::int[]) AND owner_org_type='vendor' AND owner_org_id=$2 AND event_type='native.operation' AND payload->>'action'='on_call.saved' AND created_at<=$3 ORDER BY user_id,sequence DESC",[memberIds,s.vendorId,at])).rows;
 const historical=at.getTime()<Date.now()-60000;const staff=[];
 // Static sales examples are separate from consented phone telemetry and never count as fresh GPS.
 const demoRows=!historical&&s.vendorId===1115?(await c.query("SELECT DISTINCT ON (target_id) tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='gate-map-demonstration' AND provider='synthetic' AND EXISTS(SELECT 1 FROM vendors WHERE id=$1 AND name='GateGo') ORDER BY target_id,id DESC",[s.vendorId])).rows:[];
 const demonstrations=new Map(demoRows.flatMap(row=>{const parsed=demoLocation.safeParse(row.tool_output);return parsed.success?[[parsed.data.userId,parsed.data] as const]:[];}));
 for(const employee of members){const ownDuties=duties.filter(d=>d.user_id===employee.id);if(!companyOverview&&!ownDuties.some(d=>supervisorSites.includes(d.site_id))&&employee.id!==s.userId)continue;
 if(routeUserId !== undefined && employee.id !== routeUserId) continue;
 const native=employee.native_operations??{};let duty=native.duty;let onCall=workforceOnCall(native,at);
 const demo=demonstrations.get(employee.id);
 if(!employee.app_installed&&!workDeviceIds(native).length&&!ownDuties.length&&!demo)continue;
 if(historical){const event=(await c.query("SELECT payload FROM work_hub_user_events WHERE user_id=$1 AND owner_org_type='vendor' AND owner_org_id=$2 AND payload ? 'duty' AND created_at<=$3 ORDER BY sequence DESC LIMIT 1",[employee.id,s.vendorId,at])).rows[0]?.payload;duty=event?.duty;onCall=workforceOnCall(event,at);}
 const clockRow=clocks.find(row=>row.worker_user_id===String(employee.id))?.tool_output;
 const parsedClock=WorkdaySnapshotSchema.safeParse(clockRow);const clock=parsedClock.success&&parsedClock.data.owner.type==="vendor"&&parsedClock.data.owner.id===s.vendorId&&parsedClock.data.workerUserId===employee.id?parsedClock.data:null;
 const onShift=!!clock&&!clock.summary.endedAt&&Date.parse(clock.summary.startedAt)<=at.getTime();
 const callEvent=callEvents.find(row=>row.user_id===employee.id);
 if(historical&&callEvent)onCall=workforceOnCall({onCallActive:callEvent.payload.active,onCallWindows:callEvent.payload.windows},at);
 const windowStart=(native.onCallWindows??[]).filter((w:any)=>w.consent&&Date.parse(w.startsAt)<=at.getTime()&&Date.parse(w.endsAt)>at.getTime()).map((w:any)=>w.startsAt).sort()[0];
 const onCallStartedAt=onCall==="active"?(callEvent?.payload.active===true?new Date(callEvent.created_at).toISOString():windowStart??null):null;
 const nativeActive=!!duty?.active&&(!duty.endsAt||Date.parse(duty.endsAt)>at.getTime());
 const explicitlyOffDuty=!!duty?.overrideEndedAt&&!duty.active;
 const mayShowLocation=onCall==="active"||(!explicitlyOffDuty&&(onShift||nativeActive||ownDuties.length>0));
 const authorizedDevices=workDeviceIds(native);
 const reports:{deviceId:string;deviceName?:string;location:WorkLocation}[]=mayShowLocation&&native.consent?.locationSharing&&authorizedDevices.length?(await c.query(`
  SELECT report.tool_output FROM (
  SELECT a.tool_output || jsonb_build_object('deviceName',device.friendly_name) AS tool_output,
    row_number() OVER (PARTITION BY a.tool_output->>'deviceId' ORDER BY
      (a.tool_output @? '$.location.accuracy ? (@ >= 0 && @ <= 100)') DESC,
      (a.tool_output->'location'->>'capturedAt')::timestamptz DESC,a.id DESC) AS device_rank
  FROM assistant_action_audit a
  JOIN work_hub_devices device ON device.id::text=a.tool_output->>'deviceId'
    AND device.user_id=a.user_id AND device.owner_org_type='vendor' AND device.owner_org_id=a.vendor_id
    AND device.device_class IN ('phone','tablet') AND device.revoked_at IS NULL
  WHERE a.user_id=$1 AND a.vendor_id=$2 AND a.target_type='work-duty-location' AND a.client_surface='ios'
    AND a.tool_output->>'deviceId'=ANY($4::text[])
    AND (a.tool_output->'location'->>'capturedAt')::timestamptz BETWEEN ($3::timestamptz - interval '7 days') AND $3
    AND a.tool_output @? '$.location ? (@.latitude.type() == "number" && @.latitude >= -90 && @.latitude <= 90 && @.longitude.type() == "number" && @.longitude >= -180 && @.longitude <= 180)'
    AND EXISTS(SELECT 1 FROM location_consents lc WHERE lc.user_id=a.user_id AND lc.device_id=a.tool_output->>'deviceId'
      AND lc.revoked_at IS NULL AND lc.accepted_at <= (a.tool_output->'location'->>'capturedAt')::timestamptz)
  ) report WHERE report.device_rank=1 OR $6::boolean
  -- Reserve every device's selected fix before the bounded motion history.
  ORDER BY (report.device_rank=1) DESC,
    (report.tool_output @? '$.location.accuracy ? (@ >= 0 && @ <= 100)') DESC,
    (report.tool_output->'location'->>'capturedAt')::timestamptz DESC
  LIMIT $5 + CASE WHEN $6::boolean THEN cardinality($4::text[]) ELSE 0 END`,[employee.id,s.vendorId,at,authorizedDevices,routeUserId !== undefined?10080:phoneMotion?120:authorizedDevices.length,routeUserId !== undefined||phoneMotion])).rows.map(row=>row.tool_output):[];
 const saved=reports[0];
 const location:WorkLocation|null=saved&&authorizedDevices.includes(saved.deviceId)?saved.location:null;
 const age=location?at.getTime()-Date.parse(location.capturedAt):Infinity;const plotted=!!location&&age>= -30000&&Number.isFinite(location.latitude)&&Math.abs(location.latitude)<=90&&Number.isFinite(location.longitude)&&Math.abs(location.longitude)<=180;const fresh=plotted&&age<=120000&&Number.isFinite(location!.accuracy)&&location!.accuracy>=0&&location!.accuracy<=100;
 // An older or imprecise report stays available as a separately labeled last known position; it is never the current location.
 const lastKnownLocation=plotted&&!fresh&&age<=12*3600000?location:null;
 const ticket=(await c.query("SELECT id FROM tickets WHERE vendor_id=$1 AND status='in_progress' AND (field_employee_id IN(SELECT id FROM vendor_people WHERE user_id=$2 AND vendor_id=$1) OR foreman_user_id=$2) LIMIT 1",[s.vendorId,employee.id])).rows[0];
 staff.push({userId:employee.id,name:employee.display_name,email:companyOverview||ownDuties.some(d=>supervisorSites.includes(d.site_id))?employee.email:null,phone:companyOverview||ownDuties.some(d=>supervisorSites.includes(d.site_id))?employee.phone??null:null,onShift,onCallStartedAt,role:employee.vendor_role??"employee",roles:employee.roles??[],membershipRole:employee.membership_role??null,vendorManaged:employee.vendor_managed===true,groups:employee.staff_groups??[],onDuty:!!nativeActive||ownDuties.length>0,onWatch:ownDuties.length>0,onCall: onCall==="active",dutyStartedAt:ownDuties[0]?.started_at??duty?.startedAt??null,gateDutyIds:ownDuties.map(d=>d.id),location:fresh?location:null,lastKnownLocation,fresh,locationReason:!native.consent?.locationSharing?"sharing_off":!mayShowLocation?"off_duty":!location?"no_report":!fresh?"stale_or_inaccurate":"current",assignment:ownDuties.length?ownDuties.map(d=>`${gates.find(g=>g.id===d.station_id)?.siteName??""} | ${d.gate_name??gates.find(g=>g.id===d.station_id)?.name??"Gate"}`).join("; "):ticket?"Field ticket #"+ticket.id:"No active assignment recorded",reliefCandidate:companyAdmin&&["gatekeeper","gate_supervisor"].includes(employee.vendor_role)&&!ownDuties.length&&!ticket});
 const person=staff[staff.length-1];
 const devices=new Map<string,typeof reports[number]>();
 for(const report of reports)if(authorizedDevices.includes(report.deviceId)&&!devices.has(report.deviceId))devices.set(report.deviceId,report);
 Object.assign(person,{deviceLocations:[...devices.values()].flatMap(report=>{
   const fix=report.location,age=at.getTime()-Date.parse(fix.capturedAt);
   if(!Number.isFinite(age)||age < -30000||age>12*3600000||!Number.isFinite(fix.latitude)||Math.abs(fix.latitude)>90||!Number.isFinite(fix.longitude)||Math.abs(fix.longitude)>180)return [];
   const current=age<=120000&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&fix.accuracy<=100;
   return [{deviceId:report.deviceId,deviceName:report.deviceName??"Work device",location:current?fix:null,lastKnownLocation:current?null:fix,fresh:current,locationReason:current?"current":"stale_or_inaccurate"}];
 })});
 Object.assign(person,{compliance:await readMapCredentialCompliance(c,s.vendorId,employee.id,at)});
 if(demo&&!person.fresh){person.location=demo.location;person.locationReason="sample_location";person.assignment=demo.label;}
 Object.assign(person,{demonstration:!!demo&&!person.fresh,locationSource:!(demo&&!person.fresh)&&(fresh||lastKnownLocation)?"mobile_app":null});
 const fixes=reports.filter(report=>report.deviceId===saved?.deviceId).map(report=>report.location).sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
 const canReadRoutes=companyAdmin||["office","both"].includes(actor.vendor_role??"")||ownDuties.some(duty=>supervisorSites.includes(duty.site_id));
 Object.assign(person,{
   motion:phoneMotion&&fresh?latestGateStaffMotion(fixes):null,
   drives:routeUserId !== undefined&&canReadRoutes&&!historical&&mayShowLocation?gateStaffDrives(fixes,at):[],
 });
 }
 const projectedDuties=[];for(const d of duties){let coverage=d.post_coverage??{};if(historical){coverage=(await c.query("SELECT tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='gate-post-state' AND target_id=$2 AND created_at<=$3 ORDER BY id DESC LIMIT 1",[s.vendorId,d.id,at])).rows[0]?.tool_output??{};}
 const {lastLocation:_privateLocation,...safeCoverage}=coverage;
 projectedDuties.push({id:d.id,userId:d.user_id,stationId:d.station_id,siteId:d.site_id,name:d.display_name,email:companyAdmin||supervisorSites.includes(d.site_id)?d.email:null,startedAt:d.started_at,endedAt:d.ended_at,scheduledStart:d.scheduled_start,scheduledEnd:d.scheduled_end,startTiming:shiftTiming(new Date(d.started_at).toISOString(),d.scheduled_start?new Date(d.scheduled_start).toISOString():null),endTiming:d.ended_at?shiftTiming(new Date(d.ended_at).toISOString(),d.scheduled_end?new Date(d.scheduled_end).toISOString():null):null,coverage:companyAdmin||supervisorSites.includes(d.site_id)?safeCoverage:{},canManage:companyAdmin||supervisorSites.includes(d.site_id)});}
 const vehicles:GateMapVehicle[]=[];let vehicleFeedUnavailable=false;let vehiclesTruncated=false;
 if(!historical){
  const feeds=await Promise.allSettled(sites.map(site=>readVehicles(s,site.id)));
  for(const feed of feeds){
   if(feed.status==="fulfilled"){vehicles.push(...feed.value.vehicles);vehiclesTruncated ||= feed.value.truncated;}
   else vehicleFeedUnavailable=true;
  }
 }
 const savedPins:GateMapPin[]=(await c.query("SELECT gate_map_pins FROM vendors WHERE id=$1",[s.vendorId])).rows[0]?.gate_map_pins??[];
 const allowedSites=new Set(sites.map(site=>site.id));const pins=savedPins.filter(pin=>allowedSites.has(pin.siteId)&&Date.parse(pin.createdAt)<=at.getTime()&&(!pin.removedAt||Date.parse(pin.removedAt)>at.getTime()));
 return {pins,gates,staff,duties:projectedDuties,vehicles:[...new Map(vehicles.map(vehicle=>[vehicle.runId,vehicle])).values()],vehicleFeedUnavailable,vehiclesTruncated,at:at.toISOString(),historical,companyAdmin};
 }finally{c.release();}
}
