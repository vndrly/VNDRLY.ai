import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MapboxNativeMap from "./MapboxNativeMap";

vi.unmock("@/components/MapboxNativeMap");
vi.mock("react-native", async importOriginal => {
  const native = await importOriginal<typeof import("react-native")>();
  return { ...native, Platform: { ...native.Platform, OS: "ios" } };
});
vi.mock("@rnmapbox/maps", () => ({
  default: {
    setAccessToken: vi.fn(),
    StyleURL: { Dark: "dark", Street: "street", SatelliteStreet: "satellite" },
    MapView: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Camera: () => null,
    MarkerView: ({ children }: { children: React.ReactNode }) => <div data-testid="native-interactive-marker">{children}</div>,
    PointAnnotation: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  },
}));
vi.mock("@/lib/maps", () => ({ readMapboxAccessToken: () => "test" }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00ffff" }) }));
vi.mock("./MapCameraControls", () => ({ clampMapZoom: (zoom: number) => zoom, useMapLocation: () => ({ location: null }), MapControls: () => null }));
vi.mock("./MapMarkerGlyph", () => ({
  LOCATION_MARKER_SIZE: 32,
  PERSON_MARKER_SIZE: 18,
  MapLocationGlyph: () => null,
  MapPersonGlyph: () => null,
}));

it("renders the complete iOS gate caption in a tappable native marker view", () => {
  const open = vi.fn();
  render(<MapboxNativeMap onPointPress={open} points={[{
    id: "gate:inner", latitude: 35, longitude: -97, locationIcon: "gate", interactiveCaption: true,
    fullLabel: "Sample Site\nInner Circle Active", multilineLabel: true,
    watchStanders: [{ name: "Sample operator", presence: "on" }],
  }]} />);
  const marker = within(screen.getByTestId("native-interactive-marker"));
  expect(marker.getByText(/Sample operator/)).toBeTruthy();
  fireEvent.click(marker.getByRole("button", { name: /Sample Site\s+Inner Circle Active/ }));
  expect(open).toHaveBeenCalledExactlyOnceWith("gate:inner");
});
