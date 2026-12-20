/** Existing web record links and their existing native detail destinations. */
export function vendorRecordDestination(route:string):string {
  const match=/^\/(tickets|invoices)\/([1-9]\d*)\/?$/.exec(route);
  if(!match||!Number.isSafeInteger(Number(match[2])))return route;
  return match[1]==="tickets"?`/tracking/${match[2]}`:`/invoice/${match[2]}`;
}
