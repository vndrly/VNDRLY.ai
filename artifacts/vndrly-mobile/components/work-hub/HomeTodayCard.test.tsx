import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00bcd4" }) }));
vi.mock("react-native-svg", () => ({ default: ({ children }: any) => <svg>{children}</svg>, Circle: () => null, Path: () => null, Rect: () => null }));
vi.mock("@/components/ModalDraft", () => ({
  ModalPressable: ({ children, accessibilityLabel, accessibilityState, onPress }: any) =>
    <button aria-label={accessibilityLabel} aria-expanded={accessibilityState?.expanded} onClick={onPress}>{children}</button>,
}));

import HomeTodayCard from "./HomeTodayCard";

it("keeps the card open and expands calendar items within its row", () => {
  const onPress = vi.fn();
  render(<HomeTodayCard title="Today" subtitle="Your work" rows={[
    { key: "calendar", label: "Calendar", value: "2 items", items: [{ key: "shift:1", title: "North gate shift", onPress }] },
    { key: "work", label: "My Work", value: "Unavailable", items: [], warning: "Some work sources are unavailable. This list may be incomplete." },
  ]} />);
  const calendar = screen.getByRole("button", { name: "Calendar 2 items" });
  expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
  fireEvent.click(calendar);
  expect(calendar.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "My Work Unavailable" }));
  expect(screen.getByText("Some work sources are unavailable. This list may be incomplete.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "North gate shift" }));
  expect(onPress).toHaveBeenCalledOnce();
  expect(screen.queryByText("View all Calendar")).toBeNull();
  fireEvent.click(calendar);
  expect(screen.queryByRole("button", { name: "North gate shift" })).toBeNull();
});
