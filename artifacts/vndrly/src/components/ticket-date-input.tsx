import { forwardRef, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import "./ticket-detail-surfaces.css";

/** Retain the native date picker; empty fields remain blank until focused. */
export const TicketDateInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function TicketDateInput({ type = "date", value, className = "", ...props }, ref) {
    const empty = !value;
    return <span className="ticket-date-field" data-empty={empty}>
      <input {...props} ref={ref} type={type} value={value} className={`ticket-date-input ${className}`} />
      <CalendarDays className="ticket-date-icon" aria-hidden="true" />
    </span>;
  },
);
