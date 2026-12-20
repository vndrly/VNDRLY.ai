import {describe,it,expect} from "vitest";
import {AugmentationRequirementSchema,AugmentationRequirementsSchema,gradeAugmentationAssessment,supervisorItemResults,assessmentProgress} from "./augmentation";
const id="00000000-0000-4000-8000-000000000001";
const quiz=()=>AugmentationRequirementSchema.parse({id,title:"Site rules",kind:"quiz",passingScore:100,questions:[{id,prompt:"Choose the safe action",options:["Stop","Continue"],correctIndex:0}]});
describe("company course requirements",()=>{
  it("requires material for acknowledgments and supports company-role assessed requirements",()=>{
    expect(AugmentationRequirementSchema.safeParse({id,title:"Guide",kind:"acknowledge"}).success).toBe(false);
    expect(AugmentationRequirementSchema.safeParse({id,title:"Practical",kind:"practical"}).success).toBe(true);
    expect(AugmentationRequirementSchema.safeParse({id,title:"Practical",kind:"supervisor",assessorUserIds:[1]}).success).toBe(true);
  });
  it("grades only complete valid answers against the configured threshold",()=>{
    expect(gradeAugmentationAssessment(quiz(),[0])).toEqual({score:100,passed:true});
    expect(gradeAugmentationAssessment(quiz(),[1])).toEqual({score:0,passed:false});
    expect(()=>gradeAugmentationAssessment(quiz(),[])).toThrow();
    expect(()=>gradeAugmentationAssessment(quiz(),[5])).toThrow();
  });
  it("rejects duplicate parts and invalid answer keys",()=>{
    expect(AugmentationRequirementsSchema.safeParse([quiz(),quiz()]).success).toBe(false);
    const part=quiz();part.questions[0].correctIndex=9;
    expect(AugmentationRequirementSchema.safeParse(part).success).toBe(false);
  });
});

it("records every supervisor checklist item and requires evidence notes for a pass",()=>{
 const part=AugmentationRequirementSchema.parse({id,title:"Skill check",kind:"supervisor",criteria:[{id,label:"Inspect equipment"}]});
 expect(()=>supervisorItemResults(part,[],"pass")).toThrow();
 expect(()=>supervisorItemResults(part,[{criterionId:id,complete:false,notes:"Not demonstrated"}],"pass")).toThrow();
 expect(()=>supervisorItemResults(part,[{criterionId:id,complete:true,notes:""}],"pass")).toThrow();
 expect(supervisorItemResults(part,[{criterionId:id,complete:true,notes:"Safely inspected guards and connections"}],"pass")[0]).toMatchObject({label:"Inspect equipment",complete:true});
});

it("keeps unfinished and reassessment states distinct and gates not-applicable",()=>{
 const part=AugmentationRequirementSchema.parse({id,title:"Practical",kind:"practical",criteria:[{id,label:"Perform shutdown"}]});
 const result={outcome:"in_progress",itemResults:[{criterionId:id,complete:true,notes:"Observed"}]};
 expect(assessmentProgress(part)).toMatchObject({state:"awaiting_assessment",completed:0});
 expect(assessmentProgress(part,result)).toMatchObject({state:"in_progress",completed:1});
 expect(assessmentProgress(part,{...result,outcome:"reassess"}).state).toBe("needs_reassessment");
 expect(assessmentProgress(part,{...result,outcome:"pass"}).state).toBe("complete");
 expect(assessmentProgress(part,{...result,outcome:"pass",assessedAt:"2026-01-01T00:00:00Z"},"2026-12-01T00:00:00Z").state).toBe("awaiting_assessment");
 expect(()=>supervisorItemResults(part,[{criterionId:id,complete:false,notApplicable:true,notes:"Not used at site"}],"pass")).toThrow();
 expect(supervisorItemResults({...part,allowNotApplicable:true},[{criterionId:id,complete:false,notApplicable:true,notes:"Not used at site"}],"pass")[0].notApplicable).toBe(true);
});
