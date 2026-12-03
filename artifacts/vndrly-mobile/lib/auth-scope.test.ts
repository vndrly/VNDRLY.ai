import { beforeEach, describe, expect, it, vi } from "vitest";

const secure = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: secure.get,
  setItemAsync: secure.set,
  deleteItemAsync: secure.remove,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetModules();
  secure.get.mockReset().mockResolvedValue(null);
  secure.set.mockReset().mockResolvedValue(undefined);
  secure.remove.mockReset().mockResolvedValue(undefined);
});

describe("native auth scopes", () => {
  it("keeps metadata normalization current but invalidates changed permissions and logout", async () => {
    const auth = await import("./auth");
    const user = { id: 7, username: "synthetic", displayName: "Synthetic User", role: "vendor", vendorId: 9, activeMembershipId: 3,
      availableMemberships: [{ id: 3, orgType: "vendor" as const, orgId: 9, role: "admin", orgName: "Synthetic Company", orgLogoUrl: null, vendorPeopleId: null }] };
    await auth.setUser(user);
    const scope = auth.captureAuthScope();
    await auth.setUser({ ...user, displayName: "Updated name", vendorRole: null, vendorPeopleId: null, managedSubcontractor: null, mustChangePassword: false,
      availableMemberships: [{ ...user.availableMemberships[0], orgName: "Updated company name" }] });
    expect(auth.isAuthScopeCurrent(scope)).toBe(true);
    await auth.setUser({ ...user, availableMemberships: [{ ...user.availableMemberships[0], role: "field" }] });
    expect(auth.isAuthScopeCurrent(scope)).toBe(false);
    const next = auth.captureAuthScope();
    await auth.setUser(null);
    expect(auth.isAuthScopeCurrent(next)).toBe(false);
  });
  it("preserves in-flight reads during an unchanged startup account refresh", async () => {
    const auth = await import("./auth");
    const user = { id: 1066, username: "test", displayName: "Test", role: "vendor", vendorId: 1054, activeMembershipId: 792 };
    await auth.setUser(user);
    const scope = auth.captureAuthScope();
    await auth.setUser({ ...user });
    expect(auth.isAuthScopeCurrent(scope)).toBe(true);
    await auth.setUser({ ...user, activeMembershipId: 793 });
    expect(auth.isAuthScopeCurrent(scope)).toBe(false);
  });
  it("invalidates a captured scope synchronously before secure storage finishes", async () => {
    const write = deferred<void>();
    secure.set.mockReturnValueOnce(write.promise);
    const auth = await import("./auth");
    const listener = vi.fn();
    auth.subscribeToken(listener);
    const scope = auth.captureAuthScope();

    const pending = auth.setToken("new-token");

    expect(auth.isAuthScopeCurrent(scope)).toBe(false);
    expect(auth.getCachedToken()).toBe("new-token");
    expect(listener).toHaveBeenCalledWith("new-token");
    write.resolve();
    await pending;
  });

  it("does not let a stale deferred token read overwrite a newer token", async () => {
    const read = deferred<string | null>();
    secure.get.mockReturnValueOnce(read.promise);
    const auth = await import("./auth");

    const pendingRead = auth.getToken();
    await auth.setToken("fresh-token");
    read.resolve("stale-token");

    await expect(pendingRead).resolves.toBe("fresh-token");
    expect(auth.getCachedToken()).toBe("fresh-token");
  });

  it("orders secure token writes so an older removal cannot finish after a newer login", async () => {
    const removal = deferred<void>();
    secure.remove.mockReturnValueOnce(removal.promise);
    const auth = await import("./auth");

    const clearing = auth.setToken(null);
    const setting = auth.setToken("replacement-token");

    expect(auth.getCachedToken()).toBe("replacement-token");
    expect(secure.set).not.toHaveBeenCalled();
    removal.resolve();
    await Promise.all([clearing, setting]);
    expect(secure.set).toHaveBeenCalledWith("vndrly.token", "replacement-token");
  });

  it("never restores an old stored user while a newer user write is queued", async () => {
    const write = deferred<void>();
    secure.set.mockReturnValueOnce(write.promise);
    secure.get.mockResolvedValueOnce(JSON.stringify({ id: 1, username: "old", displayName: "Old User", role: "vendor" }));
    const auth = await import("./auth");
    const freshUser = { id: 2, username: "fresh", displayName: "Fresh User", role: "partner" };

    const pendingWrite = auth.setUser(freshUser);

    await expect(auth.getUser()).resolves.toEqual(freshUser);
    expect(auth.getCachedRole()).toBe("partner");
    write.resolve();
    await pendingWrite;
  });

  it("keeps a cleared user authoritative while its storage removal is queued", async () => {
    const removal = deferred<void>();
    secure.remove.mockReturnValueOnce(removal.promise);
    secure.get.mockResolvedValueOnce(JSON.stringify({ id: 1, username: "old", displayName: "Old User", role: "vendor" }));
    const auth = await import("./auth");

    const pendingRemoval = auth.setUser(null);

    await expect(auth.getUser()).resolves.toBeNull();
    expect(auth.getCachedRole()).toBeNull();
    removal.resolve();
    await pendingRemoval;
  });
});

it("publishes a paired session and clears both identities when secure persistence fails", async () => {
  const auth = await import("./auth");
  await auth.setToken("old-token");
  await auth.setUser({ id: 1, username: "old", displayName: "Old", role: "vendor" });
  const observed: (string | null)[] = [];
  auth.subscribeUser(() => observed.push(auth.getCachedToken()));
  secure.set.mockRejectedValueOnce(new Error("Storage unavailable"));
  await expect(auth.replaceSession("incoming-token", { id: 2, username: "incoming", displayName: "Incoming", role: "vendor" })).rejects.toThrow("Shift transferred");
  expect(observed[0]).toBe("incoming-token");
  expect(auth.getCachedToken()).toBeNull();
  await expect(auth.getUser()).resolves.toBeNull();
  expect(secure.remove).toHaveBeenCalledWith("vndrly.token");
  expect(secure.remove).toHaveBeenCalledWith("vndrly.user");
});
