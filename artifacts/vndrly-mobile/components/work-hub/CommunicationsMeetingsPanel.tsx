import React from "react";
import {View} from "react-native";
import {useQuery} from "@tanstack/react-query";
import {router} from "expo-router";
import WorkHubMeetings from "@/components/WorkHubMeetings";
import {apiFetch} from "@/lib/api";
import {useConnectorScope} from "./connector-client";
export default function CommunicationsMeetingsPanel(){
 const scope=useConnectorScope();
 const query=useQuery({queryKey:["work-hub","native-meetings",scope],queryFn:({signal})=>apiFetch<{meetings:{item:{meeting:{title:string;agenda?:string|null;attendanceConfirmationRequired?:boolean};occurrence:{id:string;startsAt:string;endsAt?:string|null;status?:string}}}[]}>("/api/work-hub/calendar?kind=meetings&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z",{signal}),retry:false});
 const rows=(query.data?.meetings??[]).map(({item:{meeting,occurrence}})=>({id:occurrence.id,title:meeting.title,agenda:meeting.agenda??undefined,attendanceConfirmationRequired:meeting.attendanceConfirmationRequired,startsAt:occurrence.startsAt,endsAt:occurrence.endsAt??undefined,status:occurrence.status}));
 return <View style={{flex:1,minHeight:0}}><WorkHubMeetings compactPanel meetings={rows} onOpen={id=>router.push(`/work-hub/meeting/${encodeURIComponent(id)}` as never)} onSaved={()=>query.refetch()}/></View>;
}
