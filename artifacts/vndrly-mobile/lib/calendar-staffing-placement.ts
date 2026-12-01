/** Reserve the legacy staffing card's position inside the app-owned WebView. */
export function calendarStaffingPlacement(origin: string, channel: string) {
  return `(() => {
    if (location.origin !== ${JSON.stringify(origin)} || location.pathname !== "/work-hub/calendar") return;
    const channel = ${JSON.stringify(channel)};
    const selector = '[data-testid="work-hub-calendar-layout"] > section[aria-label="Administrative functions"]';
    const send = data => window.ReactNativeWebView?.postMessage(JSON.stringify({ type: "work-hub-staffing-layout", channel, ...data }));
    let card, height, previous, frame;
    const report = () => {
      frame = undefined;
      const next = document.querySelector(selector);
      if (next !== card) {
        card = next;
        previous = undefined;
        resize.disconnect();
        if (card) {
          resize.observe(card);
          resize.observe(card.parentElement);
        } else {
          send({ rect: null });
        }
      }
      if (!card) return;
      const mode = card.querySelector('select[aria-label="Administrative function"]');
      if (!mode) return;
      const gateOnly = !Array.from(mode.options).some(option => option.value === "define");
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const layout = { rect: { left: rect.left, top: rect.top + window.scrollY, width: rect.width, height: rect.height }, gateOnly };
      const nextKey = JSON.stringify(layout);
      if (nextKey !== previous) { previous = nextKey; send(layout); }
      if (height !== undefined) {
        const fixedHeight = height + "px";
        if (card.style.height !== fixedHeight) {
          card.style.height = fixedHeight;
          card.style.minHeight = fixedHeight;
          card.style.maxHeight = fixedHeight;
          card.style.overflow = "hidden";
          card.style.visibility = "hidden";
        }
      }
    };
    const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(report); };
    const resize = new ResizeObserver(schedule);
    const watcher = new MutationObserver(schedule);
    watcher.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("work-hub-staffing-command", event => {
      const update = event.detail;
      if (update?.channel !== channel || typeof update.height !== "number" ||
          !Number.isFinite(update.height) || update.height <= 0) return;
      height = update.height;
      schedule();
    });
    schedule();
  })(); true;`;
}
