/** Matches collaboration.css's conversation-panel-height rules. */
export function communicationsCardHeight(viewportHeight: number, phone: boolean, fullscreen = false) {
  if (fullscreen) return viewportHeight;
  const preferred = viewportHeight * 0.8 - 128;
  return phone ? Math.max(220, preferred) : Math.min(768, Math.max(512, preferred));
}
