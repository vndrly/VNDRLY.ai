import {defineConfig} from 'vitest/config';
import {createRequire} from 'node:module';import path from 'node:path';import {realpathSync} from 'node:fs';
const renderer=createRequire(realpathSync(path.resolve(import.meta.dirname,'../../vndrly/node_modules/react-dom/package.json')));
export default defineConfig({root:path.resolve(import.meta.dirname,'..'),test:{environment:'jsdom',include:['tests/shared.test.tsx','tests/theme.test.tsx'],maxWorkers:1},resolve:{alias:[{find:/^react$/,replacement:renderer.resolve('react')},{find:/^react\/jsx-runtime$/,replacement:renderer.resolve('react/jsx-runtime')},{find:/^react\/jsx-dev-runtime$/,replacement:renderer.resolve('react/jsx-dev-runtime')}]},esbuild:{jsx:'automatic'}});
