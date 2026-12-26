import type { ReactNode } from "react";
import { VendorDashboardTabs } from "@/components/vendor-dashboard-tabs";
import "@/components/modal-consumer-layouts.css";
import CompanyTranscriptionPolicy from "@/components/company-transcription-policy";
import { canAdministerCompanyPolicy } from "@workspace/api-client-react/company-transcription-policy";
import PageBackButton from "@/components/page-back-button";
import PageHistoryLink from "@/components/page-history-link";
import {PartnerAugmentationSummary} from "@/components/work-hub/repository-certifications";
import VendorOperatingArea from "@/components/vendor-operating-area";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import "./vendor-profile.css";
import "@/components/sitecom-surface.css";
import CompanyOperationsChoice from "@/components/company-operations-choice";
import { useState, useRef, useMemo, useEffect } from "react";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
import { cn, formatPhone, handlePhoneInput, stripPhone } from "@/lib/utils";
import {
  compressMainLogo,
  fitImageIntoSquare,
  isSquareWithinTolerance,
} from "@/lib/image-resize";
import { SquareLogoCropDialog } from "@/components/square-logo-crop-dialog";
import {
  useGetVendor,
  useUpdateVendor,
  useListVendorContacts,
  useDeleteVendorContact,
  useDeleteFieldEmployee,
  useDeleteVendor,
  getGetVendorQueryKey,
  getListVendorsQueryKey,
  getListVendorContactsQueryKey,
  useGetVendorRatings,
  useUpsertVendorRating,
  useDeleteVendorRating,
  getGetVendorRatingsQueryKey,
  getListFieldEmployeesQueryKey,
  matchVendor,
} from "@workspace/api-client-react";
import type { MatchVendorResponseItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CARD_INNER_TILE_CLASS } from "@/components/ui/card";
import { ChatConnectionWizard } from "@/components/work-hub/email-connection-wizard";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogLogoHeader } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, ArrowDown, ArrowUp, Check, FileText, ImageIcon, Landmark, Mic, Pencil, Plus, Trash2, Upload, UserCheck, Users, X } from "lucide-react";
import StarRating from "@/components/star-rating";
import { BrandedCheckbox as Checkbox } from "@/components/branded-checkbox";
import { useToast } from "@/hooks/use-toast";
import BlueButton from "@/components/blue-button";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";

import { useBrand } from "@/hooks/use-brand";
import GreyButton from "@/components/grey-button";

import RedButton from "@/components/red-button";
import SphereBackButton from "@/components/sphere-back-button";
import PecStatusBadge from "@/components/pec-status-badge";
import RoleBadge from "@/components/role-badge";
import { PhotoUploadField } from "@/components/photo-upload-field";
import EmployeePortalLoginFields from "@/components/employee-portal-login-fields";
import { useAuth } from "@/hooks/use-auth";
import VendorPartnerRelationshipsCard from "@/components/vendor-partner-relationships-card";
import VendorDirectDepositCard from "@/components/vendor-direct-deposit-card";
import { useTranslation } from "react-i18next";
import { translateApiError } from "@/lib/api-error";
import { PlatformEulaModal } from "@/components/platform-eula-modal";

export function VendorDashboardProfileCards({ id, panels }: { id: number; panels?: { safety: ReactNode; catalog: ReactNode; staffing: ReactNode; history: ReactNode } }) { return <VendorDetail id={id} dashboardCards dashboardPanels={panels} />; }

