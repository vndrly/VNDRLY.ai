import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
const m = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => true, error: false }));
vi.mock("expo-router", () => ({ router: m, Stack: { Screen: () => null } }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, View: ({ children }: any) => <div>{children}</div>, Text: ({ children }: any) => <span>{children}</span>, ScrollView: ({ children }: any) => <div>{children}</div> }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{id:1},activeMembershipId:1})}));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "teal" }) }));
vi.mock("@/components/InPageHeader", () => ({ default: () => null }));
vi.mock("@/components/LayeredPillButton", () => ({ default: ({ onPress, children }: any) => <button onClick={onPress}>{children}</button> }));
vi.mock("@/lib/safety-api", () => ({ fetchSafetyMetrics: vi.fn(), fetchSafetyMaturity: vi.fn() }));
vi.mock("@/lib/safety-rubric-api", () => ({ fetchSafetyRubric: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: ({ queryKey }: any) => queryKey[0] === "safety-metrics" ? { data: { safetyScore: 82, openEventCount: 2, openHipoCount: 1 } } : queryKey[0] === "safety-rubric" ? { data: { active: false } } : m.error ? { isError: true } : { data: {score:62,demo:true,incomplete:false,categories:[{id:"competence",level:2,weight:20,points:10,evidence:"Synthetic example",resources:[{id:"resource-id",title:"Program template"}]}]} } }));
import SafetyScore from "../safety-score";
afterEach(() => { cleanup(); vi.clearAllMocks(); m.error = false; });
it("shows company score separately from real training requirements and links to actions", () => {
 render(<SafetyScore />);
 expect(screen.getByText("62 / 100")).toBeTruthy();
 expect(screen.queryByText("safetyMaturity.demo")).toBeNull();
 expect(screen.queryByText("safety.scoreDetails.myActions")).toBeNull();
 fireEvent.click(screen.getByText("Program template")); expect(m.push).toHaveBeenLastCalledWith("/work-hub/library/resource-id");

});
it("does not claim requirements are complete when training fails to load", () => {
 m.error = true; render(<SafetyScore />);
 expect(screen.getAllByText("safety.scoreDetails.unavailable").length).toBeGreaterThan(0);
 expect(screen.queryByText("safety.trainingAllComplete")).toBeNull();
});

