import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { GateRecordFlag } from "@/lib/gate-record-flags";

/** Shared crossing/arrival layout; quick controls stay outside the record opener. */
export function GateTrafficRecord({ name, description, status, flags = [], footer, action, children, onOpen, overdue = false, className = "", testId, compact = false, company, plate, actionsBelow = false }: {
  compact?: boolean; company?: string; plate?: string; actionsBelow?: boolean;
  name: string; description?: string; status: ReactNode; footer?: ReactNode;
  action?: ReactNode; children?: ReactNode; onOpen: () => void; overdue?: boolean;
  className?: string; testId?: string; flags?: GateRecordFlag[];
}) {
  if (compact) { const record = <button type="button" className={`gate-traffic-record gate-compact-record ${className}`} data-overdue={overdue} onClick={onOpen} data-testid={testId}>
    <span className="gate-compact-identity"><span><strong>{name}</strong>{company && <span> · {company}</span>}</span><span className="gate-compact-plate">{plate}{flags.length > 0 && <AlertTriangle size={14} aria-label="Flagged visit" />}</span></span>
    <span className="gate-compact-times">{children}</span>
    {footer && <span className="text-xs text-muted-foreground">{footer}</span>}
  </button>; return action ? actionsBelow ? <div className="gate-traffic-record gate-compact-actions-below" data-overdue={overdue}>{record}<div className="gate-traffic-footer">{action}</div></div> : <div className="gate-compact-with-action">{record}{action}</div> : record; }
  return <div className={`gate-traffic-record ${className}`} data-overdue={overdue}>
    <button type="button" className="gate-record-link gate-arrival-record" onClick={onOpen} data-testid={testId}>
      <span className="flex items-center justify-between gap-2"><span className="font-semibold">{name}</span><span className="gate-traffic-status">{status}</span></span>
      {description && <span className="text-xs text-muted-foreground">{description}</span>}
      {children}
    </button>
    {(flags.length > 0 || footer || action) && <div className="gate-traffic-footer"><span className="gate-traffic-summary">
      {flags.map(flag => <span className="gate-traffic-flag" key={flag.key} title={flag.title} data-flag={flag.key}><AlertTriangle aria-hidden="true" />{flag.label}</span>)}
      {footer}
    </span>{action}</div>}
  </div>;
}
