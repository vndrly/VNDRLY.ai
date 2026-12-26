import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell, ClipboardList, Copy, Maximize2, Minimize2, Plus, RefreshCw, Search, ShieldCheck, Wrench } from "lucide-react";
import { FIELD_WORK_QUEUES, filterFieldWork, type FieldWorkQueue, type FieldWorkTicket } from "@workspace/ticket-status-meta";
import { useCachedJson } from "@/hooks/use-cached-json";
import { useAuth } from "@/hooks/use-auth";
import TicketStatusBadge from "@/components/ticket-status-badge";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { TicketMiniCardButton } from "@/components/ticket-mini-card-button";
import AskVStatusIndicator from "@/components/askv-status-indicator";
import { useNextSteps } from "@/components/next-steps";
import { GateDropdown } from "@/components/gate-dropdown";
import { useNotificationsModal } from "@/components/notifications-modal-context";
import { isForemanPersona, PortalBaseProvider } from "@/lib/portal-base";
import "./field-workspace.css";

import TicketDetail from "./ticket-detail";
import FieldNewTicket from "./field-new-ticket";
import FieldCompliance from "./field-compliance";
import FieldSchedule from "./field-schedule";
import CrewMap from "./foreman-crew-map";
import SafetyInbox from "./safety-inbox";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Panel = "jobs" | "new" | "job" | "qualifications" | "schedule" | "crew" | "safety";

