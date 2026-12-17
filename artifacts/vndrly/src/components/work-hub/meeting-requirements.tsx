import { BrandedCheckbox } from "@/components/branded-checkbox";

export function MeetingRequirements({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="hub-meeting-requirements">
      <label>
        <BrandedCheckbox checked={checked} onCheckedChange={value => onChange(value === true)} />
        Mandatory / acknowledgement required
      </label>
    </div>
  );
}
