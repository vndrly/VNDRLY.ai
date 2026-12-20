const personRoleLabels: Record<string, string> = {
  admin: "Administrative Team Member",
  member: "Staff",
  office: "Staff",
  ap: "Accounts Payable",
  field_employee: "Field Employee",
  foreman: "Foreman",
  gatekeeper: "Site Security",
  gate_supervisor: "Site Security Supervisor",
  managed_company_manager: "Company Manager",
  asset_manager: "Asset Manager",
  safety_manager: "Safety Manager",
};

import {useBrand} from '@/hooks/use-brand';
import React,{useEffect,useState} from 'react';
import {Alert,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import StaffingIcon from './StaffingIcon';
import SphereBackButton from '@/components/SphereBackButton';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {apiFetch,apiFetchRaw} from '@/lib/api';
import {useFormCampaigns} from '@/lib/use-form-campaigns';
import {mobileOwner} from '@/lib/work-hub-mobile';
type Row=Record<string,any>;
const fetch=async(url:string,init?:RequestInit):Promise<{ok:boolean;json:()=>Promise<any>}>=>{try{return await apiFetchRaw(url,init);}catch(error){if((error as {status?:number}).status)return {ok:false,json:async()=>null};throw error;}};
function isMidconAllGroup(name: unknown) {
  const normalized = String(name ?? "").trim().toLowerCase();
  return normalized === "midcon all" || normalized === "midcon (all)";
}
function managedGroupDisplayName(name: unknown) {
  return String(name ?? "").trim().toLowerCase() === "gate" ? "SiteCom" : String(name ?? "");
}
function employeeDisplayName(row: Row) {
  return [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || String(row.displayName || row.email || "—");
}
function employeeRoleSet(row: Row) {
  return new Set(
    [row.vendorRole, ...(Array.isArray(row.roles) ? row.roles : []), ...(Array.isArray(row.operationalRoles) ? row.operationalRoles : [])]
      .filter(Boolean)
      .map((role) => String(role).trim().toLowerCase()),
  );
}
function isAdminEmployee(row: Row) {
  const roles = employeeRoleSet(row);
  return row.isAdmin === true || roles.has("admin") || roles.has("administrative team");
}
function isOfficeStaffEmployee(row: Row) {
  const roles = employeeRoleSet(row);
  const vendorRole = String(row.vendorRole ?? "").trim().toLowerCase();
  return roles.has("office") || roles.has("office staff") || vendorRole === "office" || vendorRole === "both" || vendorRole === "admin";
}
function isStaffEmployee(row: Row) {
  return isAdminEmployee(row) || isOfficeStaffEmployee(row);
}
function isWatchTenderEmployee(row: Row) {
  const roles = employeeRoleSet(row);
  const title = String(row.jobTitle ?? "").trim().toLowerCase();
  return roles.has("watch tender") || roles.has("watch_tender") || title === "watch tender" || title.includes("watch tender");
}
function isSitecomEmployee(row: Row) {
  if (row.managedWorker === true) return true;
  const roles = employeeRoleSet(row);
  const grantRole = String(row.role ?? "").trim().toLowerCase();
  return isAdminEmployee(row)
    || roles.has("gatekeeper")
    || roles.has("gate_supervisor")
    || grantRole === "gatekeeper"
    || grantRole === "gate_supervisor"
    || isWatchTenderEmployee(row);
}
function managedGroupRosterKind(name: unknown) {
  const normalized = String(name ?? "").trim().toLowerCase();
  if (normalized === "midcon all" || normalized === "midcon (all)" || normalized === "midcon drill") return "all";
  if (normalized === "admin") return "admin";
  if (normalized === "staff") return "staff";
  if (normalized === "gate" || normalized === "sitecom" || normalized === "site security") return "sitecom";
  return null;
}
function employeeRowsFromPayload(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload as Row[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["employees", "people", "rows", "data", "items"]) {
      if (Array.isArray(record[key])) return record[key] as Row[];
    }
  }
  return [];
}
async function readEmployeeRows(url: string): Promise<Row[]> {
  try {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) return [];
    return employeeRowsFromPayload(await response.json());
  } catch {
    return [];
  }
}
async function readManagedWorkerRows(vendorId: number): Promise<Row[]> {
  try {
    const response = await fetch(`/api/vendors/${vendorId}/managed-subcontractors`, { credentials: "include" });
    if (!response.ok) return [];
    const payload = await response.json();
    const companies = Array.isArray(payload?.items) ? payload.items : [];
    const rows: Row[] = [];
    for (const company of companies) {
      for (const worker of Array.isArray(company?.workers) ? company.workers : []) {
        if (String(worker?.status) !== "active") continue;
        rows.push({
          ...worker,
          displayName: String(worker.name || worker.displayName || "—"),
        });
      }
    }
    return rows;
  } catch {
    return [];
  }
}
function rosterMembersForGroup(name: unknown, roster: Row[] | undefined, adminMembers?: Row[]) {
  const kind = managedGroupRosterKind(name);
  if (!kind) return null;
  const rows = roster ?? [];
  const filtered = kind === "all"
    ? rows
    : kind === "admin"
      ? rows.filter(isAdminEmployee)
      : kind === "sitecom"
        ? rows.filter(isSitecomEmployee)
        : rows.filter(isStaffEmployee);
  const mapped = filtered.map((row) => ({
    userId: kind === "all" ? (row.id ?? row.userId) : (row.userId ?? row.id),
    displayName: employeeDisplayName(row),
    mode: "member",
  }));
  if (kind === "admin") {
    const byKey = new Map<string, { userId: unknown; displayName: string; mode: string }>();
    for (const member of [...mapped, ...(adminMembers ?? [])]) {
      const key = String(member.userId ?? member.displayName);
      if (!byKey.has(key)) byKey.set(key, {
        userId: member.userId,
        displayName: String(member.displayName || "—"),
        mode: "member",
      });
    }
    return [...byKey.values()].sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)));
  }
  return mapped.sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)));
}
export default function StaffingGroups(){const brand=useBrand(),auth=useAuth(),user=auth.user?{...auth.user,userId:auth.user.id,activeMembershipId:auth.activeMembershipId}:null,owner=mobileOwner(user),cache=useQueryClient();const api=useFormCampaigns('/api/work-hub/crews',v=>v as Row[]);const canManage=user?.role==='admin'||(user as typeof user & {membershipRole?:string})?.membershipRole==='admin'||auth.activeMembership?.role==='admin';const [crewEditor,setCrewEditor]=useState<Row|null>(null),[crewName,setCrewName]=useState(''),[name,setName]=useState(''),[memberDraft,setMemberDraft]=useState<Row[]|null>(null),[person,setPerson]=useState(''),[memberRole,setMemberRole]=useState('member'),[search,setSearch]=useState(''),[peopleOpen,setPeopleOpen]=useState(false),[roleMenu,setRoleMenu]=useState('');const crewMembers=useQuery({queryKey:['staffing-group-members',crewEditor?.id],enabled:!!crewEditor,queryFn:()=>apiFetch<Row[]>(`/api/work-hub/crews/${crewEditor!.id}/members`)});const people=useQuery({queryKey:['staffing-group-people',search],queryFn:()=>apiFetch<Row[]>(`/api/work-hub/people?search=${encodeURIComponent(search)}`)});useEffect(()=>{if(crewEditor&&crewMembers.data&&memberDraft===null)setMemberDraft(crewMembers.data);},[crewEditor,crewMembers.data,memberDraft]);async function command(path:string,data:unknown,method='POST'){const result=await api.send('/api/work-hub'+path,data,undefined,method);await api.reload();void cache.invalidateQueries({queryKey:['staffing-group-members']});return result;}function close(){setCrewEditor(null);setMemberDraft(null);}async function save(){if(!crewEditor)return;const original=crewMembers.data??[],draft=memberDraft??original;if(crewName.trim()&&crewName!==crewEditor.name)await command(`/crews/${crewEditor.id}`,{name:crewName},'PATCH');for(const member of draft)if(!original.some(row=>Number(row.userId)===Number(member.userId)&&(row.mode||'member')===(member.mode||'member')))await command(`/crews/${crewEditor.id}/members`,{userId:Number(member.userId),mode:member.mode||'member'});for(const member of original)if(!draft.some(row=>Number(row.userId)===Number(member.userId)))await command(`/crews/${crewEditor.id}/members/${member.userId}`,{},'DELETE');close();}
  const midconRoster = useQuery<Row[]>({
    queryKey: ["employees-roster", user?.userId, user?.activeMembershipId, user?.vendorId],
    enabled: !!user,
    queryFn: async () => {
      const vendorQuery = user?.vendorId ? `vendorId=${user.vendorId}&` : "";
      const fieldUrl = `/api/field-employees?${vendorQuery}includeInactive=true`;
      const officeUrl = `/api/vendor-contacts${user?.vendorId ? `?vendorId=${user.vendorId}` : ""}`;
      const accessUrl = user?.vendorId ? `/api/vendors/${user.vendorId}/people-access` : "";
      const [fieldRes, officeRes, accessRes] = await Promise.all([
        fetch(fieldUrl, { credentials: "include" }),
        fetch(officeUrl, { credentials: "include" }),
        accessUrl ? fetch(accessUrl, { credentials: "include" }) : Promise.resolve(null),
      ]);
      const field = fieldRes.ok ? await fieldRes.json() : [];
      const office = officeRes.ok ? await officeRes.json() : [];
      const access = accessRes?.ok ? await accessRes.json() : { people: [] };
      const accessById = new Map<number, Row>(
        (Array.isArray(access?.people) ? access.people : []).map((person: Row) => [Number(person.vendorPeopleId), person]),
      );
      const byId = new Map<string, Row>();
      for (const row of [...(Array.isArray(field) ? field : []), ...(Array.isArray(office) ? office : [])]) {
        const grant = accessById.get(Number(row.id));
        byId.set(String(row.id), {
          ...row,
          isAdmin: grant?.isAdmin === true,
          operationalRoles: Array.isArray(grant?.operationalRoles) ? grant.operationalRoles : [],
        });
      }
      return [...byId.values()];
    },
  });
  const midconAllRoster = useQuery<Row[]>({
    queryKey: ["midcon-all-employees", user?.userId, user?.activeMembershipId, user?.vendorId],
    enabled: !!user,
    queryFn: async () => {
      const vendorQuery = user?.vendorId ? `vendorId=${user.vendorId}&` : "";
      const [field, office, managed] = await Promise.all([
        readEmployeeRows(`/api/field-employees?${vendorQuery}includeInactive=true`),
        readEmployeeRows(`/api/vendor-contacts${user?.vendorId ? `?vendorId=${user.vendorId}` : ""}`),
        user?.vendorId ? readManagedWorkerRows(user.vendorId) : Promise.resolve([]),
      ]);
      const byKey = new Map<string, Row>();
      for (const row of [...field, ...office, ...managed]) {
        const key = row.userId != null && row.userId !== ""
          ? `user:${row.userId}`
          : row.id != null && row.id !== ""
            ? `id:${row.id}`
            : row.email
              ? `email:${String(row.email).trim().toLowerCase()}`
              : `name:${employeeDisplayName(row)}`;
        byKey.set(key, row);
      }
      return [...byKey.values()];
    },
  });
  const sitecomRoster = useQuery<Row[]>({
    queryKey: ["sitecom-employees", user?.userId, user?.activeMembershipId, user?.vendorId],
    enabled: !!user,
    queryFn: async () => {
      const vendorQuery = user?.vendorId ? `vendorId=${user.vendorId}&` : "";
      const accessUrl = user?.vendorId ? `/api/vendors/${user.vendorId}/people-access` : "";
      const [field, office, managed, accessRes] = await Promise.all([
        readEmployeeRows(`/api/field-employees?${vendorQuery}includeInactive=true`),
        readEmployeeRows(`/api/vendor-contacts${user?.vendorId ? `?vendorId=${user.vendorId}` : ""}`),
        user?.vendorId ? readManagedWorkerRows(user.vendorId) : Promise.resolve([]),
        accessUrl ? fetch(accessUrl, { credentials: "include" }) : Promise.resolve(null),
      ]);
      const access = accessRes?.ok ? await accessRes.json() : { people: [] };
      const accessById = new Map<number, Row>(
        (Array.isArray(access?.people) ? access.people : []).map((person: Row) => [Number(person.vendorPeopleId), person]),
      );
      const byKey = new Map<string, Row>();
      for (const row of [...field, ...office]) {
        const grant = accessById.get(Number(row.id));
        const key = row.userId != null && row.userId !== ""
          ? `user:${row.userId}`
          : row.id != null && row.id !== ""
            ? `id:${row.id}`
            : row.email
              ? `email:${String(row.email).trim().toLowerCase()}`
              : `name:${employeeDisplayName(row)}`;
        byKey.set(key, {
          ...row,
          isAdmin: grant?.isAdmin === true,
          operationalRoles: Array.isArray(grant?.operationalRoles) ? grant.operationalRoles : [],
        });
      }
      for (const row of managed) {
        const key = row.userId != null && row.userId !== ""
          ? `user:${row.userId}`
          : row.id != null && row.id !== ""
            ? `id:${row.id}`
            : row.email
              ? `email:${String(row.email).trim().toLowerCase()}`
              : `name:${employeeDisplayName(row)}`;
        byKey.set(key, {
          ...row,
          managedWorker: true,
          operationalRoles: row.role ? [row.role] : [],
        });
      }
      return [...byKey.values()];
    },
  });
  const adminRoster = useQuery<Row[]>({
    queryKey: ["employees-admin-roster", user?.userId, user?.activeMembershipId, user?.vendorId],
    enabled: !!user?.vendorId,
    queryFn: async () => {
      const response = await fetch(`/api/orgs/vendor/${user?.vendorId}/members`, { credentials: "include" });
      if (!response.ok) return [];
      const payload = await response.json();
      return (Array.isArray(payload?.members) ? payload.members : [])
        .filter((member: Row) => String(member.role).trim().toLowerCase() === "admin")
        .map((member: Row) => ({
          userId: member.userId,
          displayName: String(member.displayName || member.username || "—"),
          mode: "member",
        }));
    },
  });
 const button=(label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[s.button,disabled&&{opacity:0.5}]}><Text style={s.text}>{label}</Text></Pressable>;
 const displayed=crewEditor&&managedGroupRosterKind(crewEditor.name)?rosterMembersForGroup(crewEditor.name,managedGroupRosterKind(crewEditor.name)==='all'?midconAllRoster.data:managedGroupRosterKind(crewEditor.name)==='sitecom'?sitecomRoster.data:midconRoster.data,adminRoster.data)??[]:memberDraft??crewMembers.data??[];
 const sorted=[...(api.data??[])].sort((a,b)=>{const rank=(name:string)=>isMidconAllGroup(name)?0:name.trim().toLowerCase()==='admin'?1:2;return rank(a.name)-rank(b.name)||managedGroupDisplayName(a.name).localeCompare(managedGroupDisplayName(b.name));});
 return <View style={[s.card,{borderColor:brand.primary}]}><View style={s.row}><StaffingIcon name="users" size={20} color="#ececec"/><Text style={s.title}>Manage Groups</Text></View><View style={s.row}><TextInput accessibilityLabel="New group name" placeholder="New group name" value={name} onChangeText={setName} style={[s.input,{flex:1,borderColor:brand.primary}]}/>{canManage&&<SphereBackButton size={33} accessibilityLabel="Create Group" onPress={()=>void command('/crews',{owner,name}).then(()=>setName('')).catch(()=>undefined)} overlay={<StaffingIcon name="plus" size={16.5} color="#ffffff"/>}/>}</View>{sorted.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Edit ${managedGroupDisplayName(item.name)}`} style={s.group} onPress={()=>{setCrewEditor({...item,name:managedGroupDisplayName(item.name)});setCrewName(managedGroupDisplayName(item.name));setMemberDraft(null);}}><Text style={[s.text,{fontSize:14}]}>{managedGroupDisplayName(item.name)}</Text></Pressable>)}{!api.loading&&!sorted.length&&<Text style={s.text}>No groups have been created yet.</Text>}{!!api.error&&<Text accessibilityRole="alert" style={s.error}>{api.error}</Text>}
 <Modal visible={!!crewEditor} transparent onRequestClose={close}><View style={s.overlay}><View style={[s.dialog,{borderColor:brand.primary}]}><Text style={s.title}>Edit {crewEditor&&managedGroupDisplayName(crewEditor.name)}</Text><Text style={s.text}>Rename this group, manage member roles, archive it, or delete it.</Text><ScrollView contentContainerStyle={{gap:12}}>{crewEditor&&<><View style={s.card}><Text style={s.title}>Group name</Text><TextInput accessibilityLabel="Group name" value={crewName} onChangeText={setCrewName} style={[s.input,{borderColor:brand.primary}]}/>{button('Save group name',()=>void command(`/crews/${crewEditor.id}`,{name:crewName},'PATCH').then(()=>setCrewEditor({...crewEditor,name:crewName})).catch(()=>undefined),!crewName.trim()||api.busy)}</View><View style={s.card}><View style={s.row}><Text style={s.title}>Members</Text><SphereBackButton size={33} accessibilityLabel="Add or update member" onPress={()=>{const userId=Number(person);if(!userId)return;const rows=memberDraft??crewMembers.data??[],label=people.data?.find(row=>Number(row.id)===userId)?.displayName??'Member';setMemberDraft(rows.some(row=>Number(row.userId)===userId)?rows.map(row=>Number(row.userId)===userId?{...row,mode:memberRole}:row):[...rows,{userId,displayName:label,mode:memberRole}]);setPerson('');}} overlay={<StaffingIcon name="plus" size={16.5} color="#ffffff"/>}/></View>{displayed.map((member:Row)=><View key={String(member.userId??member.displayName)} style={s.row}><Text style={[s.text,{flex:1}]}>{member.displayName}</Text>{!managedGroupRosterKind(crewEditor.name)&&<View>{button(member.mode==='owner'?'Owner':'Member',()=>setRoleMenu(roleMenu===String(member.userId)?'':String(member.userId)),api.busy)}{roleMenu===String(member.userId)&&(['member','owner'] as const).map(mode=><View key={mode}>{button(mode==='member'?'Member':'Owner',()=>{setMemberDraft(rows=>(rows??crewMembers.data??[]).map(row=>Number(row.userId)===Number(member.userId)?{...row,mode}:row));setRoleMenu('');})}</View>)}</View>}<SphereBackButton size={33} disabled={api.busy} accessibilityLabel={`Remove ${member.displayName}`} onPress={()=>setMemberDraft(rows=>(rows??crewMembers.data??[]).filter(row=>Number(row.userId)!==Number(member.userId)))} overlay={<StaffingIcon name="trash-2" size={16.5} color="#ffffff"/>}/></View>)}<TextInput accessibilityLabel="Find a person" placeholder="Search people by name or email" value={search} onChangeText={setSearch} style={s.input}/>{peopleOpen&&<View>{button('Select a person',()=>{setPerson('');setPeopleOpen(false);})}</View>}{peopleOpen&&people.data?.map(row=><View key={row.id}>{button([row.displayName,row.organizationName,personRoleLabels[row.operationalRole??row.role]].filter(Boolean).join(' · '),()=>{setPerson(String(row.id));setPeopleOpen(false);})}</View>)}{button((()=>{const selected=people.data?.find(row=>String(row.id)===person);return selected?[selected.displayName,selected.organizationName,personRoleLabels[selected.operationalRole??selected.role]].filter(Boolean).join(' · '):'Select a person';})(),()=>setPeopleOpen(!peopleOpen))}</View></>}{!!api.error&&<Text accessibilityRole="alert" style={s.error}>{api.error}</Text>}</ScrollView><View style={[s.row,{justifyContent:'space-between'}]}><View style={s.row}>{canManage&&crewEditor&&<>{button('Archive group',()=>void command(`/crews/${crewEditor.id}/archive`,{}).then(close).catch(()=>undefined),api.busy)}{button('Delete group',()=>Alert.alert('Delete this group?','It will be removed from active group lists. Its audit history will be retained.',[{text:'Cancel',style:'cancel'},{text:'Delete group',style:'destructive',onPress:()=>void command(`/crews/${crewEditor.id}`,{},'DELETE').then(close).catch(()=>undefined)}]),api.busy)}</>}</View><View style={s.row}>{button('Save',()=>void save().catch(()=>undefined),api.busy)}{button('Cancel',close)}</View></View></View></View></Modal></View>;
}
const s=StyleSheet.create({card:{padding:12,borderWidth:2,borderColor:'#555',borderRadius:14,backgroundColor:'#242426',gap:12},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},text:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'},title:{fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,color:'#ececec',flex:1},input:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec',borderWidth:1,borderColor:'#555',borderRadius:6,padding:8,minHeight:40},group:{minHeight:32,paddingVertical:2,justifyContent:'center',borderBottomWidth:1,borderBottomColor:'#3a3a3a'},button:{height:32,paddingHorizontal:8,justifyContent:'center',alignItems:'center',borderWidth:1,borderColor:'#555',borderRadius:6},overlay:{flex:1,padding:16,justifyContent:'center',backgroundColor:'#0009'},dialog:{maxHeight:'86%',padding:12,backgroundColor:'#242426',borderRadius:14,borderWidth:2,borderColor:'#555',gap:12},error:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ef4444'}});
