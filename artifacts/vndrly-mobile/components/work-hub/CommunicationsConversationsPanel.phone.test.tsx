vi.mock("@/lib/native-document-picker",()=>({getDocumentAsync:vi.fn()}));
vi.mock("expo-file-system",()=>({File:class {},Paths:{cache:"file:///cache"}}));
vi.mock("expo-router",()=>({router:{push:vi.fn(),replace:vi.fn()},useLocalSearchParams:()=>({}),usePathname:()=>"/work-hub/chat",useFocusEffect:()=>{}}));
vi.mock("./StartConversationButton", () => ({ default: () => null }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{id:7,role:"vendor",vendorId:9,activeMembershipId:10}})}));
vi.mock("@/lib/i18n", () => ({}));
import React, { useState } from "react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("react-i18next",()=>({useTranslation:()=>({i18n:{language:"en"}})}));
vi.mock("@/hooks/useColors", () => ({useColors:()=>({primary:"#00bcd4"})}));
vi.mock("./NativeWorkHubCommunications",()=>({isDirectChat:(row:any)=>row.contextKind==="chat"}));
vi.mock("./WorkspacePanel",()=>({WorkspaceRow:({label,onPress}:any)=><button onClick={onPress}>{label}</button>}));
vi.mock("@/components/WorkHubConversation",()=>({default:({channel,onClose,backLabel}:any)=><section aria-label="Conversation"><span>{channel.name}</span><button onClick={onClose}>{backLabel}</button></section>}));
import CommunicationsConversationsPanel from "./CommunicationsConversationsPanel";
const channels={data:[{id:"chat",name:"Synthetic chat",contextKind:"chat"},{id:"crew",name:"Synthetic channel",contextKind:"crew"}],isPending:false,isError:false} as any;
function Harness({section}:{section:"chat"|"channels"}){const [selected,onSelect]=useState<string>();return <CommunicationsConversationsPanel section={section} channels={channels} selected={selected} onSelect={onSelect} search="" layout="portrait" fullscreen/>;}
afterEach(cleanup);
for(const section of ["chat","channels"] as const)it(`phone ${section} uses list, full conversation, then Back`,()=>{
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Harness section={section}/></QueryClientProvider>);const label=section==="chat"?"Synthetic chat":"Synthetic channel";
 fireEvent.click(screen.getByRole("button",{name:label}));expect(screen.queryByRole("button",{name:label})).toBeNull();expect(screen.getByRole("region",{name:"Conversation"})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:section==="chat"?"Back to chats":"Back to channels"}));expect(screen.queryByRole("region",{name:"Conversation"})).toBeNull();expect(screen.getByRole("button",{name:label})).toBeTruthy();
});
