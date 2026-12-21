import { createSiteComStartup, siteComStartupOptions } from "../services/sitecom-startup";
import {reviseGateShiftNote} from "../services/gate-shift-note-revisions";
import { captureRecordedCrossing } from "../cameras/crossing-capture";
import { readLinkedGates, saveGateSiteLink, gateConnectionHeartbeat } from "../services/gate-links";
import { readGateTopology, saveGateTopology, readGateMovements, recordGateMovement, topologySchema, movementSchema } from "../services/gate-topology";
import { correctGateVisit, gateVisitCorrectionSchema } from "../services/gate-visit-correction";
import { RequiredWorkError } from "../work-hub/required-work-guard";
import { readGateCoverageMap } from "../services/gate-coverage-map";
import { readMyLastGateShift } from "../services/my-last-gate-shift";
import { saveGateMapPin, setGateMapPinRemoved, updateGateMapPin } from "../services/gate-map-pins";
import { gateMapPinShareOptions, shareGateMapPin } from "../services/gate-map-pin-sharing";
import { ownCoverageStatus, recordWorkCoverageLocation, resolvePostIncident, actOnGateSharingIncident } from "../services/gate-post-coverage";
import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db, pool, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { createRateLimiter } from "../lib/rate-limit-factory";
import { resolveContext, buildSessionCookie } from "./auth";
import {
  issueHandoffProof,
  readHandoffProof,
} from "../services/gate-change-over-auth";
import { summarizeShiftFacts } from "../services/gate-change-over-summary";
import { listMyScheduledWatches, respondToScheduledWatch } from "../services/gate-watch-schedule";
import { listGateWatchTimeline } from "../services/gate-watch-timeline";
import {
  ChangeOverError,
  getGateOperatingContext,
  listChangeOverSites,
  listGateStationManagementSites,
  listChangeOverStations,
  addChangeOverStation,
  listGateStationManagementStations,
  moveGateStation, renameGateStation,
  retireGateStation,
  getChangeOverState,
  readGateMapActivity,
  startGateShift,
  prepareGateHandoff,
  reportGateTurnoverDiscrepancy,
  cancelGateHandoff,
  recoverGateShift,
  listGateRecoveryOperators,
  actOnShiftItem,
  requireChangeOverAccess,
  transferGateShift,
  assumeGateWatch,
  getGateWatchOperation,
  listActiveGateWatches,
  getGateClosureOptions,
  getGateActivityStatusReceipt,
  setGateActivityStatus,
  releaseGateWatch,
  administerGateWatch,
  getAdminGateWatchOperation,
  listAvailableGateWatchStanders,
  getShiftNotes,
  markShiftNoteViewed,
  appendGateShiftNote,
  listGateWatchNotes,
  signGateHandoff,
} from "../services/gate-change-over";
import {
  assumeGateDuty,
  endGateDuty,
  endWorkSession,
  getGateRoster,
  startWorkSession,
} from "../services/gate-duty";

const router = Router();
const uuid = z.string().uuid();
const siteId = z.coerce.number().int().positive();
const text = z.string().trim().min(1).max(2000);
const gateSource = z.enum(["web", "ios", "askv"]);
const operationKey = z.string().uuid();
const discoveryMode = z.enum(["operational", "history"]).default("operational");
const reads = createRateLimiter({
  resourcePrefix: "CHANGE_OVER",
  errorCode: "change_over.rate_limited",
  logKind: "change_over.rate_limit",
  defaultMax: 60,
  defaultWindowMs: 60000,
  message: "Please wait before trying again",
});
const authentication = createRateLimiter({
  resourcePrefix: "CHANGE_OVER_AUTH",
  errorCode: "change_over.auth_rate_limited",
  logKind: "change_over.auth_limit",
  defaultMax: 5,
  defaultWindowMs: 300000,
  message: "Too many sign-in attempts. Wait five minutes.",
});
const selectorReads = createRateLimiter({
  resourcePrefix: "GATE_SELECTOR", errorCode: "gate_selector.rate_limited",
  logKind: "gate_selector.rate_limit", defaultMax: 120, defaultWindowMs: 60000,
  message: "Gate choices are temporarily unavailable",
});
const watchReads = createRateLimiter({
  resourcePrefix: "GATE_WATCH_READ", errorCode: "gate_watch.rate_limited",
  logKind: "gate_watch.rate_limit", defaultMax: 120, defaultWindowMs: 60000,
  message: "Please wait before trying again",
});

