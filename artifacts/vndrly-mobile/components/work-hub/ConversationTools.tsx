import React,{createContext,useContext,useState} from 'react';
const Context=createContext<{tools:React.ReactNode;setTools:React.Dispatch<React.SetStateAction<React.ReactNode>>}|null>(null);
export function ConversationToolsProvider({children}:React.PropsWithChildren){const [tools,setTools]=useState<React.ReactNode>(null);return <Context.Provider value={{tools,setTools}}>{children}</Context.Provider>;}
export const useConversationTools=()=>useContext(Context);
