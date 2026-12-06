import React,{useCallback,useEffect,useState,type ReactNode} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {AdminProvider} from './src/shared/context';
import {parseNative,requireHost,subscribeHost,type AdminBootstrap} from './src/shared/native';
import {readableError} from './src/shared/api';
import VendorDashboard from './src/admin/business/VendorDashboard';
import VendorProfile from './src/admin/business/VendorProfile';
import ServicesRates from './src/admin/business/ServicesRates';
import Employees from './src/admin/business/Employees';
import Mapping from './src/admin/operations/Mapping';
import TicketTracking from './src/admin/operations/TicketTracking';
import BillingPayroll from './src/admin/operations/BillingPayroll';
import Analytics from './src/admin/operations/Analytics';
import ImportExport from './src/admin/operations/ImportExport';
import Reports from './src/admin/operations/Reports';
import Invoices from './src/admin/operations/Invoices';
import TicketDetail from './src/admin/business/TicketDetail';
import {Button,Card,Notice,Page,colors} from './src/shared/ui';

class AdminRenderBoundary extends React.Component<{resetKey:string;children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidUpdate(previous:{resetKey:string}){if(previous.resetKey!==this.props.resetKey&&this.state.failed)this.setState({failed:false});}
 render(){return this.state.failed?<Page title="Admin"><Card title="This page could not be displayed" icon="circle-alert"><Notice>Your session and the rest of V/Win remain available. Retry this page or choose another Admin page.</Notice><Button onPress={()=>this.setState({failed:false})}>Retry page</Button></Card></Page>:this.props.children;}
}

export function adminPageForRoute(route:string):string{
 const path=route.split(/[?#]/)[0].replace(/\/$/,'')||'/';
 if(path==='/'||path==='/dashboard'||path==='/vendor-dashboard')return 'dashboard';
 if(/^\/vendors\/\d+$/.test(path))return 'profile';
 if(path==='/vendor-catalog')return 'catalog';
 if(['/employees','/field-employees','/groups','/admin/subscriptions','/work-hub/subscriptions'].includes(path))return 'employees';
 if(path==='/mapping'||/^\/mapping\/(?:sites|crew)\/[1-9][0-9]*(?:\/cameras)?$/.test(path))return 'mapping';
 if(/^\/tickets\/[1-9][0-9]*$/.test(path))return 'ticket-detail';
 if(path==='/tickets'||['/flagged','/flagged-tickets'].includes(path))return 'tickets';
 if(/^\/invoices(?:\/[1-9][0-9]*)?$/.test(path))return 'invoices';
 if(path==='/admin/billing-payroll')return 'billing';
 if(path==='/analytics'||/^\/analytics\/vendor\/\d+$/.test(path))return 'analytics';
 if(path==='/admin/import-export')return 'transfers';
 if(path==='/reports')return 'reports';
 return 'unknown';
}
function AdminRoute({route}:{route:string}){switch(adminPageForRoute(route)){
 case 'dashboard':return <VendorDashboard/>;case 'profile':return <VendorProfile/>;case 'catalog':return <ServicesRates/>;case 'employees':return <Employees/>;case 'mapping':return <Mapping/>;case 'tickets':return <TicketTracking/>;case 'ticket-detail':return <TicketDetail/>;case 'invoices':return <Invoices/>;case 'billing':return <BillingPayroll/>;case 'analytics':return <Analytics/>;case 'transfers':return <ImportExport/>;case 'reports':return <Reports/>;
 default:return <Page title="Admin"><Card title="Page unavailable" icon="circle-alert"><Notice>This Admin page is unavailable. Choose a page from V/Win’s Admin pages menu.</Notice></Card></Page>;
}}
export default function App(){
 const [bootstrap,setBootstrap]=useState<AdminBootstrap|null>(null),[error,setError]=useState<string|null>(null);
 const load=useCallback(async()=>{setError(null);try{setBootstrap(parseNative<AdminBootstrap>(await requireHost().getBootstrap()));}catch(reason){setError(readableError(reason,'The native Admin section could not connect to V/Win. Reopen Admin to retry.'));}},[]);
 useEffect(()=>{void load();const dispose:(()=>void)[]=[];try{dispose.push(subscribeHost('VWinAdminContextChanged',value=>setBootstrap(value)),subscribeHost('VWinAdminRouteChanged',value=>setBootstrap(value)));}catch(reason){setError(readableError(reason));}return()=>dispose.forEach(fn=>fn());},[load]);
 const navigate=useCallback((route:string)=>{if(!route.startsWith('/')||route.startsWith('//')){setError('Choose an Admin page from the current workspace.');return;}setBootstrap(value=>value?{...value,route}:value);const host=requireHost() as ReturnType<typeof requireHost>&{navigate?:(path:string)=>Promise<void>};if(host.navigate)void host.navigate(route).catch(reason=>setError(readableError(reason)));},[]);
 if(!bootstrap)return <View style={s.wait}><ActivityIndicator color="#08b5d5"/><Text style={s.message}>{error??'Opening native Admin…'}</Text>{error&&<Pressable accessibilityRole="button" onPress={()=>void load()} style={s.retry}><Text style={s.message}>Retry</Text></Pressable>}</View>;
 return <AdminProvider bootstrap={bootstrap} navigate={navigate}><View style={s.root}>{error&&<Notice>{error}</Notice>}<AdminRenderBoundary resetKey={bootstrap.contextKey+':'+bootstrap.route}>{bootstrap.identity.vendorId?<AdminRoute key={bootstrap.contextKey+':'+adminPageForRoute(bootstrap.route)} route={bootstrap.route}/>:<Page title="Admin"><Card title="Select a company" icon="building-2"><Notice kind="info">Choose the vendor company in V/Win to open its Admin cards. No company data has been substituted.</Notice></Card></Page>}</AdminRenderBoundary></View></AdminProvider>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:colors.page},wait:{flex:1,padding:24,gap:16,alignItems:'center',justifyContent:'center',backgroundColor:colors.page},message:{color:colors.text,fontSize:14,lineHeight:20},retry:{padding:12,borderWidth:1,borderColor:'#08b5d5',borderRadius:8}});
