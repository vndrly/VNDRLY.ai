import React from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '../../vndrly/node_modules/@testing-library/react';
const bridge=vi.hoisted(()=>({request:vi.fn(),getSecureValue:vi.fn().mockResolvedValue(null)}));
const resources=vi.hoisted(()=>new Map<string,any>());
vi.mock('../src/shared/data',()=>({useRemote:(key:string)=>{
 if(!resources.has(key))resources.set(key,/mapping-sites|ticket-sites|service-employees|import-channels/.test(key)?[]:key.includes(':export-job:')?null:key.includes(':analytics:')?{asOf:'2026-12-06T12:00:00Z',period:{tickets:0},queue:{review:{count:0,amount:0},reviewOlder7Days:0,corrections:{count:0},approved:{count:0,amount:0},awaitingAcceptance:0,ready:0,working:0},cash:{open:0,overdue:0,overdueCount:0,paidInPeriod:0,paidInvoiceCount:0,missingDueDateCount:0,buckets:[]},delivery:{closedTickets:0,completedSessions:0,recordedHours:0,activePeople:0,firstPassRate:null,reviewedTickets:0,gpsObserved:0,gpsEligible:0},attention:[],trend:[],customers:[],sites:[],services:[],coverage:{pricedTickets:0,ticketsWithSessions:0,ticketsWithHistory:0,scheduledTickets:0,totalTickets:0}}:{id:3,name:'Fixture vendor',items:[],office:[],field:[],employees:[],roles:[],members:[],people:[],sites:[],gates:[],stations:[],staff:[],duties:[],vendors:[],partners:[],tickets:[],invoices:[],canonicalInvoices:[],payroll:[],grants:[],batches:[],channels:[],equipment:[],capabilities:{},permissions:{},providers:{message:'Fixture',email:false},fee:{basisPoints:0,capCents:null},invoiceCount:0,lineCount:0,totalAmount:'0',laborHours:'0',laborAmount:'0',partsAmount:'0',taxTotal:'0'});
 return {data:resources.get(key),loading:false,error:null,reload:()=>{}};
}}));
vi.mock('../src/shared/icons',()=>({iconAssets:{}}));
vi.mock('../src/shared/providers',()=>({providerAssets:{}}));
vi.mock('react-native',()=>{
 const flat=(value:any):any=>Array.isArray(value)?Object.assign({},...value.map(flat)):value||{};
 const View=({children,style,testID}:any)=><div data-testid={testID} data-native-style={JSON.stringify(flat(style))}>{children}</div>;
 const Text=({children}:any)=><span>{children}</span>;
 const Pressable=({children,style,testID,onPress,onHoverIn,onHoverOut,accessibilityLabel}:any)=><button data-testid={testID} aria-label={accessibilityLabel} data-native-style={JSON.stringify(flat(typeof style==='function'?style({pressed:false}):style))} onClick={onPress} onMouseEnter={onHoverIn} onMouseLeave={onHoverOut}>{children}</button>;
 return {View,Text,Pressable,ScrollView:View,TextInput:()=>null,Image:()=>null,ActivityIndicator:()=>null,Modal:({visible,children}:any)=>visible?<div>{children}</div>:null,StyleSheet:{create:(s:any)=>s},useWindowDimensions:()=>({width:1180,height:770}),NativeModules:{VWinAdminHost:bridge},NativeEventEmitter:class{addListener(){return {remove(){}};}}};
});
import {AdminProvider,type AdminBootstrap} from '../src/shared/context';
import {Card,Subcard,Button} from '../src/shared/ui';
import {adminCardSurfaces} from '../src/shared/theme';
import VendorDashboard from '../src/admin/business/VendorDashboard';
import VendorProfile from '../src/admin/business/VendorProfile';
import ServicesRates from '../src/admin/business/ServicesRates';
import Employees from '../src/admin/business/Employees';
import Mapping from '../src/admin/operations/Mapping';
import TicketTracking from '../src/admin/operations/TicketTracking';
import BillingPayroll from '../src/admin/operations/BillingPayroll';
import Analytics from '../src/admin/operations/Analytics';
import ImportExport from '../src/admin/operations/ImportExport';
import Reports from '../src/admin/operations/Reports';
const bootstrap:AdminBootstrap={route:'/dashboard/vendor/3',contextKey:'fixture',identity:{userId:7,role:'vendor',vendorId:3,partnerId:null,activeMembershipId:9,orgName:'Fixture'},brand:{primary:'#0fb0c7'},locale:'en'};
function style(id:string){return JSON.parse(screen.getByTestId(id).getAttribute('data-native-style')!);}
function Surface({theme}:Pick<AdminBootstrap,'theme'>){return <AdminProvider bootstrap={{...bootstrap,theme}} navigate={()=>{}}><Card title="Vendor information" testID="card"><Subcard testID="subcard">Details</Subcard><Subcard variant="recent-activity" testID="recent">Recent record</Subcard><Button testID="mini" onPress={()=>{}}>Open</Button></Card></AdminProvider>;}
beforeEach(()=>{vi.clearAllMocks();resources.clear();});afterEach(cleanup);
it('binds outer and nested cards to the host bulletin brush, retaining alpha and tenant border',()=>{
 render(<Surface theme={{cardBackground:'#262626af',cardBorder:'#0fb0c7ff'}}/>);
 expect(style('card').backgroundColor).toBe('#262626af');expect(style('subcard').backgroundColor).toBe('#262626af');
 expect(style('card').borderColor).toBe('#0fb0c7ff');expect(style('subcard').borderColor).toBe('#0fb0c7ff');
 expect(style('recent').backgroundColor).toBe('#222222af');expect(style('mini').backgroundColor).toBe('#222222af');
 expect(style('card')).toMatchObject({padding:16,borderRadius:14});expect(style('subcard')).toMatchObject({padding:14,borderRadius:10});
});
it('updates existing cards and mini-card buttons when palette/company bootstrap changes',()=>{
 const view=render(<Surface theme={{cardBackground:'#262626af',cardBorder:'#0fb0c7ff'}}/>);
 view.rerender(<Surface theme={{cardBackground:'#3b1919af',cardBorder:'#e6ac00ff'}}/>);
 expect(style('card').backgroundColor).toBe('#3b1919af');expect(style('subcard').backgroundColor).toBe('#3b1919af');
 expect(style('recent').backgroundColor).toBe('#351717af');expect(style('mini').backgroundColor).toBe('#351717af');
 expect(style('card').borderColor).toBe('#e6ac00ff');fireEvent.mouseEnter(screen.getByTestId('mini'));
 expect(style('mini').backgroundColor).toBe('#351717af');expect(style('mini').opacity).toBe(.85);
});
it('uses canonical default bulletin brush for older hosts and rejects malformed theme colors',()=>{
 expect(adminCardSurfaces()).toMatchObject({card:'#19273baf',record:'#172335af',miniCard:'#172335af'});
 expect(adminCardSurfaces({cardBackground:'not a color'}).card).toBe('#19273baf');
 render(<Surface/>);expect(style('card').borderColor).toBe('#0fb0c7');
});
it.each([['Dashboard',VendorDashboard],['Profile',VendorProfile],['Services',ServicesRates],['Employees',Employees],['Mapping',Mapping],['Tracking',TicketTracking],['Billing',BillingPayroll],['Analytics',Analytics],['Transfers',ImportExport],['Reports',Reports]] as const)('binds the actual %s page card containers to the host bulletin palette',(_name,Page)=>{
 const {container}=render(<AdminProvider bootstrap={{...bootstrap,theme:{cardBackground:'#314253a7',cardBorder:'#0fb0c7ff'}}} navigate={()=>{}}><Page/></AdminProvider>);
 const styles=Array.from(container.querySelectorAll('[data-native-style]')).map(node=>JSON.parse(node.getAttribute('data-native-style')!));
 const cards=styles.filter(value=>value.borderWidth===1&&value.borderRadius===14&&value.padding===16);
 expect(cards.length).toBeGreaterThan(0);for(const card of cards){expect(card.backgroundColor).toBe('#314253a7');expect(card.borderColor).toBe('#0fb0c7ff');}
 const nested=styles.filter(value=>value.borderWidth===1&&value.borderRadius===10&&value.padding===14);
 for(const card of nested)expect(card.backgroundColor).toBe('#314253a7');
});
it('darkens actual dashboard activity records and the custom Reports mini-card buttons by ten percent',()=>{
 resources.set('activity:fixture',[{id:1,ticketId:8,siteName:'Activity site',description:'Fixture work',action:'completed',timestamp:'2026-12-06T12:00:00Z'}]);
 const view=render(<AdminProvider bootstrap={{...bootstrap,theme:{cardBackground:'#262626af'}}} navigate={()=>{}}><VendorDashboard/></AdminProvider>);
 const heading=screen.getByText('Activity site').closest('[data-native-style]')!;
 expect(JSON.parse(heading.parentElement!.getAttribute('data-native-style')!).backgroundColor).toBe('#222222af');
 view.unmount();render(<AdminProvider bootstrap={{...bootstrap,theme:{cardBackground:'#262626af'}}} navigate={()=>{}}><Reports/></AdminProvider>);
 expect(JSON.parse(screen.getByRole('button',{name:'Invoices details, 0'}).getAttribute('data-native-style')!).backgroundColor).toBe('#222222af');
});
