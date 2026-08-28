import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const REQUIRED_SCENES = [
  "problem",
  "answer",
  "verified-entry",
  "live-awareness",
  "intelligence",
  "pilot-close",
];
const REQUIRED_COPY = ["Mid Consolutions", "Flywheel Energy", "Flywheel Energy Spur", "Vendorly"];
const EXPECTED_DURATION_MS = 120_000;
const FINAL_SENTENCE =
  "Let Mid Consolutions launch Vendorly Gate at Flywheel Energy Spur—and measure what a smarter gate can do.";
const FORBIDDEN_CLAIMS = ["guarantees safety", "SOC 2 certified", "eliminates all risk", "fully autonomous"];

const scriptPath = fileURLToPath(new URL("../SCRIPT-MIDCON-FLYWHEEL-GATE.md", import.meta.url));

function fail(message) {
  throw new Error(`Midcon Flywheel Gate validation failed: ${message}`);
}

async function main() {
  const script = await readFile(scriptPath, "utf8");

  for (const scene of REQUIRED_SCENES) {
    if (!script.includes(`<!-- scene: ${scene} -->`)) {
      fail(`missing scene marker: ${scene}`);
    }
  }

  for (const copy of REQUIRED_COPY) {
    if (!script.includes(copy)) {
      fail(`missing required copy: ${copy}`);
    }
  }

  if (/vendor-lee/i.test(script)) {
    fail('forbidden pronunciation spelling: "vendor-lee"');
  }

  const sceneMarkers = [...script.matchAll(/<!-- scene: ([a-z-]+) -->/g)];
  if (sceneMarkers.length !== REQUIRED_SCENES.length) {
    fail(`expected exactly ${REQUIRED_SCENES.length} scene entries, found ${sceneMarkers.length}`);
  }

  const durationRows = [...script.matchAll(/^\| `([a-z-]+)` \| (\d+) \|/gm)];
  if (durationRows.length !== REQUIRED_SCENES.length) {
    fail(`expected exactly ${REQUIRED_SCENES.length} timing rows, found ${durationRows.length}`);
  }

  const totalDurationMs = durationRows.reduce((total, row) => total + Number(row[2]), 0);
  if (totalDurationMs !== EXPECTED_DURATION_MS) {
    fail(`expected total duration ${EXPECTED_DURATION_MS}, found ${totalDurationMs}`);
  }

  const narration = sceneMarkers
    .map((marker, index) => {
      const start = marker.index + marker[0].length;
      const end = sceneMarkers[index + 1]?.index ?? script.length;
      return script.slice(start, end).trim();
    })
    .join(" ");
  const wordCount = narration.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
  if (wordCount < 250 || wordCount > 285) {
    fail(`expected narration word count between 250 and 285, found ${wordCount}`);
  }

  if (!narration.endsWith(FINAL_SENTENCE)) {
    fail("final sentence does not match the approved call to action");
  }

  for (const claim of FORBIDDEN_CLAIMS) {
    if (script.toLowerCase().includes(claim)) {
      fail(`forbidden claim: ${claim}`);
    }
  }

  console.log(`Midcon Flywheel Gate script validation passed: 120 seconds, ${wordCount} words.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
