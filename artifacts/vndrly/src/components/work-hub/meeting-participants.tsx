import { BrandedCheckbox } from "@/components/branded-checkbox";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { BrandedInput } from "./chrome";
import { workHubRequest } from "@/lib/work-hub-client";

const peopleSchema = z.array(
  z.object({
    id: z.number().int().positive(),
    displayName: z.string(),
    sameCompany: z.boolean(),
  }),
);
const byName = new Intl.Collator(undefined, { sensitivity: "base" });
export function MeetingParticipants({
  identity,
  selected,
  onChange,
  onReady,
}: {
  identity: string;
  selected: number[];
  onChange: (ids: number[]) => void;
  onReady: (ready: boolean) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState<z.infer<typeof peopleSchema>>([]);
  const previousIdentity = useRef(identity);
  useEffect(() => {
    if (previousIdentity.current !== identity) { onChange([]); previousIdentity.current = identity; }
    const controller = new AbortController();
    let active = true;
    setPeople([]);
    onReady(false);
    void workHubRequest("/people", { signal: controller.signal })
      .then((raw) => {
        if (!active) return;
        const values = peopleSchema
          .parse(raw)
          .filter((person) => person.sameCompany)
          .sort((left, right) => byName.compare(left.displayName, right.displayName));
        setPeople(values);
        onReady(true);
      })
      .catch(() => {
        if (active) onReady(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [identity]);
  const visiblePeople = people.filter(person => person.displayName.toLowerCase().includes(search.toLowerCase()));
  const rowCount = Math.max(1, Math.ceil(visiblePeople.length / 2));
  return (
    <fieldset className="hub-meeting-company-participants">
      <legend>
        {t("meetingParticipants.company")}
      </legend>
      <BrandedInput aria-label="Find meeting participants" placeholder="Search people by name" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="hub-meeting-people hub-meeting-company-people" aria-label="Choose meeting participants"
        style={{ gridTemplateRows: `repeat(${rowCount}, auto)` }}>
        {visiblePeople.map(person => (
          <label key={person.id}>
            <BrandedCheckbox checked={selected.includes(person.id)} onCheckedChange={checked => onChange(checked ? [...selected, person.id] : selected.filter(id => id !== person.id))} />
            <span>{person.displayName}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
