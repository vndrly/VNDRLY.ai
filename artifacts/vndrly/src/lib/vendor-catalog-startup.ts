const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const started = new Map<number, Promise<Response>>();

function catalogUrl(vendorId:number) {
  const path=`${BASE}/api/vendors/${vendorId}/work-types`;
  return path;
}
function fetchCatalog(vendorId:number) {
  return fetch(catalogUrl(vendorId),{credentials:"include",cache:"no-store",priority:"high"});
}
export function startVendorCatalogRead(vendorId:number) {
  if(!Number.isSafeInteger(vendorId) || vendorId<=0 || started.has(vendorId)) return;
  const request=fetchCatalog(vendorId); started.set(vendorId,request);
  void request.catch(()=>{if(started.get(vendorId)===request)started.delete(vendorId);});
}
export async function readVendorCatalog<T>(vendorId:number):Promise<T> {
  const request=started.get(vendorId); started.delete(vendorId);
  const response=await (request ?? fetchCatalog(vendorId));
  if(!response.ok)throw new Error(`Catalog request failed (${response.status})`);
  return response.json() as Promise<T>;
}
