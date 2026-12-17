const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

function installSafeIconModule(projectRoot) {
  const packageFile = require.resolve("expo-dynamic-app-icon/package.json", { paths: [projectRoot] });
  const destination = path.join(path.dirname(packageFile), "ios", "ExpoDynamicAppIconModule.swift");
  const original = fs.readFileSync(destination, "utf8");
  if (!original.includes('Name("ExpoDynamicAppIcon")')) throw new Error("Unexpected native icon module");
  const safe = fs.readFileSync(path.join(__dirname, "native", "ExpoDynamicAppIconModule.swift"), "utf8");
  fs.writeFileSync(destination, safe);
}

module.exports = function withSafeDynamicAppIcon(config) {
  return withDangerousMod(config, ["ios", async config => {
    installSafeIconModule(config.modRequest.projectRoot);
    return config;
  }]);
};
module.exports.installSafeIconModule = installSafeIconModule;