export default function FieldHome({ foremanView = false }: { foremanView?: boolean } = {}) {
  const {user}=useAuth();
  return <FieldWorkspace foremanView={foremanView} key={JSON.stringify([user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId])}/>;
}
function FieldWorkspace({ foremanView }: { foremanView: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [panel, setPanel] = useState<Panel>("jobs");
  const [selectedQueue, setQueue] = useState<FieldWorkQueue | null>(null);
  const [search, setSearch] = useState("");
  const [ticketId, setTicketId] = useState<number>();
  const [fullscreen, setFullscreen] = useState(false);
  const [newOpened, setNewOpened] = useState(false);
  const [qualificationsOpened, setQualificationsOpened] = useState(false);
  const [visited,setVisited]=useState(()=>new Set<Panel>(["jobs"]));
  const [companyWide,setCompanyWide]=useState(false);
  const foreman=isForemanPersona(user) || (!user && foremanView);
  const notifications=useNotificationsModal();
  const query = useCachedJson<FieldWorkTicket[]>(`${BASE}/api/field/open-tickets${foreman && companyWide ? "?vendorWide=1" : ""}`, Boolean(user));
  const tickets = user ? query.data ?? [] : [];
  const queue = selectedQueue ?? FIELD_WORK_QUEUES.find(key => filterFieldWork(tickets,key).length > 0) ?? "working";
  const rows = filterFieldWork(tickets, queue, search);
  const title = panel === "new" ? t("fieldWorkspace.newJob") : panel === "job" ? t("fieldWorkspace.job", {id:ticketId})
    : panel === "qualifications" ? t("fieldWorkspace.qualifications") : panel==="schedule" ? t("mySchedule.title") : panel==="crew" ? t("fieldWorkspace.crew") : panel==="safety" ? t("foremanHome.safetyReports") : t("fieldWorkspace.title");
  useEffect(() => {
    if (!fullscreen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setFullscreen(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [fullscreen]);
  const openJob = (id: number) => { setTicketId(id); setPanel("job"); };
  const canCreate = !user || user.role === "field_employee";
  const registerHelp = useNextSteps()?.registerPageHelp;
  useEffect(() => {
    if (!registerHelp) return;
    return registerHelp("field-workspace", [
      ...FIELD_WORK_QUEUES.map(key => ({id:`field-${key}`,title:t(`fieldWorkspace.${key}`),start:()=>{setQueue(key);setPanel("jobs");}})),
      ...(canCreate ? [{id:"field-create",title:t("fieldWorkspace.newJob"),start:()=>{setNewOpened(true);setPanel("new");}},
        {id:"field-qualifications",title:t("fieldWorkspace.qualifications"),start:()=>{setQualificationsOpened(true);setPanel("qualifications");}}] : []),
    ]);
  },[registerHelp,canCreate,t]);
  return <section className="field-workspace" data-fullscreen={fullscreen} data-testid="field-home" inert={!user} aria-label={t("fieldWorkspace.title")}>
    <header className="field-workspace-heading">
      <SiteComMiniButton icon={<Copy />} aria-label={t("fieldWorkspace.jobs")} onClick={() => setPanel("jobs")} />
      <h1><Wrench aria-hidden="true" />{title}</h1>
      <div className="field-workspace-view"><GateDropdown exactWidth aria-label={t("fieldWorkspace.views")} value={panel} onValueChange={value=>{
        const next=value as Panel;setVisited(prior=>new Set([...prior,next]));setPanel(next);
        if(next==="new")setNewOpened(true);if(next==="qualifications")setQualificationsOpened(true);
      }} options={[{value:"jobs",label:t("fieldWorkspace.jobs")},{value:"schedule",label:t("mySchedule.title")},
        ...(ticketId!=null?[{value:"job",label:t("fieldWorkspace.resume")}]:[]),
        ...(canCreate?[{value:"new",label:t("fieldWorkspace.newJob")},{value:"qualifications",label:t("fieldWorkspace.qualifications")}]:[]),
        ...(foreman?[{value:"crew",label:t("fieldWorkspace.crew")},{value:"safety",label:t("foremanHome.safetyReports")}]:[])]}/></div>
      <div className="field-workspace-controls">
        {ticketId != null && panel !== "job" && <TicketMiniCardButton onClick={() => setPanel("job")}>{t("fieldWorkspace.resume")}</TicketMiniCardButton>}
        {canCreate && <SiteComMiniButton icon={<Plus />} aria-label={t("fieldWorkspace.newJob")} onClick={() => {setNewOpened(true);setPanel("new");}} />}
        {canCreate && <SiteComMiniButton icon={<ShieldCheck />} aria-label={t("fieldWorkspace.qualifications")} onClick={() => {setQualificationsOpened(true);setPanel("qualifications");}} />}
        <SiteComMiniButton icon={<RefreshCw />} disabled={query.isFetching} aria-label={t("fieldWorkspace.refresh")} onClick={() => void query.refetch()} />
        {foreman && <SiteComMiniButton icon={<Bell/>} aria-label={t("foremanHome.alerts")} onClick={()=>notifications?.openNotifications()}/>}
        <SiteComMiniButton icon={fullscreen ? <Minimize2 /> : <Maximize2 />} aria-label={t(fullscreen ? "fieldWorkspace.exitFullscreen" : "fieldWorkspace.fullscreen")} aria-pressed={fullscreen} onClick={() => setFullscreen(value => !value)} />
        <div className="field-workspace-ptt"><AskVStatusIndicator scale={1.25}/></div>
      </div>
    </header>
    <div className="field-workspace-body" hidden={panel !== "jobs"}>
      {foreman && <TicketMiniCardButton aria-pressed={companyWide} onClick={()=>setCompanyWide(value=>!value)}>{t(companyWide?"fieldWorkspace.companyJobs":"fieldWorkspace.crewJobs")}</TicketMiniCardButton>}
      <div className="field-workspace-queues" role="group" aria-label={t("fieldWorkspace.queues")}>
        {FIELD_WORK_QUEUES.map(key => <TicketMiniCardButton key={key} aria-pressed={queue === key} onClick={() => setQueue(key)}>
          {t(`fieldWorkspace.${key}`)} <span>{filterFieldWork(tickets,key).length}</span>
        </TicketMiniCardButton>)}
      </div>
      <label className="field-workspace-search"><Search aria-hidden="true" /><input aria-label={t("fieldWorkspace.search")} placeholder={t("fieldWorkspace.search")} value={search} onChange={event => setSearch(event.target.value)} /></label>
      {query.isError && <p role="alert">{t("fieldWorkspace.loadError")} <TicketMiniCardButton onClick={() => void query.refetch()}>{t("fieldWorkspace.retry")}</TicketMiniCardButton></p>}
      {query.isError && !query.data ? null : query.isPending ? <p role="status">{t("fieldWorkspace.loading")}</p> : rows.length === 0 ? <p>{t("fieldWorkspace.empty")}</p> :
        <div className="field-workspace-job-list">{rows.map(ticket => <button type="button" key={ticket.id} className="field-workspace-job-row" onClick={() => openJob(ticket.id)}>
          <ClipboardList aria-hidden="true" />
          <span><strong>#{ticket.id} · {ticket.workTypeName || t("fieldWorkspace.serviceUnknown")}</strong><small>{[ticket.siteName,ticket.partnerName].filter(Boolean).join(" · ")}</small>
            <small>{[ticket.fieldEmployeeFirstName,ticket.fieldEmployeeLastName].filter(Boolean).join(" ")}</small></span>
          <TicketStatusBadge status={ticket.status} />
        </button>)}</div>}
    </div>
    <>
      {newOpened && <div className="field-workspace-body" hidden={panel !== "new"}><FieldNewTicket embedded onCreated={id => {setNewOpened(false);openJob(id);void query.refetch();}} /></div>}
      {ticketId != null && <div className="field-workspace-body" hidden={panel !== "job"}><TicketDetail key={ticketId} id={ticketId} embedded /></div>}
      {qualificationsOpened && <div className="field-workspace-body" hidden={panel !== "qualifications"}><FieldCompliance /></div>}
      {visited.has("schedule") && <div className="field-workspace-body" hidden={panel!=="schedule"}><PortalBaseProvider base={foreman?"/foreman":"/field"}><FieldSchedule/></PortalBaseProvider></div>}
      {visited.has("crew") && <div className="field-workspace-body" hidden={panel!=="crew"}><CrewMap/></div>}
      {visited.has("safety") && <div className="field-workspace-body" hidden={panel!=="safety"}><SafetyInbox/></div>}
    </>
  </section>;
}
