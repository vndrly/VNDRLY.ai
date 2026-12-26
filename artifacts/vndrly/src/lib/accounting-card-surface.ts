/** Apply the approved dashboard card treatment only to the accounting card host. */
export function applyAccountingCardSurface(root: HTMLDivElement | null) {
  if (!root) return;
  const put = (node: HTMLElement | SVGElement, values: Record<string,string>) => Object.entries(values).forEach(([key,value]) => node.style.setProperty(key,value,"important"));
  const set = (selector:string, values:Record<string,string>) => root.querySelectorAll<HTMLElement>(selector).forEach(node=>put(node,values));
  put(root,{display:"flex","flex-direction":"column",padding:"12px",gap:"12px",background:"#242424",color:"#ececec",border:"2px solid var(--brand-primary)","border-radius":"14px","min-width":"0","box-sizing":"border-box"});
  set('[data-slot="card-header"],[data-slot="card-content"]',{display:"flex","flex-direction":"column",padding:"0",margin:"0",gap:"12px","min-width":"0"});
  set('[data-slot="card-title"],[data-card-heading-title]',{display:"flex","align-items":"center",gap:"12px",margin:"0",font:"700 17px/22px Inter,sans-serif",color:"#ececec"});
  set('[data-slot="card-title"] > svg,[data-card-heading-title] > svg',{width:"20px",height:"20px",filter:"none","box-shadow":"none",color:"var(--brand-primary)"});
  set('[data-slot="card-description"],[data-slot="card-header"] p',{margin:"0",font:"400 14px/20px Inter,sans-serif",color:"#b8bec6"});
  set('.app-card-inner-tile',{display:"flex","flex-direction":"column",padding:"12px",gap:"12px",background:"#242424",color:"#ececec",border:"2px solid var(--brand-primary)","border-radius":"14px"});
  set('[class*="gap-"]',{gap:"12px"});
  set('[class*="space-y-"]',{display:"flex","flex-direction":"column",gap:"12px"});
  set('[class*="space-y-"] > *',{"margin-top":"0","margin-bottom":"0"});
  set('.app-card-inner-tile > .flex,.app-card-inner-tile > .flex > .flex',{display:"flex","flex-wrap":"wrap","align-items":"center",gap:"12px"});
  set('input:not([type="checkbox"]):not([type="radio"]),select,[role="combobox"]',{height:"36px","min-height":"36px","box-sizing":"border-box","border-radius":"999px",border:"2px solid var(--brand-primary)",background:"#303236",color:"#ececec",padding:"4px 12px",font:"400 14px/20px Inter,sans-serif"});
  set('.vendor-mini-card-button',{height:"32px","min-height":"32px","max-height":"32px",font:"400 12px/16px Inter,sans-serif","flex-shrink":"0"});
  set('.vendor-mini-card-button span,.vendor-mini-card-button label',{font:"400 12px/16px Inter,sans-serif"});
  set('.overflow-x-auto',{"overflow-x":"auto",width:"100%","min-width":"0"});
  set('table',{width:"100%","border-collapse":"collapse"});
  set('th,td',{padding:"12px",font:"400 14px/20px Inter,sans-serif"});
  if (root.dataset.testid === "card-vendor-qb-mapping") {
    set('table', {"table-layout":"fixed",width:"100%","min-width":"0"});
    set('tbody tr,tbody td', {border:"0"});
    set('tbody label', {"text-box-trim":"trim-start","text-box-edge":"cap alphabetic"});
    set('.app-scroll-table,.overflow-x-auto', {width:"100%","min-width":"0","max-width":"100%"});
    set('th:not(:first-child),td:not(:first-child)', {"padding-left":"6px","padding-right":"6px","min-width":"0","white-space":"normal","overflow-wrap":"anywhere"});
    set('th:nth-child(1)', {width:"48%"});
    set('th:nth-child(2)', {width:"26%"});
    set('th:nth-child(3)', {width:"26%"});


    set('tr:has(label) > td', {"padding-top":"0","padding-bottom":"0","border-bottom":"0"});
    set('tr:has(label) + tr > td', {"padding-top":"0","padding-bottom":"12px"});
    set('tbody > tr:first-child > td', {"padding-top":"10px"});
    set('td input', {outline:"none","box-shadow":"none",width:"100%","min-width":"0","max-width":"100%"});
    set('td:last-child > div', {display:"flex","flex-wrap":"wrap",gap:"12px"});
    set('td:last-child button', {"max-width":"100%","min-width":"0"});
  }
  if (root.dataset.testid === "card-quickbooks") { set('[data-slot="card-header"] > div', {display:"flex","flex-direction":"row","flex-wrap":"nowrap","align-items":"center","justify-content":"space-between",width:"100%",gap:"12px"}); set('[data-slot="card-header"] [data-slot="card-title"]', {width:"auto",flex:"1 1 auto"}); }
}