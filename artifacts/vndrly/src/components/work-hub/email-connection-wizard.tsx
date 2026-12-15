import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { useQueryClient } from "@tanstack/react-query";
import { useBrand } from "@/hooks/use-brand";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import "./email-connection-wizard.css";
import { WorkHubMiniCardButton as Button } from "./chrome";
import { ProviderLogo } from "./provider-logo";
import { connectorRequest, useAccounts } from "./connector-client";

export function EmailConnectionWizard({ mini = false }: { mini?: boolean } = {}) {
  const brand = useBrand(), accounts = useAccounts(), cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<"outlook" | "gmail">();
  const [attempt, setAttempt] = useState<{ id: string; url: string }>();
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  function reset() { setProvider(undefined); setAttempt(undefined); setWaiting(false); setBusy(false); setConnected(false); setError(""); }
  useEffect(() => {
    if (!open || !waiting || !attempt) return;
    const controller = new AbortController();
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        const result = await connectorRequest(`/attempts/${attempt!.id}`, undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (result.status === "connected") {
          setConnected(true); setWaiting(false);
          void cache.invalidateQueries({ queryKey: ["comms-accounts"] });
          void cache.invalidateQueries({ queryKey: ["personal-calendar"] });
        } else if (result.status === "failed") {
          setError(result.error?.replaceAll("_", " ") || "Connection failed. Please try again."); setWaiting(false);
        }
      } catch (e) { if (!controller.signal.aborted) { setError((e as Error).message); setWaiting(false); } }
      finally { checking = false; }
    }
    void check();
    const timer = setInterval(() => void check(), 2000);
    const timeout = setTimeout(() => { setWaiting(false); setError("Sign-in timed out. Please try again."); }, 600000);
    return () => { controller.abort(); clearInterval(timer); clearTimeout(timeout); };
  }, [open, waiting, attempt, cache]);
  async function connect(selected: "outlook" | "gmail") {
    setProvider(selected); setBusy(true); setError("");
    try {
      const result = await connectorRequest(`/${selected}/connect`, {});
      const url = new URL(result.authorizationUrl);
      const host = selected === "outlook" ? "login.microsoftonline.com" : "accounts.google.com";
      if (url.protocol !== "https:" || url.hostname !== host) throw new Error("Invalid authorization address.");
      setAttempt({ id: result.id, url: url.href });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    {mini ? <SiteComMiniButton icon={<Mail aria-hidden />} aria-label="Connect account" title="Connect account" onClick={() => { reset(); setOpen(true); }}/> : <Button onClick={() => { reset(); setOpen(true); }}><Mail aria-hidden className="h-4 w-4" /> Connect account</Button>}
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) reset(); }}>
      <DialogContent bare hideClose className="hub-form-dialog hub-email-connection-dialog" accentHeaderStyle={{ display: "none" }} footerContent={<>
        {provider && <Button disabled={busy} onClick={reset}>{connected ? "Connect another account" : "Choose another provider"}</Button>}
        <Button onClick={() => { setOpen(false); reset(); }}>Close</Button>
      </>}>
        <header className="hub-email-connection-heading">
          <div><Mail aria-hidden style={{ color: brand.primary }}/><DialogTitle>{connected ? "Account connected" : "Connect account"}</DialogTitle></div>
          <DialogDescription>{connected ? "Your email account is ready to use in Work Hub." : "Choose your provider, then sign in securely. No server settings needed."}</DialogDescription>
        </header>
        <div className="hub-email-connection-body">
          {!provider && <>
            <div className="flex flex-wrap gap-3">{(["outlook", "gmail"] as const).map(p => <Button key={p} disabled={accounts.isPending || accounts.isError || accounts.data?.configured[p] === false} onClick={() => void connect(p)}><ProviderLogo provider={p} />{p === "outlook" ? "Outlook / Microsoft 365" : "Google / Gmail"}</Button>)}</div>
            <p className="text-sm text-muted-foreground">Connects email and read-only access to your default calendar. Reconnect an existing account to approve calendar access.</p>
            {accounts.data && (["outlook", "gmail"] as const).filter(p => accounts.data.configured[p] === false).map(p => <p key={p} className="text-sm">{p === "outlook" ? "Outlook" : "Gmail"} connection is not configured yet.</p>)}
            {accounts.data?.accounts.filter(a => ["outlook", "gmail"].includes(a.provider)).map(a => <div key={a.id} className="flex items-center gap-2 text-sm"><ProviderLogo provider={a.provider}/><span>{a.label} · {a.status === "connected" ? "Connected" : "Reconnect required"}</span></div>)}
          </>}
          {busy && <p role="status">Preparing secure sign-in…</p>}
          {attempt && !connected && <>
            <a className="vendor-mini-card-button inline-flex items-center gap-2" href={attempt.url} target="_blank" rel="noopener noreferrer" onClick={() => { setError(""); setWaiting(true); }}><ProviderLogo provider={provider!}/>Continue to {provider === "outlook" ? "Microsoft" : "Google"}</a>
            <p className="text-sm" role="status">{waiting ? "Finish sign-in in the provider window. This updates automatically." : "Your provider will ask you to approve email access."}</p>
          </>}
          {(error || accounts.error) && <p role="alert">{error || accounts.error?.message}</p>}
          {connected && <p role="status">{provider === "outlook" ? "Outlook" : "Gmail"} connected successfully.</p>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
