import { beforeEach, expect, it, vi } from "vitest";
vi.mock("./workday",()=>({workdayService:{current:vi.fn(),list:vi.fn()}}));
import { workdayService } from "./workday";
import { readMyWeeklyHours, weeklyWorkRanges } from "./weekly-work-hours";
beforeEach(()=>vi.clearAllMocks());
it("uses local Monday boundaries across daylight saving",()=>{
 const rows=weeklyWorkRanges("2026-10-26T05:00:00Z","2026-11-02T06:00:00Z","America/Chicago");
 expect(rows).toEqual([{week:"2026-10-26",start:"2026-10-26T05:00:00.000Z",end:"2026-11-02T06:00:00.000Z"}]);
});
it("reads only the authenticated worker, follows pagination and excludes an unclosed shift",async()=>{
 vi.mocked(workdayService.current).mockResolvedValue({workday:{timezone:"America/Chicago"}} as any);
 vi.mocked(workdayService.list).mockResolvedValueOnce({items:[{id:"closed",summary:{endedAt:"2026-12-08T18:00:00Z"},reportedWorkMillisecondsInRange:8*3600000,officeAdjustments:[]}],nextCursor:"42"} as any)
 .mockResolvedValueOnce({items:[{id:"open",summary:{startedAt:"2026-12-08T19:00:00Z",endedAt:null},reportedWorkMillisecondsInRange:null,officeAdjustments:[]}],nextCursor:null} as any);
 const session={userId:1066,vendorId:1054} as any;
 const data=await readMyWeeklyHours(session,{start:"2026-12-07T06:00:00Z",end:"2026-12-14T06:00:00Z"},new Date("2026-12-15T00:00:00Z"));
 expect(data.weeks).toMatchObject([{hours:8,closedShifts:1,incompleteShifts:1}]);
 expect(data.incompleteShifts).toHaveLength(1);
 expect(workdayService.list).toHaveBeenNthCalledWith(2,session,1066,expect.objectContaining({after:42}));
 await expect(readMyWeeklyHours(session,{workerUserId:7})).rejects.toThrow();
});
