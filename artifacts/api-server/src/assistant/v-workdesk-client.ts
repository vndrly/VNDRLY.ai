/** The ChatGPT host owns conversation and consent; this component only presents authorized results. */
export const V_WORKDESK_CSS = String.raw`
:root{--v-primary:#efb81f;--v-page:#3a3d42;--v-card:#242426;--v-field:#303236;--v-ink:#ececec;--v-muted:#c5c7cc;color-scheme:dark}
body.v-workdesk{padding:12px;background:var(--v-page);color:var(--v-ink);font:14px/1.5 system-ui,sans-serif}
.v-workdesk header{gap:12px;padding:12px;background:var(--v-page);border:1px solid var(--v-primary);border-radius:16px}
.v-workdesk h1{font-size:20px}.v-workdesk h2{font-size:16px}.v-workdesk .muted{color:var(--v-muted)}
.v-workdesk .v-identity{display:flex;gap:12px;align-items:center}.v-workdesk .v-logo{width:40px;height:40px;object-fit:contain;flex:none}
.v-workdesk .v-header-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.v-workdesk :is(button,a){font:inherit;color:inherit}.v-workdesk button{cursor:pointer;border:1px solid var(--v-primary);border-radius:12px;background:var(--v-field);padding:8px 12px}.v-workdesk button:disabled{opacity:.5;cursor:not-allowed}
.v-workdesk a:focus-visible,.v-workdesk button:focus-visible{outline:2px solid var(--v-primary);outline-offset:3px}
.v-workdesk nav{gap:8px;padding:12px 0;overflow:auto;flex-wrap:nowrap}.v-workdesk nav a{white-space:nowrap;border:1px solid var(--v-primary);border-radius:999px;padding:6px 12px;text-decoration:none;background:var(--v-card)}
.v-workdesk nav a[aria-current=page]{background:var(--v-primary);color:#171717}.v-workdesk [hidden]{display:none!important}
.v-workdesk :is(article,.attention){background:var(--v-card);border-color:var(--v-primary);border-radius:16px;padding:12px}.v-workdesk .row{border-color:#ffffff26;overflow-wrap:anywhere}.v-workdesk .grid{gap:12px}
.v-workdesk .metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px}.v-workdesk .metric{padding:12px;border-radius:12px;background:var(--v-card);border:1px solid var(--v-primary)}.v-workdesk .metric b{font-size:24px}
.v-workdesk .v-connection{margin:12px 0;padding:12px;background:var(--v-card);border-radius:12px;border:1px solid #ffffff26}.v-workdesk .v-connection p{margin:4px 0}.v-workdesk .v-connection summary{cursor:pointer;color:var(--v-muted)}
.v-workdesk input{box-sizing:border-box;min-width:0;max-width:100%;background:var(--v-field);color:var(--v-ink);border:1px solid var(--v-primary);border-radius:12px;font:inherit;padding:10px 12px}.v-workdesk #v-filter{width:100%;margin:0 0 12px}.v-workdesk input::placeholder{color:var(--v-muted)}
.v-workdesk .v-tools{max-height:240px;overflow:auto;padding:8px 0}.v-workdesk .v-tool{padding:8px 0;border-top:1px solid #ffffff26}.v-workdesk .v-tool small{display:block;color:var(--v-muted)}
.v-workdesk footer{font-size:12px;color:var(--v-muted)}.v-workdesk .error{border-left-color:#f59e0b}.v-workdesk #status{margin:8px 0}
@media(max-width:500px){body.v-workdesk{padding:8px}.v-workdesk header{align-items:flex-start;flex-wrap:wrap}.v-workdesk .v-header-actions{width:100%;justify-content:flex-end}.v-workdesk .grid{grid-template-columns:minmax(0,1fr)}}
`;

