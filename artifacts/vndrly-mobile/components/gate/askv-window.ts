let closed = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

export function askVWindowClosed() {
  return closed;
}

export function closeAskVWindow() {
  closed = true;
  emit();
}

export function openAskVWindow() {
  closed = false;
  emit();
}

export function subscribeAskVWindow(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) closed = false;
  };
}
