import {it,expect} from "vitest";
import {videoByteRange} from "./video-range";
it("supports initial, seeking and suffix ranges and rejects invalid requests",()=>{
 expect(videoByteRange(undefined,100)).toBeNull();
 expect(videoByteRange("bytes=20-",100)).toEqual({start:20,end:99});
 expect(videoByteRange("bytes=0-9",100)).toEqual({start:0,end:9});
 expect(videoByteRange("bytes=-10",100)).toEqual({start:90,end:99});
 expect(()=>videoByteRange("bytes=200-",100)).toThrow();
 expect(()=>videoByteRange("bytes=0-1,3-4",100)).toThrow();
});