export const V_WORKDESK_CHROME = `<header><div class="v-identity"><img class="v-logo" src="https://vndrly.ai/favicon.png" alt="VNDRLY.ai"><div><p class="muted">VNDRLY.ai · V</p><h1 id="title">Your work desk</h1></div></div><div class="v-header-actions"><button id="v-expand" type="button">Expand</button><a href="#refresh" id="refresh">Refresh</a></div></header><section id="v-connection" class="v-connection" aria-label="Connected account and access"><p>Waiting for verified connection details…</p></section><input id="v-filter" type="search" aria-label="Filter displayed records" placeholder="Filter displayed records"><p id="v-filter-status" class="muted" role="status"></p>`;

export const V_WORKDESK_CLIENT = String.raw`
function renderWorkdeskConnection(meta){
 const scope=meta?.vWorkdesk;if(!scope||!document.body.classList.contains('v-workdesk'))return;
 const target=el('v-connection');target.replaceChildren();
 add(target,'strong',scope.account||'Connected VNDRLY account');
 add(target,'p',[scope.company,scope.role,scope.membershipRole,scope.vendorRole].filter(Boolean).join(' · '));
 add(target,'p','Access is checked again for each request. A granted scope does not establish site access.','muted');
 for(const location of scope.locations||[]){const button=add(target,'button',location.name);button.type='button';button.onclick=()=>load('gate_board',false,location.stationId?{stationId:location.stationId}:{siteId:location.siteId});}
 if(Number.isSafeInteger(scope.arrivalsSiteId)){const arrivals=add(target,'button','Incoming runs');arrivals.type='button';arrivals.onclick=()=>load('gate_arrivals',false,{siteId:scope.arrivalsSiteId});}
 const details=add(target,'details','');const catalog=Array.isArray(scope.tools)?scope.tools:[];
 add(details,'summary','Connection permissions and tools ('+catalog.length+')');
 add(details,'p',(scope.grantedScopes||[]).join(' · ')||'No granted scopes','muted');
 const filter=add(details,'input','');filter.type='search';filter.placeholder='Find an available tool';filter.setAttribute('aria-label','Find an available tool');
 const list=add(details,'div','','v-tools');
 for(const item of catalog){const row=add(list,'div','','v-tool');add(row,'strong',item.name);add(row,'small',item.mode==='prepare'?'Prepares a change; separate confirmation required':'Read or preparation helper; does not authorize a save');add(row,'p',item.description,'muted');}
 filter.oninput=()=>{const query=filter.value.trim().toLowerCase();for(const row of list.children)row.hidden=!row.textContent.toLowerCase().includes(query);};
 const color=scope.branding?.primaryColor;if(typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color))document.documentElement.style.setProperty('--v-primary',color);
}
function filterWorkdeskRecords(){if(!document.body.classList.contains('v-workdesk'))return;const input=el('v-filter'),query=input.value.trim().toLowerCase();const rows=document.querySelectorAll('#content .row');let shown=0;for(const row of rows){row.hidden=Boolean(query)&&!row.textContent.toLowerCase().includes(query);if(!row.hidden)shown++;}el('v-filter-status').textContent=query?shown+' of '+rows.length+' displayed records match. This filters the loaded view only.':'';}
if(document.body.classList.contains('v-workdesk')){
 const nav=document.querySelector('nav[aria-label="Workspace views"]');
 for(const view of ['notifications','library','checklist','work_calendar','gate_board','my_workday']){const link=nav?.querySelector('[data-view="'+view+'"]');if(link)nav.prepend(link);}
 document.querySelectorAll('[data-view]').forEach(link=>{link.hidden=true;});
 el('v-filter').oninput=filterWorkdeskRecords;
 el('v-expand').onclick=async()=>{try{const available=dashboardHostContext.availableDisplayModes;if(Array.isArray(available)&&!available.includes('fullscreen'))throw Error('Expanded view is unavailable in this host.');const response=await request('ui/request-display-mode',{mode:'fullscreen'});el('status').textContent=response?.mode==='fullscreen'?'Expanded by ChatGPT':'ChatGPT kept the available display mode.';}catch(error){el('status').textContent=error.message;}};
}
`;
