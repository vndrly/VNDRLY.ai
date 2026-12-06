import production from '../../../artifacts/vndrly/vite.config';
// Keep one instance of context-bearing packages when the fixture importer lives
// outside the frontend root. All production aliases, plugins and proxies remain.
export default {...production,resolve:{...production.resolve,dedupe:[...(production.resolve?.dedupe??[]),'@tanstack/react-query','@workspace/api-zod']}};
