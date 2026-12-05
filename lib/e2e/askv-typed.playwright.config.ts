import {defineConfig,devices} from '@playwright/test';
import base from './playwright.config';
import {assertFreshLocalTestDatabaseEnvironment} from '../../scripts/fresh-test-database.mjs';
assertFreshLocalTestDatabaseEnvironment(process.env);
const servers=Array.isArray(base.webServer)?base.webServer:[];
if(servers.length!==2)throw Error('Expected canonical isolated API and web servers');
const preload=new URL('./helpers/askv-provider-fixture.mjs',import.meta.url).href;
export default defineConfig({...base,testMatch:'askv-typed-task-durable.spec.ts',timeout:120000,
 webServer:[{...servers[0],env:{...servers[0].env,WORK_HUB_ENABLED:'1',OPENAI_API_KEY:'synthetic-askv-ui-only',ASKV_OPENAI_MODEL:'askv-e2e-fixture',ASKV_E2E_PROVIDER_FIXTURE:'1',AI_INTEGRATIONS_ANTHROPIC_API_KEY:'synthetic-not-used',AI_INTEGRATIONS_ANTHROPIC_BASE_URL:'http://127.0.0.1:1',NODE_OPTIONS:`${process.env.NODE_OPTIONS||''} --import=${preload}`}},servers[1],{command:'node helpers/run-askv-mobile-preview.mjs',url:'http://localhost:28081/',reuseExistingServer:false,timeout:180000,stdout:'ignore',stderr:'pipe'}],
 projects:[{...base.projects?.[0],name:'typed-web',metadata:{surface:'web',typedAskVFixture:true}},{name:'typed-iphone-web-preview',metadata:{surface:'iphone-web-preview',typedAskVFixture:true},use:{...devices['iPhone 13'],defaultBrowserType:'chromium',browserName:'chromium',launchOptions:base.projects?.[0]?.use?.launchOptions}}],
});
