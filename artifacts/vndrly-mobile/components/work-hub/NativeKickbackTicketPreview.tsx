import React,{useId,useRef,useState,type ReactNode} from 'react';
import {Text,View} from 'react-native';
import {useColors} from '@/hooks/useColors';
import {ModalPressable as Pressable,ModalTextInput as TextInput} from '../ModalDraft';
import Button from './WorkHubMiniCardButton';
import WorkHubIcon from './WorkHubIcon';
import GateSelectField from '../GateSelectField';
import SampleTicketFactSheet,{text} from './SampleTicketFactSheet';
import {originalCrewSize,originalHoursPerTechnician,originalLaborHours,sampleAfe,sampleCharges,variableChargeIndexes,rentalCategories,sampleMoney,sampleCancelledStatus,type SampleCharge,type KickbackSubmission,type KickbackPayment,type LaborDraft,type VariableChargeKind,type ChargeDraft,type EquipmentDraft,type KickbackAmendments} from '../../../vndrly/src/components/work-hub/notification-preview-data';
const heading={...text,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22};
const formatCallTime=(value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function totalLaborHours(charges:SampleCharge[]){return Number(charges.reduce((sum,charge)=>sum+(charge.unit==='labor hours'?charge.quantity:0),0).toFixed(2));}
function readSampleQuantity(value:string,cents=false){const valid=/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value),amount=Number(value);if(!valid||!Number.isSafeInteger(Math.round(amount*100)))return null;return cents?Math.round(amount*100):amount;}
export default function NativeKickbackTicketPreview({ submission, onResubmit, payment, onMarkPaid, cancelledAt, onCancel, onArchive, markRead, close }: {
  submission: KickbackSubmission | null;
  onResubmit: (amendments: KickbackAmendments) => void;
  payment: KickbackPayment | null;
  onMarkPaid: (amendments: KickbackAmendments) => void;
  cancelledAt: string | null;
  onCancel: () => void;
  onArchive: () => void;
  markRead: ReactNode;
  close: ReactNode;
}) {
  const finalized = !!payment || !!cancelledAt;
  const amendable = !submission && !finalized;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [laborDrafts, setLaborDrafts] = useState<LaborDraft[]>([{
    id: "labor", technicians: String(originalCrewSize), hours: String(originalHoursPerTechnician),
    rate: (sampleCharges[0].rateCents / 100).toFixed(2),
  }]);
  const [billing, setBilling] = useState(() => sampleCharges.map((charge) => ({
    quantity: String(charge.rentalHours ?? charge.quantity), rate: (charge.rateCents / 100).toFixed(2),
  })));
  const [afe, setAfe] = useState(submission?.afe ?? sampleAfe);
  const [editingAfe, setEditingAfe] = useState(false);
  const [editingLabor, setEditingLabor] = useState<string | null>(null);
  const nextLaborNumber = useRef(2);
  const [monitorPieces, setMonitorPieces] = useState("1");
  const [monitorRemoved, setMonitorRemoved] = useState(submission?.monitorRemoved ?? false);
  const [mileageRemoved, setMileageRemoved] = useState(false);
  const [perDiemRemoved, setPerDiemRemoved] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<string | null>(null);
  const [equipmentDrafts, setEquipmentDrafts] = useState<EquipmentDraft[]>([]);
  const nextEquipmentNumber = useRef(1);
  const [editingCharge, setEditingCharge] = useState<string | null>(null);
  const [extraChargeDrafts, setExtraChargeDrafts] = useState<ChargeDraft[]>([]);
  const nextChargeNumber = useRef({ mileage: 2, "per-diem": 2 });
  const laborEditorId = useId();
  const equipmentEditorId = useId();
  const chargeEditorId = useId();
  const laborEntries = laborDrafts.map((entry) => ({
    id: entry.id, technicians: readSampleQuantity(entry.technicians),
    hours: readSampleQuantity(entry.hours), rateCents: readSampleQuantity(entry.rate, true),
  }));
  const laborCharges = laborEntries.map((entry) => {
    const technicians = entry.technicians ?? 0;
    const hoursPerTechnician = entry.hours ?? 0;
    return {
      ...sampleCharges[0], id: entry.id, label: entry.id === "labor" ? sampleCharges[0].label : `Technician labor ${entry.id.slice("labor-".length)}`,
      quantity: Number((technicians * hoursPerTechnician).toFixed(2)), rateCents: entry.rateCents ?? 0,
      technicians, hoursPerTechnician,
    };
  });
  const crewSize = laborCharges.reduce((total, charge) => total + charge.technicians, 0);
  const updatedAfe = afe.trim();
  const parsedMonitorPieces = readSampleQuantity(monitorPieces);
  const monitorHours = readSampleQuantity(billing[1].quantity);
  const quantities = billing.map((entry, index) => index === 1
    ? monitorRemoved ? 0 : parsedMonitorPieces != null && monitorHours != null ? parsedMonitorPieces * monitorHours : null
    : readSampleQuantity(entry.quantity));
  const rates = billing.map((entry, index) => index === 1 && monitorRemoved ? 0 : readSampleQuantity(entry.rate, true));
  const monitorCharge = {
    ...sampleCharges[1], quantity: quantities[1] ?? sampleCharges[1].quantity, rateCents: rates[1] ?? sampleCharges[1].rateCents,
    pieces: monitorRemoved ? 0 : parsedMonitorPieces ?? 1, rentalHours: monitorHours ?? 24,
  };
  const rentalCharges = equipmentDrafts.map((entry) => ({
    id: entry.id, label: entry.label.trim(), unit: "equipment hours",
    pieces: readSampleQuantity(entry.pieces), rentalHours: readSampleQuantity(entry.hours), rateCents: readSampleQuantity(entry.rate, true),
  }));
  const extraCharges = extraChargeDrafts.map((entry) => {
    const original = sampleCharges[variableChargeIndexes[entry.kind]];
    return {
      kind: entry.kind, id: entry.id, label: `${original.label} ${entry.id.slice(entry.kind.length + 1)}`,
      unit: original.unit, quantity: readSampleQuantity(entry.quantity), rateCents: readSampleQuantity(entry.rate, true),
    };
  });
  const chargeRemoved = (index: number) => (index === 2 && mileageRemoved) || (index === 3 && perDiemRemoved);
  const charges: SampleCharge[] = [...laborCharges, monitorCharge, ...rentalCharges.map((charge, index) => ({
    ...charge, label: charge.label || `Equipment rental ${index + 2}`,
    pieces: charge.pieces ?? 0, rentalHours: charge.rentalHours ?? 0,
    quantity: (charge.pieces ?? 0) * (charge.rentalHours ?? 0), rateCents: charge.rateCents ?? 0,
  })), ...sampleCharges.slice(2).flatMap((charge, offset) => {
    const index = offset + 2;
    const added = extraCharges.filter((entry) => entry.kind === charge.id).map(({ id, label, unit, quantity, rateCents }) => ({
      id, label, unit, quantity: quantity ?? 0, rateCents: rateCents ?? 0,
    }));
    if (chargeRemoved(index)) return added;
    return [{ ...charge, quantity: quantities[index] ?? charge.quantity, rateCents: rates[index] ?? charge.rateCents }, ...added];
  })];
  const totalCents = charges.reduce((sum, charge) => sum + Math.round(charge.quantity * charge.rateCents), 0);
  const changed = updatedAfe !== sampleAfe || crewSize !== originalCrewSize || laborCharges.length !== 1 || mileageRemoved || perDiemRemoved ||
    charges.some((charge) => {
      const original = sampleCharges.find((entry) => entry.id === charge.id);
      return !original || charge.quantity !== original.quantity || charge.rateCents !== original.rateCents ||
        charge.pieces !== original.pieces || charge.rentalHours !== original.rentalHours;
    });
  const validDraft = !!updatedAfe &&
    laborEntries.every((entry) => entry.technicians != null && entry.technicians > 0 && Number.isInteger(entry.technicians) &&
      entry.hours != null && entry.rateCents != null) &&
    quantities.every((value, index) => value != null || chargeRemoved(index)) &&
    rates.every((value, index) => value != null || chargeRemoved(index)) &&
    (monitorRemoved || (parsedMonitorPieces != null && parsedMonitorPieces > 0 && Number.isInteger(parsedMonitorPieces))) &&
    rentalCharges.every((charge) => !!charge.label && charge.pieces != null && charge.pieces > 0 &&
      Number.isInteger(charge.pieces) && charge.rentalHours != null && charge.rateCents != null) &&
    extraCharges.every((charge) => charge.quantity != null && charge.rateCents != null) &&
    Number.isSafeInteger(totalCents);
  const amendments = { crewSize, afe: updatedAfe, charges, monitorRemoved };
  const savedFactSheet = payment ?? submission;
  const updateBilling = (index: number, field: "quantity" | "rate", value: string) => {
    setBilling((entries) => entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, [field]: value } : entry));
  };
  const selectedLabor = laborDrafts.find((entry) => entry.id === editingLabor);
  const updateLabor = (id: string, field: "technicians" | "hours" | "rate", value: string) => {
    setLaborDrafts((entries) => entries.map((entry) => entry.id === id ? { ...entry, [field]: value } : entry));
  };
  const addLabor = () => {
    const id = `labor-${nextLaborNumber.current++}`;
    setLaborDrafts((entries) => [...entries, { id, technicians: "", hours: "", rate: "" }]);
    setEditingEquipment(null);
    setEditingCharge(null);
    setEditingLabor(id);
  };
  const addEquipment = (label = "") => {
    const id = `rental-${nextEquipmentNumber.current++}`;
    setEquipmentDrafts((entries) => [...entries, { id, label, pieces: "", hours: "", rate: "" }]);
    setEditingLabor(null);
    setEditingCharge(null);
    setEditingEquipment(id);
  };
  const updateEquipment = (id: string, field: "label" | "pieces" | "hours" | "rate", value: string) => {
    setEquipmentDrafts((entries) => entries.map((entry) => entry.id === id ? { ...entry, [field]: value } : entry));
  };
  const selectedRental = equipmentDrafts.find((entry) => entry.id === editingEquipment);
  const selectEquipment = (value: string) => {
    if (!value.startsWith("category:")) {
      setEditingEquipment(value);
      return;
    }
    const category = value.slice("category:".length);
    if (!rentalCategories.includes(category)) return;
    const label = category === "Other" ? "" : category;
    if (selectedRental && !selectedRental.label && !selectedRental.pieces && !selectedRental.hours && !selectedRental.rate) {
      updateEquipment(selectedRental.id, "label", label);
    } else {
      addEquipment(label);
    }
  };
  const editingMonitor = editingEquipment === "monitor";
  const openEquipment = (id: string) => {
    setEditingLabor(null);
    setEditingCharge(null);
    setEditingEquipment((current) => current === id ? null : id);
  };
  const removeCharge = (charge: SampleCharge) => {
    if (charge.unit === "miles" || charge.unit === "technicians") {
      if (charge.id === "mileage") setMileageRemoved(true);
      else if (charge.id === "per-diem") setPerDiemRemoved(true);
      else setExtraChargeDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
      setEditingCharge((current) => current === charge.id ? null : current);
      return;
    }
    if (charge.unit === "labor hours") {
      setLaborDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
      setEditingLabor((current) => current === charge.id ? null : current);
      return;
    }
    if (charge.id === "monitor") setMonitorRemoved(true);
    else setEquipmentDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
    setEditingEquipment((current) => current === charge.id ? null : current);
  };
  const extraCharge = extraChargeDrafts.find((entry) => entry.id === editingCharge);
  const chargeKind = extraCharge?.kind ?? (editingCharge === "mileage" ? "mileage" : "per-diem");
  const editingMileage = chargeKind === "mileage";
  const billingIndex = variableChargeIndexes[chargeKind];
  const activeCharge = extraCharge ?? billing[billingIndex];
  const chargeTitle = editingMileage ? "Mileage" : "Per diem";
  const addVariableCharge = (kind: VariableChargeKind) => {
    const id = `${kind}-${nextChargeNumber.current[kind]++}`;
    setExtraChargeDrafts((entries) => [...entries, { id, kind, quantity: "", rate: "" }]);
    setEditingLabor(null);
    setEditingEquipment(null);
    setEditingCharge(id);
  };
  const updateCharge = (field: "quantity" | "rate", value: string) => {
    if (extraCharge) {
      setExtraChargeDrafts((entries) => entries.map((entry) => entry.id === extraCharge.id ? { ...entry, [field]: value } : entry));
    } else {
      updateBilling(billingIndex, field, value);
    }
  };
  const colors=useColors();
  const field=(caption:string,label:string,value:string,onChange:(value:string)=>void,numeric=true)=><View style={{flex:1,minWidth:0,gap:2}}><Text style={[text,{fontSize:12}]}>{caption}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={numeric?'decimal-pad':'default'} style={[text,{height:36,minHeight:36,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:8,backgroundColor:'#303034'}]}/></View>;
  const popup=(title:string,icon:React.ComponentProps<typeof WorkHubIcon>['name'],content:React.ReactNode,add:()=>void,done:()=>void,id:string)=><View testID={id} accessibilityLabel={`${title} editor`} style={{position:'absolute',bottom:'100%',right:0,width:'100%',maxWidth:350,marginBottom:4,padding:8,borderWidth:1,borderColor:colors.primary,borderRadius:8,backgroundColor:'#303034',gap:6,zIndex:40}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name={icon} size={18} color={colors.primary}/><Text accessibilityRole="header" style={[text,{fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22}]}>{title}</Text></View>{content}<View style={{flexDirection:'row',gap:8}}><Button onPress={add}>Add another</Button><Button onPress={done}>Done</Button></View></View>;
  const chargeEditor=!submission&&editingCharge?{index:charges.findIndex(charge=>charge.id===editingCharge),content:popup(chargeTitle,editingMileage?'route':'receipt-text',<View style={{flexDirection:'row',gap:6}}>{field(editingMileage?'Billable miles':'Per diem quantity',editingMileage?'Billable miles':'Per diem quantity',activeCharge.quantity,value=>updateCharge('quantity',value))}{field(editingMileage?'Rate (USD/mi)':'Rate (USD/day)',`${chargeTitle} rate (USD)`,activeCharge.rate,value=>updateCharge('rate',value))}</View>,()=>addVariableCharge(chargeKind),()=>{setExtraChargeDrafts(entries=>entries.filter(entry=>entry.kind!==chargeKind||entry.quantity||entry.rate));setEditingCharge(null);},chargeEditorId)}:undefined;
  const laborEditor=!submission&&selectedLabor?{index:charges.findIndex(charge=>charge.id===selectedLabor.id),content:popup('Crew labor','users',<View style={{flexDirection:'row',gap:6}}>{field('Technicians','Technicians',selectedLabor.technicians,value=>updateLabor(selectedLabor.id,'technicians',value))}{field('Hours','Hours per technician',selectedLabor.hours,value=>updateLabor(selectedLabor.id,'hours',value))}{field('Rate (USD/hr)','Labor hourly rate (USD)',selectedLabor.rate,value=>updateLabor(selectedLabor.id,'rate',value))}</View>,addLabor,()=>{setLaborDrafts(entries=>entries.filter(entry=>entry.id==='labor'||entry.technicians||entry.hours||entry.rate));setEditingLabor(null);},laborEditorId)}:undefined;
  const equipmentEditor=!submission&&editingEquipment?{index:charges.findIndex(charge=>charge.id===editingEquipment),content:popup('Equipment rental','forklift',<View style={{gap:6}}><GateSelectField label="Equipment rental" value={editingEquipment} onChange={selectEquipment} options={[...!monitorRemoved?[{value:'monitor',label:'Monitoring equipment',group:'On this ticket'}]:[],...equipmentDrafts.map((entry,index)=>({value:entry.id,label:entry.label||`Rental ${index+2}`,group:'On this ticket'})),...rentalCategories.map(category=>({value:`category:${category}`,label:category,group:'Add rental by category'}))]}/>{editingMonitor&&<><Text style={text}>Monitoring equipment</Text><View style={{flexDirection:'row',gap:6}}>{field('Pieces','Pieces of equipment',monitorPieces,setMonitorPieces)}{field('Hours','Equipment hours',billing[1].quantity,value=>updateBilling(1,'quantity',value))}{field('Rate (USD/hr)','Equipment hourly rate (USD)',billing[1].rate,value=>updateBilling(1,'rate',value))}</View></>}{selectedRental&&<><Text style={text}>Rental {equipmentDrafts.indexOf(selectedRental)+2}</Text>{field('Equipment name','Equipment name',selectedRental.label,value=>updateEquipment(selectedRental.id,'label',value),false)}<View style={{flexDirection:'row',gap:6}}>{field('Pieces','Pieces of equipment',selectedRental.pieces,value=>updateEquipment(selectedRental.id,'pieces',value))}{field('Hours','Rental hours',selectedRental.hours,value=>updateEquipment(selectedRental.id,'hours',value))}{field('Rate (USD/hr)','Hourly rate (USD)',selectedRental.rate,value=>updateEquipment(selectedRental.id,'rate',value))}</View></>}</View>,()=>addEquipment(),()=>setEditingEquipment(null),equipmentEditorId)}:undefined;
  const afeValue=!amendable?savedFactSheet?.afe??sampleAfe:editingAfe?<TextInput accessibilityLabel="AFE number" autoFocus value={afe} onChangeText={setAfe} style={[text,{height:36,minHeight:36,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:10}]}/>:<Pressable accessibilityRole="button" accessibilityLabel={`Edit AFE number ${afe}`} onPress={()=>setEditingAfe(true)}><Text style={[text,{textDecorationLine:'underline',color:colors.primary}]}>{afe}</Text></Pressable>;
  const historyTotal=submission?totalLaborHours(submission.charges):null;
  return <View style={{width:'100%',maxWidth:540,gap:12}}>{cancelledAt&&<View accessibilityLabel="Ticket history" style={{gap:8}}><Text accessibilityRole="header" style={heading}>Ticket history</Text><Text style={text}>{sampleCancelledStatus} · {formatCallTime(cancelledAt)}</Text></View>}<View style={{gap:4}}><Text accessibilityRole="header" style={heading}>Kickback reason</Text><Text style={text}>The field log shows 30 labor hours. The ticket billed 48.{amendable?' Correct the labor hours before resubmitting.':''}</Text></View>{submission&&<View style={{gap:8}}><Text accessibilityRole="header" style={heading}>Amendment history</Text>{historyTotal!==originalLaborHours&&<Text style={text}>Sample ticket preparer changed {originalLaborHours} to {historyTotal} labor hours.</Text>}{submission.afe!==sampleAfe&&<Text style={text}>Changed AFE from {sampleAfe} to {submission.afe}.</Text>}{!submission.charges.some(charge=>charge.id==='labor')&&<Text style={text}>Removed Technician labor.</Text>}{!submission.charges.some(charge=>charge.id==='mileage')&&<Text style={text}>Removed Mileage.</Text>}{!submission.charges.some(charge=>charge.id==='per-diem')&&<Text style={text}>Removed Per diem.</Text>}{submission.charges.map(charge=>{const original=sampleCharges.find(entry=>entry.id===charge.id);if(charge.id==='monitor'&&submission.monitorRemoved)return <Text key={charge.id} style={text}>Removed {charge.label}.</Text>;if(!original)return <Text key={charge.id} style={text}>Added {charge.label} · {charge.quantity} {charge.unit==='labor hours'||charge.unit==='equipment hours'?'hours':charge.unit} × {sampleMoney.format(charge.rateCents/100)}.</Text>;if((charge.id==='labor'||charge.quantity===original.quantity)&&charge.rateCents===original.rateCents&&charge.pieces===original.pieces&&charge.rentalHours===original.rentalHours)return null;return <Text key={charge.id} style={text}>{charge.id==='monitor'?`${charge.label} changed from ${original.pieces} × ${original.rentalHours} hr × ${sampleMoney.format(original.rateCents/100)} to ${charge.pieces} × ${charge.rentalHours} hr × ${sampleMoney.format(charge.rateCents/100)}.`:`${charge.label} changed from ${original.quantity} × ${sampleMoney.format(original.rateCents/100)} to ${charge.quantity} × ${sampleMoney.format(charge.rateCents/100)}.`}</Text>;})}<Text style={[text,{fontSize:12,color:'#b3b3b3'}]}>{formatCallTime(submission.submittedAt)}</Text></View>}
   <SampleTicketFactSheet kickback cancelledAt={cancelledAt} paidAt={payment?.paidAt} charges={savedFactSheet?.charges??(cancelledAt?sampleCharges:charges)} crewSize={savedFactSheet?.crewSize??(cancelledAt?originalCrewSize:crewSize)} resubmitted={!!submission} afeValue={afeValue} monitorRemoved={savedFactSheet?.monitorRemoved??(amendable&&monitorRemoved)} removeCharge={amendable?removeCharge:undefined} chargePopup={amendable?laborEditor??equipmentEditor??chargeEditor:undefined} addLabor={amendable&&laborDrafts.length===0?addLabor:undefined} addEquipment={amendable&&monitorRemoved&&equipmentDrafts.length===0?()=>addEquipment():undefined} addMileage={amendable&&mileageRemoved&&!extraCharges.some(charge=>charge.kind==='mileage')?()=>addVariableCharge('mileage'):undefined} addPerDiem={amendable&&perDiemRemoved&&!extraCharges.some(charge=>charge.kind==='per-diem')?()=>addVariableCharge('per-diem'):undefined} renderCharge={amendable?(index,value)=>{const charge=charges[index];return <Pressable accessibilityRole="button" accessibilityLabel={charge.unit==='labor hours'?`Edit crew labor: ${value}`:`Edit ${charge.label}: ${value}`} accessibilityState={{expanded:editingLabor===charge.id||editingEquipment===charge.id||editingCharge===charge.id}} onPress={()=>{if(charge.unit==='labor hours'){setEditingEquipment(null);setEditingCharge(null);setEditingLabor(open=>open===charge.id?null:charge.id);}else if(charge.pieces!=null)openEquipment(charge.id);else{setEditingLabor(null);setEditingEquipment(null);setEditingCharge(open=>open===charge.id?null:charge.id);}}}><Text style={[text,{fontSize:13,textDecorationLine:'underline'}]}>{value}</Text></Pressable>;}:undefined}/>
   <View accessibilityLabel="Ticket actions" style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{markRead}{amendable&&<Button disabled={!validDraft||!changed} onPress={()=>onResubmit(amendments)}>Resubmit sample</Button>}{!finalized&&<Button disabled={!submission&&!validDraft} onPress={()=>onMarkPaid(submission??amendments)}>Mark as paid</Button>}{!finalized&&<Button accessibilityState={{expanded:confirmCancel}} onPress={()=>setConfirmCancel(open=>!open)}>Cancel unpaid</Button>}{finalized&&<Button onPress={onArchive}>Archive</Button>}{close}</View>{!finalized&&confirmCancel&&<ConfirmUnpaidCancellation discardDraft={amendable&&changed} onBack={()=>setConfirmCancel(false)} onConfirm={()=>{setConfirmCancel(false);onCancel();}}/>}
  </View>;
}
export function ConfirmUnpaidCancellation({onConfirm,onBack,discardDraft=false}:{onConfirm:()=>void;onBack:()=>void;discardDraft?:boolean}){return <View accessibilityLabel="Confirm unpaid cancellation" style={{gap:12}}><Text style={text}>End approval and payment tracking for this sample ticket? Its fact sheet and history will remain available.{discardDraft?' Unsubmitted edits will be discarded.':''}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Button onPress={onConfirm}>Confirm cancellation</Button><Button onPress={onBack}>Keep ticket active</Button></View></View>;}
