vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/i18n", () => ({}));
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const resumeState=vi.hoisted(()=>({course:null as {title:string;href:string;lastWorkedAt:string}|null,personalPercent:40 as number|undefined,companyPercent:75 as number|undefined}));
const requestedPaths=vi.hoisted(()=>[] as string[]);
const pendingRequests=vi.hoisted(()=>({personal:false,company:false}));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ card: "#242426", primary: "#00b8d8", border: "#444", text: "#ececec" }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key === "workHubLibrary.assignmentMine" ? "Mine" : key === "workHubLibrary.assignmentCompany" ? "All" : key }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/lib/use-form-campaigns", () => ({ useFormCampaigns: (path: string, _parse: unknown, enabled = true) => {if(!enabled)return {data:null,error:"",loading:false,reload:vi.fn()};requestedPaths.push(path);if(path.endsWith("/resume-course"))return {data:{course:resumeState.course},loading:false,reload:vi.fn()};return { data: ((pendingRequests.personal && path.endsWith('/to-complete')) || (pendingRequests.company && path.endsWith('/assignments'))) ? null : { items: path.endsWith('/assignments') ? [{instanceId:'assignment-1',title:'Assigned course',completionPercent:resumeState.companyPercent,name:'Worker',status:'assigned',dueAt:'2026-12-20T12:00:00Z'}] : path.endsWith('/to-complete') ? [{instanceId:'personal-1',title:'My course',completionPercent:resumeState.personalPercent,kind:'training',href:'/work-hub/training/personal-1',assignment:{status:'in_progress',dueAt:'2026-12-20T12:00:00Z'}}] : [], anonymous: [] }, error: "", reload: vi.fn() };} }));
vi.mock("../NativeRepository", () => ({ NativeRepository: ({ filesOnly }: { filesOnly?: boolean }) => <div>{filesOnly ? "Library files" : "Vendor augmented"}</div> }));
vi.mock("./VndrlyUCatalog", () => ({ default: ({ kind, courseProgramId, onOpenProgram }: { kind: string; courseProgramId?:string; onOpenProgram?:(id:string)=>void }) => <div>{kind === "programs" ? "Certification catalog" : "Course catalog"}{kind === "programs" && <button onClick={()=>onOpenProgram?.("VUC001")}>Energy Safety Core</button>}{courseProgramId && <span>Filtered: {courseProgramId}</span>}</div> }));

import LibraryWorkspace from "./LibraryWorkspace";
import {router} from "expo-router";
import {openLibraryAssignments, openLibraryCertifications} from '@/lib/library-tab-navigation';

afterEach(()=>{cleanup();requestedPaths.length=0;pendingRequests.personal=false;pendingRequests.company=false;resumeState.course=null;resumeState.personalPercent=40;resumeState.companyPercent=75;vi.clearAllMocks();});

it("starts with the certification catalog and opens library files only in their tab", () => {
  render(<LibraryWorkspace canManage />);
  expect(screen.getByText("Certification catalog")).toBeTruthy();
  expect(screen.queryByText("Library files")).toBeNull();
  expect(requestedPaths).not.toContain("/api/work-hub/library/to-complete");
  expect(requestedPaths).not.toContain("/api/work-hub/library/resume-course");
  expect(screen.getByRole("button", { name: "VNDRLY/U Certifications" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "From Library" }));
  expect(screen.getByText("Library files")).toBeTruthy();
  expect(screen.queryByText("Certification catalog")).toBeNull();
});

it("selects the existing certifications pane after a library tab navigation request", () => {
  const navigate = vi.fn();
  const view = render(<LibraryWorkspace canManage selectedTab="training" />);
  const originalPage = view.container.firstChild;
  expect(screen.getByText("Course catalog")).toBeTruthy();
  act(() => openLibraryCertifications(navigate));
  expect(screen.getByText("Certification catalog")).toBeTruthy();
  expect(screen.queryByText("Course catalog")).toBeNull();
  expect(navigate).not.toHaveBeenCalled();
  expect(view.container.firstChild).toBe(originalPage);
  fireEvent.click(screen.getByRole("button", {name:"VNDRLY/U Courses"}));
  expect(screen.getByText("Course catalog")).toBeTruthy();
  act(() => openLibraryCertifications(navigate));
  expect(screen.getByText("Certification catalog")).toBeTruthy();
  expect(navigate).not.toHaveBeenCalled();
});

it("opens the library certifications tab when the library is absent", () => {
  const navigate = vi.fn();
  openLibraryCertifications(navigate);
  expect(navigate).toHaveBeenCalledWith('/work-hub/library?tab=bundles');
});

it("switches Assignments and Certifications in the same mounted library without navigation", () => {
  const navigate = vi.fn();
  const view = render(<LibraryWorkspace canManage selectedTab="training" />);
  const originalPage = view.container.firstChild;
  act(() => openLibraryAssignments(navigate));
  expect(screen.queryByText("Course catalog")).toBeNull();
  expect(screen.queryByText("Certification catalog")).toBeNull();
  expect(screen.getByText('My course')).toBeTruthy();
  expect(view.container.firstChild).toBe(originalPage);
  expect(navigate).not.toHaveBeenCalled();
  act(() => openLibraryCertifications(navigate));
  expect(screen.getByText("Certification catalog")).toBeTruthy();
  expect(screen.queryByText('My course')).toBeNull();
  expect(view.container.firstChild).toBe(originalPage);
  expect(navigate).not.toHaveBeenCalled();
});