router.use("/gate-change-over", async (req, res, next) => {
  const session = getSessionFromRequest(req);
  res.setHeader("Cache-Control", "private, no-store");
  if (!session?.userId) {
    res.status(401).json({ message: "Sign in required" });
    return;
  }
  const limiter = req.method === "GET" && req.path === "/selector-options" ? selectorReads
    : req.method === "GET" && req.path === "/watches" ? watchReads : reads;
  if (!(await limiter.enforce(req, res, { ...session, userId: session.userId })))
    return;
  next();
});
router.get("/gate-change-over/selector-options", async (req, res) => {
  const sites = await listChangeOverSites(sessionFor(req), "history", true);
  res.json({ sites: sites.map(({ lookupStations, ...site }) => site),
    gates: sites.flatMap(site => (site.lookupStations ?? []).map((gate: { id:string;name:string }) => ({ ...gate, siteId:site.id }))) });
});

router.get("/gate-change-over/my-scheduled-watches", async(req,res)=>{
  res.json(await listMyScheduledWatches(sessionFor(req)));
});
router.post("/gate-change-over/my-scheduled-watches/:shiftId/response", async(req,res)=>{
  const input=z.discriminatedUnion("response",[
    z.object({operationId:uuid,expectedVersion:z.number().int().positive(),assignmentId:uuid,response:z.literal("confirm")}).strict(),
    z.object({operationId:uuid,expectedVersion:z.number().int().positive(),assignmentId:uuid,response:z.literal("conflict"),reason:z.string().trim().min(1).max(1000)}).strict(),
  ]).parse(req.body);
  res.json(await respondToScheduledWatch(sessionFor(req),uuid.parse(req.params.shiftId),input));
});
const sessionFor = (req: Parameters<typeof getSessionFromRequest>[0]) =>
  getSessionFromRequest(req)!;
