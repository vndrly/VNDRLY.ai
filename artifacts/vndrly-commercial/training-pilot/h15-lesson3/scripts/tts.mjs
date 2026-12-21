// Generate per-scene ElevenLabs narration audio for the H15 lesson-3 pilot video.
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SECRETS_FILE = 'C:/Users/JohnElerick/DEV/API Keys and Secrets/Elevenlabs-API-Key.env';
const FFPROBE = process.env.FFPROBE_BIN || 'ffprobe';

async function loadApiKey() {
  const raw = await readFile(SECRETS_FILE, 'utf8');
  const match = raw.match(/[A-Za-z0-9_]{20,}/);
  if (!match) throw new Error('No key-like value found in secrets file');
  return match[0];
}

async function probeDurationSeconds(file) {
  const { stdout } = await execFileAsync(FFPROBE, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ]);
  return parseFloat(stdout.trim());
}

async function main() {
  const apiKey = await loadApiKey();
  const script = JSON.parse(await readFile(path.join(ROOT, 'script.json'), 'utf8'));
  const voiceId = script.voice.id;

  const durations = {};

  for (const scene of script.scenes) {
    const outFile = path.join(ROOT, 'audio', `${scene.id}.mp3`);
    console.log(`Synthesizing ${scene.id} (${scene.text.split(/\s+/).length} words)...`);

    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: scene.text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
      }),
    });

    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`TTS failed for ${scene.id}: ${resp.status} ${body}`);
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    await writeFile(outFile, buf);

    const dur = await probeDurationSeconds(outFile);
    durations[scene.id] = dur;
    console.log(`  -> ${outFile} (${dur.toFixed(2)}s)`);
  }

  await writeFile(path.join(ROOT, 'audio', 'durations.json'), JSON.stringify(durations, null, 2));
  console.log('Done. Durations written to audio/durations.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