export default function VendorDetail({ id, dashboardCards = false, dashboardPanels }: { id: number; dashboardCards?: boolean; dashboardPanels?: { safety: ReactNode; catalog: ReactNode; staffing: ReactNode; history: ReactNode } }) {
  const [dashboardPanel, setDashboardPanel] = useState(dashboardPanels ? "history" : "profile");
  const brand = useBrand();
  const { t } = useTranslation();
  const { user: authUser } = useAuth();
  const isOwnVendor = authUser?.role === "vendor" && authUser.vendorId === id;
  const canEditVendor = authUser?.role === "admin" || isOwnVendor;
  const membership = authUser?.availableMemberships?.find((item) => item.id === authUser.activeMembershipId);
  const canCompanyDeposit = authUser?.role === "admin" || (isOwnVendor && (membership?.role === "admin" || authUser.vendorRole === "office" || authUser.vendorRole === "both"));
  const { data: vendorData, isLoading } = useGetVendor(id, { query: { enabled: Boolean(authUser) && !!id, queryKey: getGetVendorQueryKey(id) } });
  const vendor = authUser ? vendorData : undefined;
  const updateVendor = useUpdateVendor();
  const removeVendor = useDeleteVendor();
  const deleteContact = useDeleteVendorContact();
  const deleteEmployee = useDeleteFieldEmployee();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [editOpen, setEditOpen] = useState(false);
  const [vendorInfoFace, setVendorInfoFace] = useState<"info" | "deposit" | "transcription">("info");
  const canCompanyTranscription = canAdministerCompanyPolicy(authUser, id);
  const showVendorFace = (face: "deposit" | "transcription") => setVendorInfoFace((current) => current === face ? "info" : face);
  const [platformEulaOpen, setPlatformEulaOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", contactName: "", contactEmail: "", contactPhone: "", physicalAddress: "", billingAddress: "", stateTaxId: "", federalTaxId: "", businessPhone: "", hoursOfOperation: "", blurb: "", brandPrimaryColor: "", brandAccentColor: "" });
  const initialEditFormRef = useRef<typeof editForm | null>(null);
  const editFormDirty = useMemo(() => !!initialEditFormRef.current && JSON.stringify(editForm) !== JSON.stringify(initialEditFormRef.current), [editForm]);
  const anyDirty = editOpen && editFormDirty;
  useUnsavedChanges(anyDirty);
  const tryCloseEdit = (open: boolean) => {
    if (!open && editFormDirty && !window.confirm("You have unsaved changes. Discard them?")) return;
    if (!open) initialEditFormRef.current = null;
    setEditOpen(open);
  };



  // Duplicate-name guard for the rename flow. Mirrors the create-path
  // logic in vendors.tsx and the partner rename flow in
  // partner-detail.tsx so admins can't silently rename a vendor to a
  // near-duplicate of an existing one (which would re-introduce the
  // split-reporting problem the create-path warning prevents).
  // /vendors/match is admin-only, so we skip the lookup for vendor
  // self-edits; admins are the only role that can hit a 403 here.
  const isAdmin = authUser?.role === "admin";
  const [renameMatches, setRenameMatches] = useState<MatchVendorResponseItem[]>([]);
  const [renameMatchesLoading, setRenameMatchesLoading] = useState(false);
  const [renameCheckedName, setRenameCheckedName] = useState<string | null>(null);
  const [confirmDifferentRename, setConfirmDifferentRename] = useState(false);
  // Debounced fuzzy lookup against /vendors/match. Mirrors the create
  // path in vendors.tsx — AbortController prevents stale responses,
  // and we exclude the vendor being edited so the warning doesn't
  // fire when the name is unchanged.
  useEffect(() => {
    if (!editOpen || !isAdmin) return;
    const trimmed = editForm.name.trim();
    setConfirmDifferentRename(false);
    if (trimmed.length < 3) {
      setRenameMatches([]);
      setRenameMatchesLoading(false);
      setRenameCheckedName(trimmed);
      return;
    }
    setRenameCheckedName(null);
    setRenameMatchesLoading(true);
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      try {
        const res = await matchVendor(
          { name: trimmed },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setRenameMatches(res.matches.filter((m) => m.id !== id));
        setRenameCheckedName(trimmed);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setRenameMatches([]);
        setRenameCheckedName(null);
      } finally {
        if (!controller.signal.aborted) setRenameMatchesLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [editForm.name, editOpen, isAdmin, id]);
  // Reset duplicate-warning state every time the dialog opens so a
  // previous session's warning doesn't briefly flash on the next open.
  useEffect(() => {
    if (editOpen) {
      setRenameMatches([]);
      setConfirmDifferentRename(false);
      setRenameCheckedName(null);
    }
  }, [editOpen]);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingSquareLogo, setUploadingSquareLogo] = useState(false);
  const squareLogoInputRef = useRef<HTMLInputElement>(null);
  // When non-null, the SquareLogoCropDialog is open with this file as
  // its source. Set by handleSquareLogoUpload for non-square inputs;
  // cleared by the dialog's onClose / onConfirm.
  const [pendingSquareLogoFile, setPendingSquareLogoFile] = useState<File | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }
    setUploadingLogo(true);
    try {
      // Cap the longest edge at ~1024px so multi-MB brand-kit exports
      // don't slow down every modal-header / vendor-detail render. SVG
      // passes through unchanged. See lib/image-resize.ts.
      const compressed = await compressMainLogo(file);
      const res = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: compressed.name, size: compressed.size, contentType: compressed.type }),
      });
      if (!res.ok) throw new Error("Failed to get upload URL");
      const { uploadURL, objectPath } = await res.json();
      const uploadRes = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": compressed.type },
        body: compressed,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");
      await fetch(`${API_BASE}/api/storage/uploads/finalize`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectURL: uploadURL, visibility: "public" }),
      });
      const logoUrl = `${API_BASE}/api/storage${objectPath}`;
      updateVendor.mutate(
        { id, data: { logoUrl } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetVendorQueryKey(id) });
            queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
            toast({ title: "Logo uploaded" });
          },
          onError: (err) => toast({ title: translateApiError(err, t, t("vendors.logoSaveFailed")), variant: "destructive" }),
        },
      );
    } catch {
      toast({ title: "Failed to upload logo", variant: "destructive" });
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = () => {
    if (!confirm("Remove the company logo?")) return;
    updateVendor.mutate(
      { id, data: { logoUrl: null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetVendorQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
          toast({ title: "Logo removed" });
        },
        onError: (err) => toast({ title: translateApiError(err, t, t("vendors.logoRemoveFailed")), variant: "destructive" }),
      },
    );
  };

  // Uploads an already-normalized 512×512 PNG to storage and persists
  // the resulting URL on the vendor. Shared between the
  // "skip-cropper" branch (square-enough or SVG inputs) and the
  // SquareLogoCropDialog confirm callback.
  const uploadSquareLogo = async (normalized: File) => {
    setUploadingSquareLogo(true);
    try {
      const res = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: normalized.name, size: normalized.size, contentType: normalized.type }),
      });
      if (!res.ok) throw new Error("Failed to get upload URL");
      const { uploadURL, objectPath } = await res.json();
      const uploadRes = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": normalized.type },
        body: normalized,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");
      await fetch(`${API_BASE}/api/storage/uploads/finalize`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectURL: uploadURL, visibility: "public" }),
      });
      const logoSquareUrl = `${API_BASE}/api/storage${objectPath}`;
      updateVendor.mutate(
        { id, data: { logoSquareUrl } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetVendorQueryKey(id) });
            queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
            toast({ title: "Square logo uploaded" });
          },
          onError: (err) => toast({ title: translateApiError(err, t, t("vendors.logoSaveFailed")), variant: "destructive" }),
        },
      );
    } catch {
      toast({ title: "Failed to upload logo", variant: "destructive" });
    } finally {
      setUploadingSquareLogo(false);
    }
  };

  // Gate the square-logo upload behind a crop UI when the source is
  // visibly non-square. SVGs and already-square (within 2%) inputs
  // skip the modal and upload immediately to keep the happy path
  // friction-free; everything else opens the cropper so the user can
  // pick the most legible 1:1 region of their image.
  const handleSquareLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      if (squareLogoInputRef.current) squareLogoInputRef.current.value = "";
      return;
    }
    try {
      const skipCropper = await isSquareWithinTolerance(file);
      if (skipCropper) {
        const normalized = await fitImageIntoSquare(file);
        await uploadSquareLogo(normalized);
      } else {
        setPendingSquareLogoFile(file);
      }
    } catch {
      toast({ title: "Failed to read image", variant: "destructive" });
    } finally {
      // Always reset the input so re-selecting the same file fires
      // onChange again — important for the "cancel cropper, retry"
      // flow.
      if (squareLogoInputRef.current) squareLogoInputRef.current.value = "";
    }
  };

  const handleRemoveSquareLogo = () => {
    if (!confirm("Remove the square logo?")) return;
    updateVendor.mutate(
      { id, data: { logoSquareUrl: null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetVendorQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
          toast({ title: "Square logo removed" });
        },
        onError: (err) => toast({ title: translateApiError(err, t, t("vendors.logoRemoveFailed")), variant: "destructive" }),
      },
    );
  };


  const openEditDialog = () => {
    if (vendor) {
      const hydrated = {
        name: vendor.name,
        contactName: vendor.contactName,
        contactEmail: vendor.contactEmail,
        contactPhone: vendor.contactPhone || "",
        physicalAddress: vendor.physicalAddress || "",
        billingAddress: vendor.billingAddress || "",
        stateTaxId: vendor.stateTaxId || "",
        federalTaxId: vendor.federalTaxId || "",
        businessPhone: vendor.businessPhone || "",
        hoursOfOperation: vendor.hoursOfOperation || "",
        blurb: vendor.blurb || "",
        brandPrimaryColor: vendor.brandPrimaryColor || "",
        brandAccentColor: vendor.brandAccentColor || "",
      };
      setEditForm(hydrated);
      initialEditFormRef.current = hydrated;
    }
    setEditOpen(true);
  };

  const handleEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = editForm.name.trim();
    // Only admins can hit /vendors/match, so only gate the save for
    // them. Mirrors the gating in vendors.tsx so a fast Enter can't
    // slip through before the debounced check resolves.
    if (isAdmin && trimmedName.length >= 3 && (renameMatchesLoading || renameCheckedName !== trimmedName)) {
      toast({
        title: t("vendors.duplicateChecking", {
          defaultValue: "Checking for similar vendors…",
        }),
      });
      return;
    }
    if (isAdmin && renameMatches.length > 0 && !confirmDifferentRename) {
      toast({
        title: t("vendors.duplicateRenameConfirmRequired", {
          defaultValue:
            "Please confirm this is a different vendor before saving.",
        }),
        variant: "destructive",
      });
      return;
    }
    updateVendor.mutate(
      { id, data: { ...editForm, contactPhone: editForm.contactPhone || null, physicalAddress: editForm.physicalAddress || null, billingAddress: editForm.billingAddress || null, stateTaxId: editForm.stateTaxId || null, federalTaxId: editForm.federalTaxId || null, businessPhone: editForm.businessPhone || null, hoursOfOperation: editForm.hoursOfOperation || null, blurb: editForm.blurb || null, brandPrimaryColor: editForm.brandPrimaryColor || null, brandAccentColor: editForm.brandAccentColor || null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetVendorQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
          initialEditFormRef.current = editForm;
          void queryClient.invalidateQueries({ queryKey: ["account-next-steps"] });
          setEditOpen(false);
          toast({ title: t("vendors.updateSuccess") });
        },
        onError: (err) => {
          toast({ title: translateApiError(err, t, t("vendors.updateFailed")), variant: "destructive" });
        },
      },
    );
  };



  const handleRemoveVendor = () => {
    if (!confirm(`Are you sure you want to remove "${vendor?.name}"? This action cannot be undone.`)) return;
    removeVendor.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
          toast({ title: "Vendor removed" });
          navigate("/vendors");
        },
        onError: (err) => {
          toast({ title: translateApiError(err, t, t("vendors.removeVendorFailed")), variant: "destructive" });
        },
      },
    );
  };

  const profileHeadingFace = dashboardPanels && dashboardPanel !== "profile" ? "info" : vendorInfoFace;
  const profilePanel = (<CardContent className={vendorInfoFace === "deposit" ? "vendor-direct-deposit hub-form-inline" : vendorInfoFace === "transcription" ? "vendor-profile-transcription" : "vendor-profile-information"}>
          {vendorInfoFace === "deposit" ? <VendorDirectDepositCard vendorId={id} embedded /> : vendorInfoFace === "transcription" ? <CompanyTranscriptionPolicy vendorId={id} miniCard embedded /> : <>
          {(vendor?.logoUrl || vendor?.logoSquareUrl) && <div className="vendor-profile-company-identity"><div data-testid="vendor-header-logo"><img src={vendor?.logoUrl || vendor?.logoSquareUrl || ""} alt={`${vendor?.name} logo`} /></div></div>}
          <div data-testid="text-vendor-company"><span className="text-sm text-muted-foreground">Company:</span> <span className="font-medium">{vendor?.name}</span></div>
          <div data-testid="text-vendor-since"><span className="text-sm text-muted-foreground">Vendor since:</span> <span className="font-medium">{vendor ? new Date(vendor.createdAt).toLocaleDateString() : ""}</span></div>
          <div><span className="text-sm text-muted-foreground">Physical Address:</span> <span className="font-medium">{vendor?.physicalAddress || "-"}</span></div>
          <div><span className="text-sm text-muted-foreground">Billing Address:</span> <span className="font-medium">{vendor?.billingAddress || "-"}</span></div>
          <div><span className="text-sm text-muted-foreground">Business Phone:</span> <span className="font-medium">{vendor?.businessPhone ? formatPhone(vendor?.businessPhone) : "-"}</span></div>
          <div><span className="text-sm text-muted-foreground">Hours of Operation:</span> <span className="font-medium">{vendor?.hoursOfOperation || "-"}</span></div>
          <div className="grid grid-cols-2 gap-4">
            <div><span className="text-sm text-muted-foreground">State Tax ID:</span> <span className="font-medium">{vendor?.stateTaxId || "-"}</span></div>
            <div><span className="text-sm text-muted-foreground">Federal Tax ID:</span> <span className="font-medium">{vendor?.federalTaxId || "-"}</span></div>
          </div>
          <div className="pt-2 border-t mt-2">
            <div className="text-sm text-muted-foreground mb-1">About Us</div>
            <p className="text-sm whitespace-pre-wrap">{vendor?.blurb || "-"}</p>
          </div>
          <VendorRatingsCard vendorId={id} />
          <div className="vendor-profile-footer-actions pt-2 border-t">
          <VendorOperatingArea vendorId={id} enabled={Boolean(authUser)} canEdit={!authUser || authUser.role === "admin" || isOwnVendor} />
          <div className="vendor-profile-info-actions">
            {(!authUser || canEditVendor) && <Link href={dashboardCards ? "/#service-catalog-finder" : `/vendor-catalog?vendorId=${id}`} onClick={() => { if (dashboardCards) requestAnimationFrame(() => document.getElementById("service-catalog-finder")?.scrollIntoView({ block: "start" })); }} className="vendor-mini-card-button" data-testid="link-manage-vendor-catalog">Services &amp; Pricing</Link>}
            {(!authUser || isOwnVendor || authUser.role === "admin") && <button disabled={!authUser || !vendor} type="button" className="vendor-mini-card-button" data-testid="button-view-platform-eula" onClick={() => setPlatformEulaOpen(true)}><FileText className="w-4 h-4" />{t("platformEula.viewButton")}</button>}
            {(!authUser || canEditVendor) && <button disabled={!authUser || !vendor} type="button" className="vendor-mini-card-button" data-testid="button-edit-vendor" onClick={openEditDialog}><Pencil className="w-4 h-4" />{t("common.edit")}</button>}
          </div>
          </div>
          </>}
        </CardContent>);

  return (
    <div className="vendor-profile-page" data-testid="vendor-detail-page" inert={!dashboardPanels && !vendor || undefined} aria-busy={(!dashboardPanels || dashboardPanel === "profile") && isLoading || undefined}>
      {authUser && !isLoading && !vendor && <p role="alert">Vendor not found</p>}
      <SquareLogoCropDialog
        file={pendingSquareLogoFile}
        onConfirm={async (cropped) => {
          setPendingSquareLogoFile(null);
          await uploadSquareLogo(cropped);
        }}
        onClose={() => setPendingSquareLogoFile(null)}
      />
      <div className="vendor-profile-heading" style={dashboardCards ? { display: "none" } : undefined}>
        {!isOwnVendor ? (
          <PageHistoryLink href="/vendors" className="group inline-flex items-center gap-2" aria-label="Back" data-testid="button-back"><SphereBackButton size={40} /></PageHistoryLink>
        ) : (
          <PageBackButton fallbackHref="/vendors" />
        )}
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-vendor-name">{vendor?.name}</h1>
        </div>
        <div className="ml-auto">
          {(!authUser || canEditVendor) && (
          <Dialog open={editOpen} onOpenChange={tryCloseEdit}>

            <VendorEditFlyout className="vendor-profile-edit" title={t("vendors.editVendor")} logoSrc={vendor?.logoSquareUrl || vendor?.logoUrl || undefined} logoAlt={`${vendor?.name} logo`} onClose={() => tryCloseEdit(false)}>
              <form onSubmit={handleEdit} className="space-y-4">
                <CompanyOperationsChoice vendorId={id} />
<div>
                  <Label>{t("vendors.companyName")}</Label>
                  <Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} data-testid="input-vendor-name" />
                  {isAdmin && renameMatches.length > 0 && (
                    <div
                      role="alert"
                      data-testid="vendor-rename-duplicate-warning"
                      className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                        <div className="flex-1 space-y-1.5">
                          <p className="font-medium">
                            {t("vendors.duplicateWarningTitle", {
                              defaultValue:
                                "This name looks similar to existing vendors.",
                            })}
                          </p>
                          <ul className="space-y-0.5">
                            {renameMatches.map((m) => (
                              <li key={m.id}>
                                {t("vendors.duplicateWarningSuggestion", {
                                  defaultValue: "Did you mean ",
                                })}
                                <Link
                                  href={`/vendors/${m.id}`}
                                  className="font-semibold underline hover:text-amber-700"
                                  data-testid={`link-rename-duplicate-vendor-${m.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {m.name}
                                </Link>
                                ?
                              </li>
                            ))}
                          </ul>
                          <label className="mt-1 flex items-center gap-2 text-amber-900">
                            <Checkbox
                              data-testid="checkbox-confirm-different-vendor-rename"
                              checked={confirmDifferentRename}
                              onCheckedChange={(c) => setConfirmDifferentRename(c === true)}
                            />
                            <span>
                              {t("vendors.duplicateRenameConfirmLabel", {
                                defaultValue:
                                  "I'm sure this is a different vendor — rename it anyway.",
                              })}
                            </span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                  {isAdmin && renameMatchesLoading && renameMatches.length === 0 && editForm.name.trim().length >= 3 && (
                    <p className="mt-1 text-xs text-muted-foreground" data-testid="vendor-rename-match-loading">
                      {t("vendors.duplicateChecking", { defaultValue: "Checking for similar vendors…" })}
                    </p>
                  )}
                </div>
                <div>
                  <Label>{t("vendors.physicalAddress")}</Label>
                  <Input value={editForm.physicalAddress} onChange={(e) => setEditForm({ ...editForm, physicalAddress: e.target.value })} placeholder={t("vendors.addressPlaceholder")} data-testid="input-physical-address" />
                </div>
                <div>
                  <Label>{t("vendors.billingAddress")}</Label>
                  <Input value={editForm.billingAddress} onChange={(e) => setEditForm({ ...editForm, billingAddress: e.target.value })} placeholder={t("vendors.addressPlaceholder")} data-testid="input-billing-address" />
                </div>
                <div>
                  <Label>{t("vendors.businessPhone")}</Label>
                  <Input value={editForm.businessPhone} onChange={(e) => setEditForm({ ...editForm, businessPhone: handlePhoneInput(e.target.value) })} placeholder={t("vendors.businessPhonePlaceholder")} data-testid="input-business-phone" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>{t("vendors.stateTaxId")}</Label>
                    <Input value={editForm.stateTaxId} onChange={(e) => setEditForm({ ...editForm, stateTaxId: e.target.value })} placeholder={t("vendors.stateTaxIdPlaceholder")} data-testid="input-state-tax-id" />
                  </div>
                  <div>
                    <Label>{t("vendors.federalTaxIdEin")}</Label>
                    <Input value={editForm.federalTaxId} onChange={(e) => setEditForm({ ...editForm, federalTaxId: e.target.value })} placeholder={t("vendors.federalTaxIdPlaceholder")} data-testid="input-federal-tax-id" />
                  </div>
                </div>
                <div>
                  <Label>{t("vendors.hoursOfOperation")}</Label>
                  <Input value={editForm.hoursOfOperation} onChange={(e) => setEditForm({ ...editForm, hoursOfOperation: e.target.value })} placeholder={t("vendors.hoursOfOperationPlaceholder")} data-testid="input-hours-of-operation" />
                </div>
                <div>
                  <Label>{t("vendors.aboutUs")}</Label>
                  <Textarea value={editForm.blurb} onChange={(e) => setEditForm({ ...editForm, blurb: e.target.value })} placeholder={t("vendors.aboutUsPlaceholder")} rows={4} data-testid="input-blurb" />
                </div>
                {(!authUser || canEditVendor) && (
                  <div className="space-y-4 pt-2 border-t">
                    <div className="flex items-start gap-4">
                      <div className="w-20 h-20 rounded-md border border-gray-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                        {vendor?.logoUrl ? (
                          <img src={vendor?.logoUrl} alt={`${vendor?.name} logo`} className="w-full h-full object-contain" data-testid="img-edit-vendor-company-logo" />
                        ) : (
                          <ImageIcon className="w-7 h-7 text-gray-300" />
                        )}
                      </div>
                      <div className="flex-1">
                        <div className="text-sm font-medium mb-1">Company Logo</div>
                        <p className="text-xs text-muted-foreground mb-2">PNG, JPG, SVG, or animated GIF. Used in your portal sidebar and on tickets.</p>
                        <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} data-testid="input-logo-file" />
                        <div className="flex gap-2 flex-wrap">
                          <button className="vendor-mini-card-button" type="button" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo} data-testid="button-upload-logo">
                            <Upload className="w-4 h-4" />{uploadingLogo ? "Uploading..." : vendor?.logoUrl ? "Replace Logo" : "Upload Logo"}
                          </button>
                          {vendor?.logoUrl && (
                            <button className="vendor-mini-card-button" type="button" onClick={handleRemoveLogo} data-testid="button-remove-logo">
                              <Trash2 className="w-4 h-4" />Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-4">
                      <div className="w-20 h-20 rounded-md border border-gray-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                        {vendor?.logoSquareUrl ? (
                          <img
                            src={vendor?.logoSquareUrl}
                            alt={`${vendor?.name} square logo`}
                            className="w-full h-full object-contain"
                            data-testid="img-edit-vendor-square-logo"
                          />
                        ) : (
                          <ImageIcon className="w-7 h-7 text-gray-300" />
                        )}
                      </div>
                      <div className="flex-1">
                        <div className="text-sm font-medium mb-1">Square Logo (1:1)</div>
                        <p className="text-xs text-muted-foreground mb-2">
                          PNG, JPG, SVG, or GIF, max 512x512, ideally a 1:1 square image. . Shown at 64×64 in the navigation sidebar.
                        </p>
                        <input
                          ref={squareLogoInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleSquareLogoUpload}
                          data-testid="input-square-logo-file"
                        />
                        <div className="flex gap-2 flex-wrap">
                          <button className="vendor-mini-card-button"
                            type="button"
                            onClick={() => squareLogoInputRef.current?.click()}
                            disabled={uploadingSquareLogo}
                            data-testid="button-upload-square-logo"
                          >
                            <Upload className="w-4 h-4" />
                            {uploadingSquareLogo
                              ? "Uploading..."
                              : vendor?.logoSquareUrl
                                ? "Replace Square Logo"
                                : "Upload Square Logo"}
                          </button>
                          {vendor?.logoSquareUrl && (
                            <button className="vendor-mini-card-button" type="button" onClick={handleRemoveSquareLogo} data-testid="button-remove-square-logo">
                              <Trash2 className="w-4 h-4" />Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <Label>{t("vendors.brandColors")}</Label>
                  <p className="text-xs text-muted-foreground">{t("vendors.brandColorsHelp")}</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs text-muted-foreground">{t("vendors.primary")}</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={editForm.brandPrimaryColor || "#000000"}
                          onChange={(e) => setEditForm({ ...editForm, brandPrimaryColor: e.target.value })}
                          className="h-9 w-12 rounded border border-input cursor-pointer"
                          data-testid="input-brand-primary-color-picker"
                        />
                        <Input
                          value={editForm.brandPrimaryColor}
                          onChange={(e) => setEditForm({ ...editForm, brandPrimaryColor: e.target.value })}
                          placeholder="#1f7ae0"
                          className="flex-1"
                          data-testid="input-brand-primary-color"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">{t("vendors.accentOptional")}</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={editForm.brandAccentColor || "#000000"}
                          onChange={(e) => setEditForm({ ...editForm, brandAccentColor: e.target.value })}
                          className="h-9 w-12 rounded border border-input cursor-pointer"
                          data-testid="input-brand-accent-color-picker"
                        />
                        <Input
                          value={editForm.brandAccentColor}
                          onChange={(e) => setEditForm({ ...editForm, brandAccentColor: e.target.value })}
                          placeholder="#f59e0b"
                          className="flex-1"
                          data-testid="input-brand-accent-color"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <button className="vendor-mini-card-button"
                  type="submit"
                  disabled={updateVendor.isPending || (isAdmin && editForm.name.trim().length >= 3 && (renameMatchesLoading || renameCheckedName !== editForm.name.trim())) || (isAdmin && renameMatches.length > 0 && !confirmDifferentRename)}
                  data-testid="button-submit-edit"
                >
                  {updateVendor.isPending ? t("common.saving") : t("common.saveChanges")}
                </button>
              </form>
            </VendorEditFlyout>
          </Dialog>
          )}
        </div>
      </div>

      {dashboardPanels && <VendorDashboardTabs value={dashboardPanel} onValueChange={setDashboardPanel} />}
      {(dashboardCards || !isOwnVendor) && <Card id="vendor-profile" className="vendor-profile-host" data-testid={dashboardPanels ? "vendor-profile-master-card" : undefined}>
        {(!dashboardPanels || dashboardPanel === "profile") && <CardHeader className="vendor-profile-info-header flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">{profileHeadingFace === "deposit" ? <Landmark className="w-5 h-5" style={{ color: "var(--brand-primary)" }} /> : profileHeadingFace === "transcription" ? <Mic className="w-5 h-5" style={{ color: "var(--brand-primary)" }} /> : <Users className="w-5 h-5" style={{ color: "var(--brand-primary)" }} />}{profileHeadingFace === "deposit" ? "Direct deposit" : profileHeadingFace === "transcription" ? "Transcription policy" : "Vendor Profile"}</CardTitle>
          <div className="vendor-profile-host-actions" style={dashboardPanels && dashboardPanel!=="profile" ? {display:"none"} : undefined}>
            {canEditVendor && <ChatConnectionWizard />}
            {(!authUser || canCompanyTranscription) && <SiteComMiniButton disabled={!authUser || !vendor} icon={<Mic aria-hidden="true" />} active={vendorInfoFace === "transcription"} aria-pressed={vendorInfoFace === "transcription"} aria-label={vendorInfoFace === "transcription" ? "Show vendor information" : "Transcription policy"} title="Transcription policy" data-testid="button-vendor-transcription" onClick={() => showVendorFace("transcription")} />}
            {(!authUser || canCompanyDeposit) && <SiteComMiniButton disabled={!authUser || !vendor} icon={<Landmark aria-hidden="true" />} active={vendorInfoFace === "deposit"} aria-pressed={vendorInfoFace === "deposit"} aria-label={vendorInfoFace === "deposit" ? "Show vendor information" : "Direct deposit"} title="Direct deposit" data-testid="button-vendor-direct-deposit" onClick={() => showVendorFace("deposit")} />}
            {vendorInfoFace !== "info" && <SiteComMiniButton icon={<X aria-hidden="true" />} aria-label="Close and show vendor information" title="Vendor Profile" data-testid="button-vendor-face-close" onClick={() => setVendorInfoFace("info")} />}
          </div>
        </CardHeader>}
        {dashboardPanels ? <>
          <div role="tabpanel" aria-label="Vendor profile" inert={!vendor || undefined} hidden={dashboardPanel!=="profile"} style={{display:dashboardPanel==="profile"?"block":"none"}}>{profilePanel}</div>
          <div role="tabpanel" aria-label="Safety program" hidden={dashboardPanel!=="safety"} style={{display:dashboardPanel==="safety"?"block":"none"}}>{dashboardPanels.safety}</div>
          <div role="tabpanel" aria-label="Service catalog finder" hidden={dashboardPanel!=="catalog"} style={{display:dashboardPanel==="catalog"?"block":"none"}}>{dashboardPanels.catalog}</div>
          <div role="tabpanel" aria-label="Staffing" hidden={dashboardPanel!=="staffing"} style={{display:dashboardPanel==="staffing"?"block":"none"}}>{dashboardPanels.staffing}</div>
          <div role="tabpanel" aria-label="Ticket history" hidden={dashboardPanel!=="history"} style={{display:dashboardPanel==="history"?"block":"none"}}>{dashboardPanels.history}</div>
        </> : profilePanel}
      </Card>}

      {authUser?.role==="partner"&&<PartnerAugmentationSummary vendorId={id}/>}

      {canEditVendor && !dashboardCards && !isOwnVendor && <VendorPartnerRelationshipsCard vendorId={id} />}

      {authUser?.role === "admin" && (
        <div className="flex justify-end">
          <WorkHubMiniCardButton data-tone="red" onClick={handleRemoveVendor} disabled={removeVendor.isPending} data-testid="button-remove-vendor">
            <Trash2 className="w-4 h-4" />{removeVendor.isPending ? "Removing..." : "Remove Vendor"}
          </WorkHubMiniCardButton>
        </div>
      )}





      <PlatformEulaModal open={platformEulaOpen} onOpenChange={setPlatformEulaOpen} />
    </div>
  );
}

function VendorRatingsCard({ vendorId }: { vendorId: number }) {
  const { user: authUser } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();
  const { data: ratingData } = useGetVendorRatings(vendorId, { query: { enabled: Boolean(authUser) && !!vendorId, queryKey: getGetVendorRatingsQueryKey(vendorId) } });
  const data = authUser ? ratingData : undefined;
  const upsert = useUpsertVendorRating();
  const remove = useDeleteVendorRating();
  const isPartnerUser = authUser?.role === "partner" && !!authUser.partnerId;
  const myRating = data?.myRating ?? null;

  const [editing, setEditing] = useState(false);
  const [draftRating, setDraftRating] = useState<number>(0);
  const [draftReview, setDraftReview] = useState<string>("");

  const startEdit = () => {
    setDraftRating(myRating?.rating ?? 0);
    setDraftReview(myRating?.review ?? "");
    setEditing(true);
  };

  const submit = () => {
    if (draftRating < 1 || draftRating > 5) {
      toast({ title: "Pick a rating", description: "Please select 1 to 5 stars before saving.", variant: "destructive" });
      return;
    }
    upsert.mutate(
      { vendorId, data: { rating: draftRating, review: draftReview.trim() || null } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetVendorRatingsQueryKey(vendorId) });
          setEditing(false);
          toast({ title: "Rating saved" });
        },
        onError: (err) => toast({ title: translateApiError(err, t, t("vendors.couldNotSaveRating")), variant: "destructive" }),
      },
    );
  };

  const removeMine = () => {
    if (!myRating) return;
    if (!confirm("Remove your rating for this vendor?")) return;
    remove.mutate(
      { vendorId },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetVendorRatingsQueryKey(vendorId) });
          setEditing(false);
          toast({ title: "Rating removed" });
        },
      },
    );
  };

  const avg = data?.average ?? null;
  const count = data?.count ?? 0;

  return (
    <section className="vendor-profile-ratings" aria-label="Ratings and reviews">
        <div className="vendor-profile-ratings-summary">
          <span>Ratings</span>
          <span className="vendor-profile-ratings-score">
            <StarRating value={avg ?? 0} readOnly size={19} data-testid="vendor-average-rating" />
          </span>
        </div>

        {isPartnerUser && (
          <div className={cn(CARD_INNER_TILE_CLASS, "space-y-3")}>
            <div className="text-sm font-medium">Your rating</div>
            {!editing ? (
              <div className="flex items-center gap-3">
                {myRating ? (
                  <>
                    <StarRating value={myRating.rating} readOnly size={20} />
                    {myRating.review && <span className="text-sm text-muted-foreground line-clamp-1">"{myRating.review}"</span>}
                    <div className="ml-auto mr-2 flex items-center gap-4">
                      <WorkHubMiniCardButton onClick={startEdit} className="px-2" data-testid="button-edit-my-rating"><Pencil className="w-4 h-4" />Edit</WorkHubMiniCardButton>
                      <WorkHubMiniCardButton data-tone="red" onClick={removeMine} data-testid="button-remove-my-rating"><Trash2 className="w-4 h-4" />Remove</WorkHubMiniCardButton>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-muted-foreground">You haven't rated this vendor.</span>
                    <div className="ml-auto"><WorkHubMiniCardButton className="px-2" onClick={startEdit} data-testid="button-add-my-rating"><Plus className="w-4 h-4" />Add Rating</WorkHubMiniCardButton></div>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <StarRating value={draftRating} onChange={setDraftRating} size={28} data-testid="input-rating-stars" />
                  <span className="text-sm text-muted-foreground">{draftRating > 0 ? `${draftRating} of 5` : "Pick a rating"}</span>
                </div>
                <Textarea
                  value={draftReview}
                  onChange={(e) => setDraftReview(e.target.value)}
                  placeholder="Share your experience working with this vendor (optional)."
                  rows={3}
                  data-testid="input-rating-review"
                />
                <div className="flex gap-2">
                  <WorkHubMiniCardButton onClick={submit} disabled={upsert.isPending} data-testid="button-save-rating">
                    <Check className="w-4 h-4" />
                    {upsert.isPending ? "Saving..." : "Save"}
                  </WorkHubMiniCardButton>
                  <div className="w-3" />
                  <WorkHubMiniCardButton onClick={() => setEditing(false)} data-testid="button-cancel-rating">
                    <X className="w-4 h-4" />
                    Cancel
                  </WorkHubMiniCardButton>
                </div>
              </div>
            )}
          </div>
        )}

        <details className="vendor-reviews-list" data-testid="vendor-reviews-list">
          <summary><span>Reviews</span><span>{count}</span></summary>
          <div className="space-y-3 pt-3">
          {data?.items && data.items.length > 0 ? (
            data.items.map((r) => (
              <div key={r.id} className="border-t pt-3" data-testid={`rating-item-${r.id}`}>
                <div className="flex items-center gap-2">
                  <StarRating value={r.rating} readOnly size={16} />
                  <span className="text-sm font-medium">{r.partnerName}</span>
                  <span className="text-xs text-muted-foreground">· {r.userDisplayName}</span>
                  <span className="text-xs text-muted-foreground ml-auto">{new Date(r.updatedAt).toLocaleDateString()}</span>
                </div>
                {r.review && <p className="text-sm whitespace-pre-wrap mt-1">{r.review}</p>}
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No reviews yet.</p>
          )}
          </div>
        </details>
    </section>
  );
}