router.get("/gate-change-over/operating-context",async(req,res)=>res.json(await getGateOperatingContext(sessionFor(req))));
router.get("/gate-change-over/my-last-shift", async(req,res)=>res.json(await readMyLastGateShift(sessionFor(req))));
router.get("/gate-change-over/watches",async(req,res)=>res.json(await listActiveGateWatches(sessionFor(req))));
router.get("/gate-change-over/:stationId/activity/closure-options", async (req, res) => {
  res.json(await getGateClosureOptions(sessionFor(req), uuid.parse(req.params.stationId)));
});
router.get("/gate-change-over/:stationId/activity/status/:operationId", async (req, res) => {
  res.json(await getGateActivityStatusReceipt(sessionFor(req), uuid.parse(req.params.stationId), uuid.parse(req.params.operationId)));
});
router.post("/gate-change-over/:stationId/activity/status", async (req, res) => {
  const input = z.discriminatedUnion("active", [
    z.object({ active: z.literal(true), operationId: uuid, expectedVersion: z.number().int().nonnegative() }).strict(),
    z.object({
      active: z.literal(false), operationId: uuid, expectedVersion: z.number().int().nonnegative(),
      receivingGateId: uuid.optional(), expectedReceivingGateId: uuid.nullable().optional(), expectedWatchId: uuid.nullable().optional(),
    }).strict(),
  ]).parse(req.body);
  res.json(await setGateActivityStatus(sessionFor(req), { ...input, stationId: uuid.parse(req.params.stationId) }));
});
router.get("/gate-change-over/watch-timeline",async(req,res)=>res.json(await listGateWatchTimeline(sessionFor(req))));
router.get("/gate-change-over/:stationId/watch/standers",async(req,res)=>res.json(await listAvailableGateWatchStanders(sessionFor(req),uuid.parse(req.params.stationId))));
router.get("/gate-change-over/:stationId/watch/admin-operations/:operationId",async(req,res)=>res.json(await getAdminGateWatchOperation(sessionFor(req),uuid.parse(req.params.stationId),uuid.parse(req.params.operationId))));
router.post("/gate-change-over/:stationId/watch/admin",async(req,res)=>{
  const common={expectedShiftId:uuid,operationId:uuid};
  const input=z.discriminatedUnion("action",[z.object({...common,action:z.literal("assume"),preparationId:uuid.nullable().optional(),reviewedRevision:z.string().length(64).optional(),acknowledged:z.boolean().optional(),allowUnprepared:z.boolean().optional()}).strict(),z.object({...common,action:z.literal("assign"),targetMembershipId:z.number().int().positive()}).strict()]).parse(req.body);
  res.json(await administerGateWatch(sessionFor(req),{...input,stationId:uuid.parse(req.params.stationId)}));
});
router.post("/gate-change-over/:stationId/watch/release",async(req,res)=>{
  const input=z.object({expectedShiftId:uuid,notes:z.string().max(8000)}).strict().parse(req.body);
  res.json(await releaseGateWatch(sessionFor(req),{...input,stationId:uuid.parse(req.params.stationId)}));
});
router.get("/gate-change-over/:stationId/watch/operations/:operationId", async (req, res) => {
  res.json(await getGateWatchOperation(sessionFor(req), uuid.parse(req.params.stationId), uuid.parse(req.params.operationId)));
});
router.post("/gate-change-over/:stationId/watch/assume", async (req, res) => {
  const input = z.object({ operationId: uuid, source: z.enum(["web", "ios"]), expectedWatchId:uuid.nullable().optional(),allowUnprepared:z.boolean().optional(),preparationId: uuid.nullable().optional(), reviewedRevision: z.string().length(64).optional(), acknowledged: z.boolean().optional() }).strict().parse(req.body);
  res.json(await assumeGateWatch(sessionFor(req), { ...input, stationId: uuid.parse(req.params.stationId) }));
});
router.get("/gate-change-over/sites", async (req, res) => {
  res.json({ sites: await listChangeOverSites(sessionFor(req), discoveryMode.parse(req.query.mode)) });
});
router.get("/gate-change-over/coverage-map", async(req,res)=>{
 const at=req.query.at===undefined?new Date():new Date(z.string().datetime().parse(req.query.at));if(at.getTime()>Date.now()+30000||at.getTime()<Date.now()-365*86400000){res.status(400).json({error:"Choose a time within the past year."});return;}res.json(await readGateCoverageMap(sessionFor(req),at,undefined,req.query.phoneMotion==="true",req.query.routeUserId===undefined?undefined:z.coerce.number().int().positive().parse(req.query.routeUserId)));
});
router.post("/gate-change-over/map-pins", async(req,res)=>{
  res.json(await saveGateMapPin(sessionFor(req),req.body));
});
router.post("/gate-change-over/map-pins/:pinId/edit", async(req,res)=>{
  res.json(await updateGateMapPin(sessionFor(req),uuid.parse(req.params.pinId),req.body));
});
router.post("/gate-change-over/map-pins/:pinId/removal", async(req,res)=>{
  const {removed}=z.object({removed:z.boolean()}).strict().parse(req.body);
  res.json(await setGateMapPinRemoved(sessionFor(req),uuid.parse(req.params.pinId),removed));
});
router.get("/gate-change-over/map-pins/:pinId/share-options",async(req,res)=>res.json(await gateMapPinShareOptions(sessionFor(req),uuid.parse(req.params.pinId))));
router.post("/gate-change-over/map-pins/:pinId/share",async(req,res)=>res.json(await shareGateMapPin(sessionFor(req),uuid.parse(req.params.pinId),req.body)));
router.get("/gate-change-over/work-location/status",async(req,res)=>res.json(await ownCoverageStatus(sessionFor(req),uuid.parse(req.query.deviceId))));
router.post("/gate-change-over/work-location",async(req,res)=>{const value=z.object({deviceId:uuid,location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracy:z.number().min(0).max(10000),speedMps:z.number().min(0).max(70).optional(),capturedAt:z.string().datetime()}).strict()}).strict().parse(req.body);const age=Date.now()-Date.parse(value.location.capturedAt);if(age>120000||age< -30000){res.status(400).json({error:"A fresh device location is required."});return;}res.json(await recordWorkCoverageLocation(sessionFor(req),value.deviceId,value.location));});
router.post("/gate-change-over/duty/:id/coverage-action",async(req,res)=>{const input=z.object({kind:z.enum(["departure","sharing"]),action:z.enum(["approve","acknowledge","resolve"]),reason:z.string().trim().min(1).max(500),until:z.string().datetime().optional()}).strict().parse(req.body);if(input.action==="approve"&&(!input.until||Date.parse(input.until)<Date.now()||Date.parse(input.until)>Date.now()+8*3600000)){res.status(400).json({error:"Approval needs a future end within eight hours."});return;}if(input.kind==="sharing"&&input.action==="approve"||input.kind==="departure"&&input.action==="acknowledge"){res.status(400).json({error:"Unsupported incident action."});return;}res.json(input.kind==="sharing"?await actOnGateSharingIncident(sessionFor(req),uuid.parse(req.params.id),input.action as "acknowledge"|"resolve",input.reason):await resolvePostIncident(sessionFor(req),uuid.parse(req.params.id),input.action as "approve"|"resolve",input.reason,input.until));});
router.get("/gate-change-over/map", async (req, res) => {
  const session = sessionFor(req);
  const sites = await listChangeOverSites(session);
  const includeInactive = req.query.includeInactive === "true";
  const gates = (await Promise.all(sites.map(async site => {
    const stations = await listChangeOverStations(session, site.id, "operational", includeInactive);
    return stations.map(station => ({ ...station, siteId: site.id, siteName: site.name, partnerName: site.partnerName, siteLatitude: site.latitude, siteLongitude: site.longitude }));
  }))).flat();
  res.json({ gates });
});
router.get("/gate-change-over/linked-gates", async (req, res) => {
  res.json(await readLinkedGates(sessionFor(req), siteId.parse(req.query.siteId), undefined, uuid.optional().parse(req.query.stationId)));
});
router.post("/gate-change-over/:stationId/captures/:visitId",async(req,res)=>{
  const body=z.object({direction:z.enum(["entry","exit"])}).strict().parse(req.body);
  res.json(await captureRecordedCrossing(sessionFor(req),{stationId:uuid.parse(req.params.stationId),visitId:siteId.parse(req.params.visitId),...body}));
});
router.post("/gate-change-over/site-link", async (req, res) => {
  const input = z.object({siteId, targetSiteId: siteId.optional(), name: text.max(100).optional()}).strict().parse(req.body);
  res.json(await saveGateSiteLink(sessionFor(req), input));
});
router.post("/gate-change-over/:stationId/connection", async (req, res) => {
  res.json(await gateConnectionHeartbeat(sessionFor(req), uuid.parse(req.params.stationId)));
});
router.get("/gate-change-over/station-management/sites", async (req, res) => {
  res.json({ sites: await listGateStationManagementSites(sessionFor(req)) });
});
router.get("/gate-change-over/stations", async (req, res) => {
  res.json({
    stations: await listChangeOverStations(
      sessionFor(req),
      siteId.parse(req.query.siteId),
      discoveryMode.parse(req.query.mode),
    ),
  });
});
router.get("/gate-change-over/topology",async(req,res)=>res.json(await readGateTopology(sessionFor(req),siteId.parse(req.query.siteId))));
router.get("/gate-change-over/movements",async(req,res)=>res.json(await readGateMovements(sessionFor(req),siteId.parse(req.query.siteId),req.query.stationId?z.string().uuid().parse(req.query.stationId):undefined)));
router.post("/gate-change-over/movements",async(req,res)=>res.json(await recordGateMovement(sessionFor(req),movementSchema.parse(req.body))));
router.post("/gate-change-over/visit-corrections", async (req, res) => {
  res.json(await correctGateVisit(sessionFor(req), gateVisitCorrectionSchema.parse(req.body)));
});
router.post("/gate-change-over/stations/:stationId/topology",async(req,res)=>{
  const b=z.object({siteId,topology:topologySchema,expectedVersion:z.number().int().positive()}).strict().parse(req.body);
  res.json(await saveGateTopology(sessionFor(req),b.siteId,uuid.parse(req.params.stationId),b.topology,b.expectedVersion));
});
router.get("/gate-change-over/site-startups/options",async(req,res)=>res.json(await siteComStartupOptions(sessionFor(req))));
router.post("/gate-change-over/site-startups", async (req,res)=>{ res.json(await createSiteComStartup(sessionFor(req),req.body)); });
router.post("/gate-change-over/stations", async (req, res) => {
  const b = z.object({ siteId, name: text.max(80), location: z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }).strict().optional(), link: z.object({targetSiteId: siteId.optional(), name: text.max(100).optional()}).strict().optional(),topology:topologySchema.optional() }).parse(req.body);
  res.json(await addChangeOverStation(sessionFor(req), b.siteId, b.name, b.location, b.link,b.topology));
});
router.get("/gate-change-over/station-management/stations", async (req, res) => {
  res.json({ stations: await listGateStationManagementStations(sessionFor(req), siteId.parse(req.query.siteId)) });
});
router.post("/gate-change-over/stations/:stationId/location", async (req, res) => {
  const input = z.object({ siteId, name: text.max(80), location: z.object({ latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict(), expectedVersion: z.number().int().positive(), operationId: uuid }).strict().parse(req.body);
  res.json(await moveGateStation(sessionFor(req), { ...input, stationId: uuid.parse(req.params.stationId) }));
});
router.post("/gate-change-over/stations/:stationId/name", async (req, res) => {
  const input = z.object({ siteId, name: text.max(80), expectedVersion: z.number().int().positive(), operationId: uuid }).strict().parse(req.body);
  res.json(await renameGateStation(sessionFor(req), { ...input, stationId: uuid.parse(req.params.stationId) }));
});
router.post("/gate-change-over/stations/:stationId/retire", async (req, res) => {
  const input = z.object({ siteId, expectedVersion: z.number().int().positive(), operationId: uuid }).strict().parse(req.body);
  res.json(await retireGateStation(sessionFor(req), { ...input, stationId: uuid.parse(req.params.stationId) }));
});
router.get("/gate-change-over/:stationId/map-activity", async (req, res) => {
  res.json(await readGateMapActivity(sessionFor(req), uuid.parse(req.params.stationId)));
});
router.get("/gate-change-over/:stationId/state", async (req, res) => {
  const purpose=z.enum(["assume"]).optional().parse(req.query.purpose);
  res.json(
    await getChangeOverState(sessionFor(req), uuid.parse(req.params.stationId),{forSelfAssume:purpose==="assume"}),
  );
});
router.get("/gate-change-over/:stationId/roster", async (req, res) => {
  res.json({
    roster: await getGateRoster(
      sessionFor(req),
      uuid.parse(req.params.stationId),
    ),
  });
});
router.post(
  "/gate-change-over/:stationId/work-sessions/start",
  async (req, res) => {
    const stationId = uuid.parse(req.params.stationId);
    const body = z
      .object({
        workHubShiftId: uuid,
        source: gateSource,
        idempotencyKey: operationKey,
        locationSharingActive: z.boolean().optional(),
        startLatitude: z.number().min(-90).max(90).optional(),
        startLongitude: z.number().min(-180).max(180).optional(),
      })
      .parse(req.body);
    res.json(
      await startWorkSession(sessionFor(req), {
        ...body,
        stationId,
      }),
    );
  },
);
router.post("/gate-change-over/:stationId/duty/assume", async (req, res) => {
  const stationId = uuid.parse(req.params.stationId);
  const body = z
    .object({
      workHubShiftId: uuid.optional(),
      workSessionId: uuid.optional(),
      source: gateSource,
      idempotencyKey: operationKey,
    })
    .parse(req.body);
  res.json(
    await assumeGateDuty(sessionFor(req), {
      ...body,
      stationId,
    }),
  );
});
router.post(
  "/gate-change-over/:stationId/duty/:dutySessionId/end",
  async (req, res) => {
    const stationId = uuid.parse(req.params.stationId);
    const body = z
      .object({
        reason: text.max(500),
        handoffCompleted: z.boolean().optional(),
      })
      .parse(req.body);
    res.json(
      await endGateDuty(sessionFor(req), {
        ...body,
        dutySessionId: uuid.parse(req.params.dutySessionId),
        stationId,
      }),
    );
  },
);
router.post(
  "/gate-change-over/:stationId/work-sessions/:workSessionId/end",
  async (req, res) => {
    const stationId = uuid.parse(req.params.stationId);
    const body = z.object({ reason: text.max(500).optional() }).parse(req.body);
    res.json(
      await endWorkSession(sessionFor(req), {
        ...body,
        workSessionId: uuid.parse(req.params.workSessionId),
        stationId,
      }),
    );
  },
);
router.get("/gate-change-over/:stationId/notes", async (req, res) => {
  const query = z
    .object({
      days: z.coerce.number().int().min(1).max(3650).optional(),
      before: z.string().datetime().optional(),
      beforeId: uuid.optional(),
      search: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(50).optional(),
      handoffId: uuid.optional(),
    })
    .parse(req.query);
  res.json(
    await getShiftNotes(sessionFor(req), {
      ...query,
      stationId: uuid.parse(req.params.stationId),
    }),
  );
});
router.get("/gate-change-over/:stationId/notes/recent",async(req,res)=>{
  res.json(await listGateWatchNotes(sessionFor(req),{stationId:uuid.parse(req.params.stationId)}));
});
router.get("/gate-change-over/:stationId/notes/watch",async(req,res)=>{
  const query=z.object({watchId:uuid}).strict().parse(req.query);
  res.json(await listGateWatchNotes(sessionFor(req),{stationId:uuid.parse(req.params.stationId),watchId:query.watchId}));
});
router.post("/gate-change-over/:stationId/notes/add",async(req,res)=>{
  const input=z.object({operationId:uuid,expectedWatchId:uuid,text:z.string().trim().min(1).max(2000),photoPaths:z.array(z.string()).max(4).optional()}).strict().parse(req.body);
  res.json(await appendGateShiftNote(sessionFor(req),{...input,stationId:uuid.parse(req.params.stationId)}));
});
router.post("/gate-change-over/:stationId/notes/revise",async(req,res)=>{
  const input=z.object({operationId:uuid,expectedWatchId:uuid,expectedPreparationId:uuid.nullable(),noteId:uuid,expectedVersion:uuid,action:z.enum(["edit","delete"]),text:z.string().trim().min(1).max(2000).optional()}).strict().parse(req.body);
  res.json(await reviseGateShiftNote(sessionFor(req),{...input,stationId:uuid.parse(req.params.stationId)}));
});
router.post("/gate-change-over/:stationId/handoff/discrepancy", async (req, res) => {
  const input = z.object({
    operationId: uuid,
    expectedWatchId: uuid,
    text: z.string().trim().min(1).max(2000),
  }).strict().parse(req.body);
  res.json(await reportGateTurnoverDiscrepancy(sessionFor(req), {
    ...input, stationId: uuid.parse(req.params.stationId),
  }));
});
router.post("/gate-change-over/:stationId/handoff/sign",async(req,res)=>{
  const input=z.object({operationId:uuid,expectedWatchId:uuid,expectedPreparationId:uuid.nullable(),notes:z.string().max(8000)}).strict().parse(req.body);
  res.json(await signGateHandoff(sessionFor(req),{...input,stationId:uuid.parse(req.params.stationId)}));
});
router.post("/gate-change-over/:stationId/notes/:handoffId/viewed", async (req, res) => {
  res.json(await markShiftNoteViewed(sessionFor(req), uuid.parse(req.params.stationId), uuid.parse(req.params.handoffId)));
});
router.post("/gate-change-over/:stationId/start", async (req, res) => {
  res.json(
    await startGateShift(sessionFor(req), uuid.parse(req.params.stationId)),
  );
});
router.post("/gate-change-over/:stationId/prepare", async (req, res) => {
  const b = z
    .object({ notes: z.string().max(8000).default("") })
    .parse(req.body);
  res.json(
    await prepareGateHandoff(
      sessionFor(req),
      uuid.parse(req.params.stationId),
      b.notes,
      summarizeShiftFacts,
    ),
  );
});
router.post("/gate-change-over/:stationId/cancel", async (req, res) => {
  res.json(
    await cancelGateHandoff(
      sessionFor(req),
      uuid.parse(req.params.stationId),
      z.object({ reason: text }).parse(req.body).reason,
    ),
  );
});
router.post("/gate-change-over/:stationId/items", async (req, res) => {
  const b = z
    .object({ itemId: uuid, kind: z.enum(["open", "resolve", "reopen"]), text })
    .parse(req.body);
  res.json(
    await actOnShiftItem(
      sessionFor(req),
      uuid.parse(req.params.stationId),
      b.itemId,
      b.kind,
      b.text,
    ),
  );
});
router.get("/gate-change-over/:stationId/recovery-operators", async (req, res) => {
  res.json(await listGateRecoveryOperators(sessionFor(req), uuid.parse(req.params.stationId)));
});
router.post("/gate-change-over/:stationId/recover", async (req, res) => {
  const b = z
    .object({
      expectedShiftId: uuid,
      reason: text,
      acknowledged: z.literal(true),
      targetMembershipId: z.number().int().positive().optional(),
    })
    .parse(req.body);
  res.json(
    await recoverGateShift(
      sessionFor(req),
      uuid.parse(req.params.stationId),
      b.expectedShiftId,
      b.reason,
      b.targetMembershipId,
    ),
  );
});

router.post("/gate-change-over/:stationId/authenticate", async (req, res) => {
  const outgoing = sessionFor(req);
  if (
    !(await authentication.enforce(req, res, {
      ...outgoing,
      userId: outgoing.userId!,
    }))
  )
    return;
  const stationId = uuid.parse(req.params.stationId);
  const b = z
    .object({
      username: z.string().trim().min(1).max(254),
      password: z.string().min(1).max(200),
      preparationId: uuid,
      revision: z.string().length(64),
    })
    .parse(req.body);
  const state = await getChangeOverState(outgoing, stationId);
  if (
    !state.preparation ||
    state.shift?.operator_id !== outgoing.userId ||
    state.preparation.id !== b.preparationId ||
    state.stale ||
    state.snapshot?.revision !== b.revision
  )
    throw new ChangeOverError(
      409,
      "change_over.stale",
      "Refresh the handoff before authenticating",
    );
  const [user] = await db
    .select()
    .from(usersTable)
    .where(
      sql`lower(coalesce(${usersTable.email}, ${usersTable.username}))=${b.username.toLowerCase()}`,
    )
    .limit(1);
  const valid =
    user &&
    !user.suspendedAt &&
    (await bcrypt.compare(b.password, user.passwordHash));
  if (!valid) {
    res
      .status(401)
      .json({
        code: "change_over.invalid_credentials",
        message: "Invalid incoming username or password",
      });
    return;
  }
  if (user.id === outgoing.userId || user.mustChangePassword)
    throw new ChangeOverError(
      403,
      "change_over.incoming_unavailable",
      "Use a different gatekeeper with a completed password setup",
    );
  const ctx = await resolveContext(user);
  const incoming: SessionPayload = {
    ...ctx,
    userId: user.id,
    sv: user.sessionVersion,
    displayName: user.displayName,
  };
  await requireChangeOverAccess(pool, incoming, state.station.site_id);
  res.json({
    proof: issueHandoffProof({
      outgoingId: outgoing.userId!,
      outgoingVersion: outgoing.sv!,
      incomingId: user.id,
      incomingVersion: user.sessionVersion,
      membershipId: ctx.activeMembershipId,
      stationId,
      preparationId: b.preparationId,
      revision: b.revision,
    }),
    incoming: { id: user.id, displayName: user.displayName },
    expiresInSeconds: 300,
  });
});
router.post("/gate-change-over/:stationId/transfer", async (req, res) => {
  const outgoing = sessionFor(req);
  const stationId = uuid.parse(req.params.stationId);
  const b = z
    .object({
      proof: z.string().max(4096),
      operationId: uuid,
      acknowledged: z.literal(true),
    })
    .parse(req.body);
  const proof = readHandoffProof(b.proof);
  if (
    !proof ||
    proof.outgoingId !== outgoing.userId ||
    proof.outgoingVersion !== outgoing.sv ||
    proof.stationId !== stationId
  )
    throw new ChangeOverError(
      401,
      "change_over.proof_expired",
      "Authenticate the incoming gatekeeper again",
    );
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, proof.incomingId));
  if (
    !user ||
    user.suspendedAt ||
    user.sessionVersion !== proof.incomingVersion ||
    user.mustChangePassword
  )
    throw new ChangeOverError(
      403,
      "change_over.incoming_changed",
      "Incoming account changed; authenticate again",
    );
  const ctx = await resolveContext({
    ...user,
    activeMembershipId: proof.membershipId,
  });
  if (ctx.activeMembershipId !== proof.membershipId)
    throw new ChangeOverError(
      403,
      "change_over.incoming_changed",
      "Incoming membership changed",
    );
  const incoming: SessionPayload = {
    ...ctx,
    userId: user.id,
    sv: user.sessionVersion,
    displayName: user.displayName,
  };
  const handover = await transferGateShift(outgoing, incoming, {
    stationId,
    preparationId: proof.preparationId,
    revision: proof.revision,
    operationId: b.operationId,
    acknowledged: true,
  });
  const token = buildSessionCookie(user, ctx);
  res.cookie("vndrly_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    path: "/",
    maxAge: 86400000,
  });
  res.json({
    handover,
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      ...ctx,
      preferredLanguage: user.preferredLanguage,
      requiresContextChoice: false,
    },
  });
});
router.use(
  "/gate-change-over",
  (
    error: unknown,
    _req: unknown,
    res: import("express").Response,
    next: import("express").NextFunction,
  ) => {
    if (error instanceof RequiredWorkError) { res.status(error.status).json({ code: error.code, message: error.message, assignments: error.assignments }); return; }
    if (error instanceof ChangeOverError) {
      res
        .status(error.status)
        .json({ code: error.code, message: error.message });
      return;
    }
    if (error instanceof z.ZodError) {
      res
        .status(400)
        .json({
          code: "change_over.invalid_input",
          message: "Check the requested fields",
        });
      return;
    }
    if (
      typeof error === "object" &&
      error &&
      "code" in error &&
      ["55P03", "40001", "40P01"].includes(String(error.code))
    ) {
      res
        .status(409)
        .json({
          code: "change_over.busy",
          message:
            "Gate activity is busy. Refresh and try again; no shift was transferred.",
        });
      return;
    }
    next(error);
  },
);
export default router;
