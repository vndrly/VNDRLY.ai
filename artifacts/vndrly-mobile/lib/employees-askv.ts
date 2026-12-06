import type { AskVSurfaceControl } from "./askv-page-surface";
export function employeeAskVControls(input: {
 allowed: boolean; loading: boolean;
 rows: { id: number; firstName: string; lastName: string; editable: boolean }[];
 push: (path: string) => void; refresh: () => void;
}): AskVSurfaceControl[] {
 const navigate = (path: string) => { try { input.push(path); return true; } catch { return "The requested employee screen could not open. Nothing was saved."; } };
 return [
  {id: "add-employee", label: "First employee onboarding", kind: "button", disabled: input.loading || !input.allowed,
   run: () => input.loading ? "The employee list is loading." : !input.allowed ? "Current company administrator access is required." : navigate("/onboarding?section=first-employee")},
  {id: "refresh-employees", label: "Refresh employees", kind: "button", disabled: input.loading,
   run: () => { if(input.loading) return "The employee list is loading."; input.refresh(); return true; }},
  ...input.rows.map(person => ({id: `employee-row-${person.id}`, label: `${person.firstName} ${person.lastName}`, kind: "button" as const,
   disabled: input.loading || !person.editable, run: () => input.loading || !person.editable ? "This employee profile is not available." : navigate(`/employee/${person.id}`)})),
 ];
}
