import {defineConfig} from '@playwright/test';
import base from './playwright.config';
import {assertFreshLocalTestDatabaseEnvironment} from '../../scripts/fresh-test-database.mjs';
assertFreshLocalTestDatabaseEnvironment(process.env);
if(process.env.E2E_PRODUCTION_PREVIEW)throw Error('The source-component fixture requires the isolated Vite server');
const servers=Array.isArray(base.webServer)?base.webServer:[];
if(servers.length!==2)throw Error('Expected the canonical isolated API and Vite servers');
export default defineConfig({...base,globalSetup:undefined,testMatch:'askv-four-gaps-durable.spec.ts',timeout:180000,expect:{timeout:30000},
 webServer:[{...servers[0],env:{...servers[0].env,WORK_HUB_ENABLED:'1',AI_INTEGRATIONS_ANTHROPIC_API_KEY:'synthetic-not-used',AI_INTEGRATIONS_ANTHROPIC_BASE_URL:'http://127.0.0.1:1'}},{...servers[1],command:String(servers[1].command).replace('--config vite.config.ts','--config ../../lib/e2e/helpers/askv-four-gaps.vite.config.ts')}],
 projects:[{...base.projects?.[0],name:'askv-four-gaps-web',metadata:{askvFourGaps:true}}],
});
