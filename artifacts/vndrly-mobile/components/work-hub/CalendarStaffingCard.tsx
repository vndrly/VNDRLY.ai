import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { View } from "react-native";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileOwner } from "@/lib/work-hub-mobile";
import CalendarStaffingAssignments, { type StaffingProof } from "./CalendarStaffingAssignments";
import CalendarStaffingPlan from "./CalendarStaffingPlan";
import { StaffingNote, StaffingPanel, StaffingSelect } from "./CalendarStaffingControls";
import { WorkspacePanel } from "./WorkspacePanel";

type Site = { id: number; name: string };
type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
type Context = { gateOnly: boolean; siteId?: string; shiftId?: string; day?: string; employee?: string };
type Mode = "define" | "assign";
const companyOptions = (type: Owner["type"], companies: Site[]) => companies.map(company => ({
  value: `${type}:${company.id}`, label: `${type === "partner" ? "Partner" : "Vendor"} · ${company.name}`,
}));

export default function CalendarStaffingCard({ width, context, onHeight }: {
  width: number; context: Context; onHeight: (height: number) => void;
}) {
  const { user, activeMembershipId } = useAuth();
  const scope = captureAuthScope();
  const [mode, setMode] = useState<Mode>(context.gateOnly ? "assign" : "define");
  const [company, selectCompany] = useState("");
  const account = JSON.stringify([user?.id, activeMembershipId, user?.role, user?.vendorId, user?.partnerId]);
  const owner = mobileOwner(user);
  const chooseCompany = !owner && user?.role === "admin";
  const companies = useQuery({
    queryKey: ["calendar-staffing-companies", account], enabled: chooseCompany, retry: false,
    queryFn: async ({ signal }) => {
      const [partners, vendors] = await Promise.allSettled([
        apiFetch<Site[]>("/api/partners", { signal }, scope), apiFetch<Site[]>("/api/vendors", { signal }, scope),
      ]);
      if (partners.status === "rejected" && vendors.status === "rejected") throw partners.reason;
      return [
        ...companyOptions("partner", partners.status === "fulfilled" ? partners.value : []),
        ...companyOptions("vendor", vendors.status === "fulfilled" ? vendors.value : []),
      ];
    },
  });
  const [companyType, companyId] = company.split(":");
  const selectedOwner = owner ?? (companies.data?.some(option => option.value === company)
    ? { type: companyType as Owner["type"], id: Number(companyId) } : undefined);
  const activeMode = context.gateOnly ? "assign" : mode;
  const wide = width > 700;
  return <View testID="native-calendar-staffing" style={{ width }} onLayout={event => onHeight(Math.ceil(event.nativeEvent.layout.height))}>
    <WorkspacePanel title="Administrative functions" subtitle="Weekly site staffing" icon="sliders" gateDashboardHeading collapsible={false}>
      <View style={{ gap: 16, paddingBottom: 16 }}>
        <View style={wide ? { alignSelf: "flex-end", minWidth: 240 } : undefined}>
          <StaffingSelect label="Administrative function" value={activeMode}
            options={[...(!context.gateOnly ? [{ value: "define", label: "Set/Edit a recurring shift" }] : []),
              { value: "assign", label: "Assign a recurring shift" }]} onChange={value => setMode(value === "define" ? "define" : "assign")} />
        </View>
        {chooseCompany && <StaffingPanel title="Company" icon="briefcase">
          <StaffingSelect label="Company" value={company} options={[{ value: "", label: "Select a company" }, ...(companies.data ?? [])]} onChange={selectCompany} />
          {companies.isError && <StaffingNote error>Companies could not load.</StaffingNote>}
        </StaffingPanel>}
        {selectedOwner ? <SiteStaffing key={`${selectedOwner.type}:${selectedOwner.id}`} owner={selectedOwner} account={account}
          context={context} mode={activeMode} wide={wide} />
          : !chooseCompany && <StaffingNote>Select a company workspace to manage its site shifts.</StaffingNote>}
      </View>
    </WorkspacePanel>
  </View>;
}

