import { BrandedCheckbox } from "@/components/branded-checkbox";

export function MeetingRequirements({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="hub-meeting-requirements">
      <label>
        Mandatory / acknowledgement required
        <BrandedCheckbox checked={checked} onCheckedChange={value => onChange(value === true)} />
      </label>
    </div>
  );
}
