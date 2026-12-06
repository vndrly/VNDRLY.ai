import React from 'react';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor,within} from '../../vndrly/node_modules/@testing-library/react';
const state=vi.hoisted(()=>({contextKey:'user:7:vendor:3',route:'/tickets',store:new Map<string,string>(),api:{get:vi.fn(),post:vi.fn(),put:vi.fn(),delete:vi.fn(),download:vi.fn(),request:vi.fn()},uuid:vi.fn(),play:vi.fn(),save:vi.fn(),pick:vi.fn(),read:vi.fn(),navigate:vi.fn()}));
vi.mock('../src/shared/context',()=>({useAdmin:()=>({api:state.api,identity:{userId:7,role:'vendor',vendorId:3,partnerId:null,activeMembershipId:9,orgName:'Example Vendor'},contextKey:state.contextKey,navigate:state.navigate,route:state.route,locale:'en',brand:{primary:'#f59e0b'},features:{accountingEnabled:false,taxReportingEnabled:false},downloadFile:vi.fn(),playCamera:state.play}),createOperationId:state.uuid,pickFile:state.pick,readFile:state.read,readableError:(e:any)=>e.message,AdminRequestError:class extends Error{status=500},secureStore:{get:async(k:string)=>state.store.get(k)??null,set:async(k:string,v:string)=>{state.store.set(k,v);},remove:async(k:string)=>{state.store.delete(k);}},saveFile:state.save,printDocument:vi.fn(),openExternal:vi.fn(),getCurrentLocation:vi.fn()}));
import {AdminRequestError} from '../src/shared/context';
import BillingPayroll,{cents,utf8Base64} from '../src/admin/operations/BillingPayroll';
import ImportExport,{parseNativeCsv} from '../src/admin/operations/ImportExport';
import Analytics from '../src/admin/operations/Analytics';
import TicketTracking,{ticketQuery} from '../src/admin/operations/TicketTracking';
import Mapping,{markerOffset,staffLocationState} from '../src/admin/operations/Mapping';
import {reportPeriod} from '../src/admin/operations/Reports';
import Invoices,{matchingCanonicalRecord,type InvoiceDetail} from '../src/admin/operations/Invoices';
const finance={permissions:{billing:true,payrollView:false},providers:{message:'Example provider',email:false},fee:{basisPoints:100,capCents:null},invoices:[],payroll:[],grants:[],members:[],canonicalInvoices:[]};
const analytics={asOf:'2026-12-06T12:00:00Z',period:{tickets:0},queue:{review:{count:0,amount:0},reviewOlder7Days:0,corrections:{count:0},approved:{count:0,amount:0},awaitingAcceptance:0,ready:0,working:0},cash:{open:0,overdue:0,overdueCount:0,paidInPeriod:0,paidInvoiceCount:0,missingDueDateCount:0,buckets:[]},delivery:{closedTickets:0,completedSessions:0,recordedHours:0,activePeople:0,firstPassRate:null,reviewedTickets:0,gpsObserved:0,gpsEligible:0},attention:[],trend:[],customers:[],sites:[],services:[],coverage:{pricedTickets:0,ticketsWithSessions:0,ticketsWithHistory:0,scheduledTickets:0,totalTickets:0}};
beforeEach(()=>{vi.clearAllMocks();state.store.clear();state.contextKey='user:7:vendor:3';state.route='/tickets';state.uuid.mockResolvedValue('11111111-1111-4111-8111-111111111111');state.api.get.mockImplementation(async(path:string)=>path.includes('/finance?')?finance:path.includes('/analytics/')?analytics:path.includes('/transfers')?{batches:[],items:[]}:path.includes('/home')?{capabilities:{canViewExports:false,allowedExportDatasets:[]}}:path.includes('/ticket-journeys')?{tickets:[]}:path.includes('/flagged')?{tickets:[]}:path.startsWith('/api/tickets?')?{items:[],total:0}:[]);});
afterEach(cleanup);
it('retains the exact financial payload and operation across an uncertain result and retry',async()=>{
 state.api.post.mockRejectedValueOnce(new Error('Lost response')).mockResolvedValueOnce({resource:{id:'invoice-1'}});
 render(<BillingPayroll/>);
 fireEvent.change(await screen.findByLabelText('Customer (onboarded or external)'),{target:{value:'Example Customer'}});
 await waitFor(()=>expect((screen.getByLabelText('Customer (onboarded or external)') as HTMLInputElement).disabled).toBe(false));
 fireEvent.change(screen.getByLabelText('Services / description'),{target:{value:'Reviewed work'}});fireEvent.change(screen.getByLabelText('Total USD'),{target:{value:'12.34'}});fireEvent.change(screen.getByLabelText('Due date'),{target:{value:'2026-12-31'}});
 fireEvent.click(screen.getByRole('button',{name:'Save invoice draft'}));
 await screen.findByRole('button',{name:'Retry original request'});const original=state.api.post.mock.calls[0];
 expect(original[1]).toMatchObject({owner:{type:'vendor',id:3},context:{kind:'organization',id:3},expectedVersion:null,payloadVersion:1,payload:{amountCents:1234,customer:'Example Customer'},operationId:'11111111-1111-4111-8111-111111111111'});
 expect((screen.getByLabelText('Total USD') as HTMLInputElement).disabled).toBe(true);expect(state.store.get('finance:user:7:vendor:3')).toContain('1234');
 fireEvent.click(screen.getByRole('button',{name:'Retry original request'}));await waitFor(()=>expect(state.api.post).toHaveBeenCalledTimes(2));
 expect(state.api.post.mock.calls[1]).toEqual(original);expect(state.uuid).toHaveBeenCalledTimes(1);await waitFor(()=>expect(state.store.size).toBe(0));
});
it('keeps an uncertain financial attempt scoped to its original company on context switch',async()=>{
 state.api.post.mockRejectedValueOnce(new Error('Lost response'));
 const view=render(<BillingPayroll/>);await screen.findByLabelText('Customer (onboarded or external)');await waitFor(()=>expect((screen.getByLabelText('Customer (onboarded or external)') as HTMLInputElement).disabled).toBe(false));
 fireEvent.change(screen.getByLabelText('Customer (onboarded or external)'),{target:{value:'Original customer'}});fireEvent.change(screen.getByLabelText('Services / description'),{target:{value:'Original details'}});fireEvent.change(screen.getByLabelText('Total USD'),{target:{value:'10.00'}});fireEvent.change(screen.getByLabelText('Due date'),{target:{value:'2026-12-31'}});fireEvent.click(screen.getByRole('button',{name:'Save invoice draft'}));await screen.findByRole('button',{name:'Retry original request'});
 state.contextKey='user:7:vendor:4';view.rerender(<BillingPayroll/>);await waitFor(()=>expect((screen.getByLabelText('Customer (onboarded or external)') as HTMLInputElement).value).toBe(''));
 expect(screen.queryByRole('button',{name:'Retry original request'})).toBeNull();expect(state.api.post).toHaveBeenCalledTimes(1);expect(state.store.has('finance:user:7:vendor:3')).toBe(true);expect(state.store.has('finance:user:7:vendor:4')).toBe(false);
});
it('stages only mapped CSV values then applies only after an explicit preview confirmation',async()=>{
 state.pick.mockResolvedValue({selectionId:'csv-only',name:'fixture.csv'});state.read.mockResolvedValue('ID,Title,Secret\nrow-1,Example task,DO-NOT-UPLOAD');
 state.api.post.mockImplementation(async(path:string)=>path.endsWith('/preview')?{batch:{id:'batch-1',status:'preview',categories:['tasks'],createdAt:'2026-12-06'},items:[{id:'item',batchId:'batch-1',status:'staged',payload:{rowNumber:2,title:'Example task',externalId:'row-1'}}]}:{imported:1,duplicates:0,errors:0});
 render(<ImportExport/>);fireEvent.change(screen.getByLabelText('Source name'),{target:{value:'Example export'}});fireEvent.click(screen.getByRole('button',{name:'Choose CSV import file'}));await screen.findByLabelText('External ID column');
 fireEvent.change(screen.getByLabelText('External ID column'),{target:{value:'0'}});fireEvent.change(screen.getByLabelText('Title column'),{target:{value:'1'}});fireEvent.click(screen.getByRole('button',{name:'Validate and stage preview'}));
 await screen.findByRole('button',{name:'Confirm and import ready rows'});expect(state.api.post).toHaveBeenCalledTimes(1);expect(state.api.post.mock.calls[0][1].rows).toEqual([{externalId:'row-1',title:'Example task',body:'',dueAt:null}]);
 expect(JSON.stringify(state.api.post.mock.calls)).not.toContain('DO-NOT-UPLOAD');
 fireEvent.click(screen.getByRole('button',{name:'Confirm and import ready rows'}));await waitFor(()=>expect(state.api.post).toHaveBeenCalledTimes(2));expect(state.api.post.mock.calls[1][0]).toBe('/api/work-hub/transfers/batch-1/apply');expect(state.api.post.mock.calls[1][1].confirm).toBe(true);
 await screen.findByText(/Import complete: 1 created/);
});
it('retains the actual Analytics cards and uncertainty without adding a heading description',async()=>{render(<Analytics/>);await screen.findByRole('heading',{name:'Needs attention now'});expect(screen.getAllByRole('heading',{level:2}).map(e=>e.textContent)).toEqual(['Needs attention now','Where work stands','Invoice collection','Work arriving & closing','Customers, sites & services','Delivery evidence','How complete is the picture?']);expect(screen.getByRole('heading',{level:1}).textContent).toBe('Analytics');expect(screen.getByText(/Missing evidence does not become a perfect score/)).toBeTruthy();});
it('keeps Flagged Tickets last in Tracking, after journey and history cards',async()=>{render(<TicketTracking/>);await waitFor(()=>expect(state.api.get).toHaveBeenCalledWith('/api/tickets/flagged'));expect(screen.getAllByRole('heading',{level:2}).map(e=>e.textContent)).toEqual(['Ticket Status','All tickets/history','Flagged Tickets (0)']);});
it('handles quoted CSV, money precision, native UTF8 export, map coordinates and inclusive custom periods',()=>{
 expect(parseNativeCsv('ID,Title\r\n1,"Line 1\nLine 2 ""quoted"""')).toEqual([['ID','Title'],['1','Line 1\nLine 2 "quoted"']]);expect(()=>parseNativeCsv('ID,Title\n1,"unclosed')).toThrow(/unclosed/);
 expect(cents('12.34')).toBe(1234);expect(cents('1.234')).toBeNull();expect(cents('-2')).toBeNull();expect(utf8Base64('José')).toBe(Buffer.from('José').toString('base64'));
 expect(staffLocationState({fresh:true,location:{capturedAt:'2026-12-06T10:00:00Z'}},Date.parse('2026-12-06T10:03:00Z'))).toBe('unavailable');expect(staffLocationState({lastKnown:true,location:{capturedAt:'2026-12-05T10:00:00Z'}})).toBe('last_known');
 expect(markerOffset({latitude:31,longitude:-102},{latitude:31,longitude:-102},8,1000,500)).toEqual({x:500,y:250});
 expect(reportPeriod({preset:'custom',start:'2026-12-01',end:'2026-12-31'})).toEqual({periodStart:'2026-12-01',periodEnd:'2026-12-31'});expect(reportPeriod({preset:'custom',start:'2026-12-31',end:'2026-12-01'})).toBeNull();expect(ticketQuery(3,2,'#00042','7','in_progress')).toContain('offset=50');
});

