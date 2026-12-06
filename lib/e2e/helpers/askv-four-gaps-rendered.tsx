import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AuthProvider,useAuth} from '@/hooks/use-auth';
import {BrandProvider} from '@/hooks/use-brand';
import {ThemeProvider} from '@/hooks/use-theme';
import {TooltipProvider} from '@/components/ui/tooltip';
import {Toaster} from '@/components/ui/toaster';
import SiteLocations from '@/pages/site-locations';
import {CampaignEditor,OwnerProgress} from '@/components/work-hub/form-campaigns';
import {FormCampaignConfigSchema} from '@workspace/api-zod';
import {applyAskVClientIntentVerified} from '@/lib/askv-client-intents';
import {readAskVWebControls} from '@/lib/askv-page-context';
import '@/lib/i18n';
import '../../../artifacts/vndrly/src/index.css';
import '../../../artifacts/vndrly/src/components/branded-modal.css';
import '../../../artifacts/vndrly/src/components/admin-portal.css';

// Test-only entry. Real components, authentication, command transport and reads.
// No injected authorization, save handlers, provider responses or domain fixtures.
const fixture={
 controls:()=>readAskVWebControls().map(({control})=>control),
 run:(controlId:string,value:string)=>applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId,value}}),
};
(window as any).askvFourGaps=fixture;
function Body(){
 const {user,isLoading}=useAuth();const [saved,setSaved]=useState<string|undefined>(()=>new URLSearchParams(location.search).get('campaignId')??undefined);
 const mode=new URLSearchParams(location.search).get('mode');
 if(isLoading)return <p>Loading real authentication</p>;
 if(!user)return <p role="alert">Real authenticated fixture account required</p>;
 return <main data-testid="askv-four-gaps-ready" data-user={user.userId}>
 {mode==='site'?<SiteLocations embedded/>:saved?<OwnerProgress id={saved} pollDetail/>:
 <CampaignEditor backgroundReads initial={FormCampaignConfigSchema.parse({kind:'poll',title:'Synthetic browser poll',question:'Synthetic question?',choices:[{id:'a',label:'A'},{id:'b',label:'B'}],timezone:'America/Chicago'})} onSaved={setSaved} onClose={()=>{}}/>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><TooltipProvider><AuthProvider><BrandProvider><ThemeProvider><Body/><Toaster/></ThemeProvider></BrandProvider></AuthProvider></TooltipProvider></QueryClientProvider>);
