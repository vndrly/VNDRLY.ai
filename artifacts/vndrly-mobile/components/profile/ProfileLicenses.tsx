import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import {catalogDisplayTitle} from '@workspace/api-zod/catalog-profile';
import React,{useState} from 'react';
import {Alert,Platform,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import EmployeeDialogContent from '../EmployeeDialogContent';
import {ModalPressable as Pressable} from '../ModalDraft';
import CredentialPhotoCapture from '../CredentialPhotoCapture';
import CredentialExpiryIndicator from './CredentialExpiryIndicator';
import {PROFILE_LICENSE_TYPES,ProfileLicenseBody,type ProfileLicenseInput,type ProfileLicenseRecord} from '@workspace/api-zod/profile-licenses';
import {expirationShield} from '@workspace/api-zod/profile-status';
import {useGateQuery} from '@/hooks/use-gate-query';
import {GateRow,gateStyle,useGateCopy} from '../gate/GateChrome';
import StatusShield from '../StatusShield';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {uploadCredentialDocument,openCredentialDocument} from '@/lib/credential-documents';
import {BrandedOnboardingField,BrandedOnboardingSelect} from '../OnboardingControls';
import BrandedDateField from '../BrandedDateField';
import ProfileMiniCardButton from '../ProfileMiniCardButton';

const empty:ProfileLicenseInput={type:'driver',issuer:'',jurisdiction:'',number:'',scope:'',restrictions:'',issuedDate:'',expirationDate:'',noExpiration:false,documentUrl:'',evaluationDate:'',evaluator:'',trainingReference:'',holderName:'',licenseClass:'',endorsements:'',frontPhotoUrl:'',backPhotoUrl:''};
const expirationTextColors={green:'#00db8b',yellow:'#fbbf24',red:'#ef4444',grey:'#a1a1aa'};
export default function ProfileLicenses({employeeId,inlineAdd=false}:{employeeId:number;inlineAdd?:boolean}){
 const [open,setOpen]=useState(false),[editor,setEditor]=useState(false),[id,setId]=useState<number|null>(null),[form,setForm]=useState<ProfileLicenseInput>({...empty}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[typesOpen,setTypesOpen]=useState(false);
 const c=useGateCopy(),colors=useColors(),path=`/api/field-employees/${employeeId}/licenses`,query=useGateQuery<ProfileLicenseRecord[]>(path,Boolean(employeeId));
 const viewport=useWindowDimensions().width,wide=viewport>=640;
 const [gridWidth,setGridWidth]=useState<number>();
 const fieldWidth=wide?((gridWidth??(Math.min(600,viewport-24)-36))-12)/2:'100%';
 const definition=PROFILE_LICENSE_TYPES.find(type=>type.id===form.type)!;
 const employer=definition.kind==='employer',equipment='equipment' in definition;
 const card={gap:8,padding:16,borderWidth:2,borderColor:colors.primary,borderRadius:14,backgroundColor:'#242426'};
 async function run(work:()=>Promise<void>){setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Could not save record.');}finally{setBusy(false);}}
 function remove(row:ProfileLicenseRecord){const message=c('Remove this record?','¿Eliminar este registro?');const confirmed=()=>void run(async()=>{await apiFetch(`${path}/${row.id}`,{method:'DELETE'});await query.refetch();});if(Platform.OS==='web'){if(window.confirm(message))confirmed();}else Alert.alert(message,undefined,[{text:c('Cancel','Cancelar'),style:'cancel'},{text:c('Remove','Eliminar'),style:'destructive',onPress:confirmed}]);}
 function edit(row?:ProfileLicenseRecord){setId(row?.id??null);setForm(row?Object.fromEntries(Object.keys(empty).map(key=>[key,row[key as keyof ProfileLicenseInput]??empty[key as keyof ProfileLicenseInput]])) as ProfileLicenseInput:{...empty});setEditor(true);setError('');}
 const field=(key:Exclude<keyof ProfileLicenseInput,'noExpiration'>,label:string,date=false)=><View key={key} style={{width:fieldWidth}}>{date?<BrandedDateField compact compactHeight={40} key={key} label={label} value={form[key]??''} onChange={value=>setForm(f=>({...f,[key]:value}))}/>:<BrandedOnboardingField compact compactHeight={40} key={key} label={label} value={form[key]??''} editable={!busy} onChangeText={value=>setForm(f=>({...f,[key]:value}))}/>}</View>;
 const button=(label:string,onPress:()=>void)=><ProfileMiniCardButton borderColor={colors.primary} disabled={busy} onPress={onPress}>{label}</ProfileMiniCardButton>;
 const document=(key:'frontPhotoUrl'|'backPhotoUrl'|'documentUrl',label:string)=><View key={key} style={{gap:4}}><Text style={gateStyle.text}>{label}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{button(c('Take photo','Tomar foto'),()=>void run(async()=>{const url=await uploadCredentialDocument('camera');if(url)setForm(f=>({...f,[key]:url}));}))}{button(key==='documentUrl'?c('Choose photo / PDF','Elegir foto / PDF'):c('Choose photo','Elegir foto'),()=>void run(async()=>{const url=await uploadCredentialDocument(key==='documentUrl'?'files':'photos');if(url)setForm(f=>({...f,[key]:url}));}))}{!!form[key]&&button(c('View attached document','Ver documento adjunto'),()=>void run(()=>openCredentialDocument(form[key]!)))}</View></View>;
 return <>
 <View style={{flexDirection:'row',alignItems:'center',gap:8}}><View style={{flex:1}}><GateRow label={`${c('Licenses & regulatory credentials','Licencias y credenciales regulatorias')} (${query.data?query.data.length:'—'})`} expanded={open} onPress={()=>setOpen(!open)}/></View>{inlineAdd&&<ProfileMiniCardButton borderColor={colors.primary} accessibilityLabel={c('Add license or regulatory credential','Agregar licencia o credencial regulatoria')} disabled={busy} onPress={()=>edit()}>+</ProfileMiniCardButton>}</View>
 {open&&<View style={{gap:12,paddingVertical:12}}>
 <Text style={gateStyle.text}>{c('Add licenses or other regulatory credentials. Training completion does not issue a government license or employer permission to operate equipment.','Agrega licencias u otras credenciales regulatorias. Completar capacitación no otorga una licencia gubernamental ni permiso del empleador para operar equipo.')}</Text>
 {query.isLoading&&<Text style={gateStyle.text}>{c('Loading…','Cargando…')}</Text>}
 {query.error&&<Text accessibilityRole="alert" style={gateStyle.text}>{query.error.message}</Text>}
 {query.data?.length===0&&<Text style={gateStyle.muted}>{c('No records added.','Sin registros.')}</Text>}
 {[false,true].map(employerGroup=><React.Fragment key={String(employerGroup)}>{employerGroup&&query.data?.some(row=>row.type==='equipment-authorization')&&<Text style={gateStyle.text}>{c('Employer equipment authorizations','Autorizaciones del empleador para equipo')}</Text>}{query.data?.filter(row=>(row.type==='equipment-authorization')===employerGroup).map(row=>{const type=PROFILE_LICENSE_TYPES.find(t=>t.id===row.type),status=expirationShield(row.expirationDate,row.noExpiration);return <View key={row.id} style={card}>
 <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Text style={[gateStyle.text,{flex:1}]}>{type?c(type.name,type.es):row.type}</Text>{inlineAdd?<CredentialExpiryIndicator expires={row.expirationDate} noExpiration={row.noExpiration}/>:<StatusShield status={status} label={row.expirationDate?'Expires '+row.expirationDate:'No expiration recorded'}/>}</View>
 <Text style={gateStyle.text}>{catalogDisplayTitle(row.issuer)} · {row.jurisdiction||row.scope}</Text>
 <Text style={[gateStyle.text,{color:expirationTextColors[status]}]}>{row.number?`${row.number} · `:''}{row.expirationDate&&row.expirationDate<new Date().toLocaleDateString('en-CA')?c('Expired','Vencida'):row.expirationDate?c('Expires','Vence'):c('No expiration recorded','Sin vencimiento registrado')} {row.expirationDate}</Text>
 {([['holderName','Name on license','Nombre en la licencia'],['licenseClass','License class','Clase de licencia'],['endorsements','Endorsements','Endosos'],['scope','Scope','Alcance'],['restrictions','Restrictions','Restricciones'],['trainingReference','Supporting evidence','Evidencia de respaldo']] as const).map(([key,label,spanish])=>row[key]?<Text key={key} style={gateStyle.text}>{c(label,spanish)}: {catalogDisplayTitle(row[key]!)}</Text>:null)}
 {row.evaluationDate&&<Text style={gateStyle.text}>{c('Evaluation','Evaluación')}: {row.evaluationDate} · {row.evaluator}</Text>}
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['frontPhotoUrl','backPhotoUrl','documentUrl'] as const).map((key,index)=>row[key]?<React.Fragment key={key}>{button(index===0?c('View license front','Ver frente de licencia'):index===1?c('View license back','Ver reverso de licencia'):c('View document','Ver documento'),()=>void run(()=>openCredentialDocument(row[key]!)))}</React.Fragment>:null)}{button(c('Edit','Editar'),()=>edit(row))}{button(c('Remove','Eliminar'),()=>remove(row))}</View>
 </View>;})}</React.Fragment>)}
 {!inlineAdd&&button(c('Add record','Agregar registro'),()=>edit())}
 {!!error&&!editor&&<Text accessibilityRole="alert" style={gateStyle.text}>{error}</Text>}
 </View>}
 <EmployeeDialogContent visible={editor} title={c('License or authorization record','Registro de licencia o autorización')} onClose={()=>setEditor(false)} busy={busy} draftValue={form}>
 {inlineAdd&&<CredentialPhotoCapture disabled={busy} onCapture={url=>setForm(current=>({...current,documentUrl:url}))}/>}
 <BrandedOnboardingSelect compact compactHeight={40} label={c('Record type','Tipo de registro')} value={c(definition.name,definition.es)} expanded={typesOpen} onPress={()=>setTypesOpen(!typesOpen)}/>
 {typesOpen&&PROFILE_LICENSE_TYPES.map(type=><GateRow key={type.id} label={c(type.name,type.es)} onPress={()=>{setForm(f=>({...f,type:type.id}));setTypesOpen(false);}}/>)}
 <Text style={gateStyle.text}>{c('Add the details you have. All fields below are optional.','Agrega los datos disponibles. Todos los campos siguientes son opcionales.')}</Text>
 {equipment&&<Text style={gateStyle.text}>{employer?c('Employer equipment authorization, separate from a government license.','Autorización del empleador para equipo, separada de una licencia gubernamental.'):c('Government-issued equipment license. Employer authorization is a separate record type.','Licencia de equipo emitida por el gobierno. La autorización del empleador es otro tipo de registro.')}</Text>}
 <View onLayout={event=>setGridWidth(event.nativeEvent.layout.width)} style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{field('issuer',employer?c('Authorizing employer','Empleador que autoriza'):c('Issuing authority','Autoridad emisora'))}{field('jurisdiction',employer?c('Site / jurisdiction','Sitio / jurisdicción'):form.type==='driver'?c('Issuing state / territory','Estado / territorio emisor'):c('Issuing jurisdiction','Jurisdicción emisora'))}
 {field('number',employer?c('Authorization number','Número de autorización'):c('License / credential number','Número de licencia / credencial'))}
 {form.type==='driver'&&<>{field('holderName',c('Name on license','Nombre en la licencia'))}{field('licenseClass',c('License class (A, B, C or other)','Clase de licencia (A, B, C u otra)'))}{field('endorsements',c('Endorsements','Endosos'))}</>}
 {field('scope',equipment?c('Equipment classes / models / capacities','Clases / modelos / capacidades de equipo'):form.type==='driver'?c('Additional scope','Alcance adicional'):c('Class / endorsements / scope','Clase / endosos / alcance'))}{field('restrictions',c('Restrictions','Restricciones'))}{field('issuedDate',c('Issue date','Fecha de emisión'),true)}
 {!form.noExpiration&&field('expirationDate',c('Expiration date','Fecha de vencimiento'),true)}
 <Pressable accessibilityRole="checkbox" accessibilityLabel={c('No expiration stated by issuer','El emisor no indica vencimiento')} accessibilityState={{checked:form.noExpiration,disabled:busy}} disabled={busy} onPress={()=>setForm(f=>({...f,noExpiration:!f.noExpiration,expirationDate:''}))} style={{width:fieldWidth,flexDirection:'row',gap:8,alignItems:'center',minHeight:32}}><BrandedCheckboxMark checked={form.noExpiration}/><Text style={[gateStyle.text,{flex:1}]}>{c('No expiration stated by issuer','El emisor no indica vencimiento')}</Text></Pressable>
 {employer?<>{field('evaluationDate',c('Equipment evaluation date','Fecha de evaluación del equipo'),true)}{field('evaluator',c('Evaluator / authorizing person','Evaluador / persona que autoriza'))}{field('trainingReference',c('Training / evaluation evidence reference','Referencia de capacitación / evaluación'))}</>:null}</View>{!employer&&<>{document('frontPhotoUrl',c('License front photo','Foto del frente de licencia'))}{document('backPhotoUrl',c('License back photo','Foto del reverso de licencia'))}</>}
 {document('documentUrl',c('Supporting document','Documento de respaldo'))}
 {!!error&&<Text accessibilityRole="alert" style={gateStyle.text}>{error}</Text>}
 <View style={{flexDirection:'row',justifyContent:'flex-end',gap:8}}>{button(c('Cancel','Cancelar'),()=>setEditor(false))}{button(c('Save record','Guardar registro'),()=>void run(async()=>{const parsed=ProfileLicenseBody.safeParse(form);if(!parsed.success){setError(parsed.error.issues[0]?.message??'Check the form');return;}await apiFetch(id?`${path}/${id}`:path,{method:id?'PUT':'POST',body:JSON.stringify(parsed.data)});await query.refetch();setEditor(false);} ))}</View>
 </EmployeeDialogContent>
 </>;
}