it('renders canonical invoice cards and retains an uncertain payment for ledger readback without repeating the write',async()=>{
 state.route='/invoices/77';
 const invoice:InvoiceDetail={id:77,invoiceNumber:'INV-77',vendorId:3,partnerId:4,cadence:'per_ticket',status:'open',periodStart:'2026-12-01',periodEnd:'2026-12-31',dueDate:'2026-12-31',subtotal:'100.00',taxTotal:'0.00',total:'100.00',paidAmount:'0.00',creditedAmount:'0.00',balanceDue:'100.00',billingContactEmail:'billing@example.invalid',remitToAddress:null,remitToName:null,notes:null,lateFeeRule:null,effectiveLateFeeRule:null,lines:[{id:1,invoiceId:77,ticketId:11,afe:'AFE-1',lineType:'labor',description:'Recorded labor',quantity:'2',unitPrice:'50.00',amount:'100.00',taxRate:'0',taxAmount:'0.00',incomeCategory:'nec',isManualOverride:false}],ticketLinks:[{ticketId:11}],payments:[],creditMemos:[],sendLog:[],reminderLog:[],pushedTo:{qbo:null,oa:null},resyncHistory:[]};
 state.api.get.mockImplementation(async()=>invoice);state.api.request.mockRejectedValueOnce(new Error('Lost response'));
 render(<Invoices/>);await screen.findByRole('heading',{name:'Invoice totals'});await waitFor(()=>expect((screen.getByRole('button',{name:'Record payment'}) as HTMLButtonElement).disabled).toBe(false));
 expect(screen.getAllByRole('heading',{level:2}).map(e=>e.textContent)).toEqual(['Invoice totals','Invoice summary','Late-fee rule','Ticket #11 · AFE: AFE-1','1099 form routing summary']);
 fireEvent.click(screen.getByRole('button',{name:'Record payment'}));const dialog=screen.getByRole('dialog',{name:'Record payment'});fireEvent.change(within(dialog).getByLabelText('Reference number'),{target:{value:'EXAMPLE-REF'}});fireEvent.click(within(dialog).getByRole('button',{name:'Record payment'}));await screen.findByRole('button',{name:'Read latest ledger'});
 expect(state.api.request).toHaveBeenCalledTimes(1);const body=state.api.request.mock.calls[0][2];expect(body).toMatchObject({method:'ach',amount:'100.00',referenceNumber:'EXAMPLE-REF'});
 fireEvent.click(screen.getByRole('button',{name:'Read latest ledger'}));expect((await screen.findAllByText(/No matching new ledger record/)).length).toBeGreaterThan(0);expect(state.api.request).toHaveBeenCalledTimes(1);
 invoice.payments=[{id:91,method:'ach',referenceNumber:'EXAMPLE-REF',amount:'100.00',paidAt:new Date(String(body.paidAt)).toISOString(),notes:null}];invoice.paidAmount='100.00';invoice.balanceDue='0.00';
 fireEvent.click(screen.getByRole('button',{name:'Read latest ledger'}));await screen.findByText(/Matching payment is recorded in the ledger/);expect(state.api.request).toHaveBeenCalledTimes(1);expect(state.store.has('canonical-invoice:user:7:vendor:3:77')).toBe(false);
});

