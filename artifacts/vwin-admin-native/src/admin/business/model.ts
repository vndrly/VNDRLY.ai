export type RecordData = Record<string, any>;
export const list = (value: any, key = 'items'): RecordData[] => Array.isArray(value) ? value : Array.isArray(value?.[key]) ? value[key] : [];
export const options = (values: string[]) => values.map(value => ({value, label:value.replaceAll('_',' ')}));
export const profileFields = [
  ['name','Company name'],['contactName','Contact name'],['contactEmail','Contact email'],['contactPhone','Contact phone'],
  ['physicalAddress','Physical Address'],['billingAddress','Billing Address'],['stateTaxId','State Tax ID'],['federalTaxId','Federal Tax ID'],
  ['businessPhone','Business Phone'],['hoursOfOperation','Hours of Operation'],['blurb','About Us'],
  ['brandPrimaryColor','Primary brand color'],['brandAccentColor','Accent brand color'],
] as const;
export function profileDraft(value: RecordData): Record<string,string> { return Object.fromEntries(profileFields.map(([key])=>[key,String(value[key] ?? '')])); }
export function catalogPayload(drafts: Record<number,RecordData>, rows: RecordData[], partner: string) {
  return {items: rows.filter(row => drafts[row.id]?.selected && (!partner || row.partnerId === Number(partner))).map(row => {
    const draft = drafts[row.id];
    return {workTypeId:row.id,unitPrice:String(draft.unitPrice ?? '').trim() || null,unit:draft.unit || null,currency:String(draft.currency || 'USD').trim(),notes:String(draft.notes ?? '').trim() || null};
  }), ...(partner ? {partnerId:Number(partner)} : {})};
}
export function subscriptionFields(draft: RecordData) {
  if (!draft.name?.trim() || !draft.employeeKey || !/^\d+(?:\.\d{1,2})?$/.test(draft.amount) || !/^[A-Z]{3}$/.test(draft.currency)) throw Error('Check the name, employee, cost, and currency.');
  const [whole,fraction=''] = draft.amount.split('.');
  const amountCents = Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if (!Number.isSafeInteger(amountCents) || amountCents>1000000000) throw Error('Enter a valid subscription cost.');
  return {name:draft.name.trim(),employeeKey:draft.employeeKey,amountCents,currency:draft.currency,billingInterval:draft.billingInterval,category:draft.category,purpose:draft.purpose,renewalDate:draft.renewalDate || null,status:draft.status};
}
export function monthlyCost(row: RecordData): number { return row.amountCents * ({week:52/12,month:1,quarter:1/3,year:1/12,one_time:0}[row.billingInterval as 'month'] ?? 0); }
export function friendlyError(error: unknown, fallback = 'The request could not be completed. Please try again.') {
  const message = error instanceof Error ? error.message : '';
  return message && !/^(HTTP|Failed to fetch|Network request failed)|<html|SELECT |INSERT |stack|ECONN|^[a-z0-9_]+\.[a-z0-9_.]+$/i.test(message) ? message : fallback;
}
