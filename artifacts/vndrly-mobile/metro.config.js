const path = require("node:path");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const { getDefaultConfig } = require("expo/metro-config");

const mobileRequire = createRequire(path.join(__dirname, "package.json"));
const packageRoot = (name, resolve = mobileRequire) =>
  path.dirname(resolve.resolve(`${name}/package.json`));
// Resolve from this workspace's direct dependencies, never the monorepo hoist
// or an importing dependency's peer variant (the RNW host uses a newer stack).
const singletonRoots = {
  react: packageRoot("react"),
  "react-dom": packageRoot("react-dom"),
  "react-native": packageRoot("react-native"),
  "react-native-web": packageRoot("react-native-web"),
  scheduler: packageRoot(
    "scheduler",
    createRequire(mobileRequire.resolve("react-dom/package.json")),
  ),
};
const config = getDefaultConfig(__dirname);
config.watchFolders = [
  ...(config.watchFolders ?? []),
  // A linked pnpm store can live outside an isolated checkout. Metro must watch
  // its real location to resolve third-party imports through those links.
  fs.realpathSync(path.resolve(__dirname, "../../node_modules/.pnpm")),
  path.resolve(__dirname, "../vwin-admin-native"),
  path.resolve(__dirname, "../../lib/platform-eula"),
  path.resolve(__dirname, "../vndrly/src/lib"),
];
const previousResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const name = Object.keys(singletonRoots).find(
    (candidate) => moduleName === candidate || moduleName.startsWith(`${candidate}/`),
  );
  if (name) {
    // Expo's default web aliases cover precisely these RN entry points. Keep
    // that behavior before converting the singleton request to an absolute path.
    const webEntry = platform === "web" &&
      (moduleName === "react-native" || moduleName === "react-native/index");
    const target = webEntry
      ? singletonRoots["react-native-web"]
      : path.join(singletonRoots[name], moduleName.slice(name.length));
    return context.resolveRequest(context, target, platform);
  }
  return previousResolve
    ? previousResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
