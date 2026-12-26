import { useState, type CSSProperties } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BrandedInput } from "@/components/work-hub/chrome";
import { CalendarDays } from "lucide-react";

/** Date-only payroll value, presented with the existing shared calendar and field. */
export function PayrollDatePicker({ id, label, value, onChange, min, max, iconColor, fieldStyle }: { id: string; label: string; value: string; onChange: (value: string) => void; min?: string; max?: string; iconColor?: string; fieldStyle?: CSSProperties }) {
  const [open, setOpen] = useState(false);
  const selected = value ? new Date(`${value}T12:00:00`) : undefined;
  return <Popover open={open} onOpenChange={setOpen}>
    <span className="hub-branded-select-wrap"><PopoverTrigger asChild><BrandedInput style={fieldStyle} id={id} data-testid={id} aria-label={label} type="text" readOnly value={selected?.toLocaleDateString() ?? ""}
      onKeyDown={event => { if (["Backspace", "Delete"].includes(event.key)) { event.preventDefault(); onChange(""); } else if (["Enter", " ", "ArrowDown"].includes(event.key)) { event.preventDefault(); setOpen(true); } }} /></PopoverTrigger><CalendarDays aria-hidden="true" className="hub-branded-select-arrow" style={iconColor ? { color: iconColor } : undefined} /></span>
    <PopoverContent align="start" aria-label={label}><Calendar mode="single" selected={selected} defaultMonth={selected} disabled={day => Boolean((min && day < new Date(`${min}T00:00:00`)) || (max && day > new Date(`${max}T23:59:59`)))} onSelect={day => {
      if (!day) return;
      onChange(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`);
      setOpen(false);
    }} /></PopoverContent>
  </Popover>;
}
