import { describe, expect, it } from "vitest";
import { readVoicePageContext, registerVoicePageContext } from "./voice-page-context";
describe("SiteCom page and card context", () => {
  it("keeps entry, activity and map controls available together through repeated reads", () => {
    const off = [
      registerVoicePageContext(() => ({path:"/gate",activity:{title:"Check-ins",kind:"form",fields:[],controls:[]}})),
      registerVoicePageContext(() => ({path:"/gate",sections:[{id:"map",title:"Map",lines:["Bob: last report 10:00"]}],pageControls:[{id:"full-map",label:"Full map",kind:"toggle",section:"map",value:"off"}]})),
      registerVoicePageContext(() => ({path:"/gate",sections:[{id:"activity",title:"Site Activity",lines:["On watch: Bob"]}],pageControls:[{id:"activity-notes",label:"Read shift notes",kind:"button",section:"activity"}]})),
    ];
    try {for(let n=0;n<10;n++){const page=readVoicePageContext("/mobile/gate");expect(page?.activity?.title).toBe("Check-ins");expect(page?.sections?.map(s=>s.id)).toEqual(["map","activity"]);expect(page?.pageControls?.map(c=>c.id)).toEqual(["full-map","activity-notes"]);}expect(readVoicePageContext("/mobile/login")).toBeUndefined();}finally{off.forEach(remove=>remove());}
    expect(readVoicePageContext("/gate")).toBeUndefined();
  });
  it("qualifies colliding controls and combines same-card navigation choices",()=>{
    const off=[registerVoicePageContext(()=>({path:"/gate",pageControls:[{id:"close",label:"Close map",section:"map",kind:"button"},{id:"go-to",label:"Go to a card",section:"navigation",kind:"choice",options:["Map"]}]})),registerVoicePageContext(()=>({path:"/gate",pageControls:[{id:"close",label:"Close notes",section:"notes",kind:"button"},{id:"go-to",label:"Go to a card",section:"navigation",kind:"choice",options:["Site Activity"]}]}))];
    try{expect(readVoicePageContext("/gate")?.pageControls).toEqual(expect.arrayContaining([expect.objectContaining({id:"map:close"}),expect.objectContaining({id:"notes:close"}),expect.objectContaining({id:"navigation:go-to",options:["Map","Site Activity"]})]));}finally{off.forEach(remove=>remove());}
  });
  it("keeps an active dialog ahead of background form guidance",()=>{
    const a=registerVoicePageContext(()=>({path:"/gate",activity:{title:"Report incident",kind:"dialog",fields:[],controls:[]}}));const b=registerVoicePageContext(()=>({path:"/gate",activity:{title:"Check-ins",kind:"form",fields:[],controls:[]}}));try{expect(readVoicePageContext("/gate")?.activity?.title).toBe("Report incident");}finally{a();b();}
  });
});
