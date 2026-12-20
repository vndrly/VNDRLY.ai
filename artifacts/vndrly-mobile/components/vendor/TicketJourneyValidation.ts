/** Mirrors the source form's required/min/max/step/date browser constraints. */
export function ticketJourneyFieldError(field: {
  required?: boolean;
  value?: string;
  type?: string;
  min?: string;
  max?: string;
  step?: string;
}) {
  if (!field.required) return undefined;
  if (!field.value) return "Please fill out this field.";
  if (field.type === "number") {
    const n = Number(field.value);
    if (
      !Number.isFinite(n) ||
      n < Number(field.min) ||
      n > Number(field.max) ||
      Math.abs(n * 100 - Math.round(n * 100)) > 0.000001
    )
      return `Enter an amount between ${field.min} and ${field.max} in increments of ${field.step}.`;
  }
  if (field.type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(field.value)) return "Enter a valid date.";
    const date = new Date(`${field.value}T12:00:00`);
    if (
      !Number.isFinite(date.getTime()) ||
      date.getFullYear() !== Number(field.value.slice(0, 4)) ||
      date.getMonth() + 1 !== Number(field.value.slice(5, 7)) ||
      date.getDate() !== Number(field.value.slice(8, 10))
    )
      return "Enter a valid date.";
  }
  return undefined;
}
