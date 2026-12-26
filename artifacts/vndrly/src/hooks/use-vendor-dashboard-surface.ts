import { useLayoutEffect, useRef } from "react";

/** Dashboard-only application of the SiteCom surface contract, including its portals. */
export function useVendorDashboardSurface(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!enabled || !root) return;
    const put = (node: HTMLElement | SVGElement, values: Record<string, string>) => {
      for (const [name, value] of Object.entries(values)) if (node.style.getPropertyValue(name) !== value || node.style.getPropertyPriority(name) !== "important") node.style.setProperty(name, value, "important");
    };
    const apply = () => {
      const surfaces: Element[] = [root, ...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]')];
      put(root, {display:"flex", "flex-direction":"column", gap:"12px", padding:"12px", margin:"0", "min-width":"0", "font-family":"Inter,sans-serif"});
      for (const child of Array.from(root.children)) if (child instanceof HTMLElement) put(child, {"margin-top":"0", "margin-bottom":"0", "min-width":"0"});
      for (const surface of surfaces) {
        const set = (selector: string, values: Record<string,string>) => surface.querySelectorAll<HTMLElement>(selector).forEach(node => put(node, values));
        set('[data-slot="card"], .vendor-profile-host, .staffing-host-card, #service-catalog-finder, .gate-map-compact', {border:"2px solid var(--brand-primary)", "border-radius":"14px", padding:"12px", gap:"12px", "min-width":"0", "box-sizing":"border-box"});
        set('[data-slot="card"]', {display:"flex", "flex-direction":"column"});
        set('[data-slot="card-header"]', {display:"flex", "flex-direction":"row", "align-items":"center", "justify-content":"space-between", padding:"0", margin:"0", gap:"12px", "min-width":"0"});
        set('[data-slot="card-content"], [data-slot="card-footer"]', {padding:"0", margin:"0", "min-width":"0"});
        set('[data-slot="card-title"], [data-card-heading-title], .app-card-heading', {display:"flex", "align-items":"center", gap:"12px", margin:"0", font:"700 17px/22px Inter,sans-serif", "text-align":"left", "letter-spacing":"normal", "text-shadow":"none"});
        set('.vendor-staffing-category .app-card-heading', {font:"400 14px/20px Inter,sans-serif"});
        surface.querySelectorAll<HTMLElement>('[data-slot="card-title"], [data-card-heading-title], .app-card-heading').forEach(title => {
          const icons = Array.from(title.querySelectorAll<SVGElement>(':scope > svg'));
          const hasExplicit = icons.some(icon => !icon.classList.contains('app-card-fallback-icon'));
          icons.forEach(icon => put(icon, {display:hasExplicit && icon.classList.contains('app-card-fallback-icon')?"none":"inline-block", width:"20px", height:"20px", "min-width":"20px", "flex-shrink":"0", color:"var(--brand-primary)", filter:"none", "box-shadow":"none", "align-self":"center"}));
        });
        set('[data-slot="card-description"], [data-slot="card-header"] > p', {margin:"0", font:"400 14px/20px Inter,sans-serif"});
        set('[class*="gap-"]', {gap:"12px"});
        set('[data-slot="card-content"] > *, .catalog-category > *, .catalog-category > div > *', {"margin-top":"0","margin-bottom":"0"});
        set('.catalog-category, .catalog-category > div, .catalog-service-card', {gap:"12px"});
        set('#service-catalog-finder > [data-slot="card-header"]', {"flex-direction":"column","align-items":"stretch", "flex-shrink":"0"});
        set('#service-catalog-finder > .catalog-finder-scroll', {flex:"1 1 0", "min-height":"0", "overflow-y":"auto",padding:"12px",margin:"0"});
        set('#service-catalog-finder [data-testid="vendor-catalog-filters"]', {display:"flex","flex-direction":"row",gap:"12px",width:"100%"});
        set('#service-catalog-finder [data-card-heading-title]', {"white-space":"normal",width:"100%"});
        set('#service-catalog-finder .catalog-service-card', {padding:"12px","content-visibility":"visible"});
        set('label', {"font-family":"Inter,sans-serif", "margin-bottom":"0"});
        surface.querySelectorAll<HTMLElement>('label').forEach(label => {
          if(label.querySelector('input:not([type="checkbox"]):not([type="radio"]),select,textarea,[role="combobox"]')) put(label,{gap:"0"});
        });
        set('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]):not([type="hidden"]), select, [role="combobox"]', {height:"36px", "min-height":"36px", "box-sizing":"border-box", "border-radius":"999px", border:"2px solid var(--brand-primary)", background:"#303236", color:"#ececec", padding:"4px 12px", font:"400 14px/20px Inter,sans-serif"});
        set('textarea', {"box-sizing":"border-box", "border-radius":"14px", border:"2px solid var(--brand-primary)", background:"#303236", color:"#ececec", padding:"12px", font:"400 14px/20px Inter,sans-serif"});
        set('.vendor-mini-card-button, .hub-task-mini-card, .ticket-mini-card-button, .finance-role-save', {height:"32px","min-height":"32px","max-height":"32px","box-sizing":"border-box",font:"400 12px/16px Inter,sans-serif"});
        set('.vendor-mini-card-button span, .hub-task-mini-card span, .ticket-mini-card-button span, .finance-role-save span', {font:"400 12px/16px Inter,sans-serif"});
        set('svg.lucide-calendar, svg.lucide-calendar-days', {color:"#ececec"});
      }

      // Finder/Matcher corrections stay within this card's existing sections.
      root.querySelectorAll<HTMLElement>('[data-vendor-panel-contents]').forEach(panel=>put(panel,{display:"flex","flex-direction":"column",gap:"12px",border:"0",padding:"0","border-radius":"0",background:"transparent","box-shadow":"none",margin:"0"}));
      root.querySelectorAll<HTMLElement>('[data-testid="vendor-dashboard-tabs"]').forEach(tabs=>{
        put(tabs,{margin:"0",padding:"0"});
        if(tabs.parentElement)put(tabs.parentElement,{display:"flex","flex-direction":"column",gap:"12px"});
      });
      root.querySelectorAll<HTMLElement>('.vendor-dashboard-heading').forEach(heading=>{
        put(heading,{display:"flex","align-items":"flex-start",gap:"12px"});
        const title=heading.querySelector<HTMLElement>('h1');
        if(title)put(title,{display:"flex","align-items":"center","min-height":"40px",margin:"0"});
        const back=heading.querySelector<HTMLElement>('[data-page-back]');
        if(back)put(back,{"align-self":"flex-start","flex-shrink":"0",margin:"0"});
      });
      const finder=root.querySelector<HTMLElement>('#service-catalog-finder');
      if(finder) {
        const setFinder=(selector:string,values:Record<string,string>)=>finder.querySelectorAll<HTMLElement>(selector).forEach(node=>put(node,values));
        setFinder(':scope > [data-slot="card-header"]',{display:"flex","flex-direction":"column","align-items":"stretch",height:"auto","min-height":"max-content",flex:"0 0 auto",position:"relative",top:"auto",transform:"none",gap:"12px",padding:"0",margin:"0","z-index":"2","box-shadow":"none"});
        setFinder('[data-testid="vendor-catalog-filters"]',{display:"flex","align-items":"center","flex-wrap":"wrap",position:"relative",top:"auto",transform:"none",margin:"0",gap:"12px","flex-shrink":"0"});
        setFinder(':scope > .catalog-finder-scroll',{background:"transparent", "background-color":"transparent",margin:"0","min-height":"0",flex:"1 1 0",position:"relative","z-index":"0",isolation:"isolate","box-shadow":"inset 0 8px 12px -10px rgba(0,0,0,0.6), inset 0 -8px 12px -10px rgba(0,0,0,0.6)"});
        setFinder(':scope > [data-slot="card-footer"]',{"box-shadow":"none","background-color":"transparent","border-top":"none",flex:"0 0 auto",position:"relative","z-index":"2"});
        setFinder('.catalog-service-card',{background:"transparent","background-color":"transparent",border:"2px solid var(--brand-primary)","box-sizing":"border-box"});
        setFinder('.catalog-service-heading',{display:"flex","align-items":"center",gap:"12px"});
        setFinder('.catalog-service-heading > [role="checkbox"]',{margin:"0","align-self":"center",flex:"0 0 18px",width:"18px",height:"18px","min-height":"18px"});
        setFinder('.catalog-service-title-row button, .catalog-service-title-row button span, .catalog-service-heading .text-xs',{font:"400 14px/20px Inter,sans-serif",height:"auto","min-height":"0","max-height":"none"});
      }
      root.querySelectorAll<HTMLElement>('.staffing-host-card > [data-slot="card-header"] .sitecom-mini-button[data-active="false"], .vendor-profile-host > [data-slot="card-header"] .sitecom-mini-button[data-active="false"]').forEach(button=>put(button,{"--brand-primary":"inherit"}));
      const history=root.querySelector<HTMLElement>('[data-testid="card-all-tickets-history"]');
      if(history) {
        const setHistory=(selector:string,values:Record<string,string>)=>history.querySelectorAll<HTMLElement>(selector).forEach(node=>put(node,values));
        setHistory('[data-testid="card-pending-direct-assignments"]',{"flex-shrink":"0"});
        history.closest('.ticket-journeys')?.querySelectorAll<HTMLElement>(':scope > [data-slot="card-header"] .sitecom-mini-button[data-active="false"]').forEach(button=>put(button,{"--brand-primary":"inherit"}));
        put(history,{display:"flex","flex-direction":"column",gap:"12px",padding:"0",margin:"0",background:"transparent","min-width":"0"});
        setHistory('.ticket-history-controls',{display:"flex","flex-direction":"column",gap:"12px",margin:"0",padding:"0","box-shadow":"none","flex-shrink":"0"});
        setHistory('.ticket-history-search',{position:"relative",width:"100%","min-width":"0"});
        setHistory('.ticket-history-search > svg',{position:"absolute",left:"12px",top:"50%",transform:"translateY(-50%)",width:"16px",height:"16px","pointer-events":"none"});
        setHistory('.ticket-history-search input',{width:"100%","padding-left":"36px"});
        setHistory('.ticket-history-selectors',{display:"grid","grid-template-columns":"repeat(3,minmax(0,1fr))",gap:"12px",width:"100%"});
        setHistory('.ticket-history-selectors > button',{width:"100%","min-width":"0"});
        setHistory('[data-testid="tickets-history-scroll"]',{background:"transparent","background-color":"transparent",margin:"0",padding:"0",display:"flex","flex-direction":"column",gap:"12px","min-height":"0","overflow-y":"auto","box-shadow":"inset 0 8px 12px -10px rgba(0,0,0,0.6), inset 0 -8px 12px -10px rgba(0,0,0,0.6)"});
        setHistory('.ticket-activity-card',{background:"transparent","background-color":"transparent",border:"2px solid var(--brand-primary)",padding:"12px",margin:"0","box-shadow":"none","flex-shrink":"0"});
        setHistory('.ticket-activity-layout',{display:"grid","grid-template-columns":"minmax(0,1fr) auto","align-items":"start","column-gap":"12px","row-gap":"12px"});
        setHistory('.ticket-activity-layout p',{margin:"0",font:"400 14px/20px Inter,sans-serif"});
        setHistory('.ticket-activity-heading',{gap:"12px"});
        setHistory('[data-ticket-compact="true"]',{"row-gap":"4px"});
        setHistory('[data-ticket-compact="true"] .ticket-activity-heading',{display:"flex","flex-wrap":"nowrap","column-gap":"12px","row-gap":"0", "grid-column":"1", "grid-row":"1","min-width":"0"});
        setHistory('[data-ticket-compact="true"] .ticket-activity-heading p, [data-ticket-compact="true"] .ticket-activity-site',{"white-space":"nowrap",overflow:"hidden","text-overflow":"ellipsis","min-width":"0"});
        setHistory('[data-ticket-compact="true"] .ticket-activity-status',{gap:"4px"});
        history.querySelectorAll<HTMLElement>('.ticket-activity-card').forEach(row=>{
          const timestamp=row.querySelector<HTMLElement>('[data-ticket-timestamp]');
          const lifecycle=row.querySelector<HTMLElement>('[data-ticket-lifecycle-label] [role="status"]');
          if(!timestamp || !lifecycle)return;
          const reference=getComputedStyle(timestamp);
          const values:Record<string,string>={padding:"0","min-height":"0",margin:"0"};
          for(const property of ["color","font-family","font-size","font-weight","font-style","line-height","letter-spacing","text-transform","text-shadow","font-variant-numeric"]) values[property]=reference.getPropertyValue(property);
          put(lifecycle,values);
        });


        setHistory('.ticket-activity-card > div:last-child',{margin:"12px 0 0",font:"400 14px/20px Inter,sans-serif",gap:"12px"});
        setHistory('.ticket-history-pagination',{display:"grid","grid-template-columns":"33px minmax(0,1fr) 33px","align-items":"center",gap:"12px",margin:"0",padding:"0",background:"transparent","border-top":"none","box-shadow":"none",font:"400 12px/16px Inter,sans-serif"});
      }
      root.querySelectorAll<HTMLElement>('[data-slot="card-content"]').forEach(content=>put(content,{"margin-top":"0",position:"relative",top:"auto",transform:"none"}));
      root.querySelectorAll<HTMLElement>('.vendor-profile-information').forEach(content=>put(content,{display:"flex","flex-direction":"column",gap:"12px"}));
      root.querySelectorAll<HTMLElement>('.vendor-profile-company-identity').forEach(identity=>put(identity,{position:"static",display:"flex",height:"56px","min-height":"56px",margin:"0",transform:"none"}));
      root.querySelectorAll<HTMLElement>('.vendor-profile-company-identity img').forEach(image=>put(image,{display:"block",width:"auto",height:"auto","max-width":"176px","max-height":"56px","object-fit":"contain"}));
    };
    let frame=0;
    const observer = new MutationObserver(() => { cancelAnimationFrame(frame); frame=requestAnimationFrame(refresh); });
    const options:MutationObserverInit={childList:true,subtree:true};
    function refresh() { observer.disconnect(); apply(); observer.observe(document.body,options); }
    refresh();
    const resize=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh);};
    window.addEventListener('resize',resize);
    void document.fonts.ready.then(()=>{if(root.isConnected)resize();});
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',resize);};
  },[enabled]);
  return ref;
}
