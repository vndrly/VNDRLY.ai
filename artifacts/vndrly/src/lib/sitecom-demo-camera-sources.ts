export type DemoCamera = { id: string; name: string; credit: string; source: string };

// Same surveillance provider and arid oilfield setting; not claimed to be one facility.
// Official embeds only: these recordings have not been copied, cropped, or rehosted.
export const siteComDemoCameras: readonly DemoCamera[] = [
  { id: "JxOcsddLx6o", name: "Cam 1 · Gate traffic", credit: "Security Standard · Gate traffic monitoring" },
  { id: "ClIF6Lhfi0c", name: "Cam 2 · Lease road", credit: "Security Standard · Lease road speed monitoring" },
  { id: "8c2qakwpAyY", name: "Cam 3 · Water station wide", credit: "Security Standard · Water station monitoring 1" },
  { id: "Z1USjeULr0E", name: "Cam 4 · Water station detail", credit: "Security Standard · Water station monitoring" },
  { id: "mhRwVjgvnwY", name: "Cam 5 · Gate approach", credit: "Security Standard · Gate traffic with plate recognition" },
  { id: "iDAoBHIcYXM", name: "Cam 6 · Gate detail", credit: "Security Standard · Gate traffic monitoring solution" },
].map(camera => ({ ...camera, source: `https://www.youtube.com/watch?v=${camera.id}` }));
