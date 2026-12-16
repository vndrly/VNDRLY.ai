import WorkHubIcon from './work-hub/WorkHubIcon';
import NativeCardHeading from './work-hub/NativeCardHeading';
import TaskActionPopover,{type TaskActionAnchor} from './work-hub/TaskActionPopover';
import {Ionicons} from "@expo/vector-icons";
import DismissibleModal from "@/components/DismissibleModal";
import { useTranslation } from "react-i18next";
import React, { useEffect,useRef, useState } from "react";
import { View, Text, ScrollView,useWindowDimensions } from "react-native";
import type { LiveMeetingSummary } from "@workspace/api-zod";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { useLiveMeetings } from "@/lib/use-live-meetings";
import ProfileMiniCardButton from "./ProfileMiniCardButton";
import MeetingStartNow,{emptyLiveMeetingDraft} from "./MeetingStartNow";
export default function WorkHubLiveMeetings({
  onOpen,
  headerContent,
  headerRightAction,
  onMeetingsChange,
  onErrorChange,
  compact = false,
}: {
  onOpen: (id: string) => void;
  headerContent?: React.ReactNode;
  headerRightAction?: React.ReactNode;
  onMeetingsChange?: (meetings: LiveMeetingSummary[]) => void;
  onErrorChange?: (error: string) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const {width}=useWindowDimensions();
  const colors = useColors(),
    { user } = useAuth(),
    live = useLiveMeetings<{
      meetings: LiveMeetingSummary[];
    }>("/api/work-hub/live-meetings"),
    [startDraft,setStartDraft]=useState(emptyLiveMeetingDraft),[starting, setStarting] = useState(false),[startAnchor,setStartAnchor]=useState<TaskActionAnchor|null>(null),startTrigger=useRef<View>(null);
  useEffect(() => {setStarting(false);setStartDraft(emptyLiveMeetingDraft());}, [live.contextKey]);
  useEffect(() => {
    onMeetingsChange?.(live.data?.meetings ?? []);
  }, [live.data, onMeetingsChange]);
  useEffect(() => {
    onErrorChange?.(
      live.error
        ? live.unavailable
          ? "Meeting updates are unavailable right now."
          : live.error
        : "",
    );
  }, [live.error, live.unavailable, onErrorChange]);
  const allowed =
    !!user?.vendorId &&
    (user.role === "admin" ||
      user.availableMemberships?.some(
        (m) => m.id === user.activeMembershipId && m.role === "admin",
      ));
  const card = {
    borderWidth: compact ? 0 : 2,
    borderColor: colors.primary,
    borderRadius: 14,
    padding:compact?12:16,
    gap:8,
    backgroundColor: colors.card,
  };
  return (
    <View style={{ gap:compact?4:12 }}>
      {compact?<View style={{flexDirection:width<=600?'column':'row',alignItems:'flex-start',gap:width<=600?4:12}}><View style={{flex:width<=600?undefined:1,minWidth:0,gap:4}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name="radio" size={16} color={colors.primary}/><Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22}}>Live now</Text></View>{!live.error&&live.data&&!live.data.meetings.length&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:20,paddingLeft:24}}>{t('liveMeetings.noLive',{defaultValue:'No meetings in progress.'})}</Text>}</View><View style={{flexDirection:'row',alignItems:'center',gap:8}}>{headerRightAction}{allowed&&<View ref={startTrigger}><ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={()=>startTrigger.current?.measureInWindow((x,y,width,height)=>{setStartAnchor({x,y,width,height});setStarting(true);})}>{t('liveMeetings.startNow',{defaultValue:'Start meeting now'})}</ProfileMiniCardButton></View>}</View></View>:<>
      <View
        style={{
          flexWrap:"wrap",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          ...(onMeetingsChange
            ? {
                borderWidth: 2,
                borderColor: colors.primary,
                borderRadius: 14,
                padding: 16,
                backgroundColor: colors.card,
              }
            : {}),
        }}
      >
        {!headerContent && (
          <View style={{flexGrow:1,gap:4}}><View style={{flexDirection:"row",alignItems:"center",gap:6}}><Ionicons name="radio-outline" size={20} color={colors.primary}/><Text style={{color:colors.text,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,fontWeight:"700"}}>{t("liveMeetings.liveNow",{defaultValue:"Live now"})}</Text></View>
          {onMeetingsChange&&live.data&&!live.data.meetings.some(m=>["live","active"].includes(m.status))&&<Text style={{color:colors.mutedForeground,fontFamily:"Inter_400Regular",fontSize:12,lineHeight:18,marginLeft:28}}>{t("liveMeetings.noLive",{defaultValue:"No meetings in progress."})}</Text>}</View>
        )}
        {headerRightAction}
        {allowed && (
          <View ref={startTrigger}><ProfileMiniCardButton borderColor={colors.primary} inHeader onPress={() => startTrigger.current?.measureInWindow((x,y,width,height)=>{setStartAnchor({x,y,width,height});setStarting(true);})}>
            {t("liveMeetings.startNow", { defaultValue: "Start meeting now" })}
          </ProfileMiniCardButton></View>
        )}
      </View>
      </>}
      {headerContent}
      {!onMeetingsChange && headerContent && (
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: "700" }}>
          {t("liveMeetings.liveNow", { defaultValue: "Live now" })}
        </Text>
      )}
      {!onMeetingsChange &&
        live.data?.meetings
          .filter((m) => ["live", "active"].includes(m.status))
          .map((m) => (
            <View style={card} key={m.occurrenceId}>
              <Text style={{ color: colors.primary, fontWeight: "700" }}>
                LIVE · {m.connectedCount} connected
              </Text>
              <NativeCardHeading title={m.title}/>
              <Text style={{ color: colors.mutedForeground }}>
                {m.hostName} ·{" "}
                {m.admissionMode === "company_open"
                  ? t("liveMeetings.members", {
                      defaultValue: "Company members",
                    })
                  : t("liveMeetings.approval", {
                      defaultValue: "Host approval",
                    })}
              </Text>
              <ProfileMiniCardButton
                borderColor={colors.primary}
                onPress={() => onOpen(m.occurrenceId)}
              >
                {m.canManage
                  ? t("liveMeetings.openMeeting", {
                      defaultValue: "Open meeting",
                    })
                  : m.canEnter
                    ? t("liveMeetings.joinShort", { defaultValue: "Join" })
                    : m.requestedAt
                        ? t("liveMeetings.waitingHost", {
                            defaultValue: "Waiting for host",
                          })
                        : t("liveMeetings.ask", {
                            defaultValue: "Ask to join",
                          })}
              </ProfileMiniCardButton>
            </View>
          ))}
      {!compact && !onMeetingsChange && live.data && !live.data.meetings.length && (
        <Text style={{ color: colors.mutedForeground }}>
          {t("liveMeetings.noLive", {
            defaultValue: "No meetings in progress.",
          })}
        </Text>
      )}
      {!onErrorChange && !!live.error && (
        <Text style={{ color: colors.text }}>
          {live.unavailable
            ? t("liveMeetings.unavailable", {
                defaultValue: "Live meetings are unavailable right now.",
              })
            : live.error}
        </Text>
      )}
      <TaskActionPopover plain anchor={starting?startAnchor:null} label="Start meeting now" busy={live.busy} assignmentWidth={576} edgeInset={12} maxHeightRatio={0.7} padding={12} onClose={()=>setStarting(false)}><MeetingStartNow key={live.contextKey} draft={startDraft} onDraftChange={setStartDraft} busy={live.busy} onClose={()=>setStarting(false)} feedback={!!live.error&&<View style={{padding:8,borderWidth:1,borderColor:'#a54b4b',borderRadius:8,backgroundColor:'#342326',gap:8}}><Text accessibilityRole="alert" style={{color:'#f1b9b9',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18}}>{live.error}</Text>{live.retrying&&<ProfileMiniCardButton borderColor={colors.primary} disabled={live.busy} onPress={()=>void live.retryOriginal().then(result=>{setStarting(false);onOpen(result.resource.meeting.occurrenceId);}).catch(()=>undefined)}>Retry original request</ProfileMiniCardButton>}</View>} onStart={payload=>{void live.send('/api/work-hub/live-meetings',payload,null).then(result=>{setStarting(false);onOpen(result.resource.meeting.occurrenceId);}).catch(()=>undefined);}}/></TaskActionPopover>

    </View>
  );
}
