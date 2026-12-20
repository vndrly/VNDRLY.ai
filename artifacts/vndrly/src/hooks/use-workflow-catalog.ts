import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useAuth } from "./use-auth";
export const CatalogOperationSchema=z.object({id:z.string(),title:z.string(),description:z.string(),keywords:z.array(z.string()),access:z.enum(["admin","office","account"]),category:z.string(),categories:z.array(z.string()).optional(),toolName:z.string(),action:z.string().optional(),requiredFields:z.array(z.string()),confirmation:z.boolean(),mutating:z.boolean(),packs:z.array(z.string()),destination:z.string().optional(),steps:z.array(z.string()).optional()});
export type CatalogOperation=z.infer<typeof CatalogOperationSchema>;
export function useWorkflowCatalog(enabled=true){
 const {user}=useAuth();
 return useQuery({queryKey:["workflow-catalog",user?.userId,user?.activeMembershipId,user?.role],enabled:enabled&&Boolean(user?.userId),staleTime:30_000,retry:false,queryFn:async({signal})=>{
  const response=await fetch("/api/assistant/workflow-catalog",{credentials:"include",signal});
  if(!response.ok)throw new Error("The full workflow catalog could not be loaded.");
  return z.object({workflows:z.array(CatalogOperationSchema)}).parse(await response.json()).workflows;
 }});
}
