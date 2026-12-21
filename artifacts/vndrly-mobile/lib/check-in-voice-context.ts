/** Visitor fast paths belong to the current SiteCom surface, never an employee's work screen. */
export function siteComCheckInVoiceContext(path:string):boolean {
  const clean=path.split(/[?#]/)[0].replace(/\/\([^/]+\)/g,"").replace(/^\/mobile(?=\/)/,"");
  return /^\/(?:gate|site-security|change-over|gate-history|gate-map|shift-notes|work-hub\/site-security)$/.test(clean);
}
