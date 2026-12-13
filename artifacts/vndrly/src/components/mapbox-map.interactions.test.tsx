import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ popupOptions: null as any, ease: vi.fn(), fit: vi.fn(), setStyle: vi.fn(), zoom:9, zoomChanged:()=>{}, dragEnd:()=>{}, click: (_event: any)=>{} }));
vi.mock("@/lib/maps", () => ({ loadMapboxAccessToken: async () => "test", readMapboxAccessToken: () => "test", getMapboxStyleUrl: () => "test-style" }));
vi.mock("mapbox-gl", () => {
  class Map {
    container: HTMLElement;
    scrollZoom = { disable() {} };
    constructor(options: any) { this.container = options.container; Object.defineProperties(this.container, { clientWidth: { value: 280 }, clientHeight: { value: 420 } }); }
    addControl() {} off() {} on(event:string,handler:any) {if(event==="zoom")mock.zoomChanged=handler;if(event==="click")mock.click=handler;} once() {} remove() {} isStyleLoaded() { return false; }
    getZoom() { return mock.zoom; }
    setStyle = mock.setStyle;
    getCanvasContainer() { return this.container; }
    getContainer() { return this.container; } project() { return { x: 100, y: 100 }; }
    unproject() { return { lat: 31, lng: -102 }; }
    easeTo = mock.ease;
    fitBounds = mock.fit;
  }
  class Popup {
    constructor(options:any) { mock.popupOptions=options; }
    node = document.createElement("div");
    getElement() { return this.node; }
    on() { return this; } off() { return this; }
    setDOMContent(node: HTMLElement) { this.node.append(node); return this; }
    setHTML(html: string) { this.node.innerHTML = html; return this; }
    setLngLat() { return this; }
    addTo(map: Map) { map.container.append(this.node); return this; }
    remove() { this.node.remove(); return this; }
  }
  class Marker {
    element: HTMLElement;
    constructor(options: any) { this.element = options.element; }
    setLngLat() { return this; } addTo(map: Map) { map.container.append(this.element); return this; }
    on(event:string,handler:()=>void) {if(event==="dragend")mock.dragEnd=handler;return this;}
    getLngLat(){return {lat:32,lng:-103};} setDraggable(){return this;}
    getElement() { return this.element; } remove() { this.element.remove(); } setPopup() { return this; }
  }
  class LngLatBounds { extend() { return this; } getCenter() { return [0, 0]; } }
  return { default: { Map, Marker, Popup, LngLatBounds, NavigationControl: class {} } };
});
import { MapboxMap, type MapboxPoint } from "./mapbox-map";

it("preserves a manually navigated view across refreshed and moving markers", async () => {
  mock.fit.mockClear();
  const client = new QueryClient();
  const tree = (latitude: number) => <QueryClientProvider client={client}><MapboxMap points={[
    { id: "a", title: "Radio A", latitude, longitude: -102 },
    { id: "b", title: "Radio B", latitude: 32, longitude: -103 },
  ]} /></QueryClientProvider>;
  const view = render(tree(31));
  const marker = await screen.findByRole("button", { name: "Radio A" });
  expect(mock.fit).toHaveBeenCalled();
  fireEvent.wheel(marker.parentElement!);
  mock.fit.mockClear();
  view.rerender(tree(31.01));
  expect(mock.fit).not.toHaveBeenCalled();
  view.unmount();
});

it("keeps the Gate Map view through style and overlay changes until a new camera request", () => {
  const client = new QueryClient();
  const points = [
    { id: "a", title: "East", latitude: 31, longitude: -102 },
    { id: "b", title: "West", latitude: 32, longitude: -103 },
  ];
  const view = (revision: number, styleKind: "street" | "satellite", showLinks: boolean) =>
    <QueryClientProvider client={client}>
      <MapboxMap cameraRevision={revision} points={points} styleKind={styleKind}
        lines={showLinks ? [{ id: "link", coordinates: [[31, -102], [32, -103]] }] : []} />
    </QueryClientProvider>;
  mock.fit.mockClear();
  mock.ease.mockClear();
  mock.setStyle.mockClear();
  const map = render(view(0, "street", true));
  const marker = screen.getByRole("button", { name: "East" });
  expect(mock.fit).toHaveBeenCalledTimes(1);
  map.rerender(view(0, "street", false));
  map.rerender(view(0, "satellite", false));
  expect(mock.setStyle).toHaveBeenCalledWith("test-style", expect.objectContaining({ diff: false }));
  expect(screen.getByRole("button", { name: "East" })).toBe(marker);
  expect(mock.fit).toHaveBeenCalledTimes(1);
  expect(mock.ease).not.toHaveBeenCalled();
  map.rerender(view(1, "satellite", false));
  expect(mock.fit).toHaveBeenCalledTimes(2);
  map.unmount();
});

