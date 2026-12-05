import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflowUrl = new URL(
  "../../.github/workflows/deploy-api.yml",
  import.meta.url,
);

const workflow = await readFile(workflowUrl, "utf8");

test('CompanyGo storage fixtures use a successful workflow baseline and skip unchanged inputs', () => {
  assert.match(workflow, /actions: read/);
  assert.match(workflow, /actions\/workflows\/deploy-api\.yml\/runs\?branch=main&status=success&per_page=1/);
  assert.match(workflow, /\.workflow_runs\[0\]\.head_sha/);
  assert.match(workflow, /SUCCESSFUL_API_SHA=\$SUCCESSFUL_API_SHA/);
  assert.match(workflow, /node scripts\/companygo-seed-deploy-guard\.mjs "\$SUCCESSFUL_API_SHA" "\$EXPECTED_SHA"/);
  assert.match(workflow, /if \[ "\$companygo_seed_action" = run \]; then\s*\(cd[^\n]*seed-companygo-fleet-workflows\.ts --apply\)\s*else\s*echo "Skipping CompanyGo fixture\/storage provisioning: inputs unchanged since successful API deployment/);
  assert.match(workflow, /migrate:fleet-mobile-workflows/);
});

test("API deploy is a separate main workflow with guarded VPS access", () => {
  assert.match(workflow, /^name:\s*Deploy API\s*$/m);
  assert.match(workflow, /^\s*workflow_dispatch:\s*$/m);
  assert.match(workflow, /branches:\s*\[main\]/);
  assert.match(workflow, /artifacts\/api-server\/\*\*/);
  assert.match(workflow, /lib\/db\/drizzle\/\*\*/);
  assert.match(workflow, /"scripts\/askv-greeting-migration\.mjs"/);
  assert.match(workflow, /"scripts\/assistant-action-audit-migration\.mjs"/);

  for (const secret of ["VPS_HOST", "VPS_USER", "VPS_PASSWORD", "VPS_PORT", "ASSEMBLYAI_API_KEY"]) {
    assert.match(workflow, new RegExp(`secrets\\.${secret}`));
  }
});

test("API deploy transfers the meeting transcription key without logging it and activates the bounded provider", () => {
  assert.match(workflow, /printf '%s' "\$ASSEMBLYAI_API_KEY" \| sshpass -e ssh/);
  assert.match(workflow, /cat > \/tmp\/vndrly-assemblyai-key/);
  assert.match(workflow, /trap '[^']*vndrly-assemblyai-key[^']*' EXIT/);
  assert.match(workflow, /VNDRLY_MEETING_STT_PROVIDER=assemblyai/);
  assert.match(workflow, /ASSEMBLYAI_MODEL_TRAINING_ALLOWED=1/);
  assert.match(workflow, /ASSEMBLYAI_MAX_CONCURRENT_STREAMS=5/);
  assert.doesNotMatch(workflow, /echo[^\n]*ASSEMBLYAI_API_KEY/);
});

test("API deploy builds, migrates, restarts, health-checks and provisions scoped discovery", () => {
  assert.match(workflow, /git fetch origin main/);
  assert.match(workflow, /git diff --exit-code --quiet/);
  assert.match(workflow, /git diff --cached --exit-code --quiet/);
  assert.match(workflow, /git switch --detach ["']?\$EXPECTED_SHA["']?/);
  assert.doesNotMatch(workflow, /git reset --hard/);
  assert.match(workflow, /pnpm --filter @workspace\/api-server run build/);
  assert.match(workflow, /migrate:plate-state/);
  assert.match(workflow, /migrate:notes-admission/);
  for (const migration of ["vendor-note-ownership", "visit-entry-category", "partner-owned-catalogs", "training-projections", "account-deletion"]) {
    assert.ok(workflow.indexOf(`migrate:${migration}`) > 0);
    assert.ok(workflow.indexOf(`migrate:${migration}`) < workflow.indexOf("systemctl restart vndrly-api"));
  }
  assert.ok(workflow.indexOf('migrate:askv-greeting') > 0);
  assert.ok(workflow.indexOf('migrate:askv-greeting') < workflow.indexOf('systemctl restart vndrly-api'));
  assert.match(workflow, /systemctl restart vndrly-api/);
  assert.match(workflow, /vndrly\.ai\/api\/healthz/);
  assert.match(workflow, /ASKV_NATURAL_VOICE_ENABLED=1/);
  assert.match(workflow, /grep[^\n]+ASKV_NATURAL_VOICE_ENABLED/);
  assert.match(workflow, /ASKV_NATURAL_VOICE_USER_IDS/);
  assert.match(workflow, /sed[^\n]+ASKV_NATURAL_VOICE_USER_IDS[^\n]+\.env\.production/);

  assert.doesNotMatch(workflow, /rsync/);
  assert.doesNotMatch(workflow, /certbot/);
  assert.match(workflow, /sudo bash scripts\/provision-assistant-discovery\.sh/);
  assert.doesNotMatch(workflow, /drizzle(?:-kit)?\s+push/i);
  assert.doesNotMatch(workflow, /\b(?:DROP|TRUNCATE)\b/i);
  assert.doesNotMatch(workflow, /tee \.env\.production/);
  assert.doesNotMatch(workflow, /migrate:admin-pin/);
});

test("API deploy applies gate notification preferences before restarting the API", () => {
  const migration = 'sudo -u vndrly env HOME=/home/vndrly DATABASE_URL="$database_url" pnpm --filter @workspace/api-server run migrate:gate-notification-preferences';
  const migrationSection = workflow.slice(
    workflow.indexOf('database_url="$(sudo sed'),
    workflow.indexOf('unset database_url openai_key assemblyai_key'),
  );
  assert.ok(migrationSection.includes(migration));
  assert.ok(workflow.indexOf(migration) < workflow.indexOf('systemctl restart vndrly-api'));
});

test("API deploy configures the VNDRLY-owned TURN relay before restarting meetings", () => {
  const provision = 'sudo bash scripts/provision-work-hub-audio.sh "$RELAY_HOST"';
  assert.ok(workflow.includes(provision));
  assert.ok(workflow.indexOf(provision) < workflow.indexOf("systemctl restart vndrly-api"));
  assert.doesNotMatch(workflow, /VNDRLY_TURN_CREDENTIAL|\/etc\/turnserver\.conf/);
  for (const migration of ["work-hub-collaboration", "work-hub-calls", "work-hub-scheduling", "work-hub-finance", "work-hub-file-library", "work-hub-meeting-collaboration"]) {
    assert.ok(workflow.includes(`migrate:${migration}`));
    assert.ok(workflow.indexOf(`migrate:${migration}`) < workflow.indexOf("systemctl restart vndrly-api"));
  }
});
