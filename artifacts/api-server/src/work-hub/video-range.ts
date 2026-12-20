/** One HTTP byte range for native media seeking. */
export function videoByteRange(header:string|undefined,size:number):{start:number;end:number}|null{
 if(!header)return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header);
 if(!match||(!match[1]&&!match[2]))throw new Error("Unsatisfiable range");
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]?(match[2]?Math.min(Number(match[2]),size-1):size-1):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)throw new Error("Unsatisfiable range");
 return {start,end};
}
