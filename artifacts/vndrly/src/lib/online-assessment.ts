import {z} from 'zod/v4';
export const onlineAssessmentSchema=z.object({available:z.boolean(),assigned:z.boolean(),instructionComplete:z.boolean().optional(),passingPercent:z.number().optional(),questionCount:z.number().optional(),
 attempt:z.object({id:z.string(),submittedAt:z.string().nullable(),answers:z.record(z.string(),z.number()),score:z.number().nullable(),passed:z.boolean().nullable()}).nullable().optional(),
 credential:z.object({id:z.string(),awardedAt:z.string(),programId:z.string()}).nullable().optional(),
 questions:z.array(z.object({id:z.string(),prompt:z.string(),options:z.array(z.string()),correct:z.number().optional(),explanation:z.string().optional()})).default([]),
});
