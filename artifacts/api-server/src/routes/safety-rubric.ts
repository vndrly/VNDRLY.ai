import {Router} from 'express';
import {z} from 'zod/v4';
import {requireSession,getSessionFromRequest} from '../lib/session';
import {db} from '@workspace/db';
import {libraryAuthority,type LibraryActor} from '../work-hub/library-core';
import {readRubricAssessment,mutateRubricAssessment} from '../services/safety-rubric-assessments';
import {storedCompanySafetyRubric} from '../lib/company-safety-rubric';
const router=Router();
router.use('/safety/rubric',requireSession);
const actor=(req:Parameters<typeof getSessionFromRequest>[0])=>{const session=getSessionFromRequest(req);if(!session?.userId)throw Object.assign(Error('Sign in required'),{status:401});return {...session,userId:session.userId} as LibraryActor;};
function fail(res:any,error:unknown){const e=error as {status?:number;message?:string};const status=e.status??(error instanceof z.ZodError?400:503);res.status(status).json({success:false,message:status===503?'Safety Rubric is not available yet.':e.message??'Unable to save assessment.'});}
router.get('/safety/rubric',async(req,res)=>{try{const {owner}=await libraryAuthority(db,actor(req));res.json({success:true,data:await storedCompanySafetyRubric(owner)});}catch(error){fail(res,error);}});
router.get('/safety/rubric/assessment',async(req,res)=>{try{res.json({success:true,data:await readRubricAssessment(actor(req))});}catch(error){fail(res,error);}});
const command=z.object({expectedRevision:z.number().int().nonnegative(),review:z.unknown().optional(),assessment:z.unknown().optional()});
for(const [path,action] of [['reviews','review'],['accept','accept']] as const)router.post(`/safety/rubric/${path}`,async(req,res)=>{try{const input=command.parse(req.body);res.json({success:true,data:await mutateRubricAssessment(actor(req),{...input,action})});}catch(error){fail(res,error);}});
router.put('/safety/rubric/assessment',async(req,res)=>{try{const input=command.parse(req.body);res.json({success:true,data:await mutateRubricAssessment(actor(req),{...input,action:'draft'})});}catch(error){fail(res,error);}});
export default router;
