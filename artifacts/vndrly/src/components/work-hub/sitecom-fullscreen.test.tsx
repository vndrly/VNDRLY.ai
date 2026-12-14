import {useState} from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {CalendarDays,Settings2} from "lucide-react";
import {WorkHubFullscreenProvider,SiteComFullscreen} from "./sitecom-fullscreen";
afterEach(()=>{cleanup();Reflect.deleteProperty(window,"ReactNativeWebView");});
it("keeps one SiteCom viewport active while nested Work Hub cards open and close without losing drafts",()=>{
 const postMessage=vi.fn();Object.assign(window,{ReactNativeWebView:{postMessage}});
 function Harness(){const [calendar,setCalendar]=useState(false),[admin,setAdmin]=useState(false);return <main id="root"><WorkHubFullscreenProvider><div className="hub-calendar-page"><SiteComFullscreen expanded={calendar} onExit={()=>setCalendar(false)} title="Calendar" icon={CalendarDays}><button onClick={()=>setCalendar(!calendar)}>Calendar fullscreen</button><SiteComFullscreen expanded={admin} onExit={()=>setAdmin(false)} title="Administrative functions" icon={Settings2}><input aria-label="Draft" defaultValue="keep me"/><button onClick={()=>setAdmin(!admin)}>Admin fullscreen</button></SiteComFullscreen></SiteComFullscreen></div></WorkHubFullscreenProvider></main>;}
 render(<Harness/>);const draft=screen.getByLabelText("Draft");
 fireEvent.click(screen.getByText("Calendar fullscreen"));fireEvent.click(screen.getByText("Admin fullscreen"));
 expect(document.querySelector('[data-fullscreen-title="Administrative functions"]')).toBeTruthy();
 fireEvent.click(screen.getByText("Admin fullscreen"));expect(document.querySelector('[data-fullscreen-title="Calendar"]')).toBeTruthy();
 expect(screen.getByLabelText("Draft")).toBe(draft);expect((draft as HTMLInputElement).value).toBe("keep me");
 expect(JSON.parse(postMessage.mock.lastCall![0]).expanded).toBe(true);
 fireEvent.click(screen.getByText("Calendar fullscreen"));expect(JSON.parse(postMessage.mock.lastCall![0]).expanded).toBe(false);
});
