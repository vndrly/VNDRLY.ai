import { useEffect, useState } from "react";
import { Mail, MessageSquare, Users } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { useQueryClient } from "@tanstack/react-query";
import { useBrand } from "@/hooks/use-brand";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import "./email-connection-wizard.css";
import { WorkHubMiniCardButton as Button } from "./chrome";
import { ProviderLogo, type CommunicationProvider } from "./provider-logo";
import { connectorRequest, useAccounts } from "./connector-client";

const providers = {
  outlook: { label: "Outlook / Microsoft 365", continue: "Microsoft", host: "login.microsoftonline.com", success: "Outlook connected successfully.", missing: "Outlook connection is not configured yet." },
  gmail: { label: "Google / Gmail", continue: "Google", host: "accounts.google.com", success: "Gmail connected successfully.", missing: "Gmail connection is not configured yet." },
  teams: { label: "Microsoft Teams", continue: "Microsoft", host: "login.microsoftonline.com", success: "Teams connected successfully.", missing: "Teams connection is not configured yet." },
  slack: { label: "Slack", continue: "Slack", host: "slack.com", success: "Slack connected successfully.", missing: "Slack connection is not configured yet." },
} as const;

function AccountConnectionWizard({ mini = false, choices, launcher, description, note, ready, approve, icon }: { mini?: boolean; choices: readonly CommunicationProvider[]; launcher: string; description: string; note: string; ready: string; approve: string; icon: "mail" | "chat" }) {
  const brand = useBrand(), accounts = useAccounts(), cache = useQueryClient();
  const mark = icon === "mail" ? <Mail aria-hidden className="h-4 w-4" /> : <Users aria-hidden className="h-4 w-4" />;
  const headingMark = icon === "mail" ? <Mail aria-hidden style={{ color: brand.primary }} /> : <MessageSquare aria-hidden style={{ color: brand.primary }} />;
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<CommunicationProvider>();
  const [attempt, setAttempt] = useState<{ id: string; url: string }>();
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const selected = provider ? providers[provider] : undefined;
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
  async function connect(selectedProvider: CommunicationProvider) {
    setProvider(selectedProvider); setBusy(true); setError("");
    try {
      const result = await connectorRequest(`/${selectedProvider}/connect`, {});
      const url = new URL(result.authorizationUrl);
      if (url.protocol !== "https:" || url.hostname !== providers[selectedProvider].host) throw new Error("Invalid authorization address.");
      setAttempt({ id: result.id, url: url.href });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    {mini ? <SiteComMiniButton icon={mark} aria-label={launcher} title={launcher} onClick={() => { reset(); setOpen(true); }}/> : <Button onClick={() => { reset(); setOpen(true); }}>{mark} {launcher}</Button>}
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) reset(); }}>
      <DialogContent bare hideClose className="hub-form-dialog hub-email-connection-dialog" accentHeaderStyle={{ display: "none" }} footerContent={<>
        {provider && <Button disabled={busy} onClick={reset}>{connected ? "Connect another account" : "Choose another provider"}</Button>}
        <Button onClick={() => { setOpen(false); reset(); }}>Close</Button>
      </>}>
        <header className="hub-email-connection-heading">
          <div>{headingMark}<DialogTitle>{connected ? "Account connected" : launcher}</DialogTitle></div>
          <DialogDescription>{connected ? ready : description}</DialogDescription>
        </header>
        <div className="hub-email-connection-body">
          {!provider && <>
            <div className="flex flex-wrap gap-3">{choices.map(choice => <Button key={choice} disabled={accounts.isPending || accounts.isError || accounts.data?.configured[choice] === false} onClick={() => void connect(choice)}><ProviderLogo provider={choice} />{providers[choice].label}</Button>)}</div>
            <p className="text-sm text-muted-foreground">{note}</p>
            {accounts.data && choices.filter(choice => accounts.data.configured[choice] === false).map(choice => <p key={choice} className="text-sm">{providers[choice].missing}</p>)}
            {accounts.data?.accounts.filter(account => choices.includes(account.provider)).map(account => <div key={account.id} className="flex items-center gap-2 text-sm"><ProviderLogo provider={account.provider}/><span>{account.label} · {account.status === "connected" ? "Connected" : "Reconnect required"}</span></div>)}
          </>}
          {busy && <p role="status">Preparing secure sign-in…</p>}
          {attempt && !connected && <>
            <a className="vendor-mini-card-button inline-flex items-center gap-2" href={attempt.url} target="_blank" rel="noopener noreferrer" onClick={() => { setError(""); setWaiting(true); }}><ProviderLogo provider={provider!}/>Continue to {selected!.continue}</a>
            <p className="text-sm" role="status">{waiting ? "Finish sign-in in the provider window. This updates automatically." : approve}</p>
          </>}
          {(error || accounts.error) && <p role="alert">{error || accounts.error?.message}</p>}
          {connected && selected && <p role="status">{selected.success}</p>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

export function EmailConnectionWizard({ mini = false }: { mini?: boolean } = {}) {
  return <AccountConnectionWizard mini={mini} choices={["outlook", "gmail"]} launcher="Connect account" description="Choose your provider, then sign in securely. No server settings needed." note="Connects email and read-only access to your default calendar. Reconnect an existing account to approve calendar access." ready="Your email account is ready to use in Work Hub." approve="Your provider will ask you to approve email access." icon="mail" />;
}

export function ChatConnectionWizard() {
  return <AccountConnectionWizard mini choices={["teams", "slack"]} launcher="Connect Teams and Slack" description="Choose Teams or Slack, then sign in securely." note="Shows the accounts already signed in. Add another account any time." ready="Your Teams or Slack account is ready to use in Work Hub." approve="Your provider will ask you to approve access." icon="chat" />;
}
