import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { formatPhone } from "@/lib/utils";
import "./staffing-summary-list.css";

export type StaffingSummary = {
  id: string | number;
  name: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  enrollment: ReactNode;
  remove?: ReactNode;
  action?: ReactNode;
  onOpen: () => void;
};

/** Compact, read-only roster summaries; changes belong in the employee profile. */
export default function StaffingSummaryList({ people, emptyText = "No employees added yet", showEmptyColumns = false }: {
  people: StaffingSummary[];
  emptyText?: string;
  showEmptyColumns?: boolean;
}) {
  const empty = people.length === 0;
  if (empty && !showEmptyColumns) return <p className="staffing-summary-empty">{emptyText}</p>;
  return <div className={empty ? "staffing-summary-list staffing-summary-list--empty" : "staffing-summary-list"} role="table" aria-label="Staffing summaries">
    <div className="staffing-summary-heading" role="row">
      {["Name", "Email", "Phone", "Role", "Sent Invite"].map(label => <span key={label} role="columnheader">{label}</span>)}
      <span role="columnheader" aria-label="Remove">
        {empty && <Trash2 className="staffing-summary-remove-heading" aria-hidden="true" />}
      </span>
    </div>
    {empty && <div role="row"><div className="staffing-summary-empty" role="cell" aria-colspan={6}>{emptyText}</div></div>}
    {people.map(person => <div className="staffing-summary-row" role="row" key={person.id}>
      <span className="staffing-summary-name" role="cell"><button type="button" onClick={person.onOpen}>{person.name}</button></span>
      <span role="cell" data-label="Email" className="staffing-summary-email">{person.email || "—"}</span>
      <span role="cell" data-label="Phone">{person.phone ? formatPhone(person.phone) : "—"}</span>
      <span role="cell" data-label="Role">{person.role}{person.action && <div>{person.action}</div>}</span>
      <span role="cell" data-label="Sent Invite">{person.enrollment}</span>
      <span role="cell" className="staffing-summary-remove">{person.remove}</span>
    </div>)}
  </div>;
}
