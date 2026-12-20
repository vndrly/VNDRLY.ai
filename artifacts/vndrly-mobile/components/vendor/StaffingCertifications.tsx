import SelectionPopup,{type SelectionAnchor} from '@/components/SelectionPopup';
import StaffingTrainingCredit from './StaffingTrainingCredit';
import {uploadCredentialDocument,openCredentialDocument} from '@/lib/credential-documents';
import StatusShield from '@/components/StatusShield';
import CredentialExpiryIndicator from '@/components/profile/CredentialExpiryIndicator';
import WorkHubIcon from '@/components/work-hub/WorkHubIcon';
import ImagePill from '@/components/ImagePill';
import { expirationShield } from '@workspace/api-zod/profile-status';
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import EmployeeDialogContent from "@/components/EmployeeDialogContent";
import CredentialPhotoCapture from "@/components/CredentialPhotoCapture";
import EmployeeCredentialRenewal from '@/components/profile/EmployeeCredentialRenewal';
import { useRouter } from 'expo-router';
import { certificationProgram } from '@workspace/api-zod/certification-program-links';
import {
  CREDENTIAL_HOLDER_FIELD,
  credentialRequiresRecordNumber,
  EXTERNAL_CERTIFICATION_CATALOG,
} from "@workspace/api-zod/external-certification-catalog";
import StaffingIcon from './StaffingIcon';
import React, { useCallback, useEffect, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator, Switch,
  Alert,
  Platform,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import { BrandedOnboardingField, BrandedOnboardingSelect } from "@/components/OnboardingControls";
import BrandedDateField from '@/components/BrandedDateField';
import { GateCard } from "@/components/gate/GateCard";
import { GateRow } from "@/components/gate/GateChrome";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import AuthedImage from "@/components/AuthedImage";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAndUploadImage } from "@/lib/photos";
import { resolveStoragePath } from "@/lib/profile-photo";

const ProfileLicenses=React.lazy(()=>import("@/components/profile/ProfileLicenses"));
const isSafeCredentialUrl=(url:string|null|undefined)=>!!url&&(url.startsWith('/api/storage/')||url.startsWith('/objects/'));
function credentialAlert(title:string,message?:string,buttons?:import('react-native').AlertButton[]){
  if(Platform.OS!=='web'){Alert.alert(title,message,buttons);return;}
  if(buttons?.some(button=>button.style==='destructive')){if(window.confirm(message??title))buttons.find(button=>button.style==='destructive')?.onPress?.();}
  else window.alert([title,message].filter(Boolean).join('\n\n'));
}

type Cert = {
  id: number;
  name: string;
  issuer: string | null;
  certNumber: string | null;
  issuedDate: string | null;
  expirationDate: string | null;
  documentUrl: string | null;
  documentPath?: string | null;
  vendorVerifiedAt?: string | null;
  trainingCredit?: {families:{familyId:string}[];reviewNote:string};
  qualificationDetails?: Record<string, string> | null;
};

type FormState = {
  name: string;
  issuer: string;
  certNumber: string;
  issuedDate: string;
  expirationDate: string;
  documentPath: string;
  documentUrl: string;
  qualificationDetails: Record<string, string>;
};

const blankForm: FormState = {
  name: "",
  issuer: "",
  certNumber: "",
  issuedDate: "",
  expirationDate: "",
  documentPath: "",
  documentUrl: "",
  qualificationDetails: {},
};

type Props = {
  employeeId: number;
  onChanged?: () => void;
  defaultCertificationName?: string;
  profileTraining?: {assigned:React.ReactNode;completed:React.ReactNode;completedCount:number};
  showVendorVerify?: boolean;
  programStatuses?: Record<string,'unassigned'|'assigned'|'completed'>;
};

