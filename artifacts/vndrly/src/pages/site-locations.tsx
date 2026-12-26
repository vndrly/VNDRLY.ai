import "./site-locations.css";
import PageHistoryLink from "@/components/page-history-link";
import { CardHeading } from "@/components/ui/card-heading";
import GateLinkFields, { emptyGateLink, gateLinkPayload } from "@/components/gate-link-fields";
import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useListSiteLocations, useListSiteOfferPreviews, useCreateSiteLocation, useUpdateSiteLocation, useListPartners, getListSiteLocationsQueryKey, getListSiteOfferPreviewsQueryKey, getListPartnersQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import SphereBackButton from "@/components/sphere-back-button";
import { Card, CardContent } from "@/components/ui/card";
import { PngPillButton as PillButton } from "@/components/png-pill-rollover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import SiteTicketList from "@/components/site-ticket-list";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";

import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, MapPin, ArrowUpDown, Printer, Search, Ruler, LocateFixed } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import BlueButton from "@/components/blue-button";
import { PngPillButton } from "@/components/png-pill-rollover";
import BrandPillButton from "@/components/brand-pill-button";
import { PhotoUploadField } from "@/components/photo-upload-field";
import { SiteLocationMap } from "@/components/site-location-map";
import { forwardGeocode, reverseGeocode } from "@/lib/geocoding";
import { useAuth } from "@/hooks/use-auth";
import { reactivateSiteLocation, useSafetyCapabilities } from "@/lib/safety-api";
import { registerAskVFormControl } from "@/lib/askv-form-controls";
import { createSiteSaveControl } from "@/lib/askv-site-save";
import GreenV2Button from "@/components/green-v2-button";

// Field-ops default geofence: 1 mile (1,609 m). Picked because well
// access roads + rig pads frequently sprawl beyond a tight 500 m
// fence, and Joe Boggs / Winchester reported false "outside fence"
// rejections at lease entrances. Partners can still tighten per-site
// from the site detail page; this is just the create-time default.
const DEFAULT_RADIUS_METERS = 1609;

type AddSiteForm = {
  partnerId: string;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  siteRadiusMeters: string;
  photoUrl: string | null;
  afe: string;
  autoAssignAllVendors: boolean;
};

const emptyForm = (partnerId: string): AddSiteForm => ({
  partnerId,
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  siteRadiusMeters: String(DEFAULT_RADIUS_METERS),
  photoUrl: null,
  afe: "",
  // Default ON: most partners want every approved vendor to see the
  // new site immediately on mobile. Partners who want hand-picked
  // vendor coverage can uncheck before submitting.
  autoAssignAllVendors: true,
});

type SortKey = "name" | "partnerName" | "status";
type SortDir = "asc" | "desc";

