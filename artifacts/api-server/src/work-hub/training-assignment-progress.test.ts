import {it,expect} from 'vitest';
import type {AssignmentMetadata} from '@workspace/api-zod';
import {trainingAssignmentPercent} from './training-assignment-progress';
const summary={lessonCount:4,questionCount:0,guidedStepCount:0,completionMode:'checkoff'};
it('reports real not-started, partial, completed and pending-exam completion',()=>{
 const assignment={status:'assigned',progress:{lessonIds:[],answers:{}}} as unknown as AssignmentMetadata;
 expect(trainingAssignmentPercent(assignment,summary,false)).toBe(0);
 assignment.status='in_progress';assignment.progress.lessonIds=['a','b'];
 expect(trainingAssignmentPercent(assignment,summary,false)).toBe(50);
 assignment.status='completed';assignment.progress.lessonIds=['a','b','c','d'];
 expect(trainingAssignmentPercent(assignment,summary,false)).toBe(100);
 expect(trainingAssignmentPercent(assignment,summary,true)).toBe(80);
});
