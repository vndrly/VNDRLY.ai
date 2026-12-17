import { useId, useState } from "react";
import { CalendarDays } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { BrandedSelect } from "./chrome";
import "./meeting-date-time-field.css";

const hours = Array.from({ length: 12 }, (_, index) => index + 1);
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));

function dateValue(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
}

type DateTimeFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

export function SingleDateTimeField(props: DateTimeFieldProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return <div className="hub-meeting-datetime-single">
    <MeetingDateTimeField {...props} pickerId={id} open={open} onToggle={() => setOpen(value => !value)} placeholder="" />
    {open && <MeetingDateTimePicker {...props} id={id} align="start" />}
  </div>;
}

export function MeetingDateTimeRange({
  startsAt,
  endsAt,
  onStartChange,
  onEndChange,
}: {
  startsAt: string;
  endsAt: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState<"Starts" | "Ends" | null>(null);
  const start = { label: "Starts", value: startsAt, onChange: onStartChange };
  const end = { label: "Ends", value: endsAt, onChange: onEndChange };
  return (
    <div className="hub-meeting-datetime-pair">
      <MeetingDateTimeField {...start} pickerId={id} open={open === "Starts"}
        onToggle={() => setOpen(open === "Starts" ? null : "Starts")} />
      <MeetingDateTimeField {...end} pickerId={id} open={open === "Ends"}
        onToggle={() => setOpen(open === "Ends" ? null : "Ends")} />
      {open && <MeetingDateTimePicker key={open} id={id} align={open === "Ends" ? "end" : "start"}
        {...(open === "Starts" ? start : end)} />}
    </div>
  );
}

function MeetingDateTimeField({
  label,
  value,
  pickerId,
  open,
  onToggle,
  placeholder = "Choose date",
}: Pick<DateTimeFieldProps, "label" | "value"> & { pickerId: string; open: boolean; onToggle: () => void; placeholder?: string }) {
  const date = value ? new Date(value) : null;
  const display = date?.toLocaleString(undefined, {
    year: "2-digit", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  const fullDate = date?.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="hub-meeting-datetime">
      <span>{label}</span>
      <button type="button" className="hub-branded-field hub-meeting-picker-toggle"
        aria-label={`Choose ${label.toLowerCase()} date and time${fullDate ? `, ${fullDate}` : ""}`}
        title={fullDate} aria-controls={open ? pickerId : undefined} aria-expanded={open} onClick={onToggle}>
        <span data-placeholder={!display}>{display || placeholder}</span>
        <CalendarDays aria-hidden="true" />
      </button>
    </div>
  );
}

function MeetingDateTimePicker({ id, align, label, value, onChange }: DateTimeFieldProps & { id: string; align: "start" | "end" }) {
  const [date, time = "09:00"] = value.split("T");
  const [hour, minute] = time.split(":");
  const selectedDay = date ? new Date(date + "T12:00") : undefined;
  const period = Number(hour) < 12 ? "AM" : "PM";
  const displayHour = Number(hour) % 12 || 12;

  function changeTime(nextHour: number, nextMinute: string, nextPeriod: string) {
    const hour24 = (nextHour % 12) + (nextPeriod === "PM" ? 12 : 0);
    onChange(`${date}T${String(hour24).padStart(2, "0")}:${nextMinute}`);
  }

  return (
    <section id={id} className="hub-meeting-picker" data-align={align} aria-label={`${label} date and time picker`}>
      <DayPicker mode="single" selected={selectedDay} defaultMonth={selectedDay}
        onSelect={day => { if (day) onChange(`${dateValue(day)}T${time}`); }} />
      <div className="hub-meeting-picker-time">
        <label>Hour<BrandedSelect disabled={!date} value={displayHour} onChange={event => changeTime(Number(event.target.value), minute, period)}>
          {hours.map(item => <option key={item} value={item}>{item}</option>)}
        </BrandedSelect></label>
        <label>Minute<BrandedSelect disabled={!date} value={minute} onChange={event => changeTime(displayHour, event.target.value, period)}>
          {minutes.map(item => <option key={item} value={item}>{item}</option>)}
        </BrandedSelect></label>
        <label>AM or PM<BrandedSelect disabled={!date} value={period} onChange={event => changeTime(displayHour, minute, event.target.value)}>
          <option>AM</option><option>PM</option>
        </BrandedSelect></label>
      </div>
    </section>
  );
}
