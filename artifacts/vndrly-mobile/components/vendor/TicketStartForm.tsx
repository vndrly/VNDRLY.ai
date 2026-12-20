import React,{useEffect,useMemo,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {openIosAdminRoute} from '@/lib/ios-admin-host';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {useListSiteLocations,useListWorkTypes,useListVendors,getListVendorsQueryKey,useGetSiteLocation,getGetSiteLocationQueryKey,useCreateTicket,getListTicketsQueryKey,getListSiteLocationsQueryKey,getListWorkTypesQueryKey,type Ticket} from '@workspace/api-client-react';
import {useServiceEmployees,useClearStaleFieldEmployeeSelection,credentialMatchText} from './TicketStartEmployees';
import {StartBox,StartText,Label,Switch,Select,SelectTrigger,SelectValue,SelectContent,SelectItem,Textarea,PngPillButton,useToast} from './TicketStartUI';
export function TicketStartForm({onCreated,onCancel,listParams={}}:{onCreated?:(tickets:Ticket[])=>void;onCancel?:()=>void;listParams?:Record<string,any>}) {
 const {user}=useAuth();const {t,i18n}=useTranslation();const {toast}=useToast();const queryClient=useQueryClient();const navigate=openIosAdminRoute;
 const isVendor=user?.role==='vendor'&&user.vendorId;const isPartner=user?.role==='partner'&&!!user.partnerId;
 const canStartTicket=Boolean(isVendor||isPartner);
 const [form,setForm]=useState<{siteLocationId:string;vendorId:string;workTypeIds:number[];fieldEmployeeId:string;description:string}>({siteLocationId:'',vendorId:'',workTypeIds:[],fieldEmployeeId:'',description:''});
 const [creatingBatch,setCreatingBatch]=useState(false),[addSiteUnavailableNotice,setAddSiteUnavailableNotice]=useState(false),[addWorkTypeUnavailableNotice,setAddWorkTypeUnavailableNotice]=useState(false);
  const { data: sites } = useListSiteLocations(isVendor ? { purpose: "ticket_creation" } : undefined);
  const { data: workTypes } = useListWorkTypes();
  // Keep assigned sites available for the first ticket regardless of distance.
  const allSitesForCreate = useMemo(() => {
    if (!sites) return [] as NonNullable<typeof sites>;
    return [...sites].sort((a, b) => a.name.localeCompare(b.name));
  }, [sites]);
  // Task #516: shared hook owns the "active vendor_people for the operator's
  // current vendor" rule and the companion stale-selection cleanup, so every
  // employee picker on this page (and any future picker hardened against the
  // Task #507 server tenancy guard) stays in sync without copy-pasting the
  // filter + effect each time.
  const createEmployees = useServiceEmployees(isVendor ? user!.vendorId! : Number(form.vendorId)||undefined,form.workTypeIds,Number(form.siteLocationId)||undefined);
  const serviceEmployees=createEmployees.data??[];
  const creatingGate=form.workTypeIds.length>0&&form.workTypeIds.every(id=>workTypes?.some(w=>w.id===id&&(['gatekeeping','site security'].includes(w.name.trim().toLowerCase())||['gate','gate operations','site security'].includes(w.category?.trim().toLowerCase()??''))));
  // Task #511: same defensive cleanup for the Create New Job dialog's
  // optional Field Employee picker — sourced from the same eligibleForemen
  // set, so a membership switch / deactivation / soft-delete must null out
  // a stale selection.
  useClearStaleFieldEmployeeSelection({
    selectedId: form.fieldEmployeeId,
    eligibleForemen:serviceEmployees,
    fieldEmployees:createEmployees.data,
    onClear: () => setForm((prev) => ({ ...prev, fieldEmployeeId: "" })),
  });
  // Partners can only invite vendors they have a relationship with — the
  // server already scopes /vendors to that set when called by a partner
  // session, so a plain useListVendors() returns the right shortlist.
  const { data: partnerVendors } = useListVendors({
    query: { enabled: !!isPartner, queryKey: getListVendorsQueryKey() },
  });
  const selectedSiteIdNum = form.siteLocationId ? Number(form.siteLocationId) : 0;
  const { data: selectedSiteDetail } = useGetSiteLocation(selectedSiteIdNum, {
    query: {
      enabled: selectedSiteIdNum > 0,
      queryKey: getGetSiteLocationQueryKey(selectedSiteIdNum),
    },
  });
  // Vendors with at least one work-type assignment at the chosen site —
  // gives the partner a focused dropdown of "who can actually work here"
  // rather than the full relationships list.
  const siteScopedVendorIds = useMemo(() => {
    if (!isPartner || !selectedSiteDetail?.assignments) return new Set<number>();
    return new Set<number>(
      (selectedSiteDetail.assignments as any[]).map((a) => a.vendorId),
    );
  }, [isPartner, selectedSiteDetail]);
  const partnerVendorOptions = useMemo(() => {
    if (!isPartner || !partnerVendors) return [] as NonNullable<typeof partnerVendors>;
    return partnerVendors.filter((v: any) => siteScopedVendorIds.has(v.id) && form.workTypeIds.every(id=>selectedSiteDetail?.assignments?.some((a:any)=>a.vendorId===v.id&&a.workTypeId===id)));
  }, [isPartner, partnerVendors, siteScopedVendorIds,form.workTypeIds,selectedSiteDetail]);
  const siteScopedWorkTypes = useMemo(() => {
    if (!form.siteLocationId || !workTypes) return [] as typeof workTypes;
    if (!selectedSiteDetail?.assignments) return [];
    const filterVendorId = isVendor
      ? user!.vendorId
      : null;
    const allowed = new Set(
      (selectedSiteDetail.assignments as any[])
        .filter((a) => filterVendorId == null ? true : a.vendorId === filterVendorId)
        .map((a) => a.workTypeId),
    );
    return workTypes.filter((w) => allowed.has(w.id));
  }, [workTypes, selectedSiteDetail, form.siteLocationId, form.vendorId, isVendor, isPartner, user]);
  const createTicket = useCreateTicket();

  const handleAddTicket = async (e: {preventDefault:()=>void}) => {
    e.preventDefault();
    if (!isVendor && !isPartner) return;
    if (!form.siteLocationId || form.workTypeIds.length === 0) return;
    // Resolve who owns the work. Vendors are scoped to themselves; partners
    // pick a vendor from the dropdown. Bail early if a partner forgets to
    // pick — backend would 400 on missing vendorId.
    const targetVendorId = isVendor
      ? user!.vendorId!
      : form.vendorId
        ? Number(form.vendorId)
        : NaN;
    if (!Number.isFinite(targetVendorId)) return;
    setCreatingBatch(true);
    try {
      const results = await Promise.allSettled(
        form.workTypeIds.map((wtId) =>
          createTicket.mutateAsync({
            data: {
              siteLocationId: Number(form.siteLocationId),
              vendorId: targetVendorId,
              workTypeId: wtId,
              // Partners can't see other vendors' field employees, so we
              // always send null on partner intake — the vendor assigns a
              // crew on accept. Vendor intake honors the chosen employee.
              fieldEmployeeId: isVendor && form.fieldEmployeeId ? Number(form.fieldEmployeeId) : null,
              description: form.description || null,
              checkInLatitude: 0,
              checkInLongitude: 0,
            },
          }),
        ),
      );
      const created = results
        .filter((r): r is PromiseFulfilledResult<Ticket> => r.status === "fulfilled")
        .map((r) => r.value);
      const failed = results.length - created.length;
      queryClient.invalidateQueries({
        queryKey: getListTicketsQueryKey(Object.keys(listParams).length > 0 ? listParams : undefined),
      });
      if (created.length === 0) {
        // Task #574: every parallel POST in this batch shares the same
        // siteLocationId, so if the site was deleted between dialog open
        // and submit the server returns `site_not_found` for every one
        // of them. Detect that machine code on any rejected result and
        // run the same friendly recovery the phone-intake dialog uses
        // (Task #559) and the mobile new-ticket screen uses (Task #535):
        // re-fetch the site list, drop the now-invalid selection and
        // its dependents (vendor for partners, work types for everyone
        // — both are scoped to the chosen site), and render a banner
        // that explains why the picker reset. Refetch failure is
        // non-fatal — the cleared selection plus the banner still gives
        // the operator a recoverable path.
        const rejected = results.filter(
          (r): r is PromiseRejectedResult => r.status === "rejected",
        );
        const hasSiteNotFound = rejected.some((r) => {
          const data =
            r.reason && typeof r.reason === "object" && "data" in r.reason
              ? (r.reason as { data: unknown }).data
              : null;
          const code =
            data && typeof data === "object" && "error" in data
              ? (data as { error: unknown }).error
              : null;
          return code === "site_not_found";
        });
        if (hasSiteNotFound) {
          try {
            await queryClient.refetchQueries({
              queryKey: getListSiteLocationsQueryKey(),
            });
          } catch {
            // swallow — the banner + cleared selection alone is still a
            // recoverable path even if the refetch fails.
          }
          setForm((prev) => ({
            ...prev,
            siteLocationId: "",
            vendorId: "",
            workTypeIds: [],
          }));
          setAddSiteUnavailableNotice(true);
          return;
        }
        // Task #871: same shape as the site_not_found block above, but
        // for `work_type_not_allowed`. The site is still valid — only
        // the picked work type(s) are stale — so we re-fetch the
        // work-types list, clear just the invalid checkboxes, and leave
        // the site (and the partner-side vendor pick) intact so the
        // operator only has to re-tick a still-approved work type.
        // Refetch failure is non-fatal — the banner + cleared
        // checkboxes alone is still a recoverable path. Site_not_found
        // takes precedence above because clearing the site also voids
        // every dependent work-type pick.
        const hasWorkTypeNotAllowed = rejected.some((r) => {
          const data =
            r.reason && typeof r.reason === "object" && "data" in r.reason
              ? (r.reason as { data: unknown }).data
              : null;
          const code =
            data && typeof data === "object" && "error" in data
              ? (data as { error: unknown }).error
              : null;
          return code === "work_type_not_allowed";
        });
        if (hasWorkTypeNotAllowed) {
          try {
            await queryClient.refetchQueries({
              queryKey: getListWorkTypesQueryKey(),
            });
          } catch {
            // swallow — see comment above.
          }
          setForm((prev) => ({
            ...prev,
            workTypeIds: [],
          }));
          setAddWorkTypeUnavailableNotice(true);
          return;
        }
        toast({ title: t("tickets.createTrackingFailed", { defaultValue: "Failed to create tracking numbers" }), variant: "destructive" });
        return;
      }
      setAddSiteUnavailableNotice(false);
      setAddWorkTypeUnavailableNotice(false);
      onCreated?.(created);
      setForm({ siteLocationId: "", vendorId: "", workTypeIds: [], fieldEmployeeId: "", description: "" });
      if (created.length === 1 && failed === 0) {
        toast({ title: t("tickets.createdSingle", { defaultValue: "Tracking number created" }) });
        const t0 = created[0];
        if (t0) {
          navigate(`/tickets/${t0.id}`);
        }
      } else {
        const numbers = created
          .map((t0) => `#${String(t0.id).padStart(8, "0")}`)
          .join(", ");
        toast({
          title: failed > 0
            ? t("tickets.createdMultipleWithFailures", { count: created.length, failed, defaultValue: "{{count}} tracking numbers created ({{failed}} failed)" })
            : t("tickets.createdMultiple", { count: created.length, defaultValue: "{{count}} tracking numbers created" }),
          description: numbers,
        });
      }
    } finally {
      setCreatingBatch(false);
    }
  };

  return canStartTicket ? (
    <StartBox element="section" className="ticket-start-face" aria-label="Start new ticket">
      <StartBox element="form" onSubmit={handleAddTicket} className="space-y-4">
                        {addSiteUnavailableNotice && (
                          <StartBox element="div"
                            role="status"
                            data-testid="add-site-unavailable-banner"
                            className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                          >
                            {t("tickets.phoneIntakeSiteUnavailableRefreshed", {
                              defaultValue:
                                "That site is no longer available. We refreshed your list — please pick a different one.",
                            })}
                          </StartBox>
                        )}
                        {addWorkTypeUnavailableNotice && (
                          <StartBox element="div"
                            role="status"
                            data-testid="add-work-type-unavailable-banner"
                            className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                          >
                            {t("tickets.phoneIntakeWorkTypeUnavailableRefreshed", {
                              defaultValue:
                                "That work type is no longer approved for this site. We refreshed your list — please pick a different one.",
                            })}
                          </StartBox>
                        )}
                        <StartBox element="div">
                          <Label>{t("tickets.siteLocation", { defaultValue: "Site Location" })}</Label>
                          <Select value={form.siteLocationId} onValueChange={(v: string) => {
                            setForm((prev) => ({ ...prev, siteLocationId: v, vendorId: "", workTypeIds: [] }));
                            // Task #574: picking a site from the refreshed
                            // list means the operator has acted on the "site
                            // no longer available" banner — drop it so the
                            // dialog returns to a clean slate for resubmit.
                            if (addSiteUnavailableNotice) {
                              setAddSiteUnavailableNotice(false);
                            }
                            // Task #871: changing the site also voids any
                            // prior "work type no longer approved" banner —
                            // it was scoped to the previous site, and the
                            // dependent workTypeIds were just cleared above.
                            if (addWorkTypeUnavailableNotice) {
                              setAddWorkTypeUnavailableNotice(false);
                            }
                          }}>
                            <SelectTrigger data-testid="select-site"><SelectValue placeholder={t("tickets.selectSite", { defaultValue: "Select site" })} /></SelectTrigger>
                            <SelectContent>
                              {allSitesForCreate.map((s) => (
                                <SelectItem
                                  key={s.id}
                                  value={String(s.id)}
                                  data-testid={`site-option-${s.id}`}
                                >
                                  {s.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </StartBox>
                        {/* Partner-only vendor picker. We render once a site is
                            chosen so the dropdown is restricted to vendors who
                            already have a work-type assignment at that site —
                            keeps partners from inviting a vendor the site can't
                            actually receive yet. */}
                        <StartBox element="div">
                          <Label>{t("tickets.workTypes", { defaultValue: "Work Types" })}</Label>
                          <StartText element="p" className="text-xs text-muted-foreground mb-2">
                            {t("tickets.workTypesHint", { defaultValue: "Pick one or more — each gets its own tracking number." })}
                          </StartText>
                          <StartBox element="div" className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto rounded-md border p-3" data-testid="work-types-multi">
                            {!form.siteLocationId ? (
                              <StartText element="p" className="text-sm text-muted-foreground col-span-full">{t("tickets.pickSiteFirst", { defaultValue: "Pick a site first." })}</StartText>
                            ) : siteScopedWorkTypes && siteScopedWorkTypes.length > 0 ? (
                              siteScopedWorkTypes.map((w) => {
                                const checked = form.workTypeIds.includes(w.id);
                                return (
                                  <StartBox element="label" key={w.id} className="flex items-center gap-2 cursor-pointer text-sm" data-testid={`checkbox-work-type-${w.id}`}>
                                    <Switch
                                      aria-label={w.name}
                                      className="data-[state=checked]:bg-[var(--brand-primary)]"
                                      checked={checked}
                                      onCheckedChange={(v: boolean) => {
                                        setForm((prev) => ({
                                          ...prev,
                                          vendorId: "", fieldEmployeeId: "",
                                          workTypeIds: v
                                            ? [...prev.workTypeIds, w.id]
                                            : prev.workTypeIds.filter((x) => x !== w.id),
                                        }));
                                        // Task #871: ticking a work type
                                        // from the refreshed list means the
                                        // operator has acted on the "work
                                        // type no longer approved" banner —
                                        // drop it so the dialog returns to
                                        // a clean slate for resubmit.
                                        if (addWorkTypeUnavailableNotice) {
                                          setAddWorkTypeUnavailableNotice(false);
                                        }
                                      }}
                                    />
                                    <StartText element="span">{w.name}</StartText>
                                  </StartBox>
                                );
                              })
                            ) : (
                              <StartText element="p" className="text-sm text-muted-foreground col-span-full">{t("tickets.noWorkTypesApproved", { defaultValue: "No work types approved for this site." })}</StartText>
                            )}
                          </StartBox>
                          {form.workTypeIds.length > 0 && (
                            <StartText element="p" className="text-xs text-muted-foreground mt-1">{t("tickets.selectedCount", { count: form.workTypeIds.length, defaultValue: "{{count}} selected" })}</StartText>
                          )}
                        </StartBox>
                        {isPartner && (
                          <StartBox element="div">
                            <Label>{t("tickets.vendor", { defaultValue: "Vendor" })}</Label>
                            <Select
                              value={form.vendorId}
                              onValueChange={(v: string) => {
                                setForm((prev) => ({ ...prev, vendorId: v, fieldEmployeeId: "" }));
                                // Task #871: changing the vendor reshapes
                                // the work-type list (siteScopedWorkTypes is
                                // filtered by vendor for partners), so a
                                // prior "work type no longer approved"
                                // banner is no longer relevant.
                                if (addWorkTypeUnavailableNotice) {
                                  setAddWorkTypeUnavailableNotice(false);
                                }
                              }}
                              disabled={!form.siteLocationId || !form.workTypeIds.length}
                            >
                              <SelectTrigger data-testid="select-vendor">
                                <SelectValue placeholder={!form.siteLocationId
                                  ? t("tickets.pickSiteFirst", { defaultValue: "Pick a site first." })
                                  : t("tickets.selectVendor", { defaultValue: "Select vendor" })} />
                              </SelectTrigger>
                              <SelectContent>
                                {partnerVendorOptions.length > 0 ? (
                                  partnerVendorOptions.map((v: any) => (
                                    <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>
                                  ))
                                ) : null}
                              </SelectContent>
                            </Select>
                            {form.siteLocationId && partnerVendorOptions.length === 0 && (
                              <StartText element="p" className="text-xs text-muted-foreground mt-1">
                                {t("tickets.noVendorsApproved", { defaultValue: "No vendors are approved for work at this site yet." })}
                              </StartText>
                            )}
                          </StartBox>
                        )}
                        {/* Vendors only — partners can't see other vendors' field
                            employees, and the assigned vendor will pick the crew
                            after they accept the invite. */}
                        {isVendor && (
                          <StartBox element="div">
                            <Label>{creatingGate ? t("ticketDetail.gateEmployee") : t("tickets.fieldEmployeeOptional", { defaultValue: "Field Employee (optional)" })}</Label>
                            <Select value={form.fieldEmployeeId} onValueChange={(v: string) => setForm({ ...form, fieldEmployeeId: v })}>
                              <SelectTrigger data-testid="select-field-employee"><SelectValue placeholder={t("tickets.selectEmployee", { defaultValue: "Select employee" })} /></SelectTrigger>
                              <SelectContent>
                                {/* Task #511: source from serviceEmployees so the picker
                                    never lists inactive vendor_people or rows from a
                                    previously-cached vendor membership. Mirrors the
                                    phone-intake foreman dropdown's empty state. */}
                                {serviceEmployees.length > 0 ? (
                                  serviceEmployees.map((fe) => (
                                    <SelectItem key={fe.id} value={String(fe.id)}>{fe.firstName} {fe.lastName}{credentialMatchText(fe, i18n.language.startsWith("es")) && ` — ${credentialMatchText(fe, i18n.language.startsWith("es"))}`}</SelectItem>
                                  ))
                                ) : (
                                  <StartBox element="div"
                                    className="px-2 py-1.5 text-sm text-muted-foreground"
                                    data-testid="empty-field-employee-list"
                                  >
                                    {t("tickets.noForemenAvailable", {
                                      defaultValue: "No active field employees on your vendor.",
                                    })}
                                  </StartBox>
                                )}
                              </SelectContent>
                            </Select>
                          </StartBox>
                        )}
                        <StartBox element="div">
                          <Label>{t("tickets.descriptionOptional", { defaultValue: "Description (optional)" })}</Label>
                          <Textarea accessibilityLabel={t("tickets.descriptionOptional", {defaultValue:"Description (optional)"})} value={form.description} onChange={(e: {target:{value:string}}) => setForm({ ...form, description: e.target.value })} placeholder={t("tickets.descriptionPlaceholder", { defaultValue: "Describe the work..." })} data-testid="input-description" />
                        </StartBox>
                        {isPartner && (
                          <StartText element="p" className="text-xs text-muted-foreground">
                            {t("tickets.partnerInviteNotice", { defaultValue: "The vendor will be notified to accept and assign a crew." })}
                          </StartText>
                        )}
                        <PngPillButton
                          type="submit"
                          color="brand"
                          disabled={
                            creatingBatch
                            || !form.siteLocationId
                            || form.workTypeIds.length === 0
                            || (isPartner && !form.vendorId)
                          }
                          className="w-full"
                          data-testid="button-submit-ticket"
                        >
                          {creatingBatch
                            ? t("tickets.starting", { defaultValue: "Starting..." })
                            : t("tickets.authorizeNewTicket")}
                        </PngPillButton>
                      </StartBox>
    </StartBox>
  ) : null;


}
export default TicketStartForm;