export default function SiteLocations({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isVendor = user?.role === "vendor" && user.vendorId;
  const isPartner = user?.role === "partner" && !!user.partnerId;
  const siteParams = isPartner ? { partnerId: user!.partnerId! } : undefined;
  const { data: siteData, isLoading } = useListSiteLocations(siteParams, {
    query: { enabled: Boolean(user), queryKey: getListSiteLocationsQueryKey(siteParams), refetchInterval: isVendor ? 15_000 : false },
  });
  const sites = user ? siteData : undefined;
  const { data: offerPreviews, isError: offersUnavailable } = useListSiteOfferPreviews({
    query: {
      queryKey: [...getListSiteOfferPreviewsQueryKey(), user?.vendorId],
      enabled: !!isVendor,
      refetchInterval: 15_000,
    },
  });
  const { data: partnerData } = useListPartners({ query: { enabled: Boolean(user), queryKey: getListPartnersQueryKey() } });
  const partners = user ? partnerData : undefined;
  const createSite = useCreateSiteLocation();
  const updateSite = useUpdateSiteLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { data: safetyCaps } = useSafetyCapabilities(Boolean(user));
  const canReactivateSite =
    user?.role === "admin" || (user?.role === "partner" && safetyCaps?.isPartnerHse === true);
  const [reactivatingId, setReactivatingId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [gateLink, setGateLink] = useState(emptyGateLink);
  const initialPartnerId = isPartner ? String(user!.partnerId!) : "";
  const [form, setForm] = useState<AddSiteForm>(() => emptyForm(initialPartnerId));
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  // Successfully-resolved address text — used so we don't re-geocode the same
  // string on a second blur. Failed lookups are intentionally NOT cached so
  // transient network errors don't permanently block retries.
  const lastResolvedAddressRef = useRef<string>("");
  // Successfully-reverse-geocoded coord key (lat,lng rounded to 5dp) — same
  // policy as above: only updated on success.
  const lastResolvedReverseKeyRef = useRef<string>("");
  // Monotonic request tokens: any in-flight geocoding callback whose token
  // is older than the latest is discarded, so a slow request can never
  // overwrite fresher state the user (or another lookup) just produced.
  const forwardReqIdRef = useRef(0);
  const reverseReqIdRef = useRef(0);

  const parsedLat = parseFloat(form.latitude);
  const parsedLng = parseFloat(form.longitude);
  const hasCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);
  const parsedRadius = parseInt(form.siteRadiusMeters, 10);
  const previewRadius = Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : DEFAULT_RADIUS_METERS;

  const reverseFromCoords = (lat: number, lng: number) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (lastResolvedReverseKeyRef.current === key) return;
    const myId = ++reverseReqIdRef.current;
    void reverseGeocode(lat, lng).then((r) => {
      // Stale-response guard: a newer reverse-geocode (or forward-geocode
      // that moved coords again) has superseded this one.
      if (myId !== reverseReqIdRef.current) return;
      if (!r) return;
      setForm((prev) => {
        // Only fill address if the user still hasn't typed one and the
        // coords this reverse-lookup ran against are still current.
        if (prev.address.trim() !== "") return prev;
        if (prev.latitude !== String(lat.toFixed(6)) || prev.longitude !== String(lng.toFixed(6))) return prev;
        lastResolvedReverseKeyRef.current = key;
        return { ...prev, address: r.displayName };
      });
    });
  };

  const updateCoords = (lat: number, lng: number, opts?: { fillAddress?: boolean }) => {
    setForm((prev) => ({ ...prev, latitude: String(lat.toFixed(6)), longitude: String(lng.toFixed(6)) }));
    if (opts?.fillAddress) reverseFromCoords(lat, lng);
  };

  const handleReactivateSite = (siteId: number) => {
    setReactivatingId(siteId);
    reactivateSiteLocation(siteId)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: getListSiteLocationsQueryKey(siteParams) });
        toast({ title: t("siteLocations.reactivateSuccess") });
      })
      .catch(() => {
        toast({ title: t("siteLocations.reactivateFailed"), variant: "destructive" });
      })
      .finally(() => setReactivatingId(null));
  };

  const handleUseMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast({ title: t("siteLocations.geolocationUnavailable"), variant: "destructive" });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        updateCoords(pos.coords.latitude, pos.coords.longitude, { fillAddress: true });
      },
      (err) => {
        setLocating(false);
        const msg = err.code === err.PERMISSION_DENIED
          ? t("siteLocations.geolocationDenied")
          : t("siteLocations.geolocationFailed");
        toast({ title: msg, variant: "destructive" });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleAddressBlur = async () => {
    const q = form.address.trim();
    if (!q || q === lastResolvedAddressRef.current) return;
    if (form.latitude.trim() !== "" && form.longitude.trim() !== "") return;
    const myId = ++forwardReqIdRef.current;
    setGeocoding(true);
    try {
      const r = await forwardGeocode(q);
      // Stale-response guard.
      if (myId !== forwardReqIdRef.current) return;
      if (!r) {
        // Failed lookups are NOT cached — the user can blur again to retry.
        toast({ title: t("siteLocations.geocodingFailed"), variant: "destructive" });
        return;
      }
      // Only apply if the address the user has now still matches what we
      // looked up — otherwise they've already typed something newer.
      setForm((prev) => {
        if (prev.address.trim() !== q) return prev;
        lastResolvedAddressRef.current = q;
        return { ...prev, latitude: String(r.latitude.toFixed(6)), longitude: String(r.longitude.toFixed(6)) };
      });
    } finally {
      if (myId === forwardReqIdRef.current) setGeocoding(false);
    }
  };

  const handleLatLngBlur = () => {
    if (!hasCoords) return;
    if (form.address.trim() !== "") return;
    reverseFromCoords(parsedLat, parsedLng);
  };
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expandedSites, setExpandedSites] = useState<Set<number>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [partnerFilter, setPartnerFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [radiusEditingSite, setRadiusEditingSite] = useState<{ id: number; name: string } | null>(null);
  const [radiusInput, setRadiusInput] = useState<string>("");

  const canEditRadius = !isVendor;

  const openRadiusDialog = (site: { id: number; name: string; siteRadiusMeters: number | null }) => {
    setRadiusEditingSite({ id: site.id, name: site.name });
    setRadiusInput(site.siteRadiusMeters != null ? String(site.siteRadiusMeters) : "");
  };

  const closeRadiusDialog = () => {
    setRadiusEditingSite(null);
    setRadiusInput("");
  };

  const handleSaveRadius = () => {
    if (!radiusEditingSite) return;
    const trimmed = radiusInput.trim();
    const next = trimmed === "" ? null : parseInt(trimmed, 10);
    if (next !== null && (Number.isNaN(next) || next < 1 || next > 10000)) {
      toast({
        title: t("siteLocations.radiusInvalid"),
        variant: "destructive",
      });
      return;
    }
    updateSite.mutate(
      { id: radiusEditingSite.id, data: { siteRadiusMeters: next } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListSiteLocationsQueryKey() });
          if (siteParams) {
            queryClient.invalidateQueries({ queryKey: getListSiteLocationsQueryKey(siteParams) });
          }
          toast({ title: t("siteLocations.radiusUpdated") });
          closeRadiusDialog();
        },
        onError: () => {
          toast({ title: t("siteLocations.radiusUpdateFailed"), variant: "destructive" });
        },
      },
    );
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePrintSelected = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    window.open(
      `${import.meta.env.BASE_URL}print-visitor-qrs?ids=${ids.join(",")}`,
      "_blank",
    );
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const sortedSites = useMemo(() => {
    const siteIds = new Set(sites?.map(({ id }) => id));
    const previews = isVendor && !offersUnavailable
      ? (offerPreviews ?? []).filter(({ id }) => !siteIds.has(id)).map(site => ({
          ...site, status: "offer_pending" as const, address: "", siteCode: "",
        }))
      : [];
    return [...(sites ?? []), ...previews].sort((a, b) => {
      let valA = "";
      let valB = "";
      if (sortKey === "name") {
        valA = a.name.toLowerCase();
        valB = b.name.toLowerCase();
      } else if (sortKey === "partnerName") {
        valA = (a.partnerName || "").toLowerCase();
        valB = (b.partnerName || "").toLowerCase();
      } else if (sortKey === "status") {
        valA = (a.status || "").toLowerCase();
        valB = (b.status || "").toLowerCase();
      }
      if (valA < valB) return sortDir === "asc" ? -1 : 1;
      if (valA > valB) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [sites, isVendor, offerPreviews, offersUnavailable, sortKey, sortDir]);

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedSites.filter((s) => {
      if (partnerFilter !== "all" && String(s.partnerId) !== partnerFilter) return false;
      if (statusFilter !== "all" && (s.status || "") !== statusFilter) return false;
      if (q) {
        const haystack = [s.name, s.partnerName || "", s.address || "", s.siteCode || ""]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sortedSites, searchQuery, partnerFilter, statusFilter]);

  const availablePartners = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of sortedSites) {
      if (s.partnerId != null && !map.has(s.partnerId)) {
        map.set(s.partnerId, s.partnerName || "");
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sortedSites]);

  const statusOptions: Array<"active" | "inactive" | "standby" | "offline" | "offer_pending"> = [
    "active",
    "inactive",
    "standby",
    "offline",
  ];
  if (isVendor) statusOptions.push("offer_pending");

  const filtersActive = searchQuery.trim() !== "" || partnerFilter !== "all" || statusFilter !== "all";

  const allFilteredSelected =
    filteredSites.length > 0 && filteredSites.every((s) => selectedIds.has(s.id));

  const siteFormElement = useRef<HTMLFormElement>(null);
  const [siteFormNode,setSiteFormNode]=useState<HTMLFormElement|null>(null);
  const bindSiteForm=useCallback((element:HTMLFormElement|null)=>{siteFormElement.current=element;setSiteFormNode(element);},[]);
  const pendingScope=JSON.stringify([user?.userId,user?.role,user?.partnerId,user?.activeMembershipId,user?.sv]);
  const actor = JSON.stringify([user?.userId,user?.role,user?.partnerId,user?.activeMembershipId,user?.iat]);
  useEffect(()=>{setOpen(false);setForm(emptyForm(initialPartnerId));setGateLink(emptyGateLink);forwardReqIdRef.current++;reverseReqIdRef.current++;},[actor]);
  const canCreate = user?.role === "admin" || (isPartner && user?.availableMemberships?.some(m => m.id === user.activeMembershipId && m.role === "admin"));
  const draftContext = JSON.stringify({actor,pendingScope,open,form,gateLink});
  const latest = useRef({actor,pendingScope,open,form,gateLink,draftContext,canCreate});
  latest.current={actor,pendingScope,open,form,gateLink,draftContext,canCreate};
  useEffect(()=>{
    if(!open)return;
    try {const command=JSON.parse(localStorage.getItem(`askv:site-create:${pendingScope}`)||'null');
      if(command?.payload && command.snapshot){const reviewed=JSON.parse(command.snapshot);if(reviewed.pendingScope===pendingScope && reviewed.form && reviewed.gateLink){setForm(reviewed.form);setGateLink(reviewed.gateLink);}}

    }catch{/* An unreadable checkpoint must not authorize a save. */}
  },[open,actor]);
  useEffect(() => {
    if (!open) return;
    const element=siteFormElement.current?.querySelector<HTMLElement>('[data-testid="button-submit-site"]');
    if (!element) return;
    const control=createSiteSaveControl({element,actor,pendingScope,
      recoverySnapshot:()=>JSON.stringify({pendingScope:latest.current.pendingScope,form:latest.current.form,gateLink:latest.current.gateLink}),
      available:()=>latest.current.open && latest.current.actor===actor && !!latest.current.canCreate && !!siteFormElement.current?.checkValidity(),
      snapshot:()=>latest.current.draftContext,
      payload:()=>{const {form:f,gateLink:g}=latest.current;return {partnerId:Number(f.partnerId),name:f.name,address:f.address,latitude:Number(f.latitude),longitude:Number(f.longitude),siteRadiusMeters:f.siteRadiusMeters.trim()?Number(f.siteRadiusMeters):null,photoUrl:f.photoUrl,afe:f.afe.trim()||null,autoAssignAllVendors:f.autoAssignAllVendors,gateLink:gateLinkPayload(g)};},
      onSaved:()=>{void queryClient.invalidateQueries({queryKey:getListSiteLocationsQueryKey()});setOpen(false);setForm(emptyForm(initialPartnerId));setGateLink(emptyGateLink);}
    });
    return registerAskVFormControl(element,control);
  },[open,actor,siteFormNode]);
  useEffect(()=>{
    if(!open)return;
    const cleanups:Array<()=>void>=[];
    const bind=(id:string,control:Parameters<typeof registerAskVFormControl>[1])=>{const el=siteFormElement.current?.querySelector<HTMLElement>(`[data-testid="${id}"]`);if(el)cleanups.push(registerAskVFormControl(el,control));};
    const available=()=>latest.current.open && latest.current.actor===actor && !!latest.current.canCreate;
    const textFields={"input-site-name":"name","input-address":"address","input-latitude":"latitude","input-longitude":"longitude","input-create-afe":"afe","input-create-radius-meters":"siteRadiusMeters"} as const;
    for(const [id,key] of Object.entries(textFields))bind(id,{kind:'text',run:value=>{if(!available())return {ok:false,message:'Site draft unavailable'};setForm(prev=>({...prev,[key]:value}));return {ok:true,message:'Site draft updated. Nothing saved.'};}});
    if(!isPartner)bind('select-partner',{kind:'choice',options:()=>partners?.map(p=>p.name)??[],run:value=>{const matches=partners?.filter(p=>p.name===value||String(p.id)===value)??[];if(!available()||matches.length!==1)return {ok:false,message:'Choose one available partner'};setForm(prev=>({...prev,partnerId:String(matches[0].id)}));return {ok:true,message:'Partner draft updated. Nothing saved.'};}});
    bind('checkbox-auto-assign-vendors',{kind:'toggle',options:()=>['true','false'],run:value=>{if(!available()||!['true','false'].includes(value))return {ok:false,message:'Choose true or false'};setForm(prev=>({...prev,autoAssignAllVendors:value==='true'}));return {ok:true,message:'Vendor assignment draft updated. Nothing saved.'};}});
    bind('button-site-new-gate-link',{kind:'button',saves:false,options:()=>['activate'],run:value=>{if(!available()||value!=='activate')return {ok:false,message:'Site draft unavailable'};setGateLink(prev=>({...prev,mode:prev.mode==='new'?'none':'new'}));return {ok:true,message:'Linked gate draft updated. Nothing saved.'};}});
    const candidates=(sites??[]).filter(site=>site.partnerId===Number(form.partnerId));
    bind('button-site-existing-gate-link',{kind:'button',saves:false,options:()=>['activate'],run:value=>{if(!available()||!candidates.length||value!=='activate')return {ok:false,message:'No eligible linked site'};setGateLink(prev=>({...prev,mode:prev.mode==='existing'?'none':'existing'}));return {ok:true,message:'Linked gate draft updated. Nothing saved.'};}});
    bind('input-site-gate-link-name',{kind:'text',run:value=>{if(!available())return {ok:false,message:'Site draft unavailable'};setGateLink(prev=>({...prev,name:value}));return {ok:true,message:'Linked gate name drafted. Nothing saved.'};}});
    bind('select-site-gate-link-target',{kind:'choice',options:()=>candidates.map(site=>site.name),run:value=>{const matches=candidates.filter(site=>site.name===value||String(site.id)===value);if(!available()||matches.length!==1)return {ok:false,message:'Choose one eligible linked site'};setGateLink(prev=>({...prev,targetSiteId:String(matches[0].id)}));return {ok:true,message:'Linked gate target drafted. Nothing saved.'};}});
    return ()=>cleanups.forEach(clean=>clean());
  },[open,actor,siteFormNode,partners,isPartner,gateLink.mode,sites,form.partnerId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if(localStorage.getItem(`askv:site-create:${pendingScope}`)){toast({title:'A site save is unresolved. Recover the exact Ask V operation before submitting another site.',variant:'destructive'});return;}
    const radiusTrim = form.siteRadiusMeters.trim();
    const radiusNum = radiusTrim === "" ? null : parseInt(radiusTrim, 10);
    if (radiusNum !== null && (Number.isNaN(radiusNum) || radiusNum < 1 || radiusNum > 10000)) {
      toast({ title: t("siteLocations.radiusInvalid"), variant: "destructive" });
      return;
    }
    createSite.mutate(
      {
        data: {
          partnerId: parseInt(form.partnerId),
          name: form.name,
          address: form.address,
          latitude: parseFloat(form.latitude),
          longitude: parseFloat(form.longitude),
          siteRadiusMeters: radiusNum,
          photoUrl: form.photoUrl,
          afe: form.afe.trim() ? form.afe.trim() : null,
          autoAssignAllVendors: form.autoAssignAllVendors,
          gateLink:gateLinkPayload(gateLink),
        },
      },
      {
        onSuccess: (created) => {
          queryClient.invalidateQueries({ queryKey: getListSiteLocationsQueryKey() });
          setOpen(false);
          const wasAutoAssigned = form.autoAssignAllVendors;
          setForm(emptyForm(initialPartnerId)); setGateLink(emptyGateLink);
          lastResolvedAddressRef.current = "";
          lastResolvedReverseKeyRef.current = "";
          forwardReqIdRef.current++;
          reverseReqIdRef.current++;
          toast({
            title: wasAutoAssigned
              ? t("siteLocations.createSuccessAutoAssigned")
              : t("siteLocations.createSuccess"),
          });
          // Hybrid UX: when the partner did NOT auto-assign vendors, drop
          // them straight onto the new site's detail page so they see the
          // "0 vendors assigned" banner and can immediately assign. When
          // auto-assign was on, they can stay on the list (no action
          // needed). `created` may be undefined in older codegen, so we
          // guard before navigating.
          if (!wasAutoAssigned && created && (created as any).id != null) {
            navigate(`/mapping/sites/${(created as any).id}`);
          }
        },
        onError: () => {
          toast({ title: t("siteLocations.createFailed"), variant: "destructive" });
        },
      },
    );
  };

  const SortableHeader = ({ label, sortField }: { label: string; sortField: SortKey }) => (
    <button type="button" className="site-sort-button" onClick={() => handleSort(sortField)}>
      <div className="flex items-center gap-1">
        {label}
        <ArrowUpDown
          className={`w-3 h-3 ${sortKey === sortField ? "" : "text-muted-foreground"}`}
          style={sortKey === sortField ? { color: "var(--brand-primary)" } : undefined}
        />
      </div>
    </button>
  );

  return (
    <div className="site-locations-page space-y-6" data-testid="site-locations-page">
      <div className={embedded && isVendor ? "hidden" : "flex items-center justify-between"}>
        {!embedded && <div className="flex items-center gap-3">
          <PageHistoryLink href="/" className="group inline-flex items-center" aria-label="Back" data-testid="button-back"><SphereBackButton size={40} /></PageHistoryLink>
          <div>
            <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">{t("siteLocations.title")}</h1>
            <p className="text-muted-foreground text-sm mt-1">{isVendor ? t("siteLocations.subtitleVendor") : t("siteLocations.subtitleAdmin")}</p>
          </div>
        </div>}
        <div className="flex items-center gap-2">
          {!isVendor && selectedIds.size > 0 && (
            <PngPillButton color="brand"
              type="button"
              onClick={handlePrintSelected}
              data-testid="button-print-selected-qrs"
            >
              <Printer className="w-4 h-4" />
              {t("siteLocations.printSelectedQrs", { count: selectedIds.size })}
            </PngPillButton>
          )}
        {!isVendor && <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <PngPillButton color="brand" className="px-2" data-testid="button-add-site" data-askv-action="activate" data-askv-saves="false"><Plus className="w-4 h-4" />{t("siteLocations.addSite")}</PngPillButton>
          </DialogTrigger>
          <DialogContent className="site-locations-dialog max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{t("siteLocations.addSiteLocation")}</DialogTitle></DialogHeader>
            <form ref={bindSiteForm} onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label>{t("siteLocations.partner")}</Label>
                {isPartner ? (
                  <Input
                    data-testid="input-partner-locked"
                    value={partners?.find((p) => p.id === user!.partnerId!)?.name ?? ""}
                    readOnly
                    disabled
                    className="bg-muted cursor-not-allowed"
                  />
                ) : (
                  <Select value={form.partnerId} onValueChange={(v) => setForm({ ...form, partnerId: v })}>
                    <SelectTrigger data-testid="select-partner"><SelectValue placeholder={t("siteLocations.selectPartner")} /></SelectTrigger>
                    <SelectContent className="site-locations-select">
                      {partners?.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div>
                <Label>{t("siteLocations.siteName")}</Label>
                <Input data-testid="input-site-name" data-askv-draft="true" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>

              <GateLinkFields askVIds value={gateLink} onChange={setGateLink} partnerId={Number(form.partnerId) || undefined}
                sites={(sites ?? []).map(site => ({id:site.id,name:site.name,partnerId:site.partnerId}))} disabled={createSite.isPending}/>
              <div className="flex justify-end">
                <BrandPillButton
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={locating}
                  data-testid="button-use-my-location"
                >
                  <LocateFixed className="w-4 h-4" />
                  {locating ? t("siteLocations.locating") : t("siteLocations.useMyLocation")}
                </BrandPillButton>
              </div>

              <div>
                <Label>{t("siteLocations.address")}</Label>
                <Input
                  data-testid="input-address" data-askv-draft="true"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  onBlur={handleAddressBlur}
                  required
                />
                {geocoding && (
                  <p className="text-xs text-muted-foreground mt-1" data-testid="text-geocoding">
                    {t("siteLocations.locating")}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>{t("siteLocations.latitude")}</Label>
                  <Input
                    data-testid="input-latitude" data-askv-draft="true"
                    type="number"
                    step="any"
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    onBlur={handleLatLngBlur}
                    required
                  />
                </div>
                <div>
                  <Label>{t("siteLocations.longitude")}</Label>
                  <Input
                    data-testid="input-longitude" data-askv-draft="true"
                    type="number"
                    step="any"
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    onBlur={handleLatLngBlur}
                    required
                  />
                </div>
              </div>

              <div>
                <Label>{t("siteLocations.afeOptional")}</Label>
                <Input
                  data-testid="input-create-afe" data-askv-draft="true"
                  type="text"
                  placeholder={t("siteLocations.afePlaceholder")}
                  value={form.afe}
                  onChange={(e) => setForm({ ...form, afe: e.target.value })}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  {t("siteLocations.afeHelp")}
                </p>
              </div>

              <div>
                <Label>{t("siteLocations.radiusOptionalLabel")}</Label>
                <Input
                  data-testid="input-create-radius-meters" data-askv-draft="true"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10000}
                  step={1}
                  placeholder={String(DEFAULT_RADIUS_METERS)}
                  value={form.siteRadiusMeters}
                  onChange={(e) => setForm({ ...form, siteRadiusMeters: e.target.value })}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  {t("siteLocations.radiusHelp", { defaultMeters: DEFAULT_RADIUS_METERS })}
                </p>
              </div>

              {hasCoords && (
                <div className="space-y-2">
                  <Label>{t("siteLocations.mapPreview")}</Label>
                  <SiteLocationMap
                    lat={parsedLat}
                    lng={parsedLng}
                    radiusMeters={previewRadius}
                    onMove={(lat, lng) => updateCoords(lat, lng, { fillAddress: form.address.trim() === "" })}
                  />
                  <p className="text-xs text-muted-foreground">{t("siteLocations.mapDragHint")}</p>
                </div>
              )}

              <div className="space-y-2">
                <Label>{t("siteLocations.wellheadPhoto")}</Label>
                <PhotoUploadField
                  value={form.photoUrl}
                  onChange={(url) => setForm({ ...form, photoUrl: url })}
                  testIdPrefix="site-wellhead"
                />
                <p className="text-xs text-muted-foreground">{t("siteLocations.wellheadPhotoHelp")}</p>
              </div>

              <p className="text-xs text-muted-foreground" data-testid="text-site-code-hint">
                {t("siteLocations.siteCodeAutoHint")}
              </p>

              <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-3">
                <Checkbox
                  id="auto-assign-all-vendors"
                  data-testid="checkbox-auto-assign-vendors"
                  checked={form.autoAssignAllVendors}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, autoAssignAllVendors: checked === true })
                  }
                />
                <div className="space-y-1">
                  <Label htmlFor="auto-assign-all-vendors" className="cursor-pointer">
                    {t("siteLocations.autoAssignAllVendorsLabel")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t("siteLocations.autoAssignAllVendorsHelp")}
                  </p>
                </div>
              </div>

              <DialogFooter>
                <PngPillButton color="brand" type="submit" disabled={createSite.isPending} data-testid="button-submit-site" className="w-full">
                  {createSite.isPending ? t("siteLocations.creating") : t("siteLocations.createSite")}
                </PngPillButton>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>}
        </div>
      </div>

      <div className="space-y-4" data-testid="site-locations-list-panel">
      <Card className="site-locations-card">
        <header className="site-locations-card-header"><CardHeading as="h2" icon={<MapPin aria-hidden="true" />}>{t("siteLocations.title")}</CardHeading></header>
      {!isLoading && sortedSites.length > 0 && (
        <div className="flex flex-wrap items-center gap-3" data-testid="site-locations-filters">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              data-testid="input-search-sites"
              placeholder={t("siteLocations.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-[260px] rounded-full border-2 bg-white pl-9 shadow-sm focus-visible:ring-0 focus-visible:shadow-none"
              style={{ borderColor: "var(--brand-primary)" }}
            />
          </div>
          {!isPartner && availablePartners.length > 1 && (
            <Select value={partnerFilter} onValueChange={setPartnerFilter}>
              <SelectTrigger className="w-[200px] rounded-full border-2 bg-white shadow-sm focus:ring-0 focus:shadow-none" style={{ borderColor: "var(--brand-primary)" }} data-testid="select-filter-partner">
                <SelectValue placeholder={t("siteLocations.filterPartnerPlaceholder")} />
              </SelectTrigger>
              <SelectContent className="site-locations-select">
                <SelectItem value="all">{t("siteLocations.filterAllPartners")}</SelectItem>
                {availablePartners.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>{p.name || `#${p.id}`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px] rounded-full border-2 bg-white shadow-sm focus:ring-0 focus:shadow-none" style={{ borderColor: "var(--brand-primary)" }} data-testid="select-filter-status">
              <SelectValue placeholder={t("siteLocations.filterStatusPlaceholder")} />
            </SelectTrigger>
            <SelectContent className="site-locations-select">
              <SelectItem value="all">{t("siteLocations.filterAllStatuses")}</SelectItem>
              {statusOptions.map((s) => (
                <SelectItem key={s} value={s} data-testid={`select-filter-status-option-${s}`}>
                  {t(`siteLocations.statusOption.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {filtersActive && (
            <PillButton
              type="button"
              color="image"
              onClick={() => {
                setSearchQuery("");
                setPartnerFilter("all");
                setStatusFilter("all");
              }}
              data-testid="button-clear-site-filters"
            >
              {t("siteLocations.clearFilters")}
            </PillButton>
          )}
        </div>
      )}

        <CardContent className="p-0">
          {isVendor && offersUnavailable ? (
            <p role="status" className="px-4 py-2 text-sm text-muted-foreground">{t("siteLocations.offerPreviewsUnavailable")}</p>
          ) : null}
            <div className="site-compact-list">
              <div className="site-sort-controls">
                {!isVendor && <Checkbox data-testid="checkbox-select-all-sites" checked={allFilteredSelected} disabled={!filteredSites.length} aria-label="Select all sites" onCheckedChange={checked => setSelectedIds(previous => { const next = new Set(previous); for (const site of filteredSites) checked ? next.add(site.id) : next.delete(site.id); return next; })} />}
                <SortableHeader label={t("siteLocations.siteName")} sortField="name" />
                <SortableHeader label={t("siteLocations.partner")} sortField="partnerName" />
                <SortableHeader label={t("siteLocations.status")} sortField="status" />
              </div>
              {filteredSites.map(s => {
                const preview = s.status === "offer_pending";
                const expanded = expandedSites.has(s.id);
                const live = !preview && s.status !== "inactive" && s.isActive !== false;
                return <div key={s.id} className="site-compact-row" data-testid={`row-site-${s.id}`}>
                  {!isVendor && <Checkbox className="site-row-check" checked={selectedIds.has(s.id)} onCheckedChange={() => toggleSelected(s.id)} aria-label={`Select ${s.name}`} data-testid={`checkbox-select-site-${s.id}`} />}
                  <button type="button" className="site-row-toggle" disabled={preview} aria-expanded={preview ? undefined : expanded} aria-controls={preview ? undefined : `site-tickets-${s.id}`} onClick={() => setExpandedSites(previous => {const next = new Set(previous); next.has(s.id) ? next.delete(s.id) : next.add(s.id); return next;})}>
                    <span className="site-row-top">
                      <span className="site-row-name" title={s.name}>{expanded ? "▾" : "▸"} {s.name}</span>
                      <span className="site-row-partner" title={s.partnerName || ""}>{(s.partnerName || "—").replace(/ Energy Group$| Energy$/i, "")}</span>
                      <span className={`site-state ${live ? "is-live" : "is-inactive"}`}><span aria-hidden="true">●</span> {t(preview ? "siteLocations.statusOption.offer_pending" : live ? "siteLocations.ticketRows.live" : "siteLocations.statusOption.inactive")}</span>
                    </span>
                    {!preview && <span className="site-row-bottom">
                      <span title={t("siteLocations.ticketRows.coordinates")}><LocateFixed aria-hidden="true" /> <span>{t("siteLocations.ticketRows.coordinates")}: </span>{s.latitude == null || s.longitude == null ? "—" : `${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}`}</span>
                      <span data-testid={`text-radius-${s.id}`} title={t("siteLocations.geofenceRadius")}><Ruler aria-hidden="true" /> {Number(((s.siteRadiusMeters ?? DEFAULT_RADIUS_METERS) / 1609.344).toFixed(2))} mi</span>
                    </span>}
                  </button>
                  {!preview && expanded && <div className="site-row-expanded" id={`site-tickets-${s.id}`}>
                    <div className="site-row-actions">
                      <Link href={`/mapping/sites/${s.id}`} data-testid={`link-site-${s.id}`}>{t("siteLocations.ticketRows.details")}</Link>
                      {canEditRadius && <button type="button" onClick={() => openRadiusDialog(s)} data-testid={`button-edit-radius-${s.id}`}>{t("siteLocations.editRadius")}</button>}
                      {!live && canReactivateSite && <GreenV2Button type="button" onClick={() => handleReactivateSite(s.id)} disabled={reactivatingId === s.id} data-testid={`button-reactivate-site-${s.id}`}>{t("siteLocations.reactivateSite")}</GreenV2Button>}
                    </div>
                    <SiteTicketList siteId={s.id} />
                  </div>}
                </div>;
              })}
              {!filteredSites.length && <p className="p-8 text-center" data-testid="text-no-filter-matches">{t("siteLocations.noFilterMatches")}</p>}
            </div>
          {!isLoading && sortedSites.length === 0 && (
            <div className="p-12 text-center text-muted-foreground">
              <MapPin className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t("siteLocations.empty")}</p>
            </div>
          )}
        </CardContent>
        </Card>
      </div>

      <Dialog
        open={radiusEditingSite !== null}
        onOpenChange={(o) => {
          if (!o) closeRadiusDialog();
        }}
      >
        <DialogContent className="site-locations-dialog" data-testid="dialog-edit-radius">
          <DialogHeader>
            <DialogTitle>
              {radiusEditingSite
                ? t("siteLocations.editRadiusFor", { name: radiusEditingSite.name })
                : t("siteLocations.editRadius")}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveRadius();
            }}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="input-radius-meters">{t("siteLocations.radiusLabel")}</Label>
              <Input
                id="input-radius-meters"
                data-testid="input-radius-meters"
                type="number"
                inputMode="numeric"
                min={1}
                max={10000}
                step={1}
                placeholder={String(DEFAULT_RADIUS_METERS)}
                value={radiusInput}
                onChange={(e) => setRadiusInput(e.target.value)}
                autoFocus
              />
              <p className="text-xs text-muted-foreground mt-2">
                {t("siteLocations.radiusHelp", { defaultMeters: DEFAULT_RADIUS_METERS })}
              </p>
            </div>
            <DialogFooter>
              <PngPillButton
                type="button"
                color="red"
                className="px-2"
                onClick={closeRadiusDialog}
                data-testid="button-cancel-radius"
              >
                {t("siteLocations.cancel", { defaultValue: "Cancel" })}
              </PngPillButton>
              <PngPillButton
                type="submit"
                color="brand"
                className="px-2"
                disabled={updateSite.isPending}
                data-testid="button-save-radius"
              >
                {updateSite.isPending
                  ? t("siteLocations.saving")
                  : t("siteLocations.save")}
              </PngPillButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
