import {describe,it,expect} from 'vitest';
import instruction from '../data/online-instruction.json';
import certifications from '../data/online-certifications.json';
import {instructionAction,instructionRead,type InstructionCourse,type InstructionProgress} from './online-instruction';
import {onlineExamAction,onlineExamRead,type OnlineCertificationProgress} from './online-certification';
describe.each(['VUC003','VUC051'])('%s learner completion',programId=>{
 it('preserves every authored section and records review and corrected learning checks',()=>{
  const courses=instruction.courses.filter(c=>c.id.startsWith(programId+'-'));
  expect(courses).toHaveLength(5);
  for(const definition of courses){
   const course=definition as InstructionCourse;let progress:InstructionProgress|null=null;
   for(const session of course.sessions){
    expect(session.instruction.trim().length).toBeGreaterThan(10);
    progress=instructionAction(course,progress,{action:'review',sessionId:session.id},'2026-12-15T10:00:00Z').progress;
    for(const q of session.checks){
     expect(instructionRead(course,null).sessions.flatMap(s=>s.checks).find(x=>x.id===q.id)).not.toHaveProperty('answer');
     progress=instructionAction(course,progress,{action:'answer',sessionId:session.id,questionId:q.id,option:(q.answer+1)%q.options.length},'2026-12-15T10:01:00Z').progress;
     progress=instructionAction(course,progress,{action:'answer',sessionId:session.id,questionId:q.id,option:q.answer},'2026-12-15T10:02:00Z').progress;
     expect(progress.responses[q.id].attempts.map(a=>a.correct)).toEqual([false,true]);
    }
   }
   expect(progress?.reviewed).toHaveLength(course.sessions.length);
  }
 });
 it('withholds the final key, saves and resumes, fails below threshold, and issues an auditable passing record',()=>{
  const exam=certifications.exams.find(e=>e.programId===programId)!;
  expect(exam.questions).toHaveLength(programId==='VUC003'?32:40);
  let p:OnlineCertificationProgress=onlineExamAction(exam,null,{action:'start'},'2026-12-15T10:00:00Z');
  expect(onlineExamRead(exam,p).questions.every(q=>!('correct' in q))).toBe(true);
  for(const q of exam.questions)p=onlineExamAction(exam,p,{action:'answer',attemptId:p.attempts.at(-1)!.id,questionId:q.id,option:(q.correct+1)%q.options.length},'2026-12-15T10:01:00Z');
  p=onlineExamAction(exam,p,{action:'submit',attemptId:p.attempts.at(-1)!.id},'2026-12-15T10:02:00Z');
  expect(p.credential).toBeUndefined();
  p=onlineExamAction(exam,p,{action:'start'},'2026-12-15T10:03:00Z');
  for(const q of exam.questions)p=onlineExamAction(exam,p,{action:'answer',attemptId:p.attempts.at(-1)!.id,questionId:q.id,option:q.correct},'2026-12-15T10:04:00Z');
  expect(onlineExamAction(exam,p,{action:'start'},'2026-12-15T10:05:00Z')).toEqual(p);
  p=onlineExamAction(exam,p,{action:'submit',attemptId:p.attempts.at(-1)!.id},'2026-12-15T10:06:00Z');
  expect(p.credential).toMatchObject({programId});expect(p.attempts).toHaveLength(2);expect(p.attempts[1].score).toBe(100);
 });
});
