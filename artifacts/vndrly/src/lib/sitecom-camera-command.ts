/** Explicit camera operations must not become visitor notes in the active check-in draft. */
export function isSiteComCameraCommand(text: string): boolean {
  const command = text.trim().replace(/^(?:(?:hey|okay|ok)\s+)?(?:v|vee)[,:]?\s+/i, "")
    .replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "");
  return /^(?:(?:switch|change|select|show|open|play|pause|mute|unmute)(?:\s+(?:the|to))?\s+(?:cam(?:era)?\b|view\s+[1-4]\b|(?:all\s+)?(?:camera\s+)?audio\b)|listen\s+to\s+(?:cam(?:era)?\b|view\s+[1-4]\b)|(?:cam(?:era)?|view)\s+[1-6]\b)/i.test(command);
}
