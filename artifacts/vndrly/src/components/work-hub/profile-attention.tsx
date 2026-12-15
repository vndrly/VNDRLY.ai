import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { profileRequest } from "@/components/gate-profile-chrome";
import "./profile-attention.css";

export function useProfileAttention(needed: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => { if(entries.some(e=>e.isIntersecting)) {setVisible(true);observer.disconnect();} });
    observer.observe(ref.current); return () => observer.disconnect();
  }, []);
  return { ref, className: needed && visible ? "profile-attention-pulse" : undefined };
}
export function PlatformAgreementsButton({open,onClick}:{open:boolean;onClick:()=>void}) {
  const {user}=useAuth();
  const agreements=useQuery({queryKey:["personal-agreements",user?.userId],enabled:!!user,queryFn:({signal})=>profileRequest<{versions:Record<string,string>;accepted:{document:string;version:string}[]}>("/personal-agreements",{signal})});
  const missing=!!agreements.data && ["eula","privacy","terms"].some(doc=>!agreements.data.accepted.some(a=>a.document===doc&&a.version===agreements.data.versions[doc]));
  const attention=useProfileAttention(missing);
  return <span {...attention}><SiteComMiniButton icon={<Settings2 aria-hidden/>} aria-label="Platform Agreements and Settings" title={missing?"Platform Agreements and Settings · Agreements need acceptance":"Platform Agreements and Settings"} aria-expanded={open} aria-controls="profile-platform-settings" onClick={onClick}/></span>;
}
