import type {RubricAssessment} from '@workspace/api-zod/safety-rubric';
import {SAFETY_RUBRIC_V2} from '@workspace/api-zod/safety-rubric-catalogue';
export function invalidateChangedRubricEvidence(assessment:RubricAssessment,versions:Record<string,string>):RubricAssessment{
 return {...assessment,reviews:assessment.reviews.map(review=>{const group=SAFETY_RUBRIC_V2.criteria.find(c=>c.id===review.criterionId)?.groupId;const source=review.evidenceRefs.find(e=>e.id===`source:${group}`);if(source&&source.version===versions[group??''])return review;return {...review,rating:null,applicability:'unassessed',reviewedAt:null,reviewedBy:null};})};
}
