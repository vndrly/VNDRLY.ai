/** Preserve entered wording; normalize each line or semicolon-separated detail to a bullet. */
export function checkInNotes(...values: (string | null | undefined)[]): string {
  const seen=new Set<string>();
  return values.flatMap(value=>(value??"").split(/\r?\n|;\s*/)).map(line=>line.replace(/^\s*(?:[•*\-]\s+)+/,"").trim()).filter(line=>{
    if(!line||seen.has(line))return false;seen.add(line);return true;
  }).map(line=>`• ${line}`).join("\n");
}
