import BrandedDateField from '@/components/BrandedDateField';
import {useBrand} from '@/hooks/use-brand';
import React,{useRef,useState} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import * as Crypto from 'expo-crypto';
import StaffingIcon from './StaffingIcon';
import SphereBackButton from '@/components/SphereBackButton';
import ImagePill from '@/components/ImagePill';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {EmployeeSubscriptionFieldsSchema,subscriptionMonthlyEquivalent,type EmployeeSubscription,type EmployeeSubscriptionFields,type EmployeeSubscriptionsResponse} from '@workspace/api-zod';
import {useAuth} from '@/hooks/use-auth';
import {apiFetch} from '@/lib/api';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
const implementationARequest=async<T,>(path:string,init?:RequestInit):Promise<T>=>{try{return await apiFetch<T>('/api/implementation-a'+path,init);}catch(error){const failure=error as {status?:number;data?:{code?:string}};if(failure.status)throw Error(failure.data?.code??'Request failed');throw error;}};
type Draft = EmployeeSubscriptionFields & { amount: string; id?: string; version?: number };
const emptyDraft = (): Draft => ({ name: "", employeeKey: "", amount: "", amountCents: 0, currency: "USD", billingInterval: "month", category: "", purpose: "", renewalDate: null, status: "active" });
const money = (cents: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);

