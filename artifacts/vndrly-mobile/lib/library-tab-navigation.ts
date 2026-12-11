type LibraryTabListener = (tab: string) => void;
const listeners = new Set<LibraryTabListener>();

export function subscribeLibraryTab(listener: LibraryTabListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** An open library switches its pane in place; navigation is only a fallback. */
export function openLibraryCertifications(navigate: (href: string) => void, libraryActive = true) {
  openLibraryPane("bundles", navigate, libraryActive);
}

export function openLibraryAssignments(navigate: (href: string) => void, libraryActive = true) {
  openLibraryPane("assignments", navigate, libraryActive);
}

function openLibraryPane(tab: string, navigate: (href: string) => void, libraryActive: boolean) {
  if (libraryActive && listeners.size) {
    for (const listener of listeners) listener(tab);
    return;
  }
  navigate(`/work-hub/library?tab=${tab}`);
}
