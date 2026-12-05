import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Only fixture inputs and its storage implementation can require replay. General
// API changes still run all required migrations without rewriting demo objects.
export const seedInputs = [
  'artifacts/api-server/scripts/seed-companygo-fleet-workflows.ts',
  'artifacts/api-server/scripts/migrate-fleet-mobile-workflows.ts',
  'artifacts/api-server/src/lib/objectStore.ts',
  'artifacts/api-server/src/lib/objectAcl.ts',
  'lib/api-zod/src/fleet*.ts',
  ':(exclude)lib/api-zod/src/*.test.ts',
];

export function companyGoSeedRequired(baseline, target, cwd = process.cwd()) {
  if (!/^[0-9a-f]{40}$/.test(target)) throw new Error('Invalid deployment target SHA');
  if (!baseline) return true; // First successful deployment must provision its fixtures.
  if (!/^[0-9a-f]{40}$/.test(baseline)) throw new Error('Invalid successful deployment baseline SHA');
  // No fallback to checkout HEAD: a failed deployment may already have switched it.
  execFileSync('git', ['cat-file', '-e', `${baseline}^{commit}`], { cwd, stdio: 'pipe' });
  const changes = execFileSync('git', ['diff', '--name-only', baseline, target, '--', ...seedInputs], { cwd, encoding: 'utf8' });
  return changes.trim().length > 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(companyGoSeedRequired(process.argv[2] ?? '', process.argv[3] ?? '') ? 'run' : 'skip');
}
