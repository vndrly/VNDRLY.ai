import {useEffect} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiFetch} from "@/lib/api";
import {subscribeAskVDataChanged} from "@/lib/askv-client-tools";
import type {HotlistJobRow,HotlistBidRow,VendorListResponse} from "../../../vndrly/src/lib/hotlist-api";
import type {OnboardingProgressRow} from "../../../vndrly/src/lib/onboarding-api";
export const hotlistApi={
 list:({includeAll=false}:{includeAll?:boolean}={})=>apiFetch<HotlistJobRow[]|VendorListResponse>(`/api/hotlist/jobs${includeAll?"?includeAll=1":""}`),
 bid:(jobId:number,body:{amountUsd:number;etaDays?:number|null;notes?:string|null})=>apiFetch<HotlistBidRow>(`/api/hotlist/jobs/${jobId}/bids`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),
};
export function isVendorListResponse(value:HotlistJobRow[]|VendorListResponse):value is VendorListResponse{return !Array.isArray(value);}
export function useOnboardingProgress(){
 const client=useQueryClient();const query=useQuery({queryKey:["onboarding-progress"],queryFn:()=>apiFetch<{progress:OnboardingProgressRow|null}>("/api/onboarding/me"),staleTime:0});
 useEffect(()=>subscribeAskVDataChanged(()=>{void client.invalidateQueries({queryKey:["onboarding-progress"]});}),[client]);
 return {progress:query.data?.progress??null,loading:query.isPending&&query.isFetching,refresh:()=>{void query.refetch();}};
}