function SiteStaffing({ owner, account, context, mode, wide }: {
  owner: Owner; account: string; context: Context; mode: Mode; wide: boolean;
}) {
  const { primary } = useColors();
  const { user, activeMembershipId } = useAuth();
  const scope = captureAuthScope();
  const cache = useQueryClient();
  const [selection, setSelection] = useState<string>();
  const gateOnly = context.gateOnly && mobileOwner(user)?.id === owner.id;
  const query = useQuery({
    queryKey: ["calendar-staffing-sites", account, owner.type, owner.id, gateOnly],
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const response = await apiFetch<{ sites: Site[] }>(`/api/work-hub/site-shift-plans?type=${owner.type}&id=${owner.id}${gateOnly ? "&gateOnly=true" : ""}`, { signal }, scope);
        return response.sites;
      } catch (error) {
        if ((error as { status?: number }).status !== 404 || owner.type !== "vendor" || user?.vendorId !== owner.id) throw error;
        return (await apiFetch<{ sites: Site[] }>("/api/gate-change-over/station-management/sites", { signal }, scope)).sites;
      }
    },
  });
  const sites = query.data ?? [];
  const chosen = selection ?? context.siteId;
  const siteId = sites.find(site => String(site.id) === chosen)?.id;
  const onSaved = (proof?: StaffingProof) => {
    for (const key of ["native-calendar-coverage", "calendar-staffing-schedule", "work-hub"]) {
      void cache.invalidateQueries({ queryKey: [key] });
    }
    if (proof && user?.vendorId && activeMembershipId) {
      void apiFetch("/api/workflow-helpers/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-VNDRLY-Actor-User": String(user.id),
          "X-VNDRLY-Vendor": String(user.vendorId), "X-VNDRLY-Membership": String(activeMembershipId) },
        body: JSON.stringify({ workflowKey: "gate-shift-scheduling", mode: "independent",
          recordType: "gate-scheduled-shift", recordId: proof.shiftId, siteId: proof.siteId }),
      }, scope).then(() => cache.invalidateQueries({ queryKey: ["account-next-steps"] }), () => undefined);
    }
  };
  const sitePanel = <StaffingPanel title="Site" icon="map-pin" grow={wide}>
    <StaffingSelect label="Site location" value={siteId ? String(siteId) : ""}
      options={[{ value: "", label: "Select a site" }, ...sites.map(site => ({ value: String(site.id), label: site.name }))]} onChange={setSelection} />
    {query.isError && <StaffingNote error>{sites.length ? "Sites could not refresh. Showing the last loaded list." : "Sites could not load."}</StaffingNote>}
    {query.isError && <ProfileMiniCardButton borderColor={primary} onPress={() => void query.refetch()}>Retry</ProfileMiniCardButton>}
    {query.isSuccess && !sites.length && <StaffingNote>No sites are currently available for this company.</StaffingNote>}
    <StaffingNote>Times use the site’s local clock. Selected days are the days each shift starts. An end time earlier than the start ends the following day.</StaffingNote>
  </StaffingPanel>;
  if (siteId && mode === "define") return <CalendarStaffingPlan key={siteId} owner={owner} siteId={siteId}
    account={account} wide={wide} sitePanel={sitePanel} onSaved={onSaved} />;
  if (siteId) return <CalendarStaffingAssignments key={siteId} owner={owner} siteId={siteId} account={account} wide={wide}
    day={context.day} worker={context.employee} shiftId={context.shiftId} sitePanel={sitePanel} onSaved={onSaved} />;
  return <View style={{ flexDirection: wide ? "row" : "column", gap: 16 }}>
    {sitePanel}
    <StaffingPanel title="Coverage & shifts" icon="clock" grow={wide}>
      <StaffingNote>Choose a site to {mode === "define" ? "define or edit its weekly staffing" : "assign its recurring shifts"}.</StaffingNote>
    </StaffingPanel>
  </View>;
}
