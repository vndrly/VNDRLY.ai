#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const captionsPath = fileURLToPath(new URL("../public/campaigns/midcon-flywheel-gate/captions.vtt", import.meta.url));
const narrationPath = fileURLToPath(new URL("../src/campaigns/midcon-flywheel-gate/script.ts", import.meta.url));
const audioMetadataPath = fileURLToPath(new URL("../public/campaigns/midcon-flywheel-gate/audio/audio-metadata.json", import.meta.url));
const sceneDurations = [15_000, 17_000, 26_000, 20_000, 24_000, 18_000];
const narrationSource = await readFile(narrationPath, "utf8");
const scenes = [...narrationSource.matchAll(/voiceover:\s*\r?\n?\s*"([^"]*)"/g)].map((match) => match[1]);
if (scenes.length !== sceneDurations.length) throw new Error(`expected six narration scenes, found ${scenes.length}`);
const audioMetadata = JSON.parse(await readFile(audioMetadataPath, "utf8"));
if (audioMetadata.scenes?.length !== scenes.length) throw new Error("audio metadata must contain six waveform timing windows");

function splitCues(text, max = 72) {
  const words = text.split(" ");
  const chunks = [];
  let chunk = "";
  for (const word of words) {
    const next = chunk ? `${chunk} ${word}` : word;
    if (chunk && next.length > max) {
      chunks.push(chunk);
      chunk = word;
    } else chunk = next;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

function timestamp(ms) {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms % 3_600_000 / 60_000);
  const seconds = Math.floor(ms % 60_000 / 1_000);
  const millis = ms % 1_000;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":") + `.${String(millis).padStart(3, "0")}`;
}

function wrap(text, max = 52) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

const blocks = ["WEBVTT"];
let sceneStart = 0;
for (let sceneIndex = 0; sceneIndex < sceneDurations.length; sceneIndex += 1) {
  const sceneCues = splitCues(scenes[sceneIndex]);
  const speechStart = Math.round(audioMetadata.scenes[sceneIndex].speechStartSample / 48);
  const speechEnd = Math.round(audioMetadata.scenes[sceneIndex].speechEndSample / 48);
  const weights = sceneCues.map((text) => text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let cueStart = speechStart;
  let accumulatedWeight = 0;
  for (let index = 0; index < sceneCues.length; index += 1) {
    accumulatedWeight += weights[index];
    const cueEnd = index === sceneCues.length - 1
      ? speechEnd
      : Math.round(speechStart + (speechEnd - speechStart) * accumulatedWeight / totalWeight);
    blocks.push(`${timestamp(cueStart)} --> ${timestamp(cueEnd)}\n${wrap(sceneCues[index])}`);
    cueStart = cueEnd;
  }
  sceneStart += sceneDurations[sceneIndex];
}

await writeFile(captionsPath, `${blocks.join("\n\n")}\n`, "utf8");
console.log(`Reflowed ${blocks.length - 1} presentation-safe cues against the exact 120-second scene timeline.`);
