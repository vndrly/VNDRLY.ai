type MailFolder = { id: string; name?: string; children?: number };

const labels = ["Inbox", "Sent", "Drafts", "Junk", "Deleted", "RSS Feeds"] as const;

function folderLabel(folder: MailFolder): (typeof labels)[number] | null {
  const name = (folder.name ?? "").trim().toLowerCase();
  const id = folder.id.toLowerCase();
  if (name === "inbox" || id === "inbox") return "Inbox";
  if (["sent", "sent items", "sent mail"].includes(name) || id === "sent") return "Sent";
  if (["draft", "drafts"].includes(name) || id === "draft") return "Drafts";
  if (["junk", "junk email", "spam"].includes(name) || id === "spam") return "Junk";
  if (["deleted", "deleted items", "trash"].includes(name) || id === "trash") return "Deleted";
  if (name === "rss feeds") return "RSS Feeds";
  return null;
}

export function curatedMailFolders<T extends MailFolder>(folders: T[], provider: string): (T & { name: string })[] {
  const selected = folders.flatMap(folder => {
    const label = folderLabel(folder);
    if (label) return [{ ...folder, name: label, rank: labels.indexOf(label) }];
    if (provider === "gmail" && /^inbox\//i.test(folder.name ?? "")) return [{ ...folder, name: folder.name!, rank: 0.5 }];
    return [];
  });
  return selected.sort((a, b) => a.rank - b.rank || (a.name ?? "").localeCompare(b.name ?? ""));
}

/** Full authorized mailbox navigation; never discard user folders or labels. */
export function mailNavigationFolders(folders: import("./connector-client").Row[], provider: string): import("./connector-client").Row[] {
 const authorized = folders.filter(folder => {
  const label = folderLabel(folder);
  if (folder.kind === "user") return true;
  if (folder.kind === "system" || provider === "outlook") return label !== null && label !== "RSS Feeds";
  return true; // The existing Gmail endpoint already excludes other system labels.
 });
 const unique = [...new Map(authorized.map(folder => [folder.id, folder])).values()];
 const nodes = unique.map(folder => ({ ...folder, name: folderLabel(folder) ?? folder.name, nestedFolders: [] as import("./connector-client").Row[] }));
 const roots: import("./connector-client").Row[] = [];
 const byName = new Map(unique.map((folder, index) => [folder.name, nodes[index]]));
 for (let index = 0; index < unique.length; index++) {
  const original = unique[index], node = nodes[index];
  const slash = (original.name ?? "").lastIndexOf("/");
  const parent = provider === "gmail" && slash > 0 ? byName.get(original.name!.slice(0, slash)) : undefined;
  if (parent) { node.name = original.name!.slice(slash + 1); parent.nestedFolders.push(node); }
  else roots.push(node);
 }
 const sort = (items: import("./connector-client").Row[]) => {
  items.sort((a,b) => { const rank = (folder: import("./connector-client").Row) => {const label=folderLabel(folder);return label ? labels.indexOf(label) : labels.length;}; return rank(a)-rank(b)||(a.name ?? "").localeCompare(b.name ?? ""); });
  for (const item of items) if (item.nestedFolders?.length) sort(item.nestedFolders);
 };
 sort(roots); return roots;
}
