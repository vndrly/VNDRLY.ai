import {useEffect,useRef} from 'react';
import {useQuery} from '@tanstack/react-query';
import type {FieldEmployee} from '@workspace/api-client-react';
import {apiFetch} from '@/lib/api';
export type ServiceEmployee = FieldEmployee & {managedUserId?: number; credentialMatch?:{status:string;missing:string[];expired:string[];required:string[];assignmentAllowed:boolean}};
export function useServiceEmployees(vendorId:number|undefined,workTypeIds:number[],siteId:number|undefined){
 return useQuery<ServiceEmployee[]>({queryKey:["service-employees",vendorId,workTypeIds,siteId],enabled:!!vendorId&&workTypeIds.length>0&&!!siteId,
 queryFn:({signal})=>apiFetch<ServiceEmployee[]>(`/api/field-employees?vendorId=${vendorId}&workTypeIds=${workTypeIds.join(',')}&siteId=${siteId}`,{signal})});
}
export function credentialMatchText(person:ServiceEmployee,es=false){
 const m=person.credentialMatch;if(!m)return '';
 if(m.status==='not_configured')return es?'Requisitos sin configurar':'Requirements not configured';
 if(m.status==='recorded_match')return es?'Credenciales registradas coinciden':'Recorded credentials match';
 return [m.missing.length?`${es?'Faltan':'Missing'}: ${m.missing.join(', ')}`:'',m.expired.length?`${es?'Vencidas':'Expired'}: ${m.expired.join(', ')}`:''].filter(Boolean).join(' · ');
}
export function useClearStaleFieldEmployeeSelection(args: {
  selectedId: string;
  eligibleForemen: ServiceEmployee[];
  fieldEmployees: FieldEmployee[] | undefined;
  onClear: () => void;
  getId?: (fe: ServiceEmployee) => string | null;
}): void {
  const { selectedId, eligibleForemen, fieldEmployees, onClear, getId } = args;
  const onClearRef = useRef(onClear);
  const getIdRef = useRef(getId);
  useEffect(() => {
    onClearRef.current = onClear;
  }, [onClear]);
  useEffect(() => {
    getIdRef.current = getId;
  }, [getId]);
  useEffect(() => {
    if (!selectedId) return;
    if (!fieldEmployees) return; // wait for the list before deciding
    const matchId = getIdRef.current ?? ((fe: FieldEmployee) => String(fe.id));
    const stillEligible = eligibleForemen.some((fe) => {
      const id = matchId(fe);
      return id != null && id === selectedId;
    });
    if (!stillEligible) onClearRef.current();
  }, [eligibleForemen, fieldEmployees, selectedId]);
}