it("keeps G at overview zoom and reveals the full gate label at the configured zoom",async()=>{
 mock.zoom=9;
 const point:MapboxPoint={id:"gate:west",label:"G",fullLabel:"Antelope Draw | West Gate",fullLabelMinZoom:9.9,title:"West Gate",latitude:32,longitude:-102};
 const view=render(<QueryClientProvider client={new QueryClient()}><MapboxMap points={[point]} fitToData={false}/></QueryClientProvider>);
 const marker=await screen.findByRole("button",{name:"West Gate"});
 expect(marker.querySelector("span")?.textContent).toBe("G");expect(marker.classList.contains("has-visible-label")).toBe(false);
 mock.zoom=9.97;mock.zoomChanged();expect(marker.classList.contains("has-visible-label")).toBe(true);
 expect(marker.querySelector(".vndrly-mapbox-marker-caption")?.textContent).toBe("Antelope Draw | West Gate");
 mock.zoom=9;mock.zoomChanged();expect(marker.classList.contains("has-visible-label")).toBe(false);
 view.unmount();
});

it("pans to staff and shows vehicle details on hover or keyboard focus, clearing removed reports", async () => {
  const point: MapboxPoint = { id: "truck", title: "Truck 24", latitude: 31, longitude: -102, popupHtml: "<strong>Driver · 45 mph</strong>", popupOnHover: true };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (points: MapboxPoint[]) => <QueryClientProvider client={client}><MapboxMap points={points} selectedPointId="truck" panToSelectedPoint fitToData={false} zoom={16} /></QueryClientProvider>;
  const view = render(tree([point]));
  const marker = await screen.findByRole("button", { name: "Truck 24" });
  expect(mock.ease).toHaveBeenCalledWith({ center: [-102, 31], zoom: 16 });
  fireEvent.mouseEnter(marker);
  expect(screen.getByText("Driver · 45 mph")).toBeTruthy();
  fireEvent.mouseLeave(marker);
  expect(screen.queryByText("Driver · 45 mph")).toBeNull();
  fireEvent.focus(marker);
  expect(screen.getByText("Driver · 45 mph")).toBeTruthy();
  view.rerender(tree([]));
  await waitFor(() => expect(screen.queryByText("Driver · 45 mph")).toBeNull());
  expect(screen.queryByRole("button", { name: "Truck 24" })).toBeNull();
});

it("anchors React activity content inside the map, switches pins, and closes on outside pointer or Escape", async () => {
  const close = vi.fn(), hover = vi.fn(), leave = vi.fn();
  const points = [{ id: "a", title: "Gate A", latitude: 31, longitude: -102, onHover: hover, onLeave: leave }, { id: "b", title: "Gate B", latitude: 32, longitude: -103 }];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (pointId: string, text: string) => <QueryClientProvider client={client}><MapboxMap points={points} fitToData={false} selectedPointId={pointId} panToSelectedPoint anchoredPopup={{ pointId, content: <div>{text}</div>, onClose: close }} /></QueryClientProvider>;
  const view = render(tree("a", "Gate A activity"));
  expect(await screen.findByText("Gate A activity")).toBeTruthy();
  expect(mock.ease).toHaveBeenCalledWith({ center: [-102, 31], zoom: 14, offset: [0, 188] });
  fireEvent.mouseEnter(screen.getByRole("button", { name: "Gate A" })); expect(hover).not.toHaveBeenCalled();
  fireEvent.focus(screen.getByRole("button", { name: "Gate A" })); expect(hover).toHaveBeenCalled();
  fireEvent.mouseLeave(screen.getByRole("button", { name: "Gate A" })); expect(leave).toHaveBeenCalled();
  view.rerender(tree("b", "Gate B activity"));
  expect(await screen.findByText("Gate B activity")).toBeTruthy();
  expect(screen.queryByText("Gate A activity")).toBeNull();
  fireEvent.pointerDown(screen.getByText("Gate B activity")); expect(close).not.toHaveBeenCalled();
  fireEvent.pointerDown(document.body); expect(close).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document, { key: "Escape" }); expect(close).toHaveBeenCalledTimes(2);
});

it("enables dragging an existing gate marker after Move is chosen",async()=>{
 const onPointDrag=vi.fn();const points=[{id:'gate:move',title:'Move gate',latitude:31,longitude:-102}];
 const tree=(moving:boolean)=><QueryClientProvider client={new QueryClient()}><MapboxMap points={points} fitToData={false} onPointDrag={moving?onPointDrag:undefined} draggablePointId={moving?'gate:move':undefined}/></QueryClientProvider>;
 const view=render(tree(false));await screen.findByRole('button',{name:'Move gate'});
 view.rerender(tree(true));mock.dragEnd();expect(onPointDrag).toHaveBeenCalledWith('gate:move',32,-103);view.unmount();
});

