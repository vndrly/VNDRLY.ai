(() => {
  if (location.origin !== __VNDRLY_WEB_ORIGIN__) return;
  let returned = false;
  const home = () => {
    if (returned) return;
    returned = true;
    document.documentElement.style.visibility = 'hidden';
    window.chrome.webview.postMessage('vwin-workspace-home');
  };
  // The web app can render Login without navigating away from the product URL.
  const check = () => { if (document.querySelector('#login-form')) home(); };
  new MutationObserver(check).observe(document, {childList:true, subtree:true});
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-testid="nav-sign-out-sidebar"],a[href="/login"],a[href="/switch-account"],a[href="/logout"],a[href="/sign-out"]');
    if (!target) return;
    event.preventDefault(); event.stopImmediatePropagation(); home();
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'body:has(#login-form){visibility:hidden!important}';
    document.head.append(style); check();
  }, {once:true});
})();
