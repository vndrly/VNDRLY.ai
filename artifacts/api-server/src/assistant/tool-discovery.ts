import { toolsForRealtime, VOICE_WORKFLOWS } from "./tool-packs";

/** Search the real permitted catalogue, not a list of example user requests. */
export function discoverPermittedTools(args: Parameters<typeof toolsForRealtime>[0], query: string, limit=8) {
  const ignored=new Set(["the","and","for","with","from","that","this","have","please","show","find","what","which","could","would","your"]);
  const terms=[...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[])].filter(term=>!ignored.has(term)).slice(0,40);
  const catalogue=new Map<string,{tool:ReturnType<typeof toolsForRealtime>[number];workflows:string[];score:number}>();
  for(const workflow of VOICE_WORKFLOWS)for(const tool of toolsForRealtime({...args,workflow})) {
    // Automatic enrichment adds reads only. Writes retain explicit workflow selection and confirmation.
    if(tool.name==="select_tool_pack" || tool.mutating)continue;
    const prior=catalogue.get(tool.name);
    if(prior){prior.workflows.push(workflow);continue;}
    const name=tool.name.replaceAll("_"," ").toLowerCase(),description=tool.description.toLowerCase();
    const score=terms.reduce((sum,term)=>sum+(name.includes(term)?3:0)+(description.includes(term)?1:0),0);
    if(score)catalogue.set(tool.name,{tool,workflows:[workflow],score});
  }
  return [...catalogue.values()].sort((a,b)=>b.score-a.score||a.tool.name.localeCompare(b.tool.name)).slice(0,limit);
}
