import { expect, it } from "vitest";
import { updateWorkHubCardSlot, type WorkHubCardView } from "./work-hub-card-view";

it("only accepts the current Work Hub card and clears it when the source is removed", () => {
  const view: WorkHubCardView = {
    title: "Shifts", modal: false, revision: 1,
    rect: { x: 2, y: 410, width: 500, height: 385.5 },
    layers: [{ kind: "control", id: 2, x: 18, y: 75.5, width: 464, height: 44,
      label: "Coverage Gaps 2 open", expanded: false, disabled: false }],
  };
  const message = { type: "work-hub-shifts-view", channel: "current", view };
  const slot = updateWorkHubCardSlot(undefined, message, "current");
  expect(slot).toEqual({ channel: "current", view });
  expect(updateWorkHubCardSlot(slot, { ...message, channel: "previous", view: null }, "current")).toBe(slot);
  expect(updateWorkHubCardSlot(slot, { ...message, view: null }, "current")).toBeUndefined();
});
