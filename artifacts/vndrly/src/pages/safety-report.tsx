import { BrandedSelect } from "@/components/work-hub/chrome";
import PageHistoryLink from "@/components/page-history-link";
import { useState, useEffect } from "react";
import { readAskVSafetyDraft, clearAskVClientDrafts } from '@/lib/askv-client-intents';
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import SphereBackButton from "@/components/sphere-back-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PngPillButton } from "@/components/png-pill-rollover";
import { useToast } from "@/hooks/use-toast";
import { translateApiError } from "@/lib/api-error";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

const EVENT_TYPES = [
  "near_miss",
  "unsafe_condition",
  "unsafe_act",
  "injury",
  "property_damage",
  "observation",
] as const;

function readSearchParams(): { siteLocationId?: string; ticketId?: string } {
  const params = new URLSearchParams(window.location.search);
  return {
    siteLocationId: params.get("siteLocationId") ?? params.get("siteId") ?? undefined,
    ticketId: params.get("ticketId") ?? undefined,
  };
}

export default function SafetyReportPage({ enabled = true, embedded = false, nativeGateIncident = false, initialSiteId, initialGateId, siteOptions, gateOptions, onSubmitted }: { enabled?: boolean; siteOptions?: {id:number;name:string}[]; gateOptions?: {id:string;siteId:number;name:string}[]; embedded?: boolean; nativeGateIncident?: boolean; initialSiteId?: string; initialGateId?: string; onSubmitted?: () => void } = {}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [location, navigate] = useLocation();
  const safetyBase = location.startsWith("/foreman/") ? "/foreman/safety" : "/safety";
  const initial = readSearchParams();
  const [eventType, setEventType] = useState<(typeof EVENT_TYPES)[number]>("near_miss");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [siteLocationId, setSiteLocationId] = useState(initialSiteId ?? initial.siteLocationId ?? "");
  const [gateId, setGateId] = useState(initialGateId ?? "");
  const siteGates = gateOptions?.filter(gate => String(gate.siteId) === siteLocationId);
  const selectedGateId = siteGates?.some(gate => gate.id === gateId) ? gateId : undefined;
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isStopWork, setIsStopWork] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [nativeError, setNativeError] = useState("");
  const useNativeIncidentConfirmation = nativeGateIncident && typeof window !== "undefined" && !!(window as Window & { ReactNativeWebView?: unknown }).ReactNativeWebView;
  useEffect(() => {
    if (!enabled) return;
    const applyDraft = () => {
      const draft = readAskVSafetyDraft(); if (!draft) return;
      if (typeof draft.title === 'string') setTitle(draft.title);
      if (typeof draft.description === 'string') setDescription(draft.description);
      if (EVENT_TYPES.includes(draft.eventType as typeof EVENT_TYPES[number])) setEventType(draft.eventType as typeof EVENT_TYPES[number]);
      if (Number.isSafeInteger(draft.siteLocationId) && Number(draft.siteLocationId) > 0) {
        setSiteLocationId(String(draft.siteLocationId));
        setGateId("");
      }
      clearAskVClientDrafts();
    };
    applyDraft(); window.addEventListener('askv:client-intent', applyDraft);
    return () => window.removeEventListener('askv:client-intent', applyDraft);
  }, [enabled]);

  const submit = async () => {
    if (!enabled) return;
    if (!title.trim() || !siteLocationId) {
      setNativeError(t("safety.reportRequired"));
      if (!useNativeIncidentConfirmation) toast({ title: t("safety.reportErrorTitle"), description: t("safety.reportRequired"), variant: "destructive" });
      return;
    }
    setNativeError("");
    setSubmitting(true);
    try {
      const r = await fetch(`${API_BASE}/api/safety/events`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          title: title.trim(),
          description: description.trim() || undefined,
          siteLocationId: Number(siteLocationId),
          gateStationId: selectedGateId,
          ticketId: initial.ticketId ? Number(initial.ticketId) : undefined,
          isAnonymous,
          isStopWork,
        }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => null);
        throw new Error(body?.message ?? t("safety.reportErrorTitle"));
      }
      if (useNativeIncidentConfirmation) window.dispatchEvent(new CustomEvent("gate-native-incident-success", { detail: { title: t("safety.reportSuccessTitle"), description: t("safety.reportSuccessBody") } }));
      else toast({ title: t("safety.reportSuccessTitle"), description: t("safety.reportSuccessBody") });
      if (onSubmitted) onSubmitted();
      else navigate(safetyBase);
    } catch (err) {
      setNativeError(translateApiError(err, t, String(err)));
      if (!useNativeIncidentConfirmation) toast({
        title: t("safety.reportErrorTitle"),
        description: translateApiError(err, t, String(err)),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-xl" data-testid="safety-report-page" data-native-error={embedded ? nativeError : undefined} data-native-required-message={embedded ? t("safety.reportRequired") : undefined}>
      {!embedded && <div className="safety-report-heading">
        <PageHistoryLink href={safetyBase} className="group inline-flex items-center" aria-label="Back">
          <SphereBackButton size={40} />
        </PageHistoryLink>
        <div>
          <h1>{t("safety.reportTitle")}</h1>
          <p>{t("safety.reportSubtitle")}</p>
        </div>
      </div>}

      <Card>
        {embedded ? <CardHeader>
          <CardTitle className="text-base">{t("safety.reportTitle")}</CardTitle>
        </CardHeader> : null}
        <CardContent>
          <div className="safety-report-field space-y-2">
            <Label htmlFor="site-id">{embedded ? t("changeOver.site") : t("safety.siteIdPlaceholder")}</Label>
            {embedded ? <BrandedSelect id="site-id" value={siteLocationId} onChange={e => { setSiteLocationId(e.target.value); setGateId(""); }} data-testid="input-safety-site-id">
              <option value="">{t("changeOver.choose")}</option>
              {(siteOptions ?? []).map(site => <option key={site.id} value={String(site.id)}>{site.name}</option>)}
            </BrandedSelect> : <Input id="site-id" value={siteLocationId} onChange={e => setSiteLocationId(e.target.value)} data-testid="input-safety-site-id" />}

          </div>
          {gateOptions && <div className="safety-report-field space-y-2">
            <Label htmlFor="safety-gate-id">{t("changeOver.gate")}</Label>
            <BrandedSelect id="safety-gate-id" value={selectedGateId ?? ""} onChange={e => setGateId(e.target.value)}>
              <option value="">{i18n.language.startsWith("es") ? "Incidente del sitio" : "Site-wide incident"}</option>
              {siteGates?.map(gate => <option key={gate.id} value={gate.id}>{gate.name}</option>)}
            </BrandedSelect>
          </div>}
          <div className="safety-report-types flex flex-wrap gap-2">
            {EVENT_TYPES.map((type) => (
              <PngPillButton
                key={type}
                type="button"
                color={eventType === type ? "blue" : "image"}
                onClick={() => setEventType(type)}
                aria-pressed={eventType === type}
                data-testid={`button-event-type-${type}`}
              >
                {t(`safety.eventType.${type}`, { defaultValue: type })}
              </PngPillButton>
            ))}
          </div>
          <div className="safety-report-field space-y-2">
            <Label htmlFor="safety-title">{t("safety.titlePlaceholder")}</Label>
            <Input
              id="safety-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="input-safety-title"
            />
          </div>
          <div className="safety-report-field space-y-2">
            <Label htmlFor="safety-description">{t("safety.descriptionPlaceholder")}</Label>
            <Textarea
              id="safety-description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              data-testid="input-safety-description"
            />
          </div>
          <div className="safety-report-check flex items-center gap-2">
            <Checkbox
              id="safety-anonymous"
              checked={isAnonymous}
              onCheckedChange={(v) => setIsAnonymous(v === true)}
              data-testid="checkbox-safety-anonymous"
            />
            <Label htmlFor="safety-anonymous">{t("safety.anonymous")}</Label>
          </div>
          <div className="safety-report-check flex items-center gap-2">
            <Checkbox
              id="safety-stop-work"
              checked={isStopWork}
              onCheckedChange={(v) => setIsStopWork(v === true)}
              data-testid="checkbox-safety-stop-work"
            />
            <Label htmlFor="safety-stop-work">{t("safety.stopWork")}</Label>
          </div>
          <PngPillButton
            type="button"
            color="blue"
            onClick={() => void submit()}
            disabled={submitting}
            data-testid="button-submit-safety-report"
          >
            {submitting ? t("common.saving", { defaultValue: "Saving…" }) : t("safety.submit")}
          </PngPillButton>
        </CardContent>
      </Card>
    </div>
  );
}
