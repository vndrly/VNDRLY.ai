import { ModalDismissButton } from "@/components/modal-dismiss-button";
import { Label } from "@/components/ui/label";
import { PayrollDatePicker } from "@/components/payroll-date-picker";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandedInput, WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { SiteComSelect } from "@/components/work-hub/sitecom-select";
import { useAuth } from "@/hooks/use-auth";
import { parseExactDecimal, multiplyExact, roundExact, formatExact, addExact } from "@workspace/db/format";
type InvoiceTemplate = { id: string; name: string; data: { partnerId?: number; lines: { description: string; quantity: string; unit?: string; unitPrice: string; taxable: boolean; taxState?: string; taxRate: string }[] } };
type Line = { description: string; quantity: string; unit: string; unitPrice: string; taxable: boolean; taxState: string; taxPercent: string };
const blankLine = (): Line => ({ description: "", quantity: "1", unit: "", unitPrice: "", taxable: false, taxState: "", taxPercent: "0" });
const field = { width: "100%", boxSizing: "border-box", height: 36, minHeight: 36, borderRadius: 999, border: "2px solid var(--brand-primary)", padding: "4px 12px", background: "#303236", color: "#ececec", font: "400 14px/20px Inter,sans-serif" } as const;
const label = { display: "grid", gap: 0, minWidth: 0 };
export function ManualInvoiceCreator({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<{ id: number; name: string }[]>([]), [vendors, setVendors] = useState<{ id: number; name: string }[]>([]);
  const [vendorId, setVendorId] = useState(""), [partnerId, setPartnerId] = useState(""), [ticketNumber, setTicketNumber] = useState(""), [invoiceNumber, setInvoiceNumber] = useState(""), [invoiceDate, setInvoiceDate] = useState(""), [dueDate, setDueDate] = useState("");
  const [lines, setLines] = useState<Line[]>([blankLine()]), [operationId, setOperationId] = useState(""), [error, setError] = useState(""), [saving, setSaving] = useState(false);
  useEffect(() => { if (!open) return; setOperationId(crypto.randomUUID()); setPartnerId(""); setVendorId(user?.vendorId ? String(user.vendorId) : ""); setInvoiceNumber(""); setTicketNumber(""); setInvoiceDate(""); setDueDate(""); setLines([blankLine()]); setError(""); }, [open]);
  useEffect(() => {
    if (!open) return; const controller = new AbortController();
    async function load(url: string) { const response = await fetch(url, { credentials: "include", signal: controller.signal }); const body = await response.json(); if (!response.ok) throw Error(body.error || "Invoice details could not be loaded"); return Array.isArray(body) ? body : body.items || body.partners || body.vendors || []; }
    load("/api/partners").then(setCustomers).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    if (user?.role === "admin") load("/api/vendors").then(setVendors).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [open, user?.role]);
  const [ticketTax, setTicketTax] = useState<{ available: boolean; label: string; rate?: string; state?: string } | null>(null);
  const [taxLookupState, setTaxLookupState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const hasTaxableLine = lines.some(line => line.taxable);
  useEffect(() => {
    setTicketTax(null);
    if (!open || !ticketNumber || !hasTaxableLine) { setTaxLookupState("idle"); return; }
    setTaxLookupState("loading"); const controller = new AbortController();
    fetch(`/api/invoice-ticket-tax/${ticketNumber}?${new URLSearchParams({ ...(user?.role === "admin" && vendorId ? { vendorId } : {}), ...(invoiceDate ? { date: invoiceDate } : {}) })}`, { credentials: "include", signal: controller.signal }).then(async response => {
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Tax lookup unavailable");
      setTicketTax(body); setTaxLookupState(body.available ? "ready" : "unavailable");
    }).catch(() => { if (!controller.signal.aborted) setTaxLookupState("unavailable"); });
    return () => controller.abort();
  }, [open, ticketNumber, vendorId, user?.role, hasTaxableLine, invoiceDate]);
  function lineTax(line: Line) { return line.taxable && ticketTax?.available ? { taxRate: ticketTax.rate!, taxState: ticketTax.state || "" } : { taxRate: String(Number(line.taxPercent) / 100), taxState: line.taxState }; }
  const [ticketOptions, setTicketOptions] = useState<{ id: number; number: string }[]>([]);
  useEffect(() => {
    if (!open) return; setTicketOptions([]); const controller = new AbortController();
    fetch(`/api/invoice-ticket-options${user?.role === "admin" && vendorId ? `?vendorId=${vendorId}` : ""}`, { credentials: "include", signal: controller.signal }).then(async response => {
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Tickets could not be loaded"); setTicketOptions(body.items);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [open, vendorId, user?.role]);
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [templateId, setTemplateId] = useState(""), [templateName, setTemplateName] = useState(""), [savingTemplate, setSavingTemplate] = useState(false), [templateMessage, setTemplateMessage] = useState("");
  useEffect(() => { if (!open) return; setTemplateId(""); setTemplateName(""); setTemplateMessage(""); setTemplates([]);
    const controller = new AbortController();
    fetch(`/api/invoice-templates${user?.role === "admin" && vendorId ? `?vendorId=${vendorId}` : ""}`, { credentials: "include", signal: controller.signal }).then(async response => {
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Templates could not be loaded"); setTemplates(body.items);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [open, vendorId, user?.role]);
  function loadTemplate(id: string) {
    setTemplateId(id); setTemplateMessage(""); const template = templates.find(item => item.id === id);
    if (!template) { setTemplateName(""); return; }
    setTemplateName(template.name); setPartnerId(template.data.partnerId ? String(template.data.partnerId) : "");
    setLines(template.data.lines.map(line => ({ ...line, unit: line.unit || "", taxState: line.taxState || "", taxPercent: String(Number(line.taxRate) * 100) })));
  }
  async function saveTemplate() {
    if (savingTemplate) return; setSavingTemplate(true); setError(""); setTemplateMessage("");
    try {
      const response = await fetch("/api/invoice-templates", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: templateId || crypto.randomUUID(), name: templateName, ...(vendorId ? { vendorId: Number(vendorId) } : {}), data: { ...(partnerId ? { partnerId: Number(partnerId) } : {}), lines: lines.map(line => ({ description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, taxable: line.taxable, ...(lineTax(line).taxState ? { taxState: lineTax(line).taxState.toUpperCase() } : {}), taxRate: lineTax(line).taxRate })) } }) });
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Template could not be saved");
      setTemplates(current => [...current.filter(item => item.id !== body.id), body].sort((a, b) => a.name.localeCompare(b.name))); setTemplateId(body.id); setTemplateName(body.name); setTemplateMessage("Template saved.");
    } catch (error) { setError(error instanceof Error ? error.message : "Template could not be saved"); } finally { setSavingTemplate(false); }
  }
  const update = (index: number, key: keyof Line, value: string | boolean) => setLines(current => current.map((line, i) => i === index ? { ...line, [key]: value } : line));
  function lineAmount(line: Line) {
    if (line.taxable && ticketNumber && taxLookupState === "loading") return "—";
    try {
      const amount = roundExact(multiplyExact(parseExactDecimal(line.quantity), parseExactDecimal(line.unitPrice)), { scale: 2, rounding: "half_away_from_zero" });
      const tax = line.taxable ? roundExact(multiplyExact(amount, parseExactDecimal(lineTax(line).taxRate)), { scale: 2, rounding: "half_away_from_zero" }) : parseExactDecimal("0");
      const text = formatExact(addExact(amount, tax)); return text.includes(".") ? text.padEnd(text.indexOf(".") + 3, "0") : text + ".00";
    } catch { return "—"; }
  }
  async function create() {
    if (saving) return; setSaving(true); setError("");
    try {
      const response = await fetch("/api/invoices/manual", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operationId, ...(vendorId ? { vendorId: Number(vendorId) } : {}), partnerId: Number(partnerId), invoiceNumber, ...(ticketNumber ? { ticketId: Number(ticketNumber), ticketNumber: ticketOptions.find(ticket => ticket.id === Number(ticketNumber))?.number } : {}), invoiceDate, ...(dueDate ? { dueDate } : {}), lines: lines.map(line => ({ description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, lineType: "other", taxable: line.taxable, ...(lineTax(line).taxState ? { taxState: lineTax(line).taxState.toUpperCase() } : {}), taxRate: lineTax(line).taxRate })) }) });
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Invoice could not be created"); onCreated(body.id);
    } catch (error) { setError(error instanceof Error ? error.message : "Invoice could not be created"); } finally { setSaving(false); }
  }
  return <Dialog open={open} onOpenChange={value => { if (!value && !saving) onClose(); }}><DialogContent hideClose dismissDisabled={saving} footerContent={<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, width: "100%" }}><WorkHubMiniCardButton onClick={() => setLines(current => [...current, blankLine()])}>Add line</WorkHubMiniCardButton><div style={{ display: "flex", gap: 8 }}><ModalDismissButton disabled={saving} onClick={onClose} /><WorkHubMiniCardButton style={{ height: 32, minHeight: 32, font: "400 12px/16px Inter,sans-serif" }} disabled={saving} onClick={() => void create()}>{saving ? "Creating…" : "Create invoice"}</WorkHubMiniCardButton><WorkHubMiniCardButton disabled={savingTemplate} onClick={() => void saveTemplate()}>{savingTemplate ? "Saving…" : "Save template"}</WorkHubMiniCardButton></div></div>}><DialogHeader><DialogTitle>Create invoice</DialogTitle></DialogHeader>
    <div style={{ display: "grid", gap: 12 }}>
      {user?.role === "admin" && <Label style={label}>Invoice company<SiteComSelect style={field} aria-label="Invoice company" value={vendorId} onChange={event => setVendorId(event.target.value)}><option value="">Choose company</option>{vendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</SiteComSelect></Label>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}>
        <Label style={label}>Saved templates<SiteComSelect style={field} aria-label="Saved templates" value={templateId} onChange={event => loadTemplate(event.target.value)}><option value="">Choose template</option>{templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</SiteComSelect></Label>
        <Label style={label}>Template name<BrandedInput style={field} aria-label="Template name" value={templateName} onChange={event => setTemplateName(event.target.value)} /></Label>
      </div>
      <Label style={label}>Customer<SiteComSelect style={field} aria-label="Customer" value={partnerId} onChange={event => setPartnerId(event.target.value)}><option value="">Choose customer</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</SiteComSelect></Label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}><Label style={label}>Invoice number<BrandedInput style={field} aria-label="Invoice number" placeholder="Automatic" value={invoiceNumber} onChange={event => setInvoiceNumber(event.target.value)} /></Label><Label style={label}>Ticket number<SiteComSelect style={field} aria-label="Ticket number" value={ticketNumber} onChange={event => setTicketNumber(event.target.value)}><option value="">None</option>{ticketOptions.map(ticket => <option key={ticket.id} value={ticket.id}>{ticket.number}</option>)}</SiteComSelect></Label></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12 }}><Label style={label}>Invoice date<PayrollDatePicker fieldStyle={field} id="manual-invoiceDate" label="Invoice date" iconColor="#ececec" value={invoiceDate} onChange={setInvoiceDate} /></Label><Label style={label}>Due date<PayrollDatePicker fieldStyle={field} id="manual-dueDate" label="Due date" iconColor="#ececec" value={dueDate} onChange={setDueDate} /></Label></div>
      {lines.map((line, index) => <fieldset key={index} style={{ display: "grid", gap: 12, margin: 0, padding: 12, minWidth: 0, border: "2px solid var(--brand-primary)", borderRadius: 12 }}><legend style={{ font: "700 17px/22px Inter,sans-serif" }}>Line {index + 1}</legend>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", alignItems: "end", gap: 12 }}>
        <Label style={label}>Description<BrandedInput style={field} aria-label={`Description ${index + 1}`} value={line.description} onChange={event => update(index, "description", event.target.value)} /></Label>
          <Label style={{ display: "flex", alignItems: "center", gap: 8, height: 36, whiteSpace: "nowrap" }}><input type="checkbox" checked={line.taxable} onChange={event => update(index, "taxable", event.target.checked)} />Taxable</Label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 12 }}>{([['quantity','Quantity'],['unit','Unit'],['unitPrice','Unit rate']] as const).map(([key, text]) => <Label style={label} key={key}>{text}{key === "unit" ? <SiteComSelect style={field} aria-label={`Unit ${index + 1}`} value={line.unit} onChange={event => update(index, "unit", event.target.value)}><option value="">Choose unit</option>{["Each", "Hours", "Days", "Weeks", "Months", "Gallons", "Barrels", "Liters", "Pounds", "Tons", "Kilograms", "Feet", "Meters", "Square feet", "Square meters", "Cubic feet", "Cubic yards", "Cubic meters", "Miles", "Kilometers", "Loads", "Trips", "Jobs"].map(unit => <option key={unit} value={unit}>{unit}</option>)}{line.unit && !["Each", "Hours", "Days", "Weeks", "Months", "Gallons", "Barrels", "Liters", "Pounds", "Tons", "Kilograms", "Feet", "Meters", "Square feet", "Square meters", "Cubic feet", "Cubic yards", "Cubic meters", "Miles", "Kilometers", "Loads", "Trips", "Jobs"].includes(line.unit) && <option value={line.unit}>{line.unit}</option>}</SiteComSelect> : <BrandedInput style={field} aria-label={`${text} ${index + 1}`} value={line[key]} onChange={event => update(index, key, event.target.value)} />}</Label>)}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", alignItems: "end", gap: 12 }}>
          <Label style={label}>Tax rate (%)<BrandedInput style={field} aria-label={`Tax rate ${index + 1}`} title={ticketTax?.label} readOnly={Boolean(ticketNumber && taxLookupState !== "unavailable")} value={ticketTax?.available ? formatExact(multiplyExact(parseExactDecimal(ticketTax.rate!), parseExactDecimal("100"))) : ticketNumber && taxLookupState === "loading" ? "" : line.taxPercent} onChange={event => update(index, "taxPercent", event.target.value)} /></Label>
          <Label style={label}>Tax state<BrandedInput style={field} aria-label={`Tax state ${index + 1}`} title={ticketTax?.label} readOnly={Boolean(ticketNumber && taxLookupState !== "unavailable")} maxLength={2} value={ticketTax?.available ? ticketTax.state || "" : ticketNumber && taxLookupState === "loading" ? "" : line.taxState} onChange={event => update(index, "taxState", event.target.value.toUpperCase())} /></Label>
          <Label style={label}>Amount<BrandedInput style={field} aria-label={`Amount ${index + 1}`} readOnly value={lineAmount(line) === "—" ? "" : `$${lineAmount(line)}`} /></Label>
        </div>
        {line.taxable && ticketNumber && taxLookupState === "loading" && <p role="status">Looking up tax jurisdiction…</p>}
        {line.taxable && ticketNumber && taxLookupState === "unavailable" && <p role="status">The official tax jurisdiction could not be resolved for this work location.</p>}
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>{lines.length > 1 && <WorkHubMiniCardButton onClick={() => setLines(current => current.filter((_, i) => i !== index))}>Remove line</WorkHubMiniCardButton>}</div>
      </fieldset>)}
      {templateMessage && <p role="status">{templateMessage}</p>}
      {error && <p role="alert">{error}</p>}
    </div></DialogContent></Dialog>;
}