export default function EmployeeCertificationsPanel({ employeeId, onChanged, defaultCertificationName, profileTraining, programStatuses={},showVendorVerify=false }: Props) {
  const router = useRouter();
  const colors = useColors();
  const pairedDates=useWindowDimensions().width>=640;
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [renewing,setRenewing]=useState<Cert|null>(null);
  const [catalogNames,setCatalogNames]=useState<string[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [industryOpen,setIndustryOpen]=useState(false);
  const [form, setForm] = useState<FormState>(blankForm);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef=useRef<View>(null),[pickerAnchor,setPickerAnchor]=useState<SelectionAnchor|null>(null);
  const openPicker=()=>pickerRef.current?.measureInWindow((x,y,width,height)=>{setPickerAnchor({x,y,width,height});setPickerOpen(true);});
  const [credentialSearch, setCredentialSearch] = useState("");
  const credential = EXTERNAL_CERTIFICATION_CATALOG.find(item => item.name === form.name);
  const fields = credential ? [CREDENTIAL_HOLDER_FIELD, ...credential.fields] : [];
  const options = pickerOpen ? catalogNames.filter(name=>name.toLocaleLowerCase().includes(credentialSearch.toLocaleLowerCase().trim())&&!certs.some(cert=>cert.name===name&&cert.id!==editingId)).map(name=>({name})) : [];
  const [uploading, setUploading] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<Cert[]>(`/api/field-employees/${employeeId}/certifications`);
      setCerts(rows ?? []);
      setRenewing(current=>current?(rows??[]).find(row=>row.id===current.id)??current:null);
    } catch (e) {
      credentialAlert(t("common.error"), e instanceof Error ? e.message : t("employees.certifications.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [employeeId, t]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(()=>{let active=true;void apiFetch<string[]>('/api/certification-names').then(names=>{if(active)setCatalogNames(names);}).catch(()=>{if(active)setCatalogNames([]);});return()=>{active=false;};},[]);

  const startAdd = () => {
    setEditingId(null);
    const defaultType = EXTERNAL_CERTIFICATION_CATALOG.find(item =>
      item.name === defaultCertificationName ||
      (defaultCertificationName === "CDL" && item.name === "Commercial Driver License (CDL)"));
    setForm({ ...blankForm, name: defaultType?.name ?? "" });
    setFormOpen(true);
  };

  const startEdit = (c: Cert) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      issuer: c.issuer ?? "",
      certNumber: c.certNumber ?? "",
      issuedDate: c.issuedDate ?? "",
      expirationDate: c.expirationDate ?? "",
      documentPath: c.documentPath ?? "",
      documentUrl: c.documentUrl ?? "",
      qualificationDetails: c.qualificationDetails ?? {},
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      credentialAlert(t("common.error"), t("employees.certifications.nameRequired"));
      return;
    }
    if (credentialRequiresRecordNumber(form.name) && !form.certNumber.trim() ) {
      credentialAlert(t("common.error"), t("employees.certifications.numberRequired", { defaultValue: "Enter the certificate number or credential identifier." }));
      return;
    }
    setSaving(true);
    try {
      const data = {
        name: form.name.trim(),
        issuer: form.issuer.trim() || null,
        certNumber: form.certNumber.trim() || null,
        issuedDate: form.issuedDate.trim() || null,
        expirationDate: form.expirationDate.trim() || null,
        documentUrl: form.documentPath ? `/api/storage${form.documentPath}` : form.documentUrl || null,
        qualificationDetails: form.qualificationDetails,
        documentPath: form.documentPath || null,
      };
      if (editingId) {
        await apiFetch(`/api/field-employees/${employeeId}/certifications/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        });
      } else {
        await apiFetch(`/api/field-employees/${employeeId}/certifications`, {
          method: "POST",
          body: JSON.stringify(data),
        });
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(blankForm);
      await load();
      onChanged?.();
    } catch (e) {
      credentialAlert(t("common.error"), e instanceof Error ? e.message : t("employees.certifications.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const attachDocument = async (kind: 'Award document'|'Completion document') => {
    setUploading(true);
    try { const url=await uploadCredentialDocument();if(url)setForm(current=>({...current,qualificationDetails:{...current.qualificationDetails,[kind]:url}})); }
    catch(e){credentialAlert(t('common.error'),e instanceof Error?e.message:'Upload failed');}
    finally{setUploading(false);}
  };
  const attachSupportingDocument = async () => {
    setUploading(true);
    try { const url=await uploadCredentialDocument();if(url)setForm(current=>({...current,documentUrl:url,documentPath:""})); }
    catch(e){credentialAlert(t('common.error'),e instanceof Error?e.message:'Upload failed');}
    finally{setUploading(false);}
  };
  const viewDocument = (url:string) => {void openCredentialDocument(url).catch(e=>credentialAlert(t('common.error'),String(e.message)));};
  const takeCredentialPhoto = async () => {
    setUploading(true);
    try {
      const uploaded = await captureAndUploadImage({ maxBytes: 10 * 1024 * 1024 });
      if (uploaded) setForm((current) => ({ ...current, documentPath: uploaded.objectPath }));
    } catch (e) {
      credentialAlert(
        t("common.error"),
        e instanceof Error ? e.message : t("employees.certifications.photoFailed"),
      );
    } finally {
      setUploading(false);
    }
  };

  const remove = (c: Cert) => {
    credentialAlert(
      t("employees.certifications.removeTitle"),
      t("employees.certifications.removeConfirm", { name: c.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.remove"),
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/api/field-employees/${employeeId}/certifications/${c.id}`, {
                  method: "DELETE",
                });
                await load();
                onChanged?.();
              } catch (e) {
                credentialAlert(t("common.error"), e instanceof Error ? e.message : t("employees.certifications.deleteFailed"));
              }
            })();
          },
        },
      ],
    );
  };


  return (
    <><View style={{borderWidth:1,borderColor:'#555',borderRadius:6,padding:12,gap:12}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><StaffingIcon name="shield" size={20} color="#f59e0b"/><Text style={{fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,color:'#ececec'}}>Certifications &amp; Training ({certs.length})</Text></View><View ref={pickerRef} collapsable={false}><Pressable accessibilityRole="button" accessibilityLabel="Add certification" disabled={!catalogNames.some(name=>!certs.some(cert=>cert.name===name))} onPress={()=>{setCredentialSearch('');openPicker();}} style={{minHeight:44,borderWidth:1,borderColor:colors.primary,borderRadius:9999,paddingVertical:8,paddingHorizontal:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,backgroundColor:'#303034'}}><Text style={{flex:1,fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20,color:'#ececec'}}>{catalogNames.some(name=>!certs.some(cert=>cert.name===name))?'Add certification…':'All certifications added'}</Text><WorkHubIcon name="chevron-down" size={16} color={colors.primary}/></Pressable></View>
      {profileTraining && <View style={{flexDirection:"row",alignItems:"center"}}><View style={{flex:1}}><GateRow label={`Industry certifications (${loading ? "—" : certs.length})`} expanded={industryOpen} onPress={()=>setIndustryOpen(value=>!value)}/></View><Pressable accessibilityRole="button" accessibilityLabel="Add industry certification" onPress={startAdd} style={{height:32,minWidth:32,alignItems:"center",justifyContent:"center"}}><Text style={{color:colors.primary,fontSize:20}}>+</Text></Pressable></View>}
      {(!profileTraining || industryOpen) && (loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginVertical: 12 }} />
      ) : (
        certs.length===0?<Text style={styles.profileCertMeta}>{profileTraining?'No certifications yet. Use + to add a record.':'No certifications yet. Choose one from the dropdown above.'}</Text>:certs.map((c) => (
          <View key={c.id} style={{ borderColor: colors.primary, borderWidth: 2, borderRadius: 14, padding: profileTraining?12:16, backgroundColor: "#242426", gap: profileTraining?8:10 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${c.name}`} onPress={() => setRenewing(c)} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={[styles.certName, { color: colors.foreground, flex: 1 }]}>{c.name}</Text>
                {profileTraining?<CredentialExpiryIndicator expires={c.expirationDate}/>:<View style={{flexDirection:'row',gap:8,alignItems:'center'}}><Text style={{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'}}>{expirationShield(c.expirationDate)==='red'?'Expired':expirationShield(c.expirationDate)==='yellow'?'Expires within 60 days':c.expirationDate?'Valid':'No expiration'}</Text><StatusShield status={expirationShield(c.expirationDate)} label={c.expirationDate ? "Expires " + c.expirationDate : "No expiration"} /></View>}
              </View>
              {!!c.issuer && <Text style={[styles.certMeta, { color: colors.mutedForeground }]}>{c.issuer}</Text>}
              {c.issuedDate&&<Text style={styles.profileCertMeta}>Issued: {c.issuedDate}</Text>}
              {c.expirationDate&&<Text style={[styles.profileCertMeta,{color:expirationShield(c.expirationDate)==='red'?'#ef4444':expirationShield(c.expirationDate)==='yellow'?'#fbbf24':'#00db8b'}]}>Expires: {c.expirationDate}</Text>}
              {Object.entries(c.qualificationDetails ?? {}).filter(([label, value]) => value && !['Award document', 'Completion document'].includes(label)).map(([label, value]) => <Text key={label} style={[styles.certMeta, { color: colors.foreground }]}>{label}: {value}</Text>)}
            </Pressable>
            {<>{Object.entries(c.qualificationDetails??{}).filter(([label,value])=>isSafeCredentialUrl(value)&&['Award document','Completion document'].includes(label)).map(([label,value])=><Pressable key={label} accessibilityRole="link" onPress={()=>viewDocument(value)}><Text style={[styles.profileCertMeta,{textDecorationLine:'underline'}]}>View {label.toLowerCase()}</Text></Pressable>)}{isSafeCredentialUrl(c.documentUrl)&&<Pressable accessibilityRole="link" onPress={()=>viewDocument(c.documentUrl!)}><Text style={[styles.profileCertMeta,{textDecorationLine:'underline'}]}>View supporting document</Text></Pressable>}{!!c.certNumber&&<Text style={styles.profileCertMeta}>Certificate number: {c.certNumber}</Text>}{!c.vendorVerifiedAt&&<ImagePill accessibilityLabel="Unverified" color="amber">Unverified</ImagePill>}</>}
            {showVendorVerify&&<><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Switch value={!!c.vendorVerifiedAt} onValueChange={async vendorVerified=>{await apiFetch(`/api/field-employees/${employeeId}/certifications/${c.id}`,{method:'PATCH',body:JSON.stringify({name:c.name,issuer:c.issuer,certNumber:c.certNumber,issuedDate:c.issuedDate,expirationDate:c.expirationDate,documentUrl:c.documentUrl,documentPath:c.documentPath,vendorVerified})});await load();onChanged?.();}}/><Text style={{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'}}>Verified</Text></View><StaffingTrainingCredit employeeId={employeeId} certificateId={c.id} credit={c.trainingCredit} onSaved={load}/></>}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={() => startEdit(c)}>{t("common.edit")}</ProfileMiniCardButton>
              <ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={() => remove(c)}>{t("common.remove")}</ProfileMiniCardButton>
            </View>
          </View>
        ))
      ))}

      {renewing&&<EmployeeCredentialRenewal employeeId={employeeId} credential={renewing} onClose={()=>setRenewing(null)} onEditDetails={()=>{const selected=renewing;setRenewing(null);startEdit(selected);}} onSaved={()=>{void load();onChanged?.();}}/>}
      {formOpen ? (
        <EmployeeDialogContent visible bodyGap={12} title={editingId ? t("employees.certifications.editTitle") : t("employees.certifications.addTitle")} onClose={()=>setFormOpen(false)} busy={saving||uploading} draftValue={form} footer={<><ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={()=>setFormOpen(false)} disabled={saving||uploading}>{t("common.cancel")}</ProfileMiniCardButton><ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={save} loading={saving}>{editingId?t("common.save"):t("common.add")}</ProfileMiniCardButton></>}>
          {profileTraining&&<CredentialPhotoCapture disabled={uploading||saving} onCapture={url=>setForm(current=>({...current,documentUrl:url,documentPath:""}))}/>}
          {(['Award document','Completion document'] as const).map(kind=><View key={kind}>
            <ProfileMiniCardButton borderColor={colors.primary} disabled={uploading||saving} onPress={()=>void attachDocument(kind)}>{'Attach '+kind.toLowerCase()+' (photo / PDF)'}</ProfileMiniCardButton>
            {!!form.qualificationDetails[kind]&&<ProfileMiniCardButton borderColor={colors.primary} onPress={()=>viewDocument(form.qualificationDetails[kind])}>{'View '+kind.toLowerCase()}</ProfileMiniCardButton>}
          </View>)}
          {editingId ? (
            <Text style={{ color: colors.foreground }}>{form.name}</Text>
          ) : (
<View ref={pickerRef} collapsable={false}>          <BrandedOnboardingSelect
            compact compactHeight={40}
            onPress={() => { setCredentialSearch(defaultCertificationName === "PEC" && !form.name ? "PEC" : ""); openPicker(); }}
            testID="input-cert-name"
            label="Name *"
            value={form.name || t("employees.certifications.chooseType", { defaultValue: "Choose credential type" })}
            expanded={pickerOpen}
          /></View>
          )}
          {editingId && !credential && (
            <Text style={{ color: colors.mutedForeground }}>
              {t("employees.certifications.unmapped", { defaultValue: "This saved credential has no catalog match." })}
            </Text>
          )}
          <BrandedOnboardingField compact compactHeight={40}
            label={credential?.recordNumberOptional
              ? t("employees.certifications.optionalRecordNumber", { defaultValue: "Record number (if shown)" })
              : t("employees.certifications.numberLabel") + " *"}
            testID="input-cert-number"
            value={form.certNumber}
            onChangeText={(v) => setForm({ ...form, certNumber: v })}
          />
          <BrandedOnboardingField compact compactHeight={40}
            label={t("employees.certifications.issuerLabel")}
            placeholder="Optional"
            value={form.issuer}
            onChangeText={(v) => setForm({ ...form, issuer: v })}
          />
          {fields.map(field => /date$/i.test(field) ? <BrandedDateField compact compactHeight={40} key={field} label={field} value={form.qualificationDetails[field] ?? ''}
            onChange={value => setForm(current => ({...current, qualificationDetails: {...current.qualificationDetails, [field]: value}}))} /> : (
            <BrandedOnboardingField compact compactHeight={40}
              key={field}
              label={field}
              value={form.qualificationDetails[field] ?? ""}
              onChangeText={value => setForm(current => ({
                ...current,
                qualificationDetails: { ...current.qualificationDetails, [field]: value },
              }))}
            />
          ))}
          {credential?.nonExpiring && (
            <Text style={{ color: colors.mutedForeground }}>
              {t("employees.certifications.noIssuerExpiry", { defaultValue: "The issuer does not set an expiry. Leave Expires blank unless your credential shows one." })}
            </Text>
          )}
          <View style={{flexDirection:pairedDates?"row":"column",gap:12}}><View style={{flex:1}}><BrandedDateField compact compactHeight={40}
            label="Issued (optional)"
            value={form.issuedDate}
            onChange={(v) => setForm({ ...form, issuedDate: v })}
          />
          </View><View style={{flex:1}}><BrandedDateField compact compactHeight={40}
            label="Expires"
            value={form.expirationDate}
            onChange={(v) => setForm({ ...form, expirationDate: v })}
          />
          </View></View><View style={{gap:8}}><Text style={{color:colors.foreground,fontFamily:'Inter_400Regular',fontSize:14}}>Certification card / document</Text><ProfileMiniCardButton borderColor={colors.primary} disabled={uploading||saving} onPress={()=>void attachSupportingDocument()}>Choose file</ProfileMiniCardButton>
          {!!(form.documentPath || form.documentUrl) && <ProfileMiniCardButton borderColor={colors.primary} onPress={() => viewDocument(form.documentPath ? `/api/storage${form.documentPath}` : form.documentUrl)}>View supporting document</ProfileMiniCardButton>}
</View>


      </EmployeeDialogContent>) : null}
      {pickerOpen&&pickerAnchor&&<SelectionPopup visible label="Certification choices" anchor={pickerAnchor} onClose={()=>setPickerOpen(false)}>
        <View>
            <BrandedOnboardingField compact={!!profileTraining}
              label="Search certifications"
              value={credentialSearch}
              onChangeText={setCredentialSearch}
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {options.map(option => {
                const program = certificationProgram(option.name);
                const status=program?programStatuses[program.id]??'unassigned':'unassigned';
                return <View key={option.name} style={styles.pickerRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={option.name}
                  accessibilityState={{ selected: option.name === form.name }}
                  style={[styles.pickerOption, { borderBottomColor: colors.border }]}
                  onPress={() => {
                    setForm(current => {
                      if(!formOpen)return {...blankForm,name:option.name};
                      if (option.name === current.name) return current;

                      return {
                        ...current, name: option.name,
                        qualificationDetails: {},
                      };
                    });
                    setPickerOpen(false);
                    if(!formOpen){setEditingId(null);setFormOpen(true);}
                  }}
                >
                  <Text numberOfLines={2} style={{ minWidth: 0, flexShrink: 1, lineHeight: 20, color: option.name === form.name ? colors.primary : colors.foreground }}>{option.name}</Text>
                </Pressable>
                {program && <Pressable accessibilityRole="link" accessibilityLabel={`VNDRLY/U Cert: ${program.title}`}
                  style={styles.programLink} onPress={() => { setPickerOpen(false); setFormOpen(false); router.push(`/work-hub/bundle/${program.id}` as never); }}>
                  <Image source={status==='completed'?require('@/assets/images/vndrly-u-completed.png'):status==='assigned'?require('@/assets/images/vndrly-u-assigned.png'):require('@/assets/images/vndrly-u-unassigned.png')} accessibilityLabel={status==='completed'?'Completed':status==='assigned'?'Assigned, incomplete':'Unassigned'} resizeMode="contain" style={{width:112,height:24,maxWidth:'100%'}}/>
                </Pressable>}
                </View>;
              })}
              {!options.length && <Text style={{ color: colors.mutedForeground }}>{"No matching certifications."}</Text>}
            </ScrollView>
          </View></SelectionPopup>}

      <DismissibleModal
        visible={!!previewPhoto}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewPhoto(null)}
      >
        <Pressable
          style={styles.photoBackdrop}
          onPress={() => setPreviewPhoto(null)}
          testID="cert-photo-modal"
        >
          {previewPhoto ? (
            <AuthedImage
              uri={previewPhoto}
              style={styles.photoPreview}
              resizeMode="contain"
              testID="cert-photo-image"
            />
          ) : null}
          <TouchableOpacity
            onPress={() => setPreviewPhoto(null)}
            style={styles.photoClose}
            accessibilityLabel={t("common.close")}
            testID="button-close-cert-photo"
          >
            <StaffingIcon name="x" size={24} color="#ffffff" />
          </TouchableOpacity>
        </Pressable>
      </DismissibleModal>
    </View><React.Suspense fallback={null}><ProfileLicenses employeeId={employeeId}/></React.Suspense>{profileTraining&&<><React.Suspense fallback={null}><ProfileLicenses employeeId={employeeId} inlineAdd/></React.Suspense>{profileTraining.completed}</>}</>
  );
}

const styles = StyleSheet.create({
  picker: { width: "92%", maxWidth: 600, maxHeight: "80%", padding: 16, gap: 10, borderWidth: 1, borderRadius: 14, backgroundColor: "#242426" },
  pickerRow: { flexDirection: 'row', minWidth: 0, maxWidth: '100%', alignItems: 'stretch' },
  programLink: { width: 128, flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', padding: 8 },
  pickerOption: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center", borderBottomWidth: 1, paddingVertical: 8 },
  certRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 },
  certName: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  certMeta: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },
  profileCertMeta: {fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20,color:'#ececec'},
  iconBtn: { padding: 6 },
  form: { minWidth: 0, maxWidth: '100%', borderWidth: 1, borderRadius: 10, padding: 12, gap: 6, marginTop: 4 },
  formTitle: { fontFamily: "Inter_700Bold", fontWeight:'700',fontSize:17,lineHeight:22,marginBottom:4 },
  formActions: { flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" },
  photoBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center", padding: 20 },
  photoPreview: { width: "100%", height: "78%" },
  photoClose: { position: "absolute", top: 48, right: 20, width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
