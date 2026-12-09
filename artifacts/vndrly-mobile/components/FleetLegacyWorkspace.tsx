import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageSideInset } from "@/lib/screen-insets";
import WorkdayControls from "@/components/WorkdayControls";
import FleetDriverRun,{nextDriverRunAction} from "@/components/FleetDriverRun";
import DriverDayHistory from "@/components/DriverDayHistory";
import FleetPriorWork from "@/components/FleetPriorWork";
import FleetMonitoring from "@/components/FleetMonitoring";
import FleetRetainedEvidence from "@/components/FleetRetainedEvidence";
import FleetCommercialWork from "@/components/FleetCommercialWork";
import FleetReconciliation from "@/components/FleetReconciliation";
import {saveFleetWorkspaceCache,readFleetWorkspaceCache} from "@/lib/fleet-workspace-cache";
import FleetMapOverview from "@/components/FleetMapOverview";
import FleetRunBoard from "@/components/FleetRunBoard";
import { Feather } from "@expo/vector-icons";
import FleetReviewPacket from "@/components/FleetReviewPacket";
import FleetReplacement from "@/components/FleetReplacement";
import FleetCargo from "@/components/FleetCargo";
import FleetEvidence from "@/components/FleetEvidence";
import FleetDraftEditor from "@/components/FleetDraftEditor";
import FleetDriverAvailability from "@/components/FleetDriverAvailability";
import FleetEta from "@/components/FleetEta";
import { useFleetCopy } from "@/lib/fleet-copy";
import { useTranslation } from "react-i18next";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, useWindowDimensions, ScrollView, Text, View } from "react-native";
import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import type { FleetOverview, FleetRun, FleetResources, FleetActionInput } from "@workspace/api-zod";
import { CreateFleetRunSchema, previewFleetRunActions, previewFleetWorkEntries, fleetStorageHealthMessage,fleetWorkReferenceLabel,fleetPerformedRecoveryCopy } from "@workspace/api-zod";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import WorkHubPageTitle from "@/components/WorkHubPageTitle";
import TogglePillButton from "@/components/TogglePillButton";
import FleetRunAction from "@/components/FleetRunAction";
import FleetPhoneLocation from "@/components/FleetPhoneLocation";
import FleetLiveActivity from "@/components/FleetLiveActivity";
import FleetGate from "@/components/FleetGate";
import FleetDestinationDirectory from "@/components/FleetDestinationDirectory";
import FleetTicketPlan from "@/components/FleetTicketPlan";
import FleetRunBilling, { type FleetBillingChoice } from "@/components/FleetRunBilling";
import FleetRunPlanComposer,{createFleetRunFromPlan,type FleetRunPlan} from "@/components/FleetRunPlan";
import FleetRunOrders from "@/components/FleetRunOrders";
import FleetComplianceRegister from "@/components/FleetComplianceRegister";
import FleetTicketFinalization from "@/components/FleetTicketFinalization";
import FleetReports from "@/components/FleetReports";
import FleetMaintenance from "@/components/FleetMaintenance";
import FleetSetup from "@/components/FleetSetup";
import FleetInventory from "@/components/FleetInventory";
import { useAuth } from "@/hooks/use-auth";
import { useFleetWork } from "@/hooks/use-fleet-work";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { fleetActionInput, fleetErrorMessage, fleetQueueErrorMessage, fleetRunLabel } from "@/lib/fleet-mobile";
import { nativeFleetOffline } from "@/lib/fleet-offline-native";
import { FLEET_OFFLINE_MAX_ACTIONS, fleetQueueBase, fleetQueueAssignmentMatches, replayFleetSequence, type FleetOfflineScope, type FleetQueuedAction } from "@/lib/fleet-offline";
export default function FleetWorkspace({ initialRunId, initialAssetId, initialMode = "desk", embedded = false }: {
    initialRunId?: string;
    initialAssetId?: string;
    /** Preserved by Fleet routing for the focused Yard module. */
    initialYardOrderId?: string;
    initialMode?: "desk" | "my-day" | "log" | "map" | "inventory" | "locations" | "orders" | "compliance";
    /** The Fleet shell supplies the page title, safe area, and scrolling. */
    embedded?: boolean;
} = {}) {
    const colors = useColors();
    const { width } = useWindowDimensions();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const preferenceScope = useRef("");
    const copy = useFleetCopy();
    const { t, i18n } = useTranslation();
    const describeFleetError = (error: unknown) => {
        const code = (error as { code?: string })?.code;
        return code === "fleet.driver_availability_unknown" ? t("fleetAvailability.unknown_no_window") : code === "fleet.driver_schedule_conflict" ? t("fleetAvailability.recorded_conflict") : fleetErrorMessage(error);
    };
    const { user, activeMembershipId, activeMembership } = useAuth();
    const identity = `${user?.id}:${activeMembershipId}:${activeMembership?.orgType ?? ""}:${activeMembership?.orgId ?? user?.vendorId ?? ""}`;
    const identityRef = useRef(identity);
    identityRef.current = identity;
    const [data, setData] = useState<{
        identity: string;
        overview: FleetOverview;
        resources: FleetResources;
    } | null>(null);
    const [selected, setSelected] = useState<string | null>(initialRunId ?? null);
    const [mode, setMode] = useState<"desk" | "my-day" | "dispatch" | "map" | "setup" | "maintenance" | "reports" | "directory" | "review" | "log" | "inventory" | "locations" | "orders" | "compliance">(initialMode);
    const inventoryView = mode === "inventory" || mode === "locations" || mode === "orders" || mode==="compliance";
    const [logSearch, setLogSearch] = useState("");
    const [fleetFilter, setFleetFilter] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    const [title, setTitle] = useState("");
    const [fleetId, setFleetId] = useState("");
    const [driver, setDriver] = useState<number | null>(null);
    const [vehicle, setVehicle] = useState("");
    const [trailer, setTrailer] = useState<string | null>(null);
    const [stopSites, setStopSites] = useState<{
        siteId: number;
        kind: "pickup" | "delivery" | "return";
    }[]>([]);
    const [stopKind, setStopKind] = useState<"pickup" | "delivery" | "return">("pickup");
    const [billing, setBilling] = useState<FleetBillingChoice | null>(null);
    const [useSavedPlan,setUseSavedPlan]=useState(false);
    const [nativePlan,setNativePlan]=useState<FleetRunPlan|null>(null);
    const [reason, setReason] = useState("");
    const [unresolved, setUnresolved] = useState<{
        path: string;
        body: unknown;
        operationId: string;
    } | null>(null);
    const [cachedAt, setCachedAt] = useState<string | null>(null);
    const [queued, setQueued] = useState<FleetQueuedAction[]>([]);
    const companyId = activeMembership ? (activeMembership.orgType === "vendor" ? activeMembership.orgId : null) : user?.vendorId;
    const verifiedAccount = data?.identity === identity ? data.overview.accountScope : undefined;
    const work = useFleetWork(verifiedAccount, data?.identity === identity ? data.overview.runs : [],data?.identity===identity?data.overview.fleets:[]);
    useEffect(()=>{let alive=true;const value=data?.identity===identity?data:null,account=value?.overview.accountScope;if(work.session&&value&&account)void saveFleetWorkspaceCache({userId:account.userId,companyId:account.companyId,membershipId:account.membershipId},{overview:value.overview,resources:value.resources},()=>alive&&identityRef.current===identity).catch(e=>{if(alive&&identityRef.current===identity)setError(e instanceof Error?e.message:"Fleet device cache unavailable");});return()=>{alive=false;};},[work.session,data,identity]);
    const scope: FleetOfflineScope | null = user?.id && companyId ? { userId: user.id, companyId, membershipId: activeMembershipId, ...(verifiedAccount?.userId === user.id && verifiedAccount.companyId === companyId && verifiedAccount.membershipId === activeMembershipId ? {sessionVersion:verifiedAccount.sessionVersion}: {}) } : null;
    useEffect(()=>{if(work.session)setUseSavedPlan(true);},[work.session]);
    async function readQueue() { if (scope) {
        const document = await nativeFleetOffline.read(scope);
        if (identityRef.current === identity)
            setQueued(document.actions);
    } }
    useEffect(() => {
        setSelected(initialRunId ?? null);
        setTitle("");
        setFleetId("");
        setDriver(null);
        setVehicle("");
        setTrailer(null);
        setStopSites([]);
        setBilling(null);
        setUseSavedPlan(false);
        setNativePlan(null);
        setSettingsOpen(false);
        setReason("");
        setUnresolved(null);
        setBusy(false);
        setCachedAt(null);
        setQueued([]);
        setMode(initialMode);
        setFleetFilter(null);
    }, [identity, initialRunId, initialMode]);
    useEffect(() => {
        if (inventoryView) return;
        let alive = true;
        setError("");
        if (scope)
            void readQueue().catch(() => undefined);
        if (user?.id)
            void apiFetch<FleetOverview>("/api/fleet/overview")
                .then(async (overview) => {
                if (initialRunId && !overview.runs.some(run => run.id === initialRunId)) {
                    const exact = await apiFetch<FleetRun>(`/api/fleet/runs/${initialRunId}`);
                    overview = { ...overview, runs: [...overview.runs, exact] };
                }
                const resources = (overview.capabilities.canDispatch || overview.capabilities.canManageResources) ? await apiFetch<FleetResources>("/api/fleet/resources") : { drivers: [], equipment: [] };
                if (alive && identityRef.current === identity) {
                    setData({ identity, overview, resources });
                    if (preferenceScope.current !== identity) { setFleetFilter(overview.preference?.selectedFleetId ?? null); preferenceScope.current = identity; }
                    setCachedAt(null);
                    setUnresolved(pending => {
                        if (!pending) return null;
                        const recorded = overview.runs.find(r => r.events.some(e => e.operationId === pending.operationId));
                        if (!recorded) return pending;
                        if (pending.path === "/api/fleet/runs") {
                            const billing = (pending.body as {billing:FleetBillingChoice}).billing;
                            if (!recorded.linkedTicketId || !recorded.billing || recorded.billing.afeNumber !== billing.afeNumber || recorded.billing.workDate !== billing.workDate || (billing.mode === "existing_ticket" && recorded.linkedTicketId !== billing.ticketId)) return pending;
                        }
                        return null;
                    });
                    const account = overview.accountScope;
                    const freshScope = scope && account?.userId === scope.userId && account.companyId === scope.companyId && account.membershipId === scope.membershipId ? {...scope,sessionVersion:account.sessionVersion} : scope;
                    if (freshScope?.sessionVersion !== undefined) await nativeFleetOffline.bindAccount(freshScope);
                    if (freshScope && overview.capabilities.canDrive && !overview.runs.some(run=>!!run.ticketReference))
                        void nativeFleetOffline.cache(freshScope, overview).catch(e => { if (alive)
                            setError(e instanceof Error ? e.message : "Fleet cache unavailable."); });
                    if (scope)
                        void nativeFleetOffline.read(scope).then(async (document) => {
                            for (const item of document.actions)
                                if (item.state === "unsynced" && item.sessionVersion === freshScope?.sessionVersion && overview.runs.some(r => r.events.some(event => event.operationId === item.input.operationId)))
                                    await nativeFleetOffline.resolve(scope, item.input.operationId, "accepted");
                            if (alive)
                                await readQueue();
                        }).catch(() => undefined);
                }
            })
                .catch(async (e) => {
                if (!alive)
                    return;
                setError(describeFleetError(e));
                if ((e as {code?:string}).code !== "network.unreachable") setData(null);
                if (scope && (e as {
                    code?: string;
                }).code === "network.unreachable") {
                    if(scope.membershipId){const retained=await readFleetWorkspaceCache({userId:scope.userId,companyId:scope.companyId,membershipId:scope.membershipId},()=>alive&&identityRef.current===identity).catch(()=>null);if(retained&&alive&&identityRef.current===identity){setData({identity,overview:retained.overview,resources:retained.resources});setCachedAt(retained.receivedAt);return;}}
                    const document = await nativeFleetOffline.read(scope).catch(() => null);
                    if (alive && document?.overview) {
                        setData({ identity, overview: document.overview, resources: { drivers: [], equipment: [] } });
                        setCachedAt(document.cachedAt);
                        setQueued(document.actions);
                    }
                }
            });
        return () => { alive = false; };
    }, [identity, revision, user?.id, initialRunId, inventoryView]);
    useEffect(() => {
      const refresh = () => { if (AppState.currentState === "active") setRevision(n => n + 1); };
      const timer = setInterval(refresh, 15000);
      const subscription = AppState.addEventListener("change", refresh);
      return () => { clearInterval(timer); subscription.remove(); };
    }, [identity]);
    const current = data?.identity === identity ? data : null;
    const overview = current?.overview?{...current.overview,runs:[...(work.localRuns??[]),...current.overview.runs]}:undefined;
    const driverView=!!overview?.capabilities.canDrive&&!overview.capabilities.canDispatch&&!overview.capabilities.canManage&&!overview.capabilities.canSetup;
    const run = overview?.runs.find(r => r.id === selected);
    const pendingRun = queued.filter(item => item.runId === run?.id);
    let proposed: ReturnType<typeof previewFleetRunActions> | null = null;
    let previewError = "";
    if (run && pendingRun.length) {
        try {
            if (!overview?.capabilities.canDrive || run.driverUserId !== user?.id || !fleetQueueAssignmentMatches(pendingRun[0].base, run)) throw new Error("Fleet assignment changed. The offline sequence was not rebased.");
            if (pendingRun.some(item => item.state !== "unsynced")) throw new Error("Resolve the refused Fleet sequence before recording more facts.");
            proposed = previewFleetRunActions(run, pendingRun.map(item => item.input));
        } catch (e) { previewError = e instanceof Error ? e.message : "Offline sequence cannot continue."; }
    }
    if(run&&(run.ticketReference||run.localWork)){try{proposed=previewFleetWorkEntries(run,work.entries??[],user?.id??0);}catch(e){previewError=e instanceof Error?e.message:"Retained sequence needs verification";}}
    const actionRun = run && proposed ? { ...run, version: proposed.expectedVersion, status:proposed.status, phase:proposed.phase as FleetRun["phase"], visitedStopIds:proposed.visitedStopIds, currentStopId: proposed.currentStopId, allowedActions: proposed.allowedActions } : run;
    const formRun = actionRun && proposed ? { ...actionRun, loads: proposed.loads } : actionRun;
    const driverPendingActions=[...pendingRun.map(item=>item.input),...(work.entries??[]).flatMap(entry=>entry.command.kind==="activity.action"&&entry.command.payload.activity.id===run?.id&&(run?.localWork?entry.delivery.state!=="retained":!["applied","retained"].includes(entry.delivery.state))?[entry.command.payload.action]:[])];
    const visibleRuns = overview?.runs.filter(item => (!fleetFilter || item.fleetId === fleetFilter) && (mode !== "my-day" || item.driverUserId === user?.id) && (mode !== "review" || item.status === "submitted_for_review")) ?? [];
    const fleet = overview?.fleets.find(f => f.id === fleetId);
    const textStyle = { color: colors.text, fontSize: 16 };
    const fieldStyle = { color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12 };
    async function write(path: string, body: unknown) {
        const requestIdentity = identity;
        let creationAccepted = false;
        let durableAttempt = false;
        setBusy(true);
        setError("");
        try {
            const target = overview?.runs.find(item=>path === `/api/fleet/runs/${item.id}/actions`);
            if ((path === "/api/fleet/runs" && work.session) || (target?.ticketReference||target?.localWork)) {
                durableAttempt = true;
                if (!work.session) throw new Error("Verify the original Fleet device before recording this activity");
                const result = path === "/api/fleet/runs" ? await work.session.captureCreate(body) : await work.session.captureAction(target!,body as FleetActionInput,target!.schedule?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
                await work.refresh(false);
                if (identityRef.current !== requestIdentity) return;
                setUnresolved(null);
                if (!result.canonicalApplied) {
                    if("localActivityId" in result&&typeof result.localActivityId==="string"){setSelected(result.localActivityId);setMode(overview?.capabilities.canDrive&&!overview.capabilities.canDispatch?"my-day":"desk");}
                    setError(result.state === "needs_reconciliation" || result.state === "denied" ? "Saved on this device — office reconciliation required" : "Saved on this device — pending sync");
                    return;
                }
                creationAccepted = true;
                const reference = (result.receipt?.status === "applied" || result.receipt?.status === "duplicate") ? result.receipt.canonicalReferences.find(ref=>ref.kind === "activity") : undefined;
                const id = target?.id ?? (reference ? String(reference.id) : null);
                if (!id) throw new Error("Saved activity needs canonical readback verification");
                const canonical = await apiFetch<FleetRun>(`/api/fleet/runs/${id}`);
                if (!canonical.ticketReference || !canonical.linkedTicketId || (target && canonical.version <= (body as FleetActionInput).expectedVersion)) throw new Error("Saved activity needs canonical readback verification");
                if (identityRef.current === requestIdentity) {setSelected(canonical.id);setRevision(n=>n+1);}
                return;
            }
            const saved = await apiFetch<FleetRun>(path, { method: "POST", body: JSON.stringify(body) });
            if (path === "/api/fleet/runs") {
                creationAccepted = true;
                if (!saved?.id) throw new Error("Created run remains unverified. Check the same operation.");
                const canonical = await apiFetch<FleetRun>(`/api/fleet/runs/${saved.id}`);
                const expected = (body as {billing:FleetBillingChoice}).billing;
                if (canonical.id !== saved.id || !canonical.linkedTicketId || !canonical.billing || canonical.billing.afeNumber !== expected.afeNumber || canonical.billing.workDate !== expected.workDate || (expected.mode === "existing_ticket" && canonical.linkedTicketId !== expected.ticketId) || !canonical.events.some(event => event.operationId === (body as {operationId:string}).operationId)) throw new Error("Created run billing remains unverified. Check the same operation.");
                if (identityRef.current === requestIdentity) setSelected(canonical.id);
            }
            if (identityRef.current !== requestIdentity)
                return;
            if (scope && /\/actions$/.test(path))
                await nativeFleetOffline.resolve(scope, (body as FleetActionInput).operationId, "accepted");
            setUnresolved(null);
            setRevision(n => n + 1);
        }
        catch (e) {
            if (identityRef.current !== requestIdentity)
                return;
            if (durableAttempt) {setError(e instanceof Error ? e.message : "Retained Fleet work needs verification"); await work.refresh(false); return;}
            const status = (e as {
                status?: number;
            }).status;
            if (status && status >= 400 && status < 500 && !creationAccepted) {
                if (scope && /\/actions$/.test(path))
                    await nativeFleetOffline.resolve(scope, (body as FleetActionInput).operationId, status === 401 || status === 403 ? "revoked" : "conflict", e instanceof Error ? e.message : "Fleet refused this offline action.");
                setUnresolved(null);
                setError(`${copy(describeFleetError(e))} ${copy("Refresh current permissions and run revision before preparing another action.")}`);
                setData(null);
                return;
            }
            const operationId = (body as {
                operationId: string;
            }).operationId;
            if (scope && /\/actions$/.test(path) && overview?.runs.some(run => run.id === path.split("/").at(-2) && run.driverUserId === scope.userId && !["dispatch", "reassign", "cancel", "review", "link_ticket"].includes((body as FleetActionInput).action))) {
                const input = body as FleetActionInput;
                try {
                    const original = overview?.runs.find(run => run.id === path.split("/").at(-2));
                    if (!original) throw new Error("Fleet assignment unavailable for offline capture.");
                    await nativeFleetOffline.enqueue(scope, { base: queued.find(item => item.runId === original.id)?.base ?? fleetQueueBase(original), runId: original.id, input, capturedAt: (input as FleetActionInput & {
                            capturedAt?: string;
                        }).capturedAt ?? new Date().toISOString(), state: "unsynced" });
                    await readQueue();
                }
                catch (queueError) {
                    setUnresolved({ path, body, operationId });
                    setError(fleetQueueErrorMessage(queueError));
                    return;
                }
            }
            if (!scope || !/\/actions$/.test(path) || !overview?.runs.some(run => run.id === path.split("/").at(-2) && run.driverUserId === scope.userId && !["dispatch", "reassign", "cancel", "review", "link_ticket"].includes((body as FleetActionInput).action))) setUnresolved({ path, body, operationId });
            setError(`${copy(describeFleetError(e))} ${copy("Outcome needs verification. Refresh the run before retrying operation")} ${operationId}.`);
            setData(null);
            setRevision(n => n + 1);
        }
        finally {
            if (identityRef.current === requestIdentity)
                setBusy(false);
        }
    }
    function action(target: FleetRun, name: FleetActionInput["action"], fields: Partial<FleetActionInput> = {}) {
        try {
            const body = fleetActionInput(target, name, Crypto.randomUUID(), name === "reassign" ? { driverUserId: driver ?? undefined, vehicleAssetId: vehicle || undefined, trailerAssetId: trailer, reason: reason || undefined } : fields);
            Object.assign(body, { capturedAt: new Date().toISOString(), source: "user_report" });
            if (target.ticketReference||target.localWork) {void write(`/api/fleet/runs/${target.id}/actions`, body);}
            else if (scope && (cachedAt || queued.some(item => item.runId === target.id))) {
                const original = overview?.runs.find(item => item.id === target.id);
                if (!original || original.driverUserId !== scope.userId) throw new Error("Only assigned driver facts can be stored offline.");
                const base = queued.find(item => item.runId === target.id)?.base ?? fleetQueueBase(original);
                const requestIdentity = identity;
                setBusy(true);
                void nativeFleetOffline.enqueue(scope, { base, runId: target.id, input: body, capturedAt: body.capturedAt!, state: "unsynced" }).then(readQueue).catch(e => { if (identityRef.current === requestIdentity) setError(fleetQueueErrorMessage(e)); }).finally(() => { if (identityRef.current === requestIdentity) setBusy(false); });
            } else void write(`/api/fleet/runs/${target.id}/actions`, body);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : "Action unavailable.");
        }
    }
    useEffect(()=>{if(work.session&&nativePlan&&billing)void work.session.prepareSelection(nativePlan.detail.detail.id,nativePlan.detail.detail.driverUserId,nativePlan.billingSiteId,billing.mode==="existing_ticket"?billing.ticketId:null).catch(()=>undefined);},[work.session,nativePlan,billing]);
    function createRun() {
        if (!billing) { setError(copy("Choose new ticket or an eligible open ticket, AFE and work date.")); return; }
        if(useSavedPlan){
            if(!nativePlan){setError(copy("Choose a saved Detail, billing site and complete physical route."));return;}
            try{const result=createFleetRunFromPlan({operationId:Crypto.randomUUID(),originStopId:Crypto.randomUUID(),fleetId,title,plan:nativePlan,billing});void write("/api/fleet/runs",result);}catch{setError(copy("Choose a saved Detail, billing site and complete physical route."));}
            return;
        }
        const result = CreateFleetRunSchema.safeParse({ operationId: Crypto.randomUUID(), fleetId, title, driverUserId: driver, vehicleAssetId: vehicle, trailerAssetId: trailer, billing,
            stops: stopSites.map((stop, sequence) => ({ id: Crypto.randomUUID(), ...stop, sequence })) });
        if (!result.success) {
            setError("Choose a fleet, driver, ready truck, title and ordered pickup/delivery stops.");
            return;
        }
        void write("/api/fleet/runs", result.data);
    }
    async function synchronize(item: FleetQueuedAction) {
        if (!scope)
            return;
        const requestIdentity = identity;
        setBusy(true);
        try {
            const assertAccount = () => { if (identityRef.current !== requestIdentity) throw new Error("Fleet account changed. Synchronization stopped."); };
            if (!Number.isInteger(scope.sessionVersion)) throw new Error("Fresh account verification is required before synchronization.");
            await replayFleetSequence(queued.filter(entry => entry.runId === item.runId), {
                scope,
                readRun: async id => { assertAccount(); const saved = await apiFetch<FleetRun>(`/api/fleet/runs/${id}`); assertAccount(); return saved; },
                submit: async (id, input) => { assertAccount(); const saved = await apiFetch<FleetRun>(`/api/fleet/runs/${id}/actions`, { method: "POST", body: JSON.stringify(input) }); assertAccount(); return saved; },
                resolve: async (id, state, message) => { assertAccount(); await nativeFleetOffline.resolve(scope, id, state, message); },
            });
            assertAccount();
            await readQueue();
            setUnresolved(null);
            setRevision(n => n + 1);
        }
        catch (e) {
            if (identityRef.current !== requestIdentity)
                return;
            const status = (e as {
                status?: number;
            }).status;
            if (status === 401 || status === 403 || status === 404) {
                await nativeFleetOffline.resolve(scope, item.input.operationId, "revoked", "Current account no longer has access to this run.");
                await readQueue();
            }
            await readQueue();
            setError(e instanceof Error ? e.message : "Queued action remains unsynced.");
        }
        finally {
            if (identityRef.current === requestIdentity)
                setBusy(false);
        }
    }
    async function loadMoreRuns() {
        if (!overview?.page?.nextCursor || cachedAt) return;
        const requestIdentity = identity; setBusy(true);
        try {
            const next = await apiFetch<FleetOverview>(`/api/fleet/overview?cursor=${encodeURIComponent(overview.page.nextCursor)}`);
            if (identityRef.current !== requestIdentity) return;
            setData(previous => previous?.identity === requestIdentity ? { ...previous, overview: { ...next, runs: [...new Map([...previous.overview.runs, ...next.runs].map(run => [run.id, run])).values()] } } : previous);
        } catch (e) { if (identityRef.current === requestIdentity) setError(describeFleetError(e)); }
        finally { if (identityRef.current === requestIdentity) setBusy(false); }
    }
    async function saveHome(defaultWorkspace: "standard" | "fleet_desk" | "fleet_my_day") {
        if (!overview?.preference || cachedAt)
            return;
        const requestIdentity = identity;
        setBusy(true);
        try {
            await apiFetch("/api/fleet/preferences", { method: "POST", body: JSON.stringify({ expectedVersion: overview.preference.version, defaultWorkspace, selectedFleetId: fleetFilter }) });
            if (identityRef.current === requestIdentity)
                setRevision(n => n + 1);
        }
        catch (e) {
            if (identityRef.current === requestIdentity) {
                setError(`${copy(describeFleetError(e))} ${copy("Refresh the saved preference before retrying.")}`);
                setData(null);
            }
        }
        finally {
            if (identityRef.current === requestIdentity)
                setBusy(false);
        }
    }
    // Resource libraries have their own scoped reads. The bounded dispatch
    // projection must not gate Inventory, locations or saved transport orders.
    const initialTitle = {
      desk: "Fleet Dispatch", "my-day": "My Fleet Day", log: "Fleet Log", map: "Fleet Map",
      inventory: "Inventory and Details", locations: "Origins and Destinations", orders: "Runs", compliance: "Compliance",
    }[initialMode];
    const page = (title: string, content: React.ReactNode, onBack?: () => void, beforeTitle?: React.ReactNode) => embedded
      ? <View style={{ gap: 16 }}>
          {onBack && <View style={{ gap: 10 }}>
            <TogglePillButton color="blue" onPress={onBack} accessibilityLabel={`${copy("Back to")} ${copy(initialTitle)}`}>{`${copy("Back to")} ${copy(initialTitle)}`}</TogglePillButton>
            <Text style={{ color: colors.text, fontSize: 19, fontWeight: "700" }}>{title}</Text>
          </View>}
          {beforeTitle}{content}
        </View>
      : <ScreenSafeArea><ScrollView testID="fleet-legacy-scroll" contentContainerStyle={{ padding: 16, paddingHorizontal: pageSideInset(16), gap: 16 }}><WorkHubPageTitle title={title} onBack={onBack} afterTitle={beforeTitle}/>{content}</ScrollView></ScreenSafeArea>;
    if(mode==="orders")return page(copy("Runs"), <FleetRunOrders key={identity} companyId={activeMembership?.orgId??user?.vendorId??0}/>, initialMode!=="orders"?()=>setMode(initialMode):undefined);
    if (mode === "locations") return page(copy("Origins and Destinations"), <FleetDestinationDirectory key={`locations:${identity}`}/>, initialMode !== "locations" ? () => setMode(initialMode) : undefined);
    if(mode==="compliance")return page(copy("Compliance"), <FleetComplianceRegister companyId={activeMembership?.orgId??user?.vendorId??undefined} key={`compliance:${identity}`}/>, initialMode!=="compliance"?()=>setMode(initialMode):undefined);
    if (mode === "inventory") return page(copy("Inventory and Details"),
      <FleetInventory key={`${identity}:${initialAssetId ?? ""}`} identity={identity} initialAssetId={initialAssetId} onSaved={() => setRevision(n => n + 1)} />
    , initialMode !== "inventory" ? () => setMode(initialMode) : undefined);
    return page(copy(mode === "setup" ? "Fleet access settings" : mode === "my-day" || (overview?.roles.includes("driver") && !overview.capabilities.canDispatch) ? "My Fleet Day" : mode === "log" ? "Fleet Log" : mode === "map" ? "Fleet Map" : "Fleet Dispatch"), <>
    {work.session && overview && (!driverView||!!work.status.pending||!!work.status.needsReconciliation||!!work.status.pendingEvidence||!!work.error||!!work.storageHealth&&work.storageHealth.state!=="ready") && <View accessibilityLabel="Retained Fleet work" style={{backgroundColor:colors.card,borderColor:colors.primary,borderWidth:2,borderRadius:12,padding:16,gap:10}}>
      {!driverView&&<Text style={textStyle}>{work.status.pending} {copy("pending sync")} · {work.status.needsReconciliation} {copy("needing office reconciliation")} · {work.status.pendingEvidence} {copy("pending evidence")}</Text>}
      <Text style={textStyle}>{copy(driverView?"Your work is saved on this phone. It will send when connected.":"Device saves remain pending until accepted by the server. Local references are not billing ticket numbers.")}</Text>
      {!!work.error && <Text accessibilityRole="alert" style={textStyle}>{driverView?copy("Some saved work needs attention. Open More for recovery."):work.error}</Text>}
      {!!work.storageHealth && work.storageHealth.state !== "ready" && <Text accessibilityRole="alert" style={textStyle}>{fleetStorageHealthMessage(work.storageHealth,i18n?.language)}</Text>}
      <TogglePillButton compactOnTablet disabled={busy} onPress={()=>void work.refresh()}>{copy("Verify and synchronize retained work")}</TogglePillButton>
      {!driverView&&<><FleetPriorWork key={`prior:${identity}`} session={work.session}/><FleetReconciliation key={`recovery:${identity}`} session={work.session} pendingCaseIds={work.commands.filter(command=>command.kind==="activity.reconcile").map(command=>command.payload.caseId)} onChanged={()=>{void work.refresh();setRevision(n=>n+1);}}/></>}
    </View>}
    {overview && <>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(driverView?[["My Run","my-day","truck"],["Map","map","map"]] as const:[
        [overview.capabilities.canDrive&&!overview.capabilities.canDispatch?"My Run":"Fleet Dispatch",overview.capabilities.canDrive&&!overview.capabilities.canDispatch?"my-day":"desk","truck"],
        ...(overview.capabilities.canDrive&&overview.capabilities.canDispatch?[["My Run","my-day","user"]]:[]),
        ["Inventory and Details","inventory","truck"], ["Origins and Destinations","locations","map-pin"], ...((overview.capabilities.canDispatch||overview.capabilities.canManageResources)?[["Runs","orders","repeat"],["Drivers","directory","users"]]:[]),["Reports","reports","bar-chart-2"],
        ["Map","map","map"],["Compliance","compliance","shield"]
      ] as const).map(([label,value,icon])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:mode===value}} onPress={()=>setMode(value as typeof mode)} style={{paddingHorizontal:16,paddingVertical:12,borderRadius:12,borderWidth:2,borderColor:colors.primary,backgroundColor:mode===value?colors.primary:colors.card,flexDirection:"row",gap:8,alignItems:"center"}}><Feather name={icon as any} size={18} color={mode===value?"#ffffff":colors.primary}/><Text style={{color:mode===value?"#ffffff":colors.foreground,fontWeight:"600"}}>{copy(label)}</Text></Pressable>)}</View>
      <Pressable accessibilityRole="button" accessibilityLabel={copy(driverView?"More":"Fleet settings")} onPress={()=>setSettingsOpen(!settingsOpen)} style={{padding:12}}>{driverView?<Text style={textStyle}>{copy("More")}</Text>:<Feather name="settings" size={23} color={colors.primary}/>}</Pressable>
    </View>
    {settingsOpen&&<View style={{gap:10,padding:16,backgroundColor:colors.card,borderColor:colors.primary,borderWidth:1,borderRadius:14}}>
      {driverView&&!!work.error&&<Text style={textStyle}>{work.error}</Text>}
      {driverView&&work.session&&<><FleetPriorWork key={`driver-prior:${identity}`} session={work.session}/><FleetReconciliation key={`driver-recovery:${identity}`} session={work.session} pendingCaseIds={work.commands.filter(command=>command.kind==="activity.reconcile").map(command=>command.payload.caseId)} onChanged={()=>{void work.refresh();setRevision(n=>n+1);}}/></>}
      {driverView&&([ ["Inventory and Details","inventory"],["Origins and Destinations","locations"],["Reports","reports"],["Compliance","compliance"] ] as const).map(([label,nextMode])=><TogglePillButton key={nextMode} onPress={()=>{setMode(nextMode);setSettingsOpen(false);}}>{copy(label)}</TogglePillButton>)}
      <Text style={[textStyle,{fontWeight:"700"}]}>{copy("Fleet settings")}</Text>
      {!cachedAt && (overview.capabilities.canDispatch || overview.capabilities.canSetup) && <FleetDestinationDirectory key={`directory:${identity}`} onChanged={()=>setRevision(n=>n+1)}/>}
      {overview.capabilities.canSetup&&<TogglePillButton compactOnTablet onPress={()=>{setMode("setup");setSettingsOpen(false);}}>{copy("Fleet access settings")}</TogglePillButton>}
      {(overview.capabilities.canMaintain||overview.capabilities.canReportDefect)&&<TogglePillButton compactOnTablet onPress={()=>{setMode("maintenance");setSettingsOpen(false);}}>{copy("Fleet maintenance")}</TogglePillButton>}
      {overview.preference&&!cachedAt&&<><TogglePillButton compactOnTablet disabled={busy} onPress={()=>void saveHome(overview.preference!.defaultWorkspace)}>{copy("Save this Fleet filter")}</TogglePillButton><TogglePillButton compactOnTablet disabled={busy} onPress={()=>void saveHome("standard")}>{copy("Use standard home")}</TogglePillButton></>}
    </View>}
    {overview.fleets.length>1&&<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><TogglePillButton compactOnTablet solid={!fleetFilter} onPress={()=>setFleetFilter(null)}>{copy("All resource pools")}</TogglePillButton>{overview.fleets.map(fleet=><TogglePillButton compactOnTablet key={fleet.id} solid={fleetFilter===fleet.id} onPress={()=>setFleetFilter(fleet.id)}>{fleet.name}</TogglePillButton>)}</View>}
    {overview.enabled&&!overview.fleets.length&&overview.capabilities.canSetup&&mode!=="setup"&&mode!=="map"&&mode!=="log"&&<View style={{backgroundColor:colors.card,borderColor:colors.primary,borderWidth:2,borderRadius:16,padding:20,gap:12}}><Feather name="truck" size={32} color={colors.primary}/><Text style={[textStyle,{fontSize:20,fontWeight:"700"}]}>{copy("Your Fleet workspace is ready")}</Text><Text style={textStyle}>{copy("Set up your vehicles and Fleet staff to begin.")}</Text><TogglePillButton compactOnTablet solid onPress={()=>setMode("setup")}>{copy("Set up Fleet")}</TogglePillButton></View>}
    {(overview.capabilities.canDispatch||work.session&&overview.capabilities.canDrive)&&(!driverView||settingsOpen)&&["desk","my-day"].includes(mode)&&overview.fleets.length>0&&<TogglePillButton compactOnTablet solid onPress={()=>setMode("dispatch")}>{copy("New run")}</TogglePillButton>}
    </>}
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{copy(error)}</Text>}
    {!current && !!error && <TogglePillButton compactOnTablet onPress={() => setMode("inventory")}>{copy("Inventory and Details")}</TogglePillButton>}
    {run?.recoveredWork&&<View style={{padding:12,borderWidth:2,borderColor:colors.primary,borderRadius:10,gap:8}}><Text style={textStyle}>{fleetPerformedRecoveryCopy(i18n.language).history}</Text><Text style={textStyle}>{run.recoveredWork.snapshot.detail.name} · v{run.recoveredWork.snapshot.detail.version}</Text></View>}
    {run?.localWork&&<Text style={textStyle}>{fleetWorkReferenceLabel(run.localWork.ticket,i18n.language)}</Text>}
    {(run?.ticketReference||run?.localWork) && proposed && <Text style={textStyle}>{copy("Device-only sequence — pending server acceptance. The map and run status show canonical records.")}</Text>}
    {cachedAt && <Text style={textStyle}>{copy("Offline assigned-work cache from ")}{cachedAt}{copy(". Permissions and readiness are unverified. Entries remain unsynced until the server accepts them; no location is collected.")}</Text>}
    {queued.length > 0 && <Text style={textStyle}>{copy("Queued entries")}: {queued.length}/{FLEET_OFFLINE_MAX_ACTIONS} · {copy("Device storage is bounded; longer reports may need synchronization before another capture.")}</Text>}
    {queued.map(item => <View key={item.input.operationId} style={{ gap: 8 }}><Text style={textStyle}>{copy(item.input.action === "submit_closeout" ? "Close Run" : item.input.action.replaceAll("_", " "))}{copy(": ")}{copy(item.state)}{copy(" \u00B7 captured ")}{item.capturedAt}{copy(" \u00B7 run ")}{item.runId}{copy(" \u00B7 ")}{item.message ? copy(item.message) : copy("Not accepted by the server")}</Text>{["commodity", "quantity", "unit", "manifestReference", "deliveryReference", "notes", "reason", "reading", "inspectionOutcome"].map(field => (item.input as Record<string, unknown>)[field] !== undefined && <Text key={field} style={textStyle}>{copy(field)}: {String((item.input as Record<string, unknown>)[field])}</Text>)}{item.input.inspectionResponses?.map(response=><Text key={response.id} style={textStyle}>{overview?.runs.find(run=>run.id===item.runId)?.operationalProfile?.inspectionItems.find(rule=>rule.id===response.id)?.label??response.id}: {copy(response.outcome)}{response.notes?` · ${response.notes}`:""}</Text>)}{Object.entries(item.input.manifestValues??{}).map(([id,value])=><Text key={id} style={textStyle}>{overview?.runs.find(run=>run.id===item.runId)?.operationalProfile?.manifestFields.find(rule=>rule.id===id)?.label??id}: {value}</Text>)}{item.state === "unsynced" ? <TogglePillButton disabled={busy || !!cachedAt} onPress={() => void synchronize(item)}>{copy("Verify and synchronize queued operation")}</TogglePillButton> : <TogglePillButton disabled={busy} onPress={() => { if (scope)
        void nativeFleetOffline.discardRefused(scope, item.input.operationId).then(readQueue).catch(e => setError(e instanceof Error ? e.message : "Could not discard local entry.")); }}>{copy("Discard refused local entry")}</TogglePillButton>}</View>)}
    {unresolved && <View style={{ gap: 8 }}><Text style={textStyle}>{copy("Unverified operation: ")}{unresolved.operationId}{copy(". No new action can be started until this outcome is resolved.")}</Text><TogglePillButton disabled={busy || !current} onPress={() => void write(unresolved.path, unresolved.body)}>{copy("Retry same operation after readback")}</TogglePillButton></View>}
    {!current && !error && <ActivityIndicator />}
    {overview && !overview.enabled && <Text style={textStyle}>{copy("Fleet is not enabled for your current company and grants.")}</Text>}
    {mode === "directory" && current && (overview?.capabilities.canDispatch || overview?.capabilities.canManageResources) && !cachedAt && <View style={{gap:14}}>
      <Text style={[textStyle,{fontSize:20,fontWeight:"700"}]}>{copy("Company driver pool")}</Text>
      <Text style={textStyle}>{copy("Assign a driver to a Detail, then dispatch that Detail to a Run—an Origin and Destination transport order. Drivers do not need a site assignment.")}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:12}}>{current.resources.equipment.filter(asset=>!fleetFilter||overview.fleets.find(fleet=>fleet.id===fleetFilter)?.equipmentAssetIds.includes(asset.id)).map(asset=><View key={asset.id} style={{backgroundColor:colors.card,borderColor:colors.primary,borderWidth:1,borderRadius:14,padding:16,gap:10,minWidth:220,flexGrow:1}}><Feather name="truck" size={28} color={colors.primary}/><Text style={[textStyle,{fontSize:18,fontWeight:"700"}]}>{asset.name}</Text><Text style={textStyle}>{copy(asset.category)} · {copy(asset.status)}</Text><Text style={{color:asset.dispatchable?colors.primary:colors.mutedForeground}}>{copy(asset.dispatchable?"Available for dispatch":"Not ready for dispatch")}</Text>{overview.capabilities.canMaintain&&<TogglePillButton compactOnTablet onPress={()=>setMode("maintenance")}>{copy("Maintenance")}</TogglePillButton>}</View>)}</View>
      {!current.resources.equipment.length&&<Text style={textStyle}>{copy("No equipment configured yet.")}</Text>}
      {current.resources.drivers.filter(driver=>!fleetFilter||driver.fleetIds.includes(fleetFilter)).map(driver=><View key={driver.userId} style={{backgroundColor:colors.card,borderRadius:14,padding:16,gap:8}}><Text style={[textStyle,{fontWeight:"700"}]}>{driver.name}</Text><FleetDriverAvailability driverUserId={driver.userId} actorUserId={user!.id} companyId={overview.companyId}/></View>)}
    </View>}
    {mode === "review" && <Text style={textStyle}>{copy("Loaded runs awaiting review. Open a run to inspect recorded references and use its permitted review action. Missing media is not physical proof.")}</Text>}
    {mode === "reports" && overview && !cachedAt && <FleetReports key={identity} overview={overview}/>}
    {mode === "maintenance" && overview && current && !cachedAt && user?.id && <FleetMaintenance key={identity} overview={overview} resources={current.resources} userId={user.id}/>}
    {mode === "setup" && overview?.capabilities.canSetup && <FleetSetup key={identity} onSaved={() => setRevision(n => n + 1)}/>}
    {current && overview?.enabled && <>
      {mode === "map" && <FleetMapOverview overview={overview} resources={current.resources} onOpen={item=>{setSelected(item.id);setMode("desk");if(width<768)router.push(`/fleet-run/${item.id}` as never);}}/>}
      {mode === "log" && <View style={{gap:12}}><Text style={[textStyle,{fontSize:20,fontWeight:"700"}]}>{copy("Runs across your locations")}</Text><TextInput accessibilityLabel={copy("Search Fleet Log")} placeholder={copy("Search driver, truck, run or location")} value={logSearch} onChangeText={setLogSearch} style={[fieldStyle,{borderWidth:2,borderColor:colors.primary}]}/>{visibleRuns.filter(item=>[item.title,item.labels?.driverName,item.labels?.vehicleName,...(item.labels?.sites.map(site=>site.name)??[])].join(" ").toLowerCase().includes(logSearch.toLowerCase())).map(item=><Pressable key={item.id} accessibilityRole="button" onPress={()=>{setSelected(item.id);setMode("desk");if(width<768)router.push(`/fleet-run/${item.id}` as never);}} style={{padding:16,gap:8,borderWidth:1,borderColor:colors.primary,borderRadius:14,backgroundColor:colors.card}}><Text style={[textStyle,{fontWeight:"700"}]}>{item.title}</Text><Text style={textStyle}>{item.labels?.driverName??copy("Assigned driver")} · {item.labels?.vehicleName??copy("Assigned vehicle")}</Text><Text style={textStyle}>{item.stops.map(stop=>stop.destination?.name??item.labels?.sites.find(site=>site.siteId===stop.siteId)?.name??copy("Site")+" "+stop.siteId).join(" → ")}</Text><Text style={{color:colors.primary}}>{copy(item.status.replaceAll("_"," "))}</Text></Pressable>)}{!visibleRuns.length&&<Text style={textStyle}>{copy("No runs yet")}</Text>}{overview.page?.nextCursor&&<TogglePillButton compactOnTablet disabled={busy||!!cachedAt} onPress={()=>void loadMoreRuns()}>{copy("Load more runs")}</TogglePillButton>}</View>}
      <View style={{flexDirection: width>=768&&run&&!initialRunId?"row":"column",gap:16,alignItems:"stretch"}}>
      {!initialRunId && !(overview.capabilities.canSetup && !overview.fleets.length) && (mode === "desk" || mode === "my-day" || mode === "review") && <>
      <FleetRunBoard compact={!!run} runs={visibleRuns} driverView={mode==="my-day"||!!overview.capabilities.canDrive&&!overview.capabilities.canDispatch} onOpen={item=>{setDetailsOpen(false);setSelected(item.id);if(width<768)router.push(`/fleet-run/${item.id}` as never);}} />
      {overview.page?.nextCursor&&<TogglePillButton compactOnTablet disabled={busy||!!cachedAt} onPress={()=>void loadMoreRuns()}>{copy("Load more runs")}</TogglePillButton>}
      </>}
      {run && (mode === "desk" || mode === "my-day" || mode === "review" || mode === "dispatch") && <View style={{ flex: 1, minWidth: 0, gap: 12, padding: 14, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.card, borderRadius: 12 }}>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><Text style={[textStyle,{fontSize:20,fontWeight:"700",flex:1}]}>{run.title}</Text>{!initialRunId&&<Pressable accessibilityRole="button" accessibilityLabel={copy("Close run details")} onPress={()=>setSelected(null)} style={{padding:10}}><Feather name="x" color={colors.primary} size={22}/></Pressable>}</View>
        {driverView&&formRun&&actionRun?<>
          <Text style={textStyle}>{run.labels?.vehicleName??copy("Assigned vehicle")}{run.labels?.trailerName?` · ${run.labels.trailerName}`:""}</Text>
          {run.stops.filter(stop=>stop.kind==="pickup"||stop.kind==="delivery").map(stop=><Text key={stop.id} style={textStyle}>{copy(stop.kind==="pickup"?"Origin":"Destination")}: {stop.destination?.name??run.labels?.sites.find(site=>site.siteId===stop.siteId)?.name??copy("Site")+` ${stop.siteId}`}</Text>)}
          {run.linkedTicketId&&<Text style={textStyle}>{copy("Ticket #")}{run.linkedTicketId}</Text>}
          {!!pendingRun.length&&<Text style={textStyle}>{copy("Saved on this phone; waiting to sync.")}</Text>}
          <FleetDriverRun run={formRun} pendingActions={driverPendingActions} disabled={busy||!!unresolved||!!previewError} onSubmit={(name,fields)=>action(actionRun,name,fields)} photo={run.driverUserId===user?.id&&["acknowledged","in_progress"].includes(actionRun.status)?work.session&&(run.ticketReference||run.localWork)?<FleetRetainedEvidence simple session={work.session} run={run} onChanged={()=>void work.refresh()}/>:<FleetEvidence simple run={run} account={verifiedAccount??undefined} disabled={busy||!!unresolved||pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>:undefined}/>
          <TogglePillButton compactOnTablet onPress={()=>setDetailsOpen(value=>!value)}>{copy(detailsOpen?"Hide run options":"More run options")}</TogglePillButton>
          {detailsOpen&&<View style={{gap:12}}>
            {actionRun.allowedActions.filter(name=>["pause","record_fuel","inspect","record_meter"].includes(name)&&name!==nextDriverRunAction(formRun,driverPendingActions)).map(name=><FleetRunAction key={`${run.id}:${actionRun.version}:${name}`} run={formRun} action={name} guided disabled={busy||!!unresolved||!!previewError} onSubmit={fields=>action(actionRun,name,fields)}/>)}
            {work.session&&(run.ticketReference||run.localWork)&&<FleetCommercialWork session={work.session} run={run} pending={!!work.status.pending} onChanged={()=>void work.refresh()}/>}
            <FleetReplacement workSession={work.session} run={run} canDispatch={false} equipment={[]} disabled={busy||!!cachedAt||!!unresolved||pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>
            <FleetCargo workSession={work.session} run={run} canDispatch={false} disabled={busy||!!cachedAt||!!unresolved||pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>
          </View>}
          {verifiedAccount&&!cachedAt&&<FleetPhoneLocation run={run} account={verifiedAccount} disabled={busy||!!unresolved||pendingRun.length>0}/>}
        </>:<>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{[
          ["Assigned",run.status!=="draft"], ["Inspection",run.inspections.length>0], ["Pickup",run.loads.length>0], ["Delivery",run.loads.some(load=>!!load.deliveryReference)], ["Close Run",["submitted_for_review","completed"].includes(run.status)]
        ].map(([label,complete])=><View key={String(label)} style={{paddingHorizontal:10,paddingVertical:8,borderRadius:10,borderColor:complete?colors.primary:colors.border,borderWidth:1,flexDirection:"row",gap:5}}><Feather name={complete?"check-circle":"circle"} size={15} color={complete?colors.primary:colors.mutedForeground}/><Text style={{color:complete?colors.foreground:colors.mutedForeground}}>{copy(String(label))}</Text></View>)}</View>
        {pendingRun.length > 0 && <Text style={textStyle}>{copy("Pending device sequence, not accepted by the server")}{copy(" · predicted revision ")}{proposed?.expectedVersion ?? "—"}{previewError ? ` · ${copy(previewError)}` : ""}</Text>}
        {actionRun?.allowedActions.map(name => name === "reassign" ? <TogglePillButton key={name} disabled={busy || !!unresolved || !!cachedAt || !driver || !vehicle || queued.some(item => item.runId === run.id)} onPress={() => action(run, name)}>{copy("Reassign using selected dispatch resources")}</TogglePillButton> : <FleetRunAction key={`${run.id}:${actionRun.version}:${name}`} run={formRun!} action={name} tickets={current.resources.tickets?.filter(ticket => run.siteIds.includes(ticket.siteId))} disabled={busy || !!unresolved || !!previewError} onSubmit={fields => action(actionRun, name, fields)}/>)}
        <TogglePillButton compactOnTablet onPress={()=>setDetailsOpen(!detailsOpen)}>{copy(detailsOpen?"Hide run details":"Details & evidence")}</TogglePillButton>
        {detailsOpen&&<View style={{gap:12}}>
        {!cachedAt && user && (run.driverUserId === user.id || overview.capabilities.canDispatch) && <FleetDriverAvailability key={`${identity}:${run.id}:availability`} driverUserId={run.driverUserId} actorUserId={user.id} companyId={overview.companyId} runId={run.id}/>}
        <FleetDraftEditor workSession={work.session} key={`${identity}:${run.id}`} run={run} fleet={overview.fleets.find(fleet=>fleet.id===run.fleetId)} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length>0} onSaved={()=>setRevision(n=>n+1)}/>
        {run.schedule && <Text style={textStyle}>{copy("Planned schedule")}: {run.schedule.plannedStartAt} → {run.schedule.plannedEndAt} · {run.schedule.timezone} · {copy("Informational hours")}</Text>}
        {run.operationalProfile && <Text style={textStyle}>{copy("Saved operational profile")}: {run.operationalProfile.name}</Text>}
        <Text style={textStyle}>{fleetRunLabel(run, copy)}{copy(" \u00B7 revision ")}{run.version}</Text>
        {run.status === "acknowledged" && <Text style={textStyle}>{copy("Before starting, record the initial odometer and inspection report for this assigned equipment. A reported defect blocks starting.")}</Text>}
        {run.status === "in_progress" && <Text style={textStyle}>{copy("Closeout requires the required stops, delivery references and ending odometer. Fleet completion does not approve a ticket or payment.")}</Text>}
        <Text style={textStyle}>{copy("Driver ")}{run.labels?.driverName ?? run.driverUserId}{copy(" \u00B7 truck ")}{run.labels?.vehicleName ?? run.vehicleAssetId}{copy(" \u00B7 trailer ")}{run.labels?.trailerName ?? run.trailerAssetId ?? copy("none")}</Text>
        {run.stops.map(stop => <Text key={stop.id} style={textStyle}>{stop.sequence + 1}{copy(". ")}{copy(stop.kind)}{copy(" \u00B7 ")}{stop.destination?.name ?? run.labels?.sites.find(site => site.siteId === stop.siteId)?.name ?? `site ${stop.siteId}`}</Text>)}
        {run.inspections.map((inspection, index) => <Text key={index} style={textStyle}>{copy("Inspection report: ")}{copy(inspection.outcome)}{copy(" \u00B7 ")}{inspection.notes}{copy(" \u00B7 ")}{inspection.recordedAt}{copy(" \u00B7 source ")}{copy(inspection.source)}</Text>)}
        {run.loads.map(load => <Text key={load.id} style={textStyle}>{load.commodity}{copy(": ")}{load.quantity} {load.unit}{copy(" \u00B7 manifest ")}{load.manifestReference}{copy(" \u00B7 delivery ")}{load.deliveryReference ?? copy("not recorded")}{copy(" \u00B7 source ")}{copy(load.source)}</Text>)}
        {run.records.map(record => <Text key={record.id} style={textStyle}>{copy(record.kind)}{copy(": ")}{record.quantity ?? record.reading} {record.unit}{copy(" \u00B7 ")}{record.notes}{copy(" \u00B7 source ")}{copy(record.source)}{copy(" \u00B7 captured ")}{record.capturedAt ?? copy("not separately supplied")}{copy(" \u00B7 accepted ")}{record.recordedAt}</Text>)}
        {run.events.map(event => <Text key={event.id} style={textStyle}>{event.type}{copy(" \u00B7 captured ")}{event.capturedAt ?? copy("not separately supplied")}{copy(" \u00B7 accepted ")}{event.recordedAt}</Text>)}
        {run.driverUserId === user?.id && overview.capabilities.canDrive && verifiedAccount && !cachedAt && <FleetPhoneLocation key={`${identity}:${run.id}:${run.vehicleAssetId}:${run.trailerAssetId}`} run={run} account={verifiedAccount} disabled={busy || !!unresolved || pendingRun.length > 0}/>}
        {run.driverUserId === user?.id && overview.capabilities.canDrive && verifiedAccount && !cachedAt && <FleetLiveActivity key={`live:${identity}:${run.id}`} runId={run.id} active={run.status === "in_progress" && run.phase !== "paused"} disabled={busy || !!unresolved || pendingRun.length > 0} />}
        <FleetReplacement workSession={work.session} key={`${identity}:${run.id}`} run={run} canDispatch={overview.capabilities.canDispatch} equipment={current.resources.equipment.filter(asset=>overview.fleets.find(f=>f.id===run.fleetId)?.equipmentAssetIds.includes(asset.id))} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>
        <FleetCargo workSession={work.session} key={`${identity}:${run.id}`} run={run} canDispatch={overview.capabilities.canDispatch} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>
        <DriverDayHistory workerUserId={run.driverUserId} canAdjust={overview.capabilities.canDispatch}/>
        <FleetMonitoring key={`monitoring:${identity}:${run.id}`} run={run} userId={user?.id??0} canDispatch={overview.capabilities.canDispatch} session={work.session}/>
        <FleetReviewPacket key={`${identity}:${run.id}`} run={run} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length>0}/>
        {work.session&&(run.ticketReference||run.localWork)&&<FleetCommercialWork key={`commercial:${identity}:${run.id}`} session={work.session} run={run} pending={work.commands.some(command=>("activity" in command.payload&&command.payload.activity.id===run.id)||(command.kind==="ticket.finalize"&&command.payload.ticket.id===run.linkedTicketId))} onChanged={()=>{void work.refresh();setRevision(n=>n+1);}}/>}
        {work.session&&(run.ticketReference||run.localWork)?<FleetRetainedEvidence session={work.session} run={run} onChanged={()=>void work.refresh()}/>:<FleetEvidence key={`${identity}:${run.id}`} run={run} account={overview.capabilities.canDrive ? verifiedAccount ?? undefined : undefined} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length>0} onChanged={()=>setRevision(n=>n+1)}/>}
        <FleetEta key={`${identity}:${run.id}:${run.version}`} runId={run.id} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length > 0}/>
        <FleetGate key={`${identity}:${run.id}:${run.version}`} run={run} disabled={busy || !!cachedAt || !!unresolved || pendingRun.length > 0} onChanged={() => setRevision(n => n + 1)}/>
        {run.linkedTicketId && <Text style={textStyle}>{copy("Open the linked ticket for its authorized camera attachments and consented ticket location workflow. These remain ticket records; opening the screen does not save Fleet proof or start Fleet tracking.")}</Text>}
        {run.billing && <Text style={textStyle}>{copy("Ticket #")}{run.linkedTicketId} · {copy("AFE")}: {run.billing.afeNumber} · {copy("Work date")}: {run.billing.workDate}</Text>}
        {run.linkedTicketId && !run.ticketReference&&!run.localWork && (overview.capabilities.canManage || overview.capabilities.canSetup) && !cachedAt && <FleetTicketFinalization key={`finalize:${identity}:${run.linkedTicketId}:${run.version}`} ticketId={run.linkedTicketId} onChanged={()=>setRevision(n=>n+1)}/>}
        {run.linkedTicketId && <TogglePillButton onPress={() => router.push(`/ticket/${run.linkedTicketId}` as never)}>{copy("Open linked ticket")}</TogglePillButton>}
        {run.commercial && (run.commercial.rateCents !== undefined || overview.capabilities.canSetup) && !cachedAt && <FleetTicketPlan key={`plan:${identity}:${run.commercial.ticketId}`} ticketId={run.commercial.ticketId} onChanged={()=>setRevision(n=>n+1)}/>}
        <TextInput accessibilityLabel={copy("Fleet action reason")} placeholder={copy("Reason")} value={reason} onChangeText={setReason} style={fieldStyle}/>
        {run.allowedActions.includes("reassign") && <TogglePillButton onPress={() => { setMode("dispatch"); setFleetId(run.fleetId); setDriver(null); setVehicle(""); setTrailer(null); }}>{copy("Choose reassignment resources")}</TogglePillButton>}


        </View>}
        </>}
      </View>}
      </View>
      {(overview.capabilities.canDispatch||work.session&&overview.capabilities.canDrive) && mode === "dispatch" && <View style={{ gap: 12 }}>
        <Text style={[textStyle, { fontWeight: "700" }]}>{copy("Dispatch resources / new run")}</Text>
        <TextInput editable={!busy && !unresolved} accessibilityLabel={copy("Fleet run title")} placeholder={copy("Run title")} value={title} onChangeText={setTitle} style={fieldStyle}/>
        {overview.fleets.map(f => <TogglePillButton disabled={busy || !!unresolved} key={f.id} solid={fleetId === f.id} onPress={() => { setFleetId(f.id); setStopSites([]); setBilling(null); setDriver(null); setVehicle(""); setTrailer(null);setNativePlan(null); }}>{f.name}</TogglePillButton>)}
        <TogglePillButton disabled={busy||!!unresolved||!fleetId||!!work.session} onPress={()=>{setUseSavedPlan(value=>!value);setNativePlan(null);setBilling(null);}}>{copy(useSavedPlan?"Use individual resources and site stops":"Use saved Detail and physical route")}</TogglePillButton>
        {useSavedPlan&&fleet?<FleetRunPlanComposer workSession={work.session} key={`plan:${identity}:${fleetId}`} groupId={fleetId} companyId={overview.companyId} siteIds={fleet.siteIds} disabled={busy||!!unresolved||!!cachedAt&&!work.session} onChange={setNativePlan}/>:<View style={{gap:12}}>
        {current.resources.drivers.filter(d => d.fleetIds.includes(fleetId)).map(d => <TogglePillButton disabled={busy || !!unresolved} key={d.userId} solid={driver === d.userId} onPress={() => setDriver(d.userId)}>{d.name}</TogglePillButton>)}
        {current.resources.equipment.filter(e => e.dispatchable && fleet?.equipmentAssetIds.includes(e.id)).map(e => <View key={e.id} style={{ gap: 8 }}><Text style={textStyle}>{e.name}{copy(" \u00B7 ")}{copy(e.category)}{copy(" \u00B7 ")}{copy(e.status)}</Text>{["vehicle", "truck"].includes(e.category) && <TogglePillButton disabled={busy || !!unresolved} solid={vehicle === e.id} onPress={() => setVehicle(e.id)}>{copy("Use as truck")}</TogglePillButton>}{e.category === "trailer" && <TogglePillButton disabled={busy || !!unresolved} solid={trailer === e.id} onPress={() => setTrailer(e.id)}>{copy("Use as trailer")}</TogglePillButton>}</View>)}
        <TogglePillButton disabled={busy || !!unresolved} onPress={() => setTrailer(null)}>{copy("No trailer")}</TogglePillButton>
        <Text style={textStyle}>{copy("Ordered stops: ")}{stopSites.map(stop => `${copy(stop.kind)} site ${stop.siteId}`).join(" → ") || "Choose pickup then delivery"}</Text>
        {(["pickup", "delivery", "return"] as const).map(kind => <TogglePillButton disabled={busy || !!unresolved} key={kind} solid={stopKind === kind} onPress={() => setStopKind(kind)}>{`${copy(kind)}${copy(" stop")}`}</TogglePillButton>)}
        {fleet?.siteIds.map(siteId => <TogglePillButton disabled={busy || !!unresolved} key={siteId} onPress={() => setStopSites(s => [...s, { siteId, kind: stopKind }])}>{`${copy("Add site ")}${siteId}`}</TogglePillButton>)}
        <TogglePillButton disabled={busy || !!unresolved} onPress={() => setStopSites([])}>{copy("Clear stops")}</TogglePillButton>
        </View>}
        <FleetRunBilling workSession={work.session} key={`billing:${identity}:${fleetId}:${useSavedPlan}`} siteId={useSavedPlan?nativePlan?.billingSiteId:stopSites[0]?.siteId} fleetId={fleetId || undefined} onChange={setBilling} disabled={busy || !!unresolved}/>
        <TogglePillButton disabled={busy || !!unresolved || !!cachedAt} onPress={createRun}>{copy("Create draft run")}</TogglePillButton>
      </View>}
    </>}
  </>, mode !== initialMode ? () => { setMode(initialMode); setSettingsOpen(false); } : undefined, !initialRunId && ["desk", "my-day"].includes(initialMode) && ["desk", "my-day"].includes(mode) ? <WorkdayControls /> : undefined);
}
