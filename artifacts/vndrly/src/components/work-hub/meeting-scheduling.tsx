import { CardHeading } from "@/components/ui/card-heading";
import { useAuth } from "@/hooks/use-auth";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock, Users } from "lucide-react";
import { BrandedInput, BrandedSelect, WORK_HUB_BRANDED_FIELD_CLASS, WorkHubCardTitle, WorkHubMiniCardButton } from "./chrome";
import "./meeting-scheduling.css";
import {
  createWorkHubOperationId,
  workHubRequest,
} from "@/lib/work-hub-client";
import { HubError } from "./collaboration";
type MeetingType = {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  timezone: string;
  visibility: "personal" | "shared";
  active: boolean;
  version: number;
  canManage: boolean;
};
type Window = { startsAt: string; endsAt: string };
const empty = () => ({
  title: "",
  description: "",
  durationMinutes: 30,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  visibility: "personal" as "personal" | "shared",
  active: true,
});
export function MeetingScheduling() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const pendingOperations = useRef(new Map<string, string>());
  const [view, setView] = useState("personal");
  const [selected, setSelected] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("booking"),
  );
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [windowForm, setWindowForm] = useState({ start: "", end: "" });
  const [draftWindows, setDraftWindows] = useState<Window[] | null>(null);
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");
  const [booked, setBooked] = useState<string | null>(null);
  const types = useQuery<MeetingType[]>({
    queryKey: ["work-hub", "scheduling-types", user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest("/scheduling/types"),
  });
  const current = types.data?.find((t) => t.id === selected);
  const availability = useQuery<{
    windows: Window[];
    slots: string[];
    version: number;
  }>({
    queryKey: ["work-hub", "availability", selected, user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest(`/scheduling/types/${selected}/availability`),
    enabled: !!selected,
    refetchInterval: 30000,
  });
  const mutation = useMutation({
    mutationFn: async ({
      path,
      method = "POST",
      data,
    }: {
      path: string;
      method?: string;
      data: Record<string, unknown>;
    }) => {
      const key = `${method}:${path}:${JSON.stringify(data)}`;
      let operationId = pendingOperations.current.get(key);
      if (!operationId) {
        operationId = createWorkHubOperationId();
        pendingOperations.current.set(key, operationId);
      }
      const result = await workHubRequest<any>(path, {
        method,
        body: JSON.stringify({ ...data, operationId }),
      });
      pendingOperations.current.delete(key);
      return result;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["work-hub"] }),
  });
  function choose(type: MeetingType) {
    setSelected(type.id);
    setSlot("");
    setDraftWindows(null);
    setBooked(null);
  }
  const windows = draftWindows ?? availability.data?.windows ?? [];
  return (
    <section data-card-layout
      data-work-hub-card
      className="hub-scheduling"
      aria-label="Meeting scheduling pages"
    >
      <header className="hub-scheduling-header">
        <div>
          <CardHeading as="h2"><WorkHubCardTitle icon={CalendarDays}>Meeting scheduling</WorkHubCardTitle></CardHeading>
          <p className="hub-scheduling-muted">
            Set your availability and let signed-in teammates reserve a time.
          </p>
        </div>
        <WorkHubMiniCardButton
          onClick={() => {
            setCreateOpen(!createOpen);
            setEditId(null);
            setForm(empty());
          }}
        >
          Create meeting type
        </WorkHubMiniCardButton>
      </header>
      {createOpen && (
        <form
          className="hub-scheduling-form hub-scheduling-type-form"
          onSubmit={(e) => {
            e.preventDefault();
            mutation
              .mutateAsync({
                path: editId
                  ? `/scheduling/types/${editId}`
                  : "/scheduling/types",
                method: editId ? "PATCH" : "POST",
                data: {
                  ...form,
                  ...(editId
                    ? {
                        expectedVersion: types.data?.find(
                          (t) => t.id === editId,
                        )?.version,
                      }
                    : {}),
                },
              })
              .then((result) => {
                setSelected(result.id);
                setDraftWindows(null);
                setCreateOpen(false);
                setForm(empty());
              })
              .catch(() => undefined);
          }}
        >
          <label className="hub-scheduling-field">
            Meeting title
            <BrandedInput
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label className="hub-scheduling-field">
            Duration (minutes)
            <BrandedInput
              type="number"
              min={5}
              max={480}
              required
              value={form.durationMinutes}
              onChange={(e) =>
                setForm({ ...form, durationMinutes: Number(e.target.value) })
              }
            />
          </label>
          <label className="hub-scheduling-field">
            Description
            <textarea className={WORK_HUB_BRANDED_FIELD_CLASS}
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
          <div className="hub-scheduling-form">
            <label className="hub-scheduling-field">
              Scheduling page
              <BrandedSelect
                aria-label="Scheduling page"
                value={form.visibility}
                onChange={(e) =>
                  setForm({
                    ...form,
                    visibility: e.target.value as typeof form.visibility,
                  })
                }
              >
                <option value="personal">Personal — only you</option>
                <option value="shared">
                  Shared — signed-in company teammates
                </option>
              </BrandedSelect>
            </label>
            <label className="hub-scheduling-field">
              Time zone
              <BrandedInput
                required
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              />
            </label>
            <label className="hub-scheduling-checkbox">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Accept reservations
            </label>
          </div>
          <WorkHubMiniCardButton
            type="submit"
            disabled={mutation.isPending}
          >
            {editId ? "Save meeting type" : "Create meeting type"}
          </WorkHubMiniCardButton>
          <WorkHubMiniCardButton onClick={() => setCreateOpen(false)}>
            Cancel
          </WorkHubMiniCardButton>
        </form>
      )}
      <div className="hub-scheduling-layout">
        <aside className="hub-scheduling-sidebar">
          <div className="hub-scheduling-tabs" role="tablist">
            {["personal", "shared"].map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
              >
                {v === "personal" ? "My pages" : "Shared pages"}
              </button>
            ))}
          </div>
          {types.isLoading && <p role="status">Loading schedules…</p>}
          {types.data
            ?.filter((t) =>
              view === "personal" ? t.canManage : t.visibility === "shared",
            )
            .map((t) => (
              <button
                key={t.id}
                className="hub-scheduling-page" aria-pressed={selected === t.id}
                onClick={() => choose(t)}
              >
                <h3>{t.title}</h3>
                <p className="hub-scheduling-page-meta">
                  <Clock aria-hidden="true" />
                  {t.durationMinutes} min · {t.active ? t.visibility : "Paused"}
                </p>
              </button>
            ))}
        </aside>
        <div className="hub-scheduling-content">
          {current ? (
            <>
              <div className="hub-scheduling-type-heading">
                <div>
                  <h3>{current.title}</h3>
                  <p className="hub-scheduling-muted">
                    {current.description}
                  </p>
                  <p className="hub-scheduling-muted">
                    {current.durationMinutes} minutes · {current.timezone} ·
                    Internal audio
                  </p>
                </div>
                {current.canManage && (
                  <WorkHubMiniCardButton
                    onClick={() => {
                      setForm(current);
                      setEditId(current.id);
                      setCreateOpen(true);
                    }}
                  >
                    Edit type
                  </WorkHubMiniCardButton>
                )}
              </div>
              {current.canManage && (
                <details
                  className="hub-scheduling-availability"
                  open={!availability.data?.windows.length || undefined}
                >
                  <summary>
                    Manage availability
                  </summary>
                  <p className="hub-scheduling-muted">
                    Dates below use your device time zone:{" "}
                    {Intl.DateTimeFormat().resolvedOptions().timeZone}. Existing
                    reservations stay on the calendar when availability changes.
                  </p>
                  <div className="hub-scheduling-windows">
                    {windows.map((w, index) => (
                      <div
                        key={`${w.startsAt}-${index}`}
                        className="hub-scheduling-window"
                      >
                        <span>
                          {new Date(w.startsAt).toLocaleString()} —{" "}
                          {new Date(w.endsAt).toLocaleString()}
                        </span>
                        <WorkHubMiniCardButton
                          onClick={() =>
                            setDraftWindows(
                              windows.filter((_, i) => i !== index),
                            )
                          }
                        >
                          Remove window
                        </WorkHubMiniCardButton>
                      </div>
                    ))}
                  </div>
                  <form
                    className="hub-scheduling-form hub-scheduling-window-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setDraftWindows([
                        ...windows,
                        {
                          startsAt: new Date(windowForm.start).toISOString(),
                          endsAt: new Date(windowForm.end).toISOString(),
                        },
                      ]);
                      setWindowForm({ start: "", end: "" });
                    }}
                  >
                    <label className="hub-scheduling-field">
                      Available from
                      <BrandedInput
                        type="datetime-local"
                        required
                        value={windowForm.start}
                        onChange={(e) =>
                          setWindowForm({
                            ...windowForm,
                            start: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="hub-scheduling-field">
                      Available until
                      <BrandedInput
                        type="datetime-local"
                        required
                        min={windowForm.start}
                        value={windowForm.end}
                        onChange={(e) =>
                          setWindowForm({ ...windowForm, end: e.target.value })
                        }
                      />
                    </label>
                    <WorkHubMiniCardButton type="submit">
                      Add window
                    </WorkHubMiniCardButton>
                  </form>
                  <div className="hub-scheduling-save">
                    <WorkHubMiniCardButton
                      disabled={draftWindows === null || mutation.isPending}
                      onClick={() =>
                        mutation
                          .mutateAsync({
                            path: `/scheduling/types/${current.id}/availability`,
                            method: "PUT",
                            data: {
                              windows,
                              expectedVersion:
                                availability.data?.version ?? current.version,
                            },
                          })
                          .then(() => setDraftWindows(null))
                          .catch(() => undefined)
                      }
                    >
                      Save availability
                    </WorkHubMiniCardButton>
                  </div>
                </details>
              )}
              <section className="hub-scheduling-reservation">
                <h4 className="hub-scheduling-section-heading">
                  <CalendarDays aria-hidden="true" />
                  Choose a time
                </h4>
                <p className="hub-scheduling-muted">
                  Shown in your device time zone. Your existing meetings and the
                  host’s meetings are excluded.
                </p>
                <div className="hub-scheduling-slots">
                  {availability.data?.slots.map((time) => (
                    <button
                      key={time}
                      aria-pressed={slot === time}
                      onClick={() => setSlot(time)}
                    >
                      {new Date(time).toLocaleString()}
                    </button>
                  ))}
                </div>
                {!availability.isLoading &&
                  !availability.data?.slots.length && (
                    <p className="hub-scheduling-muted">
                      No available times. The host can add availability or
                      reopen this page.
                    </p>
                  )}
                {slot && (
                  <form
                    className="hub-scheduling-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutation
                        .mutateAsync({
                          path: `/scheduling/types/${current.id}/book`,
                          data: { startsAt: slot, note },
                        })
                        .then((result) => {
                          setBooked(result.occurrence.id);
                          setSlot("");
                          setNote("");
                        })
                        .catch(() => undefined);
                    }}
                  >
                    <label className="hub-scheduling-field">
                      Notes for the host
                      <textarea className={WORK_HUB_BRANDED_FIELD_CLASS}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </label>
                    <WorkHubMiniCardButton
                      type="submit"
                      disabled={mutation.isPending}
                    >
                      Reserve {new Date(slot).toLocaleString()}
                    </WorkHubMiniCardButton>
                  </form>
                )}
                {booked && (
                  <p role="status" className="hub-scheduling-booked">
                    Meeting reserved.{" "}
                    <a
                           href={`/work-hub/chat?view=meetings&meeting=${booked}`}
                    >
                      Open your meeting
                    </a>
                  </p>
                )}
              </section>
            </>
          ) : (
            <div className="hub-scheduling-empty">
              <Users aria-hidden="true" />
              <p>Select a meeting type or create your scheduling page.</p>
            </div>
          )}
        </div>
      </div>
      <HubError error={types.error ?? availability.error ?? mutation.error} />
    </section>
  );
}