it("selects Courses with the clicked certification filter without remounting",()=>{
 const view=render(<LibraryWorkspace canManage/>),page=view.container.firstChild;
 fireEvent.click(screen.getByRole('button',{name:'Energy Safety Core'}));
 expect(screen.getByText('Course catalog')).toBeTruthy();
 expect(screen.getByText('Filtered: VUC001')).toBeTruthy();
 expect(screen.queryByText('Certification catalog')).toBeNull();
 expect(view.container.firstChild).toBe(page);
 fireEvent.click(screen.getByRole('button',{name:'VNDRLY/U Courses'}));
 expect(screen.queryByText('Filtered: VUC001')).toBeNull();
});

it("defaults to Mine and switches company scope without changing the page",()=>{
 const view=render(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>),page=view.container.firstChild;
 expect(screen.getByText('My course · John')).toBeTruthy();
 expect(screen.queryByText('Assigned course · Worker')).toBeNull();
 expect(requestedPaths).not.toContain('/api/work-hub/library/assignments');
 fireEvent.click(screen.getByRole('button',{name:'All'}));
 expect(screen.getByText('Assigned course · Worker')).toBeTruthy();
 expect(screen.queryByText('My course · John')).toBeNull();
 expect(requestedPaths).toContain('/api/work-hub/library/assignments');
 expect(view.container.firstChild).toBe(page);
 fireEvent.click(screen.getByRole('button',{name:'Mine'}));
 expect(screen.getByText('My course · John')).toBeTruthy();
 expect(screen.queryByText('Assigned course · Worker')).toBeNull();
 expect(view.container.firstChild).toBe(page);
});
it("keeps non-managers personal and never requests company assignments",()=>{
 render(<LibraryWorkspace selectedTab="assignments" signedInName="John"/>);
 expect(screen.getByText('My course · John')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'All'})).toBeNull();
 expect(requestedPaths).not.toContain('/api/work-hub/library/assignments');
});

it("shows assignment scope only inside Assignments, preserving separate certification filters",()=>{
 render(<LibraryWorkspace canManage/>);
 expect(screen.queryByTestId('assignment-scope')).toBeNull();
 expect(screen.getByRole('button',{name:'Mine'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'All'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'VNDRLY/U Courses'}));
 expect(screen.queryByTestId('assignment-scope')).toBeNull();
 expect(screen.queryByRole('button',{name:'Mine'})).toBeNull();
 expect(screen.queryByRole('button',{name:'All'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'workHubLibrary.assignments'}));
 expect(screen.getByTestId('assignment-scope')).toBeTruthy();
 expect(screen.getByRole('button',{name:'Mine'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'All'})).toBeTruthy();
 expect(screen.queryByText('Company-wide')).toBeNull();
});

it("renders Assignments safely while personal and company requests are pending",()=>{
 pendingRequests.personal=true;
 const view=render(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.getByRole('button',{name:'Mine'})).toBeTruthy();
 expect(screen.queryByText('My course · John')).toBeNull();
 pendingRequests.personal=false;
 view.rerender(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.getByText('My course · John')).toBeTruthy();
 pendingRequests.company=true;
 fireEvent.click(screen.getByRole('button',{name:'All'}));
 expect(screen.queryByText('Assigned course · Worker')).toBeNull();
 pendingRequests.company=false;
 view.rerender(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.getByText('Assigned course · Worker')).toBeTruthy();
});

it("continues the personal saved course even while All is selected",()=>{
 resumeState.course={title:'My last course',href:'/work-hub/course/VUC001-C04?resume=1',lastWorkedAt:'2026-12-11T15:00:00Z'};
 render(<LibraryWorkspace canManage selectedTab="assignments"/>);
 fireEvent.click(screen.getByRole('button',{name:'All'}));
 fireEvent.click(screen.getByRole('button',{name:'workHubLibrary.continueCourse'}));
 expect(router.push).toHaveBeenCalledWith('/work-hub/course/VUC001-C04?resume=1');
});
it("does not navigate Continue course without saved personal history",()=>{
 render(<LibraryWorkspace canManage selectedTab="assignments"/>);
 fireEvent.click(screen.getByRole('button',{name:'workHubLibrary.noResumableCourse'}));
 expect(router.push).not.toHaveBeenCalled();
});
it("shows actual percentages per assignee and no percentage when missing or loading",()=>{
 const view=render(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.getByText('40%')).toBeTruthy();expect(screen.queryByText('75%')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'All'}));
 expect(screen.getByText('75%')).toBeTruthy();expect(screen.queryByText('40%')).toBeNull();
 resumeState.companyPercent=undefined;
 view.rerender(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.queryByText('75%')).toBeNull();expect(screen.queryByText('0%')).toBeNull();
 pendingRequests.company=true;
 view.rerender(<LibraryWorkspace canManage selectedTab="assignments" signedInName="John"/>);
 expect(screen.queryByText('0%')).toBeNull();
});
