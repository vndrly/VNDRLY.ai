import { defineConfig } from "vitest/config";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../../../../..");
// Existing workstation node_modules links cross checkouts. Resolve the test
// renderer's actual React once so component hooks use that same runtime.
const react = path.dirname(
  require.resolve("react", {
    paths: [path.join(root, "artifacts/vndrly/node_modules/react-dom")],
  }),
);
export default defineConfig({
  root,
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^react$/, replacement: react },
      {
        find: /^react\/jsx-runtime$/,
        replacement: path.join(react, "jsx-runtime.js"),
      },
      {
        find: /^@testing-library\/react$/,
        replacement: path.join(
          root,
          "artifacts/vndrly/node_modules/@testing-library/react/dist/index.js",
        ),
      },
    ],
  },
  test: {
    environment: "jsdom",
    maxWorkers: 1,
    include: [
      "artifacts/vwin-admin-native/src/admin/business/business.test.tsx",
    ],
  },
});
