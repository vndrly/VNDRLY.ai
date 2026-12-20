import { it, expect, vi } from "vitest";
vi.mock("../work-hub/feature-access", () => ({
  isWorkHubEnabled: async () => true,
}));
import onlineInstruction from "../data/online-instruction.json";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { randomUUID } from "node:crypto";
import {assignCatalogTraining,catalogTrainingState} from "../work-hub/catalog-training";
import {applyCompanyCertificationStandards,companyCertificationPrograms} from "../work-hub/company-certification-standards";
import {vndrlyUCatalog} from "../data/vndrly-u-catalog";
import { eq,sql } from "drizzle-orm";
import {
  db,
  usersTable as users,
  vendorsTable as vendors,
  userOrgMembershipsTable as memberships,
  vendorPeopleTable as people,
  workHubFileLibraryTable as records,
} from "@workspace/db";
import { buildTestCookie } from "../test-utils/session";
import router from "./workHubRepository";
import { requireRepositoryDocumentAccess } from "../work-hub/vendor-repository";
import { repositoryCertificationProgress } from '../work-hub/repository-certifications';
import { prepareTrainingProjections } from '../test-utils/training-projections';
import {AugmentationRequirementSchema} from "@workspace/api-zod/augmentation";
import {augmentationRequirementRevision} from "../work-hub/augmentation-requirements";
it("isolates folders and trips, enforces Assign Travel, deduplicates retries and locks submitted expenses", async () => {
  if (
    process.env.VNDRLY_TEST_DB_MODE !== "fresh-local" ||
    new URL(process.env.DATABASE_URL!).hostname !== "127.0.0.1"
  )
    throw Error("Fresh isolated database required");
  const tag = randomUUID(),
    [vendor] = await db
      .insert(vendors)
      .values({
        name: "Repository synthetic " + tag,
        contactName: "Synthetic",
        contactEmail: tag + "@example.invalid",
      })
      .returning();
  async function person(admin = false, office = false) {
    const [u] = await db
      .insert(users)
      .values({
        username: randomUUID(),
        displayName: "Synthetic",
        passwordHash: "test-only",
        role: "vendor",
      })
      .returning();
    const [p] = await db
      .insert(people)
      .values({
        vendorId: vendor.id,
        userId: u.id,
        firstName: "Synthetic",
        email: randomUUID() + "@example.invalid",
        vendorRole: office ? "office" : "gatekeeper",
      })
      .returning();
    const [m] = await db
      .insert(memberships)
      .values({
        userId: u.id,
        orgType: "vendor",
        vendorId: vendor.id,
        vendorPeopleId: p.id,
        role: admin ? "admin" : "member",
      })
      .returning();
    return {
      id: u.id,
      sv:u.sessionVersion,
      membershipId: m.id,
      cookie: buildTestCookie({
        userId: u.id,
        sv: u.sessionVersion,
        role: "vendor",
        vendorId: vendor.id,
        activeMembershipId: m.id,
        membershipRole: admin ? "admin" : "member",
      }),
    };
  }
  const admin = await person(true),
    office = await person(false, true),
    worker = await person(),
    other = await person();
  const app = express().use(express.json()).use(cookieParser()).use(router),
    owner = { type: "vendor" as const, id: vendor.id };
  const body = (payload: any, expectedVersion: number | null = null) => ({
    operationId: randomUUID(),
    owner,
    context: { kind: "organization", id: vendor.id },
    payloadVersion: 1,
    expectedVersion,
    payload,
  });
  const post = (who: typeof admin, action: string, command: any) =>
    request(app)
      .post("/work-hub/repository/" + action)
      .set("Cookie", who.cookie)
      .send(command);
  const folder = await post(
    admin,
    "folder",
    body({
      name: "Restricted",
      grants: [{ userIds: [worker.id], read: true, write: false, edit: false }],
    }),
  );
  expect(folder.status, JSON.stringify(folder.body)).toBe(200);
  await prepareTrainingProjections(async () => {
    for (const person of [worker, other]) {
      await repositoryCertificationProgress(db, {type:'vendor',id:vendor.id}, person.id, {membershipId:person.membershipId});
    }
  });
  const visible = await request(app)
    .get("/work-hub/repository")
    .set("Cookie", worker.cookie);
  expect(visible.status, JSON.stringify(visible.body)).toBe(200);
  expect(visible.body.folders.map((f: any) => f.id)).toContain(
    folder.body.resource.id,
  );
  const hidden = await request(app)
    .get("/work-hub/repository")
    .set("Cookie", other.cookie);
  expect(hidden.body.folders).toHaveLength(0);
  const input = {
    title: "Oklahoma to Texas",
    origin: "Oklahoma",
    destination: "Texas gate",
    startDate: "2026-11-02",
    endDate: "2026-11-06",
    purpose: "Assigned gate shift",
    audience: { userIds: [worker.id] },
    mileageRateCents: 70,
  };
  expect((await post(office, "authorize", body(input))).status).toBe(403);
  expect(
    (await post(admin, "travel-grant", body({ userIds: [worker.id] }))).status,
  ).toBe(400);
  const grant = await post(
    admin,
    "travel-grant",
    body({ userIds: [office.id] }),
  );
  expect(grant.status, JSON.stringify(grant.body)).toBe(200);
  const command = body(input),
    authorized = await post(office, "authorize", command);
  expect(authorized.status, JSON.stringify(authorized.body)).toBe(200);
  const retry = await post(office, "authorize", command);
  expect(retry.body.resource.tripIds).toEqual(authorized.body.resource.tripIds);
  const tripId = authorized.body.resource.tripIds[0];
  expect(
    (
      await post(
        other,
        "expense",
        body({
          tripId,
          kind: "mileage",
          date: "2026-11-03",
          description: "Travel",
          distance: 100,
        }),
      )
    ).status,
  ).toBe(404);
  const expense = await post(
    worker,
    "expense",
    body({
      tripId,
      kind: "mileage",
      date: "2026-11-03",
      description: "Travel",
      distance: 100,
    }),
  );
  expect(expense.status, JSON.stringify(expense.body)).toBe(200);
  const [row] = await db
    .select()
    .from(records)
    .where(eq(records.id, expense.body.resource.id));
  expect(row.data.amountCents).toBe(7000);
  expect(
    (await post(worker, "trip-status", body({ tripId, action: "submit" }, 1)))
      .status,
  ).toBe(200);
  expect(
    (
      await post(
        worker,
        "expense",
        body({
          tripId,
          kind: "mileage",
          date: "2026-11-03",
          description: "Locked",
          distance: 1,
        }),
      )
    ).status,
  ).toBe(409);
  expect(
    (await post(worker, "trip-status", body({ tripId, action: "approve" }, 2)))
      .status,
  ).toBe(403);
  expect(
    (await post(office, "trip-status", body({ tripId, action: "approve" }, 2)))
      .status,
  ).toBe(200);
  const [doc] = await db
    .insert(records)
    .values({
      orgType: "vendor",
      orgId: vendor.id,
      kind: "document",
      recordKey: "restricted-material:" + tag,
      createdBy: admin.id,
      data: {
        scope: "company",
        state: "active",
        folderId: folder.body.resource.id,
        currentFileId: randomUUID(),
        version: 1,
      },
    })
    .returning();
  const [aug] = await db
    .insert(records)
    .values({
      orgType: "vendor",
      orgId: vendor.id,
      kind: "vendor_augmentation",
      recordKey: "restricted-assignment:" + tag,
      createdBy: admin.id,
      data: { userIds: [other.id, worker.id], documentIds: [doc.id] },
    })
    .returning();
  expect(
    (
      await post(
        other,
        "ack",
        body({ augmentationId: aug.id, documentId: doc.id, confirmed: true }),
      )
    ).status,
  ).toBe(403);
  const acknowledgement = body({
    augmentationId: aug.id,
    documentId: doc.id,
    confirmed: true,
  });
  expect((await post(worker, "ack", acknowledgement)).status).toBe(200);
  const videoPart=AugmentationRequirementSchema.parse({id:randomUUID(),title:"Company training video",kind:"video",documentId:doc.id,fileId:doc.data.currentFileId});
  const [videoAug]=await db.insert(records).values({orgType:"vendor",orgId:vendor.id,kind:"vendor_augmentation",recordKey:randomUUID(),createdBy:admin.id,data:{title:"Video addition",userIds:[worker.id],requirements:[videoPart],documentIds:[doc.id]}}).returning();
  const videoPayload={augmentationId:videoAug.id,requirementId:videoPart.id,revision:augmentationRequirementRevision(videoPart),duration:30,position:10,segments:[[0,10]]};
  expect((await post(other,"video-progress",body(videoPayload))).status).toBe(404);
  expect((await post(worker,"complete-requirement",body({...videoPayload,confirmed:true}))).status).toBe(400);
  const videoFirst=await post(worker,"video-progress",body(videoPayload));
  expect(videoFirst.status,JSON.stringify(videoFirst.body)).toBe(200);
  expect(videoFirst.body.resource.data.progress).toMatchObject({position:10,percent:33,complete:false});
  const skipped=await post(worker,"video-progress",body({...videoPayload,position:30,segments:[[25,30]]}));
  expect(skipped.body.resource.data.progress).toMatchObject({percent:50,complete:false});
  const finished=await post(worker,"video-progress",body({...videoPayload,position:25,segments:[[10,25]]}));
  expect(finished.body.resource.data.progress).toMatchObject({position:25,percent:100,complete:true});
  expect(finished.body.resource.id).toBe(videoFirst.body.resource.id);
  const videoSaved=await request(app).get("/work-hub/repository").set("Cookie",worker.cookie);
  expect(videoSaved.body.videoProgress.find((row:any)=>row.id===videoFirst.body.resource.id).data.progress.position).toBe(25);
  const manual=AugmentationRequirementSchema.parse({id:randomUUID(),title:"Practical assessment",kind:"practical",criteria:[{id:randomUUID(),label:"Demonstrate the required skill"}],assessorUserIds:[other.id]});
  await db.update(vendors).set({staffRoleCatalog:{version:1,entries:[{id:"training-lead",label:"Training Lead",group:"Training",trainingAssessor:true}] } as any}).where(eq(vendors.id,vendor.id));
  await db.update(people).set({jobTitle:"Training Lead"}).where(eq(people.userId,other.id));
  const skill=AugmentationRequirementSchema.parse({id:randomUUID(),title:"Supervisor skill check",kind:"supervisor",criteria:[{id:randomUUID(),label:"Inspect equipment"},{id:randomUUID(),label:"Demonstrate safe shutdown"}]});
  const [skillAug]=await db.insert(records).values({orgType:"vendor",orgId:vendor.id,kind:"vendor_augmentation",recordKey:randomUUID(),createdBy:admin.id,data:{title:"Skill requirements",userIds:[worker.id],requirements:[skill],documentIds:[]}}).returning();
  const skillPayload={augmentationId:skillAug.id,requirementId:skill.id,revision:augmentationRequirementRevision(skill),userId:worker.id,outcome:"pass",assessedAt:new Date().toISOString(),notes:"Observed on site"};
  expect((await post(other,"record-augmentation-assessment",body(skillPayload))).status).toBe(400);
  const skillRecorded=await post(other,"record-augmentation-assessment",body({...skillPayload,itemResults:skill.criteria.map(item=>({criterionId:item.id,complete:true,notes:`Demonstrated: ${item.label}`}))}));
  expect(skillRecorded.status,JSON.stringify(skillRecorded.body)).toBe(200);
  expect(skillRecorded.body.resource.data.itemResults).toHaveLength(2);
  expect(skillRecorded.body.resource.data.itemResults[0]).toMatchObject({label:"Inspect equipment",complete:true});
  const draft=await post(other,"record-augmentation-assessment",body({...skillPayload,outcome:"in_progress",itemResults:skill.criteria.map((item,index)=>({criterionId:item.id,complete:index===0,notes:index===0?"Observed":""}))}));
  expect(draft.status,JSON.stringify(draft.body)).toBe(200);
  expect(draft.body.resource.id).not.toBe(skillRecorded.body.resource.id);
  expect(draft.body.resource.data.outcome).toBe("in_progress");
  const reassessment=await post(other,"record-augmentation-assessment",body({...skillPayload,outcome:"reassess",itemResults:skill.criteria.map(item=>({criterionId:item.id,complete:false,notes:"Further practice required"}))}));
  expect(reassessment.status).toBe(200);
  const revisedSkill={...skill,allowNotApplicable:true};
  await db.update(records).set({data:{...skillAug.data,requirements:[revisedSkill]}}).where(eq(records.id,skillAug.id));
  expect((await post(other,"record-augmentation-assessment",body({...skillPayload,itemResults:skill.criteria.map(item=>({criterionId:item.id,complete:true,notes:"Observed"}))}))).status).toBe(409);
  const notApplicable=await post(other,"record-augmentation-assessment",body({...skillPayload,revision:augmentationRequirementRevision(revisedSkill),itemResults:skill.criteria.map((item,index)=>({criterionId:item.id,complete:index===0,notApplicable:index!==0,notes:index===0?"Observed satisfactory performance":"Not applicable to this equipment; authorized by company procedure"}))}));
  expect(notApplicable.status,JSON.stringify(notApplicable.body)).toBe(200);
  expect(notApplicable.body.resource.data.itemResults[1].notApplicable).toBe(true);

  const quiz=AugmentationRequirementSchema.parse({id:randomUUID(),title:"Company quiz",kind:"quiz",questions:[{id:randomUUID(),prompt:"Stop work?",options:["Yes","No"],correctIndex:0}]});
  const [assessmentAug]=await db.insert(records).values({orgType:"vendor",orgId:vendor.id,kind:"vendor_augmentation",recordKey:randomUUID(),createdBy:admin.id,data:{title:"Additional requirements",userIds:[worker.id],requirements:[manual,quiz],documentIds:[]}}).returning();
  const manualPayload={augmentationId:assessmentAug.id,requirementId:manual.id,revision:augmentationRequirementRevision(manual),userId:worker.id,outcome:"pass",assessedAt:new Date().toISOString(),notes:"Observed successful practical assessment",itemResults:manual.criteria.map(item=>({criterionId:item.id,complete:true,notes:"Satisfactorily demonstrated"}))};
  expect((await post(worker,"record-augmentation-assessment",body(manualPayload))).status).toBe(403);
  expect((await post(worker,"complete-requirement",body({...manualPayload,confirmed:true}))).status).toBe(400);
  const recorded=body(manualPayload);
  const first=await post(other,"record-augmentation-assessment",recorded);
  expect(first.status,JSON.stringify(first.body)).toBe(200);
  const assessmentRetry=await post(other,"record-augmentation-assessment",recorded);
  expect(assessmentRetry.status).toBe(200);
  expect(assessmentRetry.body.resource.id).toBe(first.body.resource.id);
  await db.update(people).set({jobTitle:null}).where(eq(people.userId,other.id));
  expect((await post(other,"record-augmentation-assessment",body(manualPayload))).status).toBe(403);
  const quizStarted=await post(worker,"start-augmentation-assessment",body({augmentationId:assessmentAug.id,requirementId:quiz.id,revision:augmentationRequirementRevision(quiz)}));
  expect(quizStarted.status,JSON.stringify(quizStarted.body)).toBe(200);
  const quizPayload={augmentationId:assessmentAug.id,requirementId:quiz.id,revision:augmentationRequirementRevision(quiz),attemptId:quizStarted.body.resource.id,answers:[1],passed:true,score:100};
  const failed=await post(worker,"submit-augmentation-assessment",body(quizPayload));
  expect(failed.status,JSON.stringify(failed.body)).toBe(200);
  expect(failed.body.resource.data.outcome).toBe("fail");
  expect(failed.body.resource.data.score).toBe(0);
  const quizRetry=await post(worker,"start-augmentation-assessment",body({augmentationId:assessmentAug.id,requirementId:quiz.id,revision:augmentationRequirementRevision(quiz)}));
  const passed=await post(worker,"submit-augmentation-assessment",body({...quizPayload,attemptId:quizRetry.body.resource.id,answers:[0]}));
  expect(passed.status).toBe(200);
  expect(passed.body.resource.data.outcome).toBe("pass");
  let completedProgress:any;
  await prepareTrainingProjections(async()=>{completedProgress=await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  expect(completedProgress.certifications.find((c:any)=>c.id===assessmentAug.id)?.complete).toBe(true);
  const changedQuiz={...quiz,passingScore:100};
  await db.update(records).set({data:{...assessmentAug.data,requirements:[manual,changedQuiz]}}).where(eq(records.id,assessmentAug.id));
  let changedProgress:any;
  await prepareTrainingProjections(async()=>{changedProgress=await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  expect(changedProgress.certifications.find((c:any)=>c.id===assessmentAug.id)?.complete).toBe(false);
  expect((await post(worker,"submit-augmentation-assessment",body({...quizPayload,revision:"stale"}))).status).toBe(409);
  const learnerView=await request(app).get("/work-hub/repository").set("Cookie",worker.cookie);
  expect(learnerView.body.augmentations.find((a:any)=>a.id===assessmentAug.id).data.requirements[1].questions[0]).not.toHaveProperty("correctIndex");
  expect(
    (
      await post(
        admin,
        "folder",
        body(
          { id: folder.body.resource.id, name: "Restricted", grants: [] },
          1,
        ),
      )
    ).status,
  ).toBe(200);
  expect((await post(worker, "ack", acknowledgement)).status).toBe(403);
  const trainingActor={userId:admin.id,sv:admin.sv,vendorId:vendor.id,activeMembershipId:admin.membershipId,source:"web" as const};
  const program=vndrlyUCatalog.programs.find(p=>p.id==="VUC116-GATEKEEPING")!;
  const addedCourse=vndrlyUCatalog.courses.find(c=>!program.courseIds.includes(c.id))!;
  await assignCatalogTraining(trainingActor,{targetId:program.id,audience:{mode:"selected",userIds:[worker.id],groupIds:[]}});
  const certificationStandard=await post(admin,"augment",body({title:"Company Gatekeeping",augmentationPolicy:"Company safety procedure",targetKind:"certification",baseItemId:program.id,courseIds:[addedCourse.id],documentIds:[],requirements:[manual],required:true,renewalMonths:null,renewalSource:"",audience:{userIds:[],groupIds:[],positionIds:[],accountTypes:[]}}));
  expect(certificationStandard.status,JSON.stringify(certificationStandard.body)).toBe(200);
  expect(certificationStandard.body.resource.data).toMatchObject({renewalMode:"inherited",renewalMonths:null,augmentationPolicy:"Company safety procedure"});
  const noAssignmentOnSave=await db.execute(sql`SELECT id FROM vndrly_u_assignments WHERE owner_type='vendor' AND owner_id=${vendor.id} AND course_id=${addedCourse.id}`);
  expect(noAssignmentOnSave.rows).toHaveLength(0);
  await db.transaction(tx=>applyCompanyCertificationStandards(tx,owner));
  const companyProgram=(await companyCertificationPrograms(db,owner)).find(p=>p.id===program.id)!;
  expect(companyProgram.courseIds).toContain(addedCourse.id);
  expect(program.courseIds).not.toContain(addedCourse.id);
  await assignCatalogTraining(trainingActor,{targetId:program.id,audience:{mode:"selected",userIds:[other.id],groupIds:[]}});
  const requiredAssignments=await db.execute(sql`SELECT user_id FROM vndrly_u_assignments WHERE owner_type='vendor' AND owner_id=${vendor.id} AND course_id=${addedCourse.id}`);
  expect(requiredAssignments.rows.map(row=>row.user_id).sort()).toEqual([worker.id,other.id].sort());
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const standardState=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(standardState.programs.find(p=>p.id===program.id)).toMatchObject({augmented:true,complete:false,requiredCourseIds:expect.arrayContaining([addedCourse.id]),companyRequirementSteps:expect.arrayContaining([expect.objectContaining({type:"practical",complete:false})])});
  const nativeCourse=program.courseIds[0];
  const instruction=onlineInstruction.courses.find(course=>course.id===nativeCourse)!;
  const reviewed=instruction.sessions.map(session=>session.id);
  const instructionProgress={version:instruction.version,startedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),reviewed,responses:Object.fromEntries(instruction.sessions.flatMap(session=>session.checks.map(question=>[question.id,{attempts:[{correct:true}]}])))};
  await db.execute(sql`UPDATE vndrly_u_assignments SET progress=${JSON.stringify({instruction:instructionProgress})}::jsonb WHERE owner_type='vendor' AND owner_id=${vendor.id} AND user_id=${worker.id} AND course_id=${nativeCourse}`);
  const nativeAdded=await post(admin,"augment",body({title:"Native course practical",targetKind:"course",baseItemId:nativeCourse,courseIds:[],documentIds:[],requirements:[manual],required:true,augmentationPolicy:""}));
  expect(nativeAdded.status,JSON.stringify(nativeAdded.body)).toBe(200);
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const pendingNative=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(pendingNative.courses.find(course=>course.id===nativeCourse)).toMatchObject({basePercent:100,augmented:true,companyRequirementSteps:expect.arrayContaining([expect.objectContaining({type:"practical",complete:false})])});
  expect(pendingNative.courses.find(course=>course.id===nativeCourse)!.percent).toBeLessThan(100);
  const nativePassed=await post(admin,"record-augmentation-assessment",body({...manualPayload,augmentationId:nativeAdded.body.resource.id,revision:augmentationRequirementRevision(nativeAdded.body.resource.data.requirements[0]),evidenceDocumentId:doc.id}));
  expect(nativePassed.status,JSON.stringify(nativePassed.body)).toBe(200);
  expect(nativePassed.body.resource.data.evidenceFileId).toBe(doc.data.currentFileId);
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const completedNative=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(completedNative.courses.find(course=>course.id===nativeCourse)).toMatchObject({basePercent:100,percent:100});
  const bankPart=AugmentationRequirementSchema.parse({id:randomUUID(),title:"Company multiple-choice bank",kind:"quiz",passingScore:100,questionCount:1,questions:[{id:randomUUID(),prompt:"When unsafe?",options:["Stop work","Continue"],correctIndex:0},{id:randomUUID(),prompt:"Ignore an unsafe condition?",options:["True","False"],correctIndex:1}]});
  const bankPayload={...nativeAdded.body.resource.data,id:nativeAdded.body.resource.id,requirements:[...nativeAdded.body.resource.data.requirements,bankPart]};
  expect((await post(worker,"augment",body(bankPayload,1))).status).toBe(403);
  const bankSaved=await post(admin,"augment",body(bankPayload,1));
  expect(bankSaved.status,JSON.stringify(bankSaved.body)).toBe(200);
  const [bankRecord]=await db.select().from(records).where(eq(records.id,nativeAdded.body.resource.id));
  const savedBank=(bankRecord.data.requirements as any[]).find((part:any)=>part.id===bankPart.id);
  const bankAttempt={augmentationId:nativeAdded.body.resource.id,requirementId:bankPart.id,revision:augmentationRequirementRevision(savedBank)};
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const bankPending=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(bankPending.courses.find(course=>course.id===nativeCourse)!.percent).toBeLessThan(100);
  const bankStarted=await post(worker,"start-augmentation-assessment",body(bankAttempt));
  expect(bankStarted.status,JSON.stringify(bankStarted.body)).toBe(200);
  expect(bankStarted.body.resource.data.questionIds).toHaveLength(1);
  const resumedBank=await post(worker,"start-augmentation-assessment",body(bankAttempt));
  expect(resumedBank.body.resource.id).toBe(bankStarted.body.resource.id);
  const selectedBankQuestion=savedBank.questions.find((question:any)=>question.id===bankStarted.body.resource.data.questionIds[0]);
  const wrongAnswer=await post(worker,"submit-augmentation-assessment",body({...bankAttempt,attemptId:bankStarted.body.resource.id,answers:[(selectedBankQuestion.correctIndex+1)%2],score:100,passed:true}));
  expect(wrongAnswer.body.resource.data).toMatchObject({outcome:"fail",score:0});
  const bankRetry=await post(worker,"start-augmentation-assessment",body(bankAttempt));
  const correctAnswer=await post(worker,"submit-augmentation-assessment",body({...bankAttempt,attemptId:bankRetry.body.resource.id,answers:[savedBank.questions.find((question:any)=>question.id===bankRetry.body.resource.data.questionIds[0]).correctIndex]}));
  expect(correctAnswer.body.resource.data).toMatchObject({outcome:"pass",score:100});
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const bankComplete=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(bankComplete.courses.find(course=>course.id===nativeCourse)!.percent).toBe(100);
  const retainedInstruction=await db.execute(sql`SELECT progress FROM vndrly_u_assignments WHERE owner_type='vendor' AND owner_id=${vendor.id} AND user_id=${worker.id} AND course_id=${nativeCourse}`);
  expect((retainedInstruction.rows[0].progress as any).instruction.reviewed).toEqual(reviewed);
  await db.execute(sql`UPDATE vndrly_u_assignments SET assigned_at=now()+interval '1 day' WHERE owner_type='vendor' AND owner_id=${vendor.id} AND user_id=${worker.id} AND course_id=${nativeCourse}`);
  await prepareTrainingProjections(async()=>{await repositoryCertificationProgress(db,owner,worker.id,{membershipId:worker.membershipId});});
  const renewedNative=await catalogTrainingState({...trainingActor,userId:worker.id,sv:worker.sv,activeMembershipId:worker.membershipId});
  expect(renewedNative.courses.find(course=>course.id===nativeCourse)?.companyRequirementSteps[0]).toMatchObject({complete:false,assessmentState:"awaiting_assessment"});
  await post(admin, "travel-grant", body({ userIds: [] }, 1));
  expect((await post(office, "authorize", command)).status).toBe(403);
}, 30000);

it("keeps personal and channel file audiences independent of classification", async () => {
  const actor = { userId: -1 } as any;
  for (const scope of ["personal", "channel"]) {
    await expect(
      requireRepositoryDocumentAccess(
        db,
        actor,
        {
          orgType: "vendor",
          orgId: -1,
          data: { scope, folderId: randomUUID(), tripId: randomUUID() },
        },
        "read",
      ),
    ).resolves.toBeUndefined();
  }
});
