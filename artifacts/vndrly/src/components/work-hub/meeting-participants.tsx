import { BrandedCheckbox } from "@/components/branded-checkbox";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { WorkHubMiniCardButton } from "./chrome";
import { workHubRequest } from "@/lib/work-hub-client";

const peopleSchema = z.array(
  z.object({
    id: z.number().int().positive(),
    displayName: z.string(),
    sameCompany: z.boolean(),
  }),
);
const byName = new Intl.Collator(undefined, { sensitivity: "base" });
function cacheKey(identity: string) { return `meeting-company-participants:${identity}`; }
function cachedPeople(identity: string) {
  try {
    if (!identity || /undefined|null/.test(identity)) return null;
    const stored = JSON.parse(sessionStorage.getItem(cacheKey(identity)) ?? "null");
    return stored?.expiresAt > Date.now() ? peopleSchema.parse(stored.people).filter(person => person.sameCompany) : null;
  } catch { return null; }
}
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
  const [people, setPeople] = useState<z.infer<typeof peopleSchema>>(() => cachedPeople(identity) ?? []);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(() => cachedPeople(identity) ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const previousIdentity = useRef(identity);
  useEffect(() => {
    if (previousIdentity.current !== identity) { onChange([]); previousIdentity.current = identity; }
    const controller = new AbortController();
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const cached = cachedPeople(identity);
    setPeople(cached ?? []);
    setStatus(cached ? "ready" : "loading");
    onReady(Boolean(cached));
    const load = (retry = 0) => workHubRequest("/people?companyOnly=1", { signal: controller.signal })
      .then((raw) => {
        if (!active) return;
        const values = peopleSchema
          .parse(raw)
          .filter((person) => person.sameCompany)
          .sort((left, right) => byName.compare(left.displayName, right.displayName));
        setPeople(values);
        try { sessionStorage.setItem(cacheKey(identity), JSON.stringify({ expiresAt: Date.now() + 300_000, people: values })); } catch { /* Storage may be unavailable. */ }
        setStatus("ready");
        onReady(true);
      })
      .catch((error) => {
        if (!active) return;
        const denied = [401, 403].includes(error?.status);
        if (denied) { setPeople([]); try { sessionStorage.removeItem(cacheKey(identity)); } catch { /* Storage may be unavailable. */ } }
        setStatus(cached && !denied ? "ready" : "error");
        onReady(Boolean(cached && !denied));
        if (retry < 2 && ![401, 403].includes(error?.status) && !(error instanceof z.ZodError)) {
          retryTimer = setTimeout(() => { if (active) { setStatus(cached ? "ready" : "loading"); void load(retry + 1); } }, 1000 * (retry + 1));
        }
      });
    void load();
    return () => {
      active = false;
      clearTimeout(retryTimer);
      controller.abort();
    };
  }, [identity, attempt]);
  const visiblePeople = previousIdentity.current === identity ? people : [];
  const rowCount = Math.max(1, Math.ceil(visiblePeople.length / 2));
  return (
    <fieldset className="hub-meeting-company-participants">
      <legend>
        {t("meetingParticipants.company")}
      </legend>
      {status === "loading" && <p role="status">Loading company participants…</p>}
      {status === "error" && <div><p role="alert">Company participants could not load.</p><WorkHubMiniCardButton type="button" onClick={() => setAttempt(value => value + 1)}>Retry company participants</WorkHubMiniCardButton></div>}
      {status === "ready" && !visiblePeople.length && <p role="status">No company participants available.</p>}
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
