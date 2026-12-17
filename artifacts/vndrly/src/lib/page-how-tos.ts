export type PageHowTo = { title: string; steps: string[] };
/** Instructions describe controls on this route only, never account-wide tasks. */
const pageHowTos: Record<string, PageHowTo[]> = {
  "/gate/map": [{title:"How to view staff locations",steps:["Choose a site and gate, or All.","Open Reveal Staff and select Show.","Only current shared locations appear as pins; other staff remain in Staff locations."]},{title:"How to review site presence",steps:["Find Site Presence below Staff locations and Gate activity.","Open a person’s entry to review the recorded check-in."]}],
  "/gate/change-over": [
    {title:"How to review gate activity",steps:["Choose the site and gate.","Expand a Gate activity row to see its records.","Open a record to review its gate log."]},
    {title:"How to report an incident",steps:["Select Report an incident in the header.","Review the site, choose the incident type, and describe what happened.","Submit the report when the details are correct."]},
    {title:"How to hand off a watch",steps:["Review Watch & handover and the current gate.","Enter the shift handoff notes and review open items.","Use Sign Handoff to save the handoff."]},
  ],
  "/gate": [{title:"How to check someone in",steps:["Choose the correct site and gate.","Enter the visitor and vehicle details in the check-in form.","Review the filled details and submit the check-in."]}],
  "/work-hub": [
    {title:"How to view site cameras",steps:["Open Site awareness and choose an authorized Site | Gate.","Choose the camera count and available camera sources.","Review the displayed feed; an unavailable feed is not proof that the site is empty."]},
    {title:"How to continue your work",steps:["Open Comms and choose Workspace.","Select the saved item that needs your attention.","Review its current record and continue its existing workflow; do not mark it complete just by opening it."]},
    {title:"How to open Profile & Settings",steps:["Open Profile & Settings inside Comms.","Choose the profile or credential control you need.","Review your changes and explicitly save them."]},
    {title:"How to review your calendar",steps:["Open the Calendar card.","Choose the date and scheduled item.","Review its saved details; editing a schedule does not start a watch or shift."]},
  ],
  "/work-hub/profile": [{title:"How to edit your profile",steps:["Expand Edit Profile & Update Password.","Update your details and select Save Changes."]},{title:"How to update a credential",steps:["Expand the appropriate certification or license list.","Choose Edit on the credential card.","Update its details or supporting documents and save."]}],
  "/work-hub/calendar": [{title:"How to review your schedule",steps:["Select the date you want to review.","Open a scheduled item to review its details."]}],
  "/work-hub/managed-crews": [{title:"How to review tasks and crews",steps:["Open the task or crew list you need.","Select an item to review its details and available actions."]}],
  "/work-hub/chat": [{title:"How to open a conversation",steps:["Choose a conversation from the list.","Read the messages and enter your reply.","Select Send when the reply is ready."]}],
  "/vndrly-u": [
    {title:"How to find training",steps:["Choose Courses or Certifications.","Search the actual catalog and expand the matching group.","Open the course or certification to review its details and your saved progress."]},
    {title:"How to request or assign training",steps:["Find the exact course or certification in VNDRLY/U.","Use Request for your own training, or Assign when you have access.","For an assignment, select the actual people or groups and review the audience before saving.","Check the saved request or assignment. Enrollment does not mean training is complete."]},
    {title:"How to continue assigned training",steps:["Open your assignments in VNDRLY/U.","Open the exact saved course or certification and continue the required instruction.","Provide your own practice and answer choices, then explicitly submit when ready.","Review the saved progress or exam result; reading is not completion."]},
  ],
  "/equipment-tracking": [
    {title:"How to find equipment",steps:["Search by name, type or identifier.","Open the exact equipment record.","Review recorded custody, holds, assignments, history and location freshness; a saved location is not proof of physical possession."]},
    {title:"How to add equipment",steps:["Choose Add Equipment.","Enter the actual name, equipment type, legal owner and identifiers; add available supporting photos.","Review tracking preferences and all entered details, then explicitly save.","Verify the new saved equipment record."]},
    {title:"How to edit equipment",steps:["Find and open the exact equipment record.","Choose Edit / Track and change only the intended fields.","Review and save, then check the updated record."]},
    {title:"How to assign equipment",steps:["Open the equipment and choose (Re)Assign.","Choose the actual person and optional ticket or task from authorized choices.","Review and save the assignment, then verify the saved record."]},
    {title:"How to check equipment out or in",steps:["Open the exact record and choose Check Out or Check In.","Provide its actual condition and required fresh evidence; choose work and expected return when required.","Review the details and explicitly save.","Verify recorded custody; do not claim an uncertain save succeeded."]},
    {title:"How to connect or disconnect equipment",steps:["Open the exact equipment and choose Connect or Disconnect / Drop.","For Connect, choose the actual transporting or connected equipment.","Review and save, then verify the connection and retained location."]},
    {title:"How to record equipment location or activity",steps:["Open the equipment and choose Location / Activity.","Select the actual activity and use a current phone position or enter an observed location.","Review and save, then check its timestamp and source. Never invent GPS."]},
  ],
  "/workflows": [
    {title:"How to find a workflow",steps:["Type what you want to do into Search workflows.","Filter by product and available access, and choose Most used or Name.","Choose a matching workflow to open its current guide and tool; the list contains only permitted operations."]},
    {title:"How to work with Ask V",steps:["Choose the workflow for the product task you want.","Let Ask V read current records and gather missing details, or ask her to open and prefill the available form.","Review or correct the prepared details and explicitly approve submission.","Check the saved result before treating the workflow as complete."]},
  ],
  "/gate/history": [{title:"How to find a gate record",steps:["Choose the site, gate, and date range.","Select the record type and open a matching record."]}],
};
export function howTosForPage(path: string): PageHowTo[] {
  const route = path.split("?")[0].replace(/\/\(tabs\)/, "").replace(/\/$/, "");
  const aliases: Record<string, string> = { "/site-security":"/gate", "/equipment":"/equipment-tracking", "/gate-admin":"/workflows", "/work-hub/library":"/vndrly-u", "/profile": "/work-hub/profile", "/edit-profile": "/work-hub/profile", "/calendar": "/work-hub/calendar", "/vndrly-u/library/index": "/vndrly-u" };
  return pageHowTos[aliases[route] ?? route] ?? [];
}