export default function StaffingSubscriptions() {
  const brand=useBrand(),auth=useAuth(),user=auth.user?{...auth.user,userId:auth.user.id,activeMembershipId:auth.activeMembershipId}:null, { i18n } = useTranslation(), cache = useQueryClient();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const [companyChoice, setCompanyChoice] = useState("");
  const platformAdmin = user?.role === "admin";
  const actorIdentity = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId].join(":");
  const identity = `${actorIdentity}:${platformAdmin ? companyChoice : ""}`;
  const companies = useQuery({ queryKey: ["subscription-companies", actorIdentity], enabled: platformAdmin, queryFn: async () => {
    const read = async (type: "vendor" | "partner") => {
      const rows=await apiFetch<{id:number;name:string}[]>(`/api/${type}s`).catch(error=>{if((error as {status?:number}).status)throw Error(c('Companies could not be loaded.','No se pudieron cargar las empresas.'));throw error;});
      return rows.map(row => ({ ...row, value: `${type}:${row.id}`, type }));
    };
    return (await Promise.all([read("vendor"), read("partner")])).flat().sort((a, b) => a.name.localeCompare(b.name));
  } });
  const company = platformAdmin ? companies.data?.find(item => item.value === companyChoice) : undefined;
  const companyQuery = company ? `?orgType=${company.type}&orgId=${company.id}` : "";
  const currentIdentity = useRef(identity); currentIdentity.current = identity;
  const key = ["implementation-a", "subscriptions", identity];
  const query = useQuery<EmployeeSubscriptionsResponse>({ queryKey: key, queryFn: () => implementationARequest(`/subscriptions${companyQuery}`), enabled: Boolean(user) && (!platformAdmin || Boolean(company)), retry: false });
  const [draft, setDraft] = useState<Draft | null>(null), [draftIdentity, setDraftIdentity] = useState(identity);
  const [operationId, setOperationId] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [search, setSearch] = useState(""), [employee, setEmployee] = useState(""), [category, setCategory] = useState(""), [status, setStatus] = useState("active");
  const intervalLabels = { week: c("week", "semana"), month: c("month", "mes"), quarter: c("quarter", "trimestre"), year: c("year", "año"), one_time: c("one-time", "único") };
  const statusLabels = { active: c("Active", "Activa"), paused: c("Paused", "Pausada"), cancelled: c("Cancelled", "Cancelada") };
  const all = query.data?.subscriptions ?? [];
  const categories = [...new Set(all.map(row => row.category).filter(Boolean))].sort();
  const filtered = all.filter(row => (!employee || row.employeeKey === employee) && (!category || row.category === category) && (!status || row.status === status) &&
    `${row.name} ${row.employeeName} ${row.category} ${row.purpose}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const totals = filtered.reduce<Record<string, number>>((out, row) => { out[row.currency] = (out[row.currency] ?? 0) + subscriptionMonthlyEquivalent(row); return out; }, {});
  const activeDraft = draftIdentity === identity ? draft : null;
  function edit(row?: EmployeeSubscription) {
    setDraft(row ? { ...row, amount: (row.amountCents / 100).toFixed(2) } : emptyDraft());
    setDraftIdentity(identity); setOperationId(Crypto.randomUUID()); setError(""); setNotice("");
  }
  async function save() {
    if (!activeDraft || busy) return;
    if (!/^\d+(?:\.\d{1,2})?$/.test(activeDraft.amount)) { setError(c("Enter the subscription cost using at most two decimal places.", "Indique el costo con un máximo de dos decimales.")); return; }
    const [whole, fraction = ""] = activeDraft.amount.split(".");
    const fields = EmployeeSubscriptionFieldsSchema.safeParse({ name: activeDraft.name, employeeKey: activeDraft.employeeKey,
      amountCents: Number(whole) * 100 + Number(fraction.padEnd(2, "0")), currency: activeDraft.currency, billingInterval: activeDraft.billingInterval,
      category: activeDraft.category, purpose: activeDraft.purpose, renewalDate: activeDraft.renewalDate, status: activeDraft.status });
    if (!fields.success) { setError(c("Check the name, employee, cost, and billing period.", "Revise el nombre, empleado, costo y período de facturación.")); return; }
    const originalIdentity = identity; setBusy(true); setError("");
    try {
      await implementationARequest(`${activeDraft.id ? `/subscriptions/${activeDraft.id}` : "/subscriptions"}${companyQuery}`, {
        method: activeDraft.id ? "PUT" : "POST", body: JSON.stringify({ ...fields.data, ...(activeDraft.id ? { expectedVersion: activeDraft.version } : { operationId }) }),
      });
      if (currentIdentity.current !== originalIdentity) return;
      setDraft(null); setNotice(c("Subscription saved.", "Suscripción guardada."));
      await cache.invalidateQueries({ queryKey: key });
      await cache.invalidateQueries({ queryKey: ["profile-subscriptions"] });
    } catch (failure) { if (currentIdentity.current === originalIdentity) setError(failure instanceof Error ? failure.message : c("Could not save the subscription.", "No se pudo guardar la suscripción.")); }
    finally { setBusy(false); }
  }
  function change<K extends keyof Draft>(property: K, value: Draft[K]) { setDraft(previous => previous ? { ...previous, [property]: value } : previous); }
  const [menus,setMenus]=useState<Record<string,boolean>>({});
  const input=(label:string,value:string,change:(value:string)=>void,props:Partial<React.ComponentProps<typeof TextInput>>={})=><View style={s.field}><Text style={s.text}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} style={[s.input,{borderColor:brand.primary}]} {...props}/></View>;
  const select=(id:string,label:string,value:string,choices:[string,string][],change:(value:string)=>void)=><View style={s.field}><Text style={s.text}>{label}</Text><Pressable accessibilityRole="button" accessibilityLabel={label} onPress={()=>setMenus(old=>({...old,[id]:!old[id]}))} style={s.input}><Text style={s.text}>{choices.find(row=>row[0]===value)?.[1]??value}</Text></Pressable>{menus[id]&&choices.map(([idValue,text])=><Pressable accessibilityRole="button" key={idValue} style={s.input} onPress={()=>{change(idValue);setMenus(old=>({...old,[id]:false}));}}><Text style={s.text}>{text}</Text></Pressable>)}</View>;
  const button=(label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[s.button,{borderColor:brand.primary},disabled&&{opacity:0.5}]}><Text style={s.text}>{label}</Text></Pressable>;
  return <View accessibilityLabel={c('Subscriptions','Suscripciones')} style={[s.section,{borderColor:brand.primary}]}>
    {platformAdmin&&select('company',c('Company','Empresa'),companyChoice,[['',c('Select a company','Seleccione una empresa')],...(companies.data??[]).map(item=>[item.value,`${item.name} (${item.type})`] as [string,string])],value=>{setCompanyChoice(value);setError('');setNotice('');})}
    {companies.isError&&<View><Text accessibilityRole="alert" style={s.text}>{companies.error.message}</Text>{button(c('Retry','Reintentar'),()=>void companies.refetch())}</View>}
    {platformAdmin&&!company?<Text style={s.text}>{c('Select a company to view subscriptions.','Seleccione una empresa para ver las suscripciones.')}</Text>:query.isPending?<Text style={s.text}>{c('Loading subscriptions…','Cargando suscripciones…')}</Text>:query.isError?<View><Text accessibilityRole="alert" style={s.text}>{query.error.message==='subscription.company_required'?c('Select a company to view subscriptions.','Seleccione una empresa para ver las suscripciones.'):query.error.message}</Text>{button(c('Retry','Reintentar'),()=>void query.refetch())}</View>:<>
    <View style={s.row}><StaffingIcon name="credit-card" size={20} color={brand.primary}/><Text style={s.title}>{c('Subscriptions','Suscripciones')}</Text>{query.data?.canManage&&<SphereBackButton size={33} disabled={busy} accessibilityLabel={c('Add subscription','Añadir suscripción')} onPress={()=>edit()} overlay={<StaffingIcon name="plus" size={16.5} color="#ffffff"/>}/>}</View>{!!notice&&<Text style={s.text}>{notice}</Text>}{!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {activeDraft&&<View style={s.editor}>{input(c('Subscription name','Nombre de la suscripción'),activeDraft.name,value=>change('name',value),{maxLength:160})}{select('assigned',c('Assigned employee','Empleado asignado'),activeDraft.employeeKey,[['',c('Choose employee','Elija empleado')],...(query.data?.employees??[]).map(person=>[person.key,`${person.name}${person.email?` · ${person.email}`:''}`] as [string,string])],value=>change('employeeKey',value))}{input(c('Cost per billing period','Costo por período'),activeDraft.amount,value=>change('amount',value),{keyboardType:'decimal-pad'})}{select('interval',c('Billing period','Período de facturación'),activeDraft.billingInterval,Object.entries(intervalLabels),value=>change('billingInterval',value as Draft['billingInterval']))}{input(c('Currency','Moneda'),activeDraft.currency,value=>change('currency',value.toUpperCase()),{maxLength:3})}{input(c('Category','Categoría'),activeDraft.category,value=>change('category',value),{maxLength:80,onFocus:()=>setMenus(old=>({...old,categorySuggestions:true}))})}{menus.categorySuggestions&&categories.filter(value=>value.toLocaleLowerCase().includes(activeDraft.category.toLocaleLowerCase())).map(value=><View key={value}>{button(value,()=>{change('category',value);setMenus(old=>({...old,categorySuggestions:false}));})}</View>)}{<BrandedDateField label={c('Next renewal (optional)','Próxima renovación (opcional)')} value={activeDraft.renewalDate??''} onChange={value=>change('renewalDate',value||null)}/>}{select('draftStatus',c('Status','Estado'),activeDraft.status,Object.entries(statusLabels),value=>change('status',value as Draft['status']))}{input(c('Work purpose / notes','Uso laboral / notas'),activeDraft.purpose,value=>change('purpose',value),{multiline:true,maxLength:2000})}<View style={s.row}>{button(busy?c('Saving…','Guardando…'):c('Save subscription','Guardar suscripción'),()=>void save(),busy)}{button(c('Cancel','Cancelar'),()=>{setDraft(null);setError('');},busy)}</View>{!query.data?.employees.length&&<Text style={s.text}>{c('Add employees to your company before assigning a subscription.','Añada empleados a su empresa antes de asignar una suscripción.')}</Text>}</View>}
    {input(c('Search subscriptions','Buscar suscripciones'),search,setSearch,{placeholder:c('Search subscriptions','Buscar suscripciones')})}
    {select('employee',c('Filter by employee','Filtrar por empleado'),employee,[['',c('All employees','Todos los empleados')],...[...new Map(all.map(row=>[row.employeeKey,row.employeeName])).entries()]],setEmployee)}{select('category',c('Filter by category','Filtrar por categoría'),category,[['',c('All categories','Todas las categorías')],...categories.map(value=>[value,value] as [string,string])],setCategory)}{select('status',c('Filter by status','Filtrar por estado'),status,[['',c('All statuses','Todos los estados')],...Object.entries(statusLabels)],setStatus)}
    <View style={s.row} accessibilityLabel={c('Filtered cost totals','Totales de costos filtrados')}><Text style={s.text}>{filtered.length} {c('subscriptions','suscripciones')}</Text>{Object.entries(totals).map(([currency,cents])=><Text key={currency} style={s.text}>{c('Monthly equivalent','Equivalente mensual')}: {money(cents,currency)} {currency}</Text>)}</View>
    {filtered.length?filtered.map(row=><View key={row.id} style={[s.record,{borderColor:brand.primary}]}><Text style={s.strong}>{row.name}</Text><Text style={s.text}>{row.employeeName}</Text>{!!row.category&&<Text style={s.text}>{row.category}</Text>}{!!row.purpose&&<Text style={s.text}>{row.purpose}</Text>}{!!row.renewalDate&&<Text style={s.text}>{c('Next renewal','Próxima renovación')}: {row.renewalDate}</Text>}<View style={s.row}><Text style={s.text}>{money(row.amountCents,row.currency)} {row.currency} / {intervalLabels[row.billingInterval]}</Text><ImagePill accessibilityLabel={statusLabels[row.status]} color={row.status==='active'?'green':row.status==='paused'?'amber':'grey'}>{statusLabels[row.status]}</ImagePill>{query.data?.canManage&&button(c('Edit','Editar'),()=>edit(row),busy)}</View></View>):<Text style={s.text}>{all.length?c('No subscriptions match these filters.','No hay suscripciones con estos filtros.'):c('No subscriptions yet.','Todavía no hay suscripciones.')}</Text>}
    </>}
  </View>;
}
const s=StyleSheet.create({section:{gap:16,padding:16,backgroundColor:'#242424',borderWidth:1,borderRadius:14},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:12},title:{flex:1,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,color:'#ececec'},text:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'},strong:{fontFamily:'Inter_700Bold',fontSize:12,color:'#ececec'},input:{minHeight:40,borderWidth:1,borderColor:'#555',borderRadius:8,backgroundColor:'#303034',paddingHorizontal:12,paddingVertical:9,fontFamily:'Inter_400Regular',fontSize:14,color:'#ececec'},field:{gap:4},editor:{borderTopWidth:1,borderBottomWidth:1,borderColor:'#555',paddingVertical:16,gap:12},button:{height:32,paddingHorizontal:8,borderWidth:1,borderColor:'#555',borderRadius:6,justifyContent:'center',alignItems:'center'},record:{borderWidth:1,borderColor:'#555',padding:14,gap:16,borderRadius:10,backgroundColor:'#303034'},error:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ef4444'}});
