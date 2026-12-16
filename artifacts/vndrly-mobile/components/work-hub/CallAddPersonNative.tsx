import React,{useRef,useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {apiFetch} from '@/lib/api';
import {captureAuthScope} from '@/lib/auth';
import {useColors} from '@/hooks/useColors';
import {ModalPressable as Pressable} from '../ModalDraft';
import TaskActionPopover,{type TaskActionAnchor} from './TaskActionPopover';
import Button from './WorkHubMiniCardButton';
export default function CallAddPersonNative({callId,exclude}:{callId:string;exclude:number[]}){
 const [scope]=useState(captureAuthScope),[anchor,setAnchor]=useState<TaskActionAnchor|null>(null),trigger=useRef<View>(null),cache=useQueryClient(),{primary}=useColors(),people=useQuery({queryKey:['work-hub','call-people-invite',scope.generation],queryFn:()=>apiFetch<{id:number;displayName:string}[]>('/api/work-hub/people?directory=calls',undefined,scope),enabled:!!anchor}),invite=useMutation({mutationFn:(recipientUserId:number)=>apiFetch('/api/work-hub/calls/'+callId+'/invite',{method:'POST',body:JSON.stringify({recipientUserId})},scope),onSuccess:()=>{setAnchor(null);void cache.invalidateQueries({queryKey:['work-hub','calls']});}}),choices=(people.data??[]).filter(person=>!exclude.includes(person.id)),text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20} as const;
 return <><View ref={trigger}><Button disabled={invite.isPending} onPress={()=>trigger.current?.measureInWindow((x,y,width,height)=>setAnchor({x,y,width,height}))}>Add</Button></View><TaskActionPopover plain anchor={anchor} label="Add to this call" busy={invite.isPending} assignmentWidth={256} padding={8} edgeInset={8} onClose={()=>setAnchor(null)}><View style={{gap:8}}><Text style={{...text,fontFamily:'Inter_500Medium'}}>Add to this call</Text>{people.isLoading&&<Text style={[text,{color:'#b3b3b3'}]}>Loading contacts…</Text>}<ScrollView nestedScrollEnabled style={{maxHeight:208}} contentContainerStyle={{gap:4}}>{choices.map(person=><Pressable key={person.id} accessibilityRole="button" disabled={invite.isPending} onPress={()=>invite.mutate(person.id)} style={{paddingHorizontal:8,paddingVertical:6,borderRadius:6}}><Text style={text}>{person.displayName}</Text></Pressable>)}</ScrollView>{!people.isLoading&&!choices.length&&<Text style={[text,{color:'#b3b3b3'}]}>No one else to add.</Text>}{invite.error&&<Text accessibilityRole="alert" style={[text,{color:'#f87171'}]}>{invite.error.message}</Text>}</View></TaskActionPopover></>;
}
