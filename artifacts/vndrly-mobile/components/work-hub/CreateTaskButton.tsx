import React, { useState } from "react";
import { Text } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import { mobileOwner } from "@/lib/work-hub-mobile";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import CalendarCreationForm from "./CalendarCreationForm";
import WorkHubIcon from "./WorkHubIcon";
import { useColors } from "@/hooks/useColors";

/** Both admin Tasks cards open the same task form as the Work calendar. */
export default function CreateTaskButton({ onSaved, label="Create task", requireAssignment=false }: { onSaved: () => Promise<unknown>;label?:string;requireAssignment?:boolean }) {
  const { user, activeMembershipId } = useAuth(), owner = mobileOwner(user), { primary } = useColors();
  const identity = JSON.stringify([user?.id, activeMembershipId, owner?.type, owner?.id]);
  const [openedFor, setOpenedFor] = useState<string>();
  return <><WorkHubMiniCardButton accessibilityLabel={label} disabled={!owner} onPress={() => setOpenedFor(identity)}><WorkHubIcon name="square-check" size={16} color={primary} /><Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400",lineHeight:16}}>{label}</Text></WorkHubMiniCardButton>
    {owner && openedFor === identity && <CalendarCreationForm key={identity} kind="Task" requireAssignment={requireAssignment} owner={owner} selectedDay="" onClose={() => setOpenedFor(undefined)} onSaved={() => { void onSaved(); }} />}
  </>;
}