it('routes native Camera Center to real gateway/device/channel cards and passes UUID to the context-bound player',async()=>{
 state.route='/mapping/sites/12/cameras';const channelId='11111111-1111-4111-8111-111111111111';state.play.mockResolvedValue(true);
 state.api.get.mockResolvedValue({gateways:[{id:'gateway',name:'Example gateway',status:'online',lastSeenAt:'2026-12-06T12:00:00Z',devices:[{id:'device',name:'North camera',status:'online',manufacturer:'Example',model:'Cam',adapter:'example',channels:[{id:channelId,name:'North entry',enabled:true,status:'online'},{id:'offline',name:'Offline channel',enabled:false,status:'offline'}]}]}]});
 render(<Mapping/>);await screen.findByRole('heading',{name:'Example gateway'});
 const online=screen.getByRole('region',{name:'North entry'}),offline=screen.getByRole('region',{name:'Offline channel'});expect((within(offline).getByRole('button',{name:'View live'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(within(online).getByRole('button',{name:'View live'}));await waitFor(()=>expect(state.play).toHaveBeenCalledWith(channelId,'North entry'));expect(state.api.post).not.toHaveBeenCalled();
});
it('keeps Site detail native cards and vendor readonly permissions instead of falling back to Mapping',async()=>{
 state.route='/mapping/sites/12';state.api.get.mockImplementation(async(path:string)=>path.endsWith('/qr-code')?{qrCodeUrl:'data:image/png;base64,example',portalUrl:'https://example.invalid/site/12'}:path.startsWith('/api/visits')?[]:path.startsWith('/api/tickets')?{items:[]}:path.includes('/site-ticket-policy/')?{version:1,mode:null,canManage:false}:path.includes('/work-types')?{items:[]}:path==='/api/public-config'?{}:{id:12,name:'Example Site',partnerId:4,partnerName:'Example Partner',address:'Example address',latitude:31,longitude:-102,siteCode:'SITE-TEST',status:'active',isActive:true,afe:null,siteRadiusMeters:500,photoUrl:null,taxJurisdictionLabel:null,taxJurisdictionPostalCode:null,combinedTaxRate:null,assignments:[]});
 render(<Mapping/>);await screen.findByRole('heading',{name:'Site information'});expect(screen.getAllByRole('heading',{level:2}).map(e=>e.textContent)).toEqual(['Site information','Site QR code','Fleet ticket requirement','Work assignments (0)','Recent activity']);expect(screen.queryByRole('button',{name:'Edit coordinates'})).toBeNull();expect(screen.queryByRole('button',{name:'Remove site'})).toBeNull();expect(screen.queryByRole('button',{name:'Camera Center'})).toBeNull();
});

it('renders crew playback, recorded route and legend cards and exports the actual authorized ping rows',async()=>{
 state.route='/mapping/crew/18?date=2026-12-06';state.save.mockResolvedValue(true);
 const track={employee:{id:18,name:'Example Worker'},date:'2026-12-06',pings:[{id:1,ticketId:22,latitude:31,longitude:-102,eventType:'check_in',recordedAt:'2026-12-06T10:00:00Z',batteryLevel:87},{id:2,ticketId:22,latitude:31.01,longitude:-102.01,eventType:'gps_ping',recordedAt:'2026-12-06T10:05:00Z',batteryLevel:86}]};
 state.api.get.mockImplementation(async(path:string)=>path==='/api/public-config'?{}:track);render(<Mapping/>);await screen.findByRole('heading',{name:'Playback'});expect(screen.getAllByRole('heading',{level:2}).map(e=>e.textContent)).toEqual(['Date','Playback','Route history','Map key']);
 expect(state.api.get).toHaveBeenCalledWith('/api/field-employees/18/day-track?date=2026-12-06');fireEvent.click(screen.getByRole('button',{name:'Reset'}));expect((screen.getByLabelText('Timeline point') as HTMLInputElement).value).toBe('1');fireEvent.click(screen.getByRole('button',{name:'Next'}));expect((screen.getByLabelText('Timeline point') as HTMLInputElement).value).toBe('2');
 fireEvent.click(screen.getByRole('button',{name:'Export CSV'}));await waitFor(()=>expect(state.save).toHaveBeenCalledTimes(1));const [name,bytes,mime]=state.save.mock.calls[0];expect(name).toBe('crew-replay-18-2026-12-06.csv');expect(mime).toBe('text/csv');const csv=Buffer.from(bytes,'base64').toString('utf8');expect(csv).toContain('"check_in"');expect(csv).toContain('"gps_ping"');expect(csv).toContain('"87"');
});

it('does not discard an unresolved financial operation when authority is revoked before its replay',async()=>{
 state.contextKey='revocation:vendor:3';const revoked=Object.assign(new AdminRequestError('Permission revoked',403),{status:403});state.api.post.mockRejectedValueOnce(new Error('Lost response')).mockRejectedValueOnce(revoked);
 render(<BillingPayroll/>);await screen.findByLabelText('Customer (onboarded or external)');await waitFor(()=>expect((screen.getByLabelText('Customer (onboarded or external)') as HTMLInputElement).disabled).toBe(false));
 fireEvent.change(screen.getByLabelText('Customer (onboarded or external)'),{target:{value:'Example customer'}});fireEvent.change(screen.getByLabelText('Services / description'),{target:{value:'Example services'}});fireEvent.change(screen.getByLabelText('Total USD'),{target:{value:'9.50'}});fireEvent.change(screen.getByLabelText('Due date'),{target:{value:'2026-12-31'}});fireEvent.click(screen.getByRole('button',{name:'Save invoice draft'}));await screen.findByRole('button',{name:'Retry original request'});
 fireEvent.click(screen.getByRole('button',{name:'Retry original request'}));await waitFor(()=>expect(state.api.post).toHaveBeenCalledTimes(2));await waitFor(()=>expect((screen.getByRole('button',{name:'Retry original request'}) as HTMLButtonElement).disabled).toBe(false));
 expect(state.store.get('finance:revocation:vendor:3')).toContain('"uncertain":true');expect((screen.getByLabelText('Total USD') as HTMLInputElement).disabled).toBe(true);expect(state.api.post.mock.calls[1][1]).toEqual(state.api.post.mock.calls[0][1]);
});

it('preserves edited invoice late-fee values when a failed save refreshes the old server rule',async()=>{
 state.route='/invoices/78';const invoice={id:78,invoiceNumber:'INV-78',vendorId:3,partnerId:4,cadence:'monthly',status:'open',periodStart:'2026-12-01',periodEnd:'2026-12-31',dueDate:'2026-12-31',subtotal:'20.00',taxTotal:'0.00',total:'20.00',paidAmount:'0.00',creditedAmount:'0.00',balanceDue:'20.00',billingContactEmail:null,lateFeeRule:{kind:'flat',amount:'5.00',afterDays:30},effectiveLateFeeRule:{kind:'flat',amount:'5.00',afterDays:30},lines:[],payments:[],creditMemos:[],ticketLinks:[],sendLog:[],reminderLog:[],pushedTo:{qbo:null,oa:null},resyncHistory:[]};
 state.api.get.mockImplementation(async()=>JSON.parse(JSON.stringify(invoice)));state.api.request.mockRejectedValueOnce(new Error('Save unavailable'));
 render(<Invoices/>);await screen.findByLabelText('Late-fee amount USD');await waitFor(()=>expect((screen.getByRole('button',{name:'Save late-fee rule'}) as HTMLButtonElement).disabled).toBe(true));
 fireEvent.change(screen.getByLabelText('Late-fee amount USD'),{target:{value:'9.00'}});fireEvent.click(screen.getByRole('button',{name:'Save late-fee rule'}));await waitFor(()=>expect(state.api.request).toHaveBeenCalledTimes(1));await waitFor(()=>expect((screen.getByRole('button',{name:'Save late-fee rule'}) as HTMLButtonElement).disabled).toBe(false));expect((screen.getByLabelText('Late-fee amount USD') as HTMLInputElement).value).toBe('9.00');
});
