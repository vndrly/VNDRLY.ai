import { useEffect, useRef } from "react";
import {registerAskVSurfaceControls,notifyAskVSurfaceControls,type SurfaceControl} from "@/lib/askv-surface-controls";
export function useAskVSurfaceControls(read:()=>SurfaceControl[]){const latest=useRef(read);latest.current=read;const snapshot=JSON.stringify(read().map(({run:_run,...control})=>control));useEffect(()=>registerAskVSurfaceControls(()=>latest.current()),[]);useEffect(()=>notifyAskVSurfaceControls(),[snapshot]);}
