type Call = {name:string;output:string};
type Hours = {kind:string;timezone:string;source:string;weeks:{week:string;hours:number;incompleteShifts:number}[];incompleteShifts:unknown[];note:string};
export function AskVHoursChart({calls}:{calls?:Call[]}) {
  const call=Array.isArray(calls)?[...calls].reverse().find(call=>call.name==="query_my_work_history"):undefined;
  if(!call)return null;
  let data:Hours;
  try {const raw=JSON.parse(call.output);data=raw.result??raw.data??raw;}catch{return null;}
  if(data?.kind!=="weekly_work_hours"||!Array.isArray(data.weeks)||!data.weeks.every(week=>Number.isFinite(week.hours)&&week.hours>=0))return null;
  const max=Math.max(1,...data.weeks.map(week=>week.hours));
  return <figure aria-label="Recorded hours by week" className="my-3" data-testid="askv-hours-chart">
    <figcaption style={{fontFamily:"Inter, sans-serif",fontSize:17,lineHeight:"22px",fontWeight:700}}>Recorded hours by week</figcaption>
    <p className="text-xs opacity-75 mb-2">Weeks starting Monday · {data.timezone} · completed shifts</p>
    <div className="space-y-2">{data.weeks.map(week=><div key={week.week} className="grid items-center gap-2" style={{gridTemplateColumns:"80px minmax(0,1fr) 55px"}}>
      <span className="text-xs">{week.week}</span>
      <div className="h-4 rounded-sm" style={{background:"rgba(255,255,255,.08)"}}><div className="h-full rounded-sm" style={{width:`${week.hours/max*100}%`,background:"var(--brand-primary)"}}/></div>
      <span className="text-xs text-right">{week.hours.toFixed(2)} h</span>
    </div>)}</div>
    {!!data.incompleteShifts?.length&&<p className="text-xs mt-2">{data.incompleteShifts.length} incomplete shift(s) excluded; missing end times need review.</p>}
    <details className="text-xs mt-2"><summary>Source and limitations</summary><p>{data.source}. {data.note}</p></details>
  </figure>;
}
