import {createContext,useContext} from 'react';

// RNW's window dimensions can describe the initial host window after an embedded
// surface resizes. Measure the Admin root, outside every native Modal window.
export const AdminViewportContext=createContext<{width:number;height:number}|null>(null);
export const useAdminViewport=()=>useContext(AdminViewportContext);
export function fitAdminModal(viewport:{width:number;height:number}){
 return {width:Math.max(1,Math.min(640,viewport.width-32)),maxHeight:Math.max(1,viewport.height-32)};
}