it("rejects pinch, drag and long-press clicks but accepts a deliberate short tap", async () => {
 const place = vi.fn();
 const view = render(<QueryClientProvider client={new QueryClient()}><MapboxMap points={[{id:"test",title:"Touch test",latitude:31,longitude:-102}]} onMapClick={place}/></QueryClientProvider>);
 const marker = await screen.findByRole("button",{name:"Touch test"});
 const canvas = marker.parentElement!;
 let now = 1000; const time = vi.spyOn(Date,"now").mockImplementation(()=>now);
 const click = () => mock.click({originalEvent:{target:canvas},lngLat:{lat:31,lng:-102}});
 const finger = {clientX:10,clientY:10};
 fireEvent.touchStart(canvas,{touches:[finger]});fireEvent.touchStart(canvas,{touches:[finger,{clientX:50,clientY:50}]});fireEvent.touchEnd(canvas,{touches:[]});click();expect(place).not.toHaveBeenCalled();
 now+=1000;
 fireEvent.touchStart(canvas,{touches:[finger]});fireEvent.touchMove(canvas,{touches:[{clientX:40,clientY:10}]});fireEvent.touchEnd(canvas,{touches:[]});click();expect(place).not.toHaveBeenCalled();
 now+=1000;
 fireEvent.touchStart(canvas,{touches:[finger]});now+=600;fireEvent.touchEnd(canvas,{touches:[]});click();expect(place).not.toHaveBeenCalled();
 now+=1000;
 fireEvent.touchStart(canvas,{touches:[finger]});now+=80;fireEvent.touchEnd(canvas,{touches:[]});click();expect(place).toHaveBeenCalledWith(31,-102);
 time.mockRestore();view.unmount();
});

it("uses a stationary touch hold for Gate Map actions while leaving mouse clicks and markers available", async () => {
  const place = vi.fn(), select = vi.fn();
  const view = render(<QueryClientProvider client={new QueryClient()}>
    <MapboxMap points={[{ id: "test", title: "Touch gate", latitude: 31, longitude: -102, onClick: select }]}
      onMapClick={place} touchHoldForMapClick />
  </QueryClientProvider>);
  const marker = await screen.findByRole("button", { name: "Touch gate" });
  const canvas = marker.parentElement!;
  const pointer = (target: HTMLElement, type: string, clientX = 10) => {
    const event = new Event(type, { bubbles: true });
    Object.assign(event, { pointerType: "touch", isPrimary: true, clientX, clientY: 10 });
    fireEvent(target, event);
  };
  const clickBackground = () => mock.click({ originalEvent: { target: canvas }, lngLat: { lat: 31, lng: -102 } });
  vi.useFakeTimers();
  try {
    const finger = { clientX: 10, clientY: 10 };
    fireEvent.touchStart(canvas, { touches: [finger] });
    pointer(canvas, "pointerdown");
    pointer(canvas, "pointerup");
    fireEvent.touchEnd(canvas, { touches: [] });
    clickBackground();
    expect(place).not.toHaveBeenCalled();

    pointer(canvas, "pointerdown");
    pointer(canvas, "pointermove", 40);
    vi.advanceTimersByTime(700);
    expect(place).not.toHaveBeenCalled();

    pointer(marker, "pointerdown");
    vi.advanceTimersByTime(700);
    fireEvent.click(marker);
    expect(select).toHaveBeenCalledOnce();
    expect(place).not.toHaveBeenCalled();

    pointer(canvas, "pointerdown");
    vi.advanceTimersByTime(650);
    expect(place).toHaveBeenCalledExactlyOnceWith(31, -102);
    vi.advanceTimersByTime(900);
    clickBackground();
    expect(place).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    view.unmount();
  }
});

it("fits Gate popup contents to the map and lets the map choose its anchor",async()=>{
 const view=render(<QueryClientProvider client={new QueryClient()}><MapboxMap points={[{id:"gate",title:"Gate",latitude:31,longitude:-102}]} anchoredPopup={{pointId:"gate",className:"gate-map-activity-popup",maxWidth:"444px",onClose:()=>{},content:<div data-testid="fit-card">Gate details</div>}} /></QueryClientProvider>);
 const content=await screen.findByTestId("fit-card");
 expect(mock.popupOptions.anchor).toBeUndefined();expect(mock.popupOptions.maxWidth).toBe("232px");
 expect(content.parentElement?.style.maxHeight).toBe("340px");expect(content.parentElement?.style.overflowY).toBe("auto");
 view.unmount();
});

it("retains hovered gate marker contents during unchanged background refreshes",async()=>{
 const client=new QueryClient();
 const tree=()=> <QueryClientProvider client={client}><MapboxMap points={[{id:"gate",title:"Gate",latitude:31,longitude:-102,fullLabel:"Site\nMain gate",onHover:()=>{}}]} /></QueryClientProvider>;
 const view=render(tree());const marker=await screen.findByRole("button",{name:"Gate"});const icon=marker.firstChild;
 fireEvent.mouseEnter(marker);view.rerender(tree());
 expect(marker.firstChild).toBe(icon);view.unmount();
});
