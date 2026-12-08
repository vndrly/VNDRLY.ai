import { forwardRef, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import "./ticket-detail-surfaces.css";

/** Retain the native date picker while making its empty format explicit. */
export const TicketDateInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function TicketDateInput({ type = "date", value, className = "", ...props }, ref) {
    const empty = !value;
    return <span className="ticket-date-field" data-empty={empty}>
      <input {...props} ref={ref} type={type} value={value} className={`ticket-date-input ${className}`} />
      {empty && <span className="ticket-date-hint" aria-hidden="true">{type === "datetime-local" ? "mm/dd/yyyy --:--" : "mm/dd/yyyy"}</span>}
      <CalendarDays className="ticket-date-icon" aria-hidden="true" />
    </span>;
  },
);
