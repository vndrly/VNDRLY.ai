import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/components/gate/GateLogScreen", () => ({ default: () => <div>native gate log</div> }));
import GateHistoryScreen from "../(tabs)/gate-history";

afterEach(cleanup);
it("routes the History tab to the native Gate Log screen", () => {
  render(<GateHistoryScreen />);
  expect(screen.getByText("native gate log")).toBeTruthy();
});
