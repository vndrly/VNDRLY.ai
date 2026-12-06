import {defineConfig} from 'vitest/config';
import {createRequire} from 'node:module';
import path from 'node:path';
import {realpathSync} from 'node:fs';
const require=createRequire(path.resolve(import.meta.dirname,'../../../package.json'));
const rendererRequire=createRequire(realpathSync(path.resolve(import.meta.dirname,'../../vndrly/node_modules/react-dom/package.json')));
export default defineConfig({root:path.resolve(import.meta.dirname,'..'),test:{environment:'jsdom',include:['tests/operations.test.tsx'],globals:false,maxWorkers:1},resolve:{alias:[{find:/^react$/,replacement:rendererRequire.resolve('react')},{find:/^react\/jsx-runtime$/,replacement:rendererRequire.resolve('react/jsx-runtime')},{find:/^react\/jsx-dev-runtime$/,replacement:rendererRequire.resolve('react/jsx-dev-runtime')},{find:/^react-native$/,replacement:path.resolve(import.meta.dirname,'operations-native-mock.tsx')},{find:/^.*shared\/ui$/,replacement:path.resolve(import.meta.dirname,'operations-ui-mock.tsx')}]},esbuild:{jsx:'automatic'}});
