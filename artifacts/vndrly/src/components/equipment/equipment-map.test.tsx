import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { equipmentFixture } from "./fixture.test-data";
import { EquipmentMap, equipmentMapLocation } from "./equipment-map";
const map = vi.hoisted(() => ({ props: {} as any, suspend: false, pending: new Promise<void>(() => {}) }));
vi.mock("../mapbox-map", () => ({ MapboxMap: (props: any) => { if (map.suspend) throw map.pending; map.props = props; return <div data-testid="equipment-basemap">{props.topControls}{props.bottomControls}{props.anchoredPopup?.content}</div>; } }));
beforeEach(() => { map.props = {}; map.suspend = false; });
const current = { ...equipmentFixture, name: "Tracked trailer", location: { ...equipmentFixture.location!, freshness: "fresh" as const } };
it("supplies only tracked equipment points and explicitly disables site layers", async () => {
  render(<EquipmentMap items={[current,{...current,id:"hidden",name:"Untracked",profile:{...current.profile,trackOnMap:false}},{...current,id:"retired",status:"retired"}]} loading={false} refreshing={false} onRefresh={()=>{}}/>);
  await screen.findByTestId("equipment-basemap");
  expect(map.props.showSiteLocations).toBe(false);
  expect(map.props.points.map((point:any)=>point.id)).toEqual([current.id]);
  expect(screen.queryByText("Untracked")).toBeNull();
  expect(screen.queryByRole("button",{name:/staff|gates|site locations/i})).toBeNull();
});
it("never maps a holder phone, including positions inherited through connected equipment", () => {
  expect(equipmentMapLocation({...current,location:{...current.location,source:"holder_phone",holderUserId:7}})).toBeNull();
  expect(equipmentMapLocation({...current,location:{...current.location,source:"connected_equipment",holderUserId:7}})).toBeNull();
  expect(equipmentMapLocation({...current,profile:{...current.profile,location:{latitude:30,longitude:-100,observedAt:"2026-12-20T00:00:00Z",source:"manual"}},location:{...current.location,source:"holder_phone",holderUserId:7}})).toMatchObject({latitude:30,source:"manual",freshness:"last_known"});
});
it("uses the existing map controls and equipment reveal panel", async () => {
 render(<EquipmentMap items={[current]} loading={false} refreshing={false} onRefresh={()=>{}}/>);
 await screen.findByTestId("equipment-basemap");
 expect(map.props.className).toContain('gate-map-canvas');
 expect(map.props.styleKind).toBe('dark');
 fireEvent.click(screen.getByRole('button',{name:'Reveal Equipment'}));
 expect(screen.getByRole('region',{name:'Reveal Equipment'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Map settings'}));
 expect(screen.queryByText('Site Locations')).toBeNull();
 expect(screen.queryByText('Links',{exact:true})).toBeNull();
});
it("opens equipment history without routing through the SiteCom map", async () => {
  render(<EquipmentMap items={[current]} selectedId={current.id} loading={false} refreshing={false} onRefresh={()=>{}}/>);
  await screen.findByTestId("equipment-basemap");
  expect(screen.getByRole("link",{name:"Open equipment / history"}).getAttribute("href")).toBe(`/equipment-tracking?equipmentId=${current.id}`);
});
it("renders the equipment card and inventory while the map engine and data are pending", () => {
  map.suspend = true;
  render(<EquipmentMap items={[]} loading refreshing onRefresh={()=>{}} inventory={<section aria-label="Equipment inventory">Filter equipment</section>}/>);
  expect(screen.getByRole("heading",{name:"Equipment map"})).toBeTruthy();
  expect(screen.getByRole("region",{name:"Equipment inventory"})).toBeTruthy();
  expect((screen.getByRole("button",{name:"Refresh equipment map"}) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("Loading equipment positions…")).toBeTruthy();
  expect(screen.getByText("Loading equipment map…")).toBeTruthy();
  expect(screen.queryByTestId("equipment-basemap")).toBeNull();
});
