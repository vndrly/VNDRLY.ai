import {guardAdditiveReplay} from '../../../scripts/guard-additive-replay.mjs';
import pg from 'pg';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export async function migrateSafetyRubric(){
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
 const client=new pg.Client({connectionString:process.env.DATABASE_URL});
 try {await client.connect();await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");
 for(const statement of ["ALTER TABLE safety_maturity_assessments ADD COLUMN IF NOT EXISTS rubric_state jsonb","ALTER TABLE safety_maturity_assessments ADD COLUMN IF NOT EXISTS rubric_history jsonb NOT NULL DEFAULT '[]'::jsonb","ALTER TABLE safety_maturity_assessments ADD COLUMN IF NOT EXISTS rubric_revision integer NOT NULL DEFAULT 0"])await client.query(guardAdditiveReplay(statement));
 await client.query('COMMIT');console.log('Safety Rubric columns ready; legacy assessments preserved.');
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{await client.end();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await migrateSafetyRubric();
