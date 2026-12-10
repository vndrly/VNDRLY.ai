/** Current retained Admin destinations; other internal routes belong to the existing shell. */
export function adminPageForRoute(route:string):string{
 const path=route.split(/[?#]/)[0].replace(/\/$/,'')||'/';
 if(path==='/vwin/ticket-status')return 'ticket-status';
 if(/^\/vwin\/tickets\/[1-9][0-9]*$/.test(path))return 'ticket-page';
 if(path==='/'||path==='/dashboard'||path==='/vendor-dashboard')return 'dashboard';
 if(/^\/vendors\/\d+$/.test(path))return 'profile';
 if(path==='/vendor-catalog')return 'catalog';
 if(['/employees','/field-employees','/groups','/admin/subscriptions','/work-hub/subscriptions'].includes(path))return 'employees';
 if(path==='/mapping'||/^\/mapping\/(?:sites|crew)\/[1-9][0-9]*(?:\/cameras)?$/.test(path))return 'mapping';
 if(/^\/tickets\/[1-9][0-9]*$/.test(path))return 'ticket-page';
 if(path==='/tickets'||['/flagged','/flagged-tickets'].includes(path))return 'tickets';
 if(/^\/invoices(?:\/[1-9][0-9]*)?$/.test(path))return 'invoices';
 if(path==='/admin/billing-payroll')return 'billing';
 if(path==='/analytics'||/^\/analytics\/vendor\/\d+$/.test(path))return 'analytics';
 if(path==='/admin/import-export')return 'transfers';
 if(path==='/reports')return 'reports';
 return 'unknown';
}
