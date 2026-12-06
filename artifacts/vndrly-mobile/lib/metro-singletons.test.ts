// @vitest-environment node
import { readFileSync, realpathSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const mobile = path.resolve(__dirname, "..");
const localRequire = createRequire(path.join(mobile, "package.json"));
const config = localRequire("./metro.config.js");
const expoRequire = createRequire(localRequire.resolve("expo/metro-config"));
const metroRequire = createRequire(expoRequire.resolve("@expo/metro-config"));
const { resolve } = metroRequire("metro-resolver");
const root = (name: string, require = localRequire) => path.dirname(require.resolve(`${name}/package.json`));
function lookup(candidate: string) {
  try { const stat = statSync(candidate); return { exists: true, type: stat.isDirectory() ? "d" : "f", realPath: realpathSync(candidate) }; }
  catch { return { exists: false }; }
}
function packageForModule(file: string) {
  let directory = path.dirname(file);
  while (true) {
    const packageFile = path.join(directory, "package.json");
    if (existsSync(packageFile)) return {rootPath: directory, packageJson: JSON.parse(readFileSync(packageFile,"utf8")),packageRelativePath:path.relative(directory,file)};
    const parent = path.dirname(directory); if(parent===directory)return null;directory=parent;
  }
}
const context = {
  originModulePath: path.resolve(mobile,"../vwin-admin-native/src/App.tsx"),
  resolveRequest: resolve, fileSystemLookup: lookup,
  doesFileExist: (file: string) => lookup(file).type === "f",
  getPackage: (file: string) => JSON.parse(readFileSync(file,"utf8")),
  getPackageForModule: packageForModule,
  redirectModulePath: (file: string) => file,
  mainFields: ["react-native","browser","main"], sourceExts: ["js","jsx","json","ts","tsx"], assetExts: new Set(),
  nodeModulesPaths: [], extraNodeModules: {}, disableHierarchicalLookup: false,
  preferNativePlatform: true, allowHaste: false,
  resolveHasteModule: () => null, resolveHastePackage: () => null, resolveAsset: () => null,
  customResolverOptions: {}, unstable_conditionNames: ["require"],unstable_conditionsByPlatform:{ios:["react-native"],web:["browser"]},unstable_enablePackageExports:true,
  unstable_logWarning: () => {},
};
function pinned(request: string, platform = "ios") {
  return config.resolver.resolveRequest(context,request,platform).filePath as string;
}
describe("mobile Metro singleton isolation from the newer RNW workspace", () => {
  it.each(["react","react/jsx-runtime","react/jsx-dev-runtime","react-dom","react-dom/client","react-dom/server","react-native","react-native/Libraries/Components/View/ViewNativeComponent","react-native-web","scheduler","scheduler/unstable_mock"])("resolves %s with the actual Metro resolver to the mobile dependency tree from a foreign origin", request => {
    const name = request.split("/")[0];
    const require = name === "scheduler" ? createRequire(localRequire.resolve("react-dom/package.json")) : localRequire;
    const result = pinned(request);
    expect(result.startsWith(root(name,require)+path.sep)).toBe(true);
    expect(existsSync(result)).toBe(true);
    expect(result).not.toMatch(/react@19\.2|react-dom@19\.2|react-native@0\.85/);
  });
  it("retains Expo's exact native-to-web entry aliases",()=>{
    for(const name of ["react-native","react-native/index"]){expect(pinned(name,"web").startsWith(root("react-native-web")+path.sep)).toBe(true);}
    expect(pinned("react/jsx-runtime","web").startsWith(root("react")+path.sep)).toBe(true);
  });
  it("preserves delegation for non-singletons and avoids prefix collisions",()=>{
    const next=vi.fn(()=>({type:"sourceFile",filePath:"fixture-module.js"}));
    for(const name of ["expo-font","react-native-safe-area-context","./local-module"]){
      expect(config.resolver.resolveRequest({...context,resolveRequest:next},name,"ios")).toEqual({type:"sourceFile",filePath:"fixture-module.js"});
      expect(next).toHaveBeenLastCalledWith(expect.anything(),name,"ios");
    }
  });
  it("keeps the existing Expo54 mobile runtime versions",()=>{
    expect(localRequire("react/package.json").version).toBe("19.1.0");
    expect(localRequire("react-dom/package.json").version).toBe("19.1.0");
    expect(localRequire("react-native/package.json").version).toBe("0.81.5");
    expect(localRequire("expo/package.json").version).toMatch(/^54\./);
  });
});
