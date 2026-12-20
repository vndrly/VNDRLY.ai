import {it,expect,vi,beforeEach} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import CourseVideoPlayer from "./course-video-player";
const mocks=vi.hoisted(()=>({save:vi.fn(),invalidate:vi.fn()}));
vi.mock("@tanstack/react-query",()=>({useQueryClient:()=>({invalidateQueries:mocks.invalidate})}));
vi.mock("@/lib/work-hub-client",()=>({commandEnvelope:(_owner:any,payload:any)=>({payload}),workHubRequest:(...args:any[])=>mocks.save(...args)}));
vi.mock("./repository-client",()=>({useRepository:()=>({owner:{type:"vendor",id:1},user:{userId:7},data:{videoProgress:[{data:{augmentationId:"a",requirementId:"p",revision:"r",userId:7,progress:{position:12,duration:30,ranges:[[0,12]],percent:40,complete:false,watchedSeconds:12}}}]}})}));
const props={augmentation:{id:"a",data:{},createdBy:1,createdAt:"",updatedAt:""},part:{id:"p",revision:"r",title:"Site video",documentId:"doc",fileId:"file"}};
beforeEach(()=>{localStorage.clear();mocks.save.mockReset();mocks.save.mockResolvedValue({resource:{data:{progress:{position:18,duration:30,ranges:[[0,18]],percent:60,complete:false,watchedSeconds:18}}}});});
it("provides native controls, restores position, and saves pauses without crediting seek gaps",async()=>{
 render(<CourseVideoPlayer {...props}/>);
 const video=screen.getByLabelText("Site video") as HTMLVideoElement;
 expect(video.controls).toBe(true);expect(video.playsInline).toBe(true);
 expect(video.src).toContain("/doc/video?version=file");
 Object.defineProperty(video,"duration",{value:30});
 fireEvent.loadedMetadata(video);expect(video.currentTime).toBe(12);
 video.currentTime=28;fireEvent.seeking(video);fireEvent.seeked(video);
 await waitFor(()=>expect(mocks.save).toHaveBeenCalled());
 const request=JSON.parse(mocks.save.mock.calls[0][1].body);
 expect(request.payload.position).toBe(28);expect(request.payload.segments).toEqual([]);
});
it("keeps unsynced resume position on this account when offline",async()=>{
 mocks.save.mockRejectedValue(new Error("offline"));render(<CourseVideoPlayer {...props}/>);
 const video=screen.getByLabelText("Site video") as HTMLVideoElement;
 Object.defineProperty(video,"duration",{value:30});fireEvent.loadedMetadata(video);
 video.currentTime=18;fireEvent.pause(video);
 expect(await screen.findByText("Progress saved on this device; waiting to sync.")).toBeTruthy();
 expect(JSON.parse(localStorage.getItem("course-video:vendor:1:7:file:p:r")!).position).toBe(18);
});
