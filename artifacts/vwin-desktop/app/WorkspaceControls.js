(args => {
  const visible = el => el.getClientRects().length && !el.closest('[inert],[aria-hidden=true]') &&
    !el.matches(':disabled,[aria-disabled=true]');
  const clean = text => (text || '').trim().replace(/\s+/g, ' ');
  const name = el => clean(el.getAttribute('aria-label') ||
    (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').trim() ||
    Array.from(el.labels || []).map(label => { const copy=label.cloneNode(true); copy.querySelectorAll('input,select,textarea,button').forEach(child=>child.remove()); return copy.textContent; }).join(' ') || el.innerText || el.getAttribute('placeholder'));
  const selectors = 'a[href],[role=tab],details>summary,button,[role=button],input,textarea,select';
  const kind = el => {
    if (el.matches('input')) {
      if (['button','submit','reset'].includes(el.type)) return 'button';
      if (['password','file','hidden','image'].includes(el.type) || el.autocomplete === 'one-time-code') return 'device or private field';
      return el.type;
    }
    return el.matches('textarea') ? 'textarea' : el.matches('select') ? 'select' :
      el.matches('a') ? 'link' : el.matches('summary') ? 'disclosure' : el.matches('[role=tab]') ? 'tab' : 'button';
  };
  const items = Array.from(document.querySelectorAll(selectors)).filter(el => visible(el) && name(el));
  if (args.action === 'inspect') return { ok: true, page: typeof window.__vndrlyAskVPageContext === 'function' ? window.__vndrlyAskVPageContext() : undefined, controls: items.slice(0, 160).map(el => ({
    label: name(el), kind: kind(el), scope: name(el.closest('[role=dialog],form,section') || document.body).slice(0,100),
    options: el instanceof HTMLSelectElement ? Array.from(el.options).filter(option => !option.disabled).map(option => clean(option.text)).slice(0,50) : undefined
  })) };
  if (args.action === 'status') return { ok: true, messages: Array.from(document.querySelectorAll('[role=alert],[role=status]'))
    .filter(visible).map(el => clean(el.innerText)).filter(Boolean).slice(-12) };
  const equal = (a,b) => clean(a).toLowerCase() === clean(b).toLowerCase();
  const matches = items.filter(el => equal(name(el),args.label) &&
    (!args.scope || equal(name(el.closest('[role=dialog],form,section') || document.body).slice(0,100),args.scope)));
  if (matches.length !== 1) return { ok: false, message: 'Choose one visible control and, if needed, its exact section.' };
  const control = matches[0], type = kind(control);
  if (type === 'device or private field') return { ok: false, message: 'That control requires direct interaction.' };
  const scope = control.closest('form,[role=dialog],section') || control.parentElement;
  const formValues = () => Array.from(scope.querySelectorAll('input,textarea,select')).filter(el =>
    visible(el) && name(el) && !['button','device or private field'].includes(kind(el))).map(el => ({
    label: name(el), value: ['checkbox','radio'].includes(el.type) ? el.checked : el.value
  }));
  // Bind approval to this page, control identity, and visible draft values.
  const signature = () => JSON.stringify({page:location.href, label:name(control), id:control.id,
    index:items.indexOf(control), fields:formValues(), section:scope.innerText.slice(0,1200)});
  if (args.action === 'activate' && type === 'link') {
    const url = new URL(control.href,location.href);
    return url.origin === location.origin ? {ok:true,path:url.pathname+url.search+url.hash} :
      {ok:false,message:'The link leaves VNDRLY.'};
  }
  if (args.action === 'activate' && ['tab','disclosure'].includes(type)) {
    control.click();
    return {ok:true,message:'Opened the requested control.'};
  }
  if (args.action === 'activate' && type !== 'button')
    return {ok:false,message:'Use set with the requested field value.'};
  if (args.action === 'set' && (type === 'button' || ['link','tab','disclosure'].includes(type) || control.readOnly))
    return {ok:false,message:'That control does not accept a draft value.'};
  if (args.action !== 'activate' && args.action !== 'set')
    return {ok:false,message:'Unknown action.'};
  const stamp = signature();
  if (!args.approval) return {ok:false,needsReview:true,stamp,fields:formValues(),label:name(control)};
  if (stamp !== args.approval) return {ok:false,message:'The page or form changed. Review the current values before proceeding.'};
  if (args.action === 'activate') {
    control.click();
    return {ok:true,invoked:true,message:'Activated the reviewed control. Wait for the page result before claiming a save.'};
  }
  if (control instanceof HTMLSelectElement) {
    const options = Array.from(control.options).filter(option=>!option.disabled && equal(option.text,args.value));
    if (options.length!==1) return {ok:false,message:'Choose one available option.'};
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(control, options[0].value);
  } else if (['checkbox','radio'].includes(type)) {
    if (!/^(true|false)$/i.test(args.value)) return {ok:false,message:'Specify checked or unchecked.'};
    const requested = args.value.toLowerCase() === 'true';
    if (type === 'radio' && !requested) return {ok:false,message:'Select a different radio option instead.'};
    if (control.checked !== requested) control.click();
    return {ok:control.checked===requested,message:'Updated the reviewed form option.'};
  } else {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement))
      return {ok:false,message:'This field requires its existing picker.'};
    const prototype = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,'value').set.call(control,args.value);
    if (control.value !== args.value) return {ok:false,message:'The field rejected the requested format.'};
  }
  control.dispatchEvent(new Event('input',{bubbles:true}));
  control.dispatchEvent(new Event('change',{bubbles:true}));
  return {ok:true,message:'Entered the reviewed value. Check the page for any validation or save result.'};
})(JSONVALUE)

