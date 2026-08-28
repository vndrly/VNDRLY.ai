# Mid Consolutions → Flywheel Energy Vendorly Gate Commercial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce an approximately two-minute, presentation-quality commercial in which Mid Consolutions demonstrates Vendorly Gate to Flywheel Energy and asks for approval of a measured pilot at Flywheel Energy Spur.

**Architecture:** Add a self-contained campaign inside the existing `@workspace/vndrly-commercial` renderer without replacing the current general VNDRLY commercial. A typed campaign manifest drives six React scenes, controlled real-product captures are generated with Playwright and synthetic network fixtures, and the existing Chromium/FFmpeg export pipeline is extended to select and render this campaign deterministically.

**Tech Stack:** React 19, TypeScript 5.9, Vite, Framer Motion, Playwright, Node.js validation scripts, FFmpeg/ffprobe, existing VNDRLY commercial renderer and repository brand assets.

**Spec:** `docs/superpowers/specs/2026-08-28-midcon-flywheel-vendorly-gate-commercial-design.md`

## Global Constraints

- `VNDRLY` is pronounced **Vendorly** in every narration artifact.
- The presenter is **Mid Consolutions** and the sole intended client is **Flywheel Energy**.
- The final call to action is approval of a pilot at **Flywheel Energy Spur**.
- Target duration is 120 seconds, with an acceptable final range of 115–125 seconds.
- Visual balance is approximately 70% product demonstration and 30% oilfield footage.
- Flywheel blue is dominant, Mid Consolutions blue is secondary, and Vendorly amber is reserved for actions and proof points.
- Use only controlled fictional people, companies, vehicles, plates, visits, and metrics in product captures.
- Never connect capture automation to production data or include production session cookies.
- Licensed authentic oilfield footage is preferred; generated imagery is permitted only for transitions or unavailable shots.
- Do not claim regulatory certification, guaranteed safety outcomes, or unimplemented functionality.
- Do not add a dependency without explicit user approval; the existing stack is sufficient.
- TestFlight, App Store submission, mobile OTA publication, and unrelated product shipping are outside scope.

---

## File Structure

- `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/campaign.ts` — typed campaign identity, palette, scene durations, floating claims, and asset paths.
- `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/script.ts` — exact six-scene voiceover and word-count metadata.
- `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/MidconFlywheelGateCommercial.tsx` — campaign timeline and audio shell.
- `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/components/` — campaign-only device frames, brand lockup, metric cards, and floating claims.
- `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/` — six isolated scene components.
- `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/` — approved captures, footage, audio, captions, and asset manifest.
- `artifacts/vndrly-commercial/scripts/capture-midcon-flywheel-gate.mjs` — Playwright capture with synthetic route fixtures only.
- `artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs` — privacy, duration, asset, claim, and output validation.
- `artifacts/vndrly-commercial/scripts/export-video.mjs` — add campaign selection while preserving the existing export.
- `artifacts/vndrly-commercial/src/App.tsx` — choose the campaign from `?campaign=midcon-flywheel-gate`.
- `artifacts/vndrly-commercial/SCRIPT-MIDCON-FLYWHEEL-GATE.md` — human-reviewable narration, shot cues, and pronunciation notes.
- `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/assets.json` — source, license, approval, and use for every external asset.

---

### Task 1: Lock the campaign manifest and exact narration

**Files:**
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/campaign.ts`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/script.ts`
- Create: `artifacts/vndrly-commercial/SCRIPT-MIDCON-FLYWHEEL-GATE.md`
- Create: `artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs`

**Interfaces:**
- Produces: `MIDCON_FLYWHEEL_GATE_CAMPAIGN: CampaignDefinition` and `MIDCON_FLYWHEEL_GATE_SCRIPT: readonly ScriptScene[]`.
- `CampaignDefinition` contains `slug`, `title`, `durationMs`, `palette`, and six `scenes` with `id`, `durationMs`, `claim`, and `voiceover`.
- Later tasks consume the exact scene IDs: `problem`, `answer`, `verified-entry`, `live-awareness`, `intelligence`, and `pilot-close`.

- [ ] **Step 1: Write the validator first**

Create a dependency-free Node validator that reads `SCRIPT-MIDCON-FLYWHEEL-GATE.md` and fails unless it finds all six scene markers, the phrases `Mid Consolutions`, `Flywheel Energy`, `Flywheel Energy Spur`, and `Vendorly`, and no spelling of `vendor-lee`.

```js
const REQUIRED_SCENES = [
  "problem",
  "answer",
  "verified-entry",
  "live-awareness",
  "intelligence",
  "pilot-close",
];
const REQUIRED_COPY = ["Mid Consolutions", "Flywheel Energy", "Flywheel Energy Spur", "Vendorly"];
```

- [ ] **Step 2: Run the validator and verify it fails**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --script-only`

Expected: FAIL because the campaign script does not exist.

- [ ] **Step 3: Write the exact narration and timing manifest**

Use these scene durations, totaling 120,000 milliseconds:

```ts
export const MIDCON_FLYWHEEL_GATE_SCENES = [
  { id: "problem", durationMs: 15_000, claim: "KNOW WHO IS ON SITE." },
  { id: "answer", durationMs: 17_000, claim: "ONE GATE. ONE LIVE RECORD." },
  { id: "verified-entry", durationMs: 26_000, claim: "SECONDS TO CHECK IN." },
  { id: "live-awareness", durationMs: 20_000, claim: "REAL-TIME ACCOUNTABILITY." },
  { id: "intelligence", durationMs: 24_000, claim: "FROM ARRIVAL TO ANSWERS." },
  { id: "pilot-close", durationMs: 18_000, claim: "APPROVE THE PILOT." },
] as const;
```

Write a 250–285 word narration in `script.ts` and mirror it in the Markdown review file. It must speak from Mid Consolutions directly to Flywheel, name only verified capabilities from the spec, and end with this exact sentence:

```text
Let Mid Consolutions launch Vendorly Gate at Flywheel Energy Spur—and measure what a smarter gate can do.
```

- [ ] **Step 4: Extend the validator with deterministic assertions**

Assert total duration equals `120_000`, word count is between 250 and 285, exactly six scene entries exist, the final sentence matches, and forbidden claims are absent:

```js
const FORBIDDEN_CLAIMS = ["guarantees safety", "SOC 2 certified", "eliminates all risk", "fully autonomous"];
```

- [ ] **Step 5: Run validation and typecheck**

Run:

```powershell
node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --script-only
pnpm --filter @workspace/vndrly-commercial run typecheck
```

Expected: PASS; total duration 120 seconds and narration word count within range.

- [ ] **Step 6: Commit**

```powershell
git add artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/campaign.ts artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/script.ts artifacts/vndrly-commercial/SCRIPT-MIDCON-FLYWHEEL-GATE.md artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs
git commit -m "feat(commercial): define Midcon Flywheel Gate campaign"
```

### Task 2: Build privacy-safe real-product capture fixtures

**Files:**
- Create: `artifacts/vndrly-commercial/scripts/fixtures/midcon-flywheel-gate.mjs`
- Create: `artifacts/vndrly-commercial/scripts/capture-midcon-flywheel-gate.mjs`
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/captures/.gitkeep`
- Modify: `artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs`

**Interfaces:**
- Produces: `installMidconFlywheelGateRoutes(page)` and five 1920×1080 PNG captures.
- Capture names: `staffed-entry.png`, `plate-ocr.png`, `live-roster.png`, `gate-log.png`, and `exports.png`.
- Uses fictional visitor `Jordan Reed`, company `Red Mesa Services`, plate `TX • 8LX231`, host `Casey Morgan`, and site `Flywheel Energy Spur`.

- [ ] **Step 1: Add failing fixture-policy checks**

Extend the validator to scan the fixture and capture script. Fail on `vndrly.ai`, `DATABASE_URL`, `SUPABASE_SERVER_KEY`, `storageState`, or any cookie-loading call. Require every API response to come from `page.route()` handlers.

- [ ] **Step 2: Run the policy check and verify it fails**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --capture-policy`

Expected: FAIL because the fixture and capture script do not exist.

- [ ] **Step 3: Implement deterministic synthetic API fixtures**

Export route installers that fulfill the current Gate endpoints with controlled data. Use these identities consistently:

```js
export const DEMO_CONTEXT = Object.freeze({
  vendor: { name: "Mid Consolutions", primaryColor: "#275F7A" },
  partner: { name: "Flywheel Energy", primaryColor: "#28769B" },
  site: { name: "Flywheel Energy Spur", siteCode: "SITE-B40D77D2" },
  visitor: {
    firstName: "Jordan",
    lastName: "Reed",
    company: "Red Mesa Services",
    plateState: "TX",
    vehiclePlate: "8LX231",
    hostName: "Casey Morgan",
    purpose: "Compressor inspection",
  },
});
```

No fixture may import environment files or make an unhandled network request.

- [ ] **Step 4: Implement the capture script**

Launch Chromium, reject every request not handled by a fixture or local asset, visit the local VNDRLY web app, set a synthetic authenticated context through intercepted auth responses, and capture the five named views at 1920×1080. Add a redaction assertion that searches rendered text for known canonical demo usernames and fails if any appear.

- [ ] **Step 5: Run the policy validator and a dry capture**

Run:

```powershell
node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --capture-policy
node artifacts/vndrly-commercial/scripts/capture-midcon-flywheel-gate.mjs --base-url http://127.0.0.1:5173 --dry-run
```

Expected: PASS; the dry run lists five captures and reports zero external requests.

- [ ] **Step 6: Generate and inspect captures**

Start the local VNDRLY frontend, run the capture script without `--dry-run`, then inspect every PNG for legibility, correct brand context, fictional data, and absence of browser chrome or debug UI.

- [ ] **Step 7: Commit**

```powershell
git add artifacts/vndrly-commercial/scripts/fixtures/midcon-flywheel-gate.mjs artifacts/vndrly-commercial/scripts/capture-midcon-flywheel-gate.mjs artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/captures artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs
git commit -m "feat(commercial): capture privacy-safe Gate product proof"
```

### Task 3: Create the campaign visual components and six scenes

**Files:**
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/components/BrandLockup.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/components/DeviceFrame.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/components/FloatingClaim.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/components/PilotMetric.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/ProblemScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/AnswerScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/VerifiedEntryScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/LiveAwarenessScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/IntelligenceScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/scenes/PilotCloseScene.tsx`
- Create: `artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate/MidconFlywheelGateCommercial.tsx`
- Modify: `artifacts/vndrly-commercial/src/App.tsx`

**Interfaces:**
- `DeviceFrame({ src, alt, emphasis }: { src: string; alt: string; emphasis?: "desktop" | "tablet" | "phone" })`.
- `FloatingClaim({ children, tone }: { children: React.ReactNode; tone: "flywheel" | "midcon" | "amber" })`.
- `PilotMetric({ label, value }: { label: string; value: string })`.
- `MidconFlywheelGateCommercial` consumes the campaign manifest and renders exactly six timed scenes.

- [ ] **Step 1: Add static scene-validation rules**

Extend the validator to require all six scene imports, all five capture filenames, the three palette values, and the exact pilot CTA. Fail if a scene contains more than 18 words of simultaneous floating copy.

- [ ] **Step 2: Run and verify the scene validator fails**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --scenes`

Expected: FAIL because scene components are absent.

- [ ] **Step 3: Build shared visual primitives**

Use the existing Framer Motion dependency. Keep all campaign colors in the manifest and pass them to components rather than duplicating hex values. Device frames must preserve a 16:9 screenshot without cropping important controls and include accessible `alt` text in preview mode.

- [ ] **Step 4: Build scenes 1–3**

Implement the operational problem, Mid Consolutions answer, and verified-entry scenes. Scene 3 must visibly show voice entry, plate OCR, `TX • 8LX231`, host, purpose, and geofence confirmation across the approved capture sequence.

- [ ] **Step 5: Build scenes 4–6**

Implement live awareness, operational intelligence, and the pilot close. The final scene must show three pilot measures: `Check-in time`, `Live visibility`, and `Reporting quality`.

- [ ] **Step 6: Add campaign routing without replacing the existing commercial**

In `App.tsx`, select the new campaign only when the URL contains `?campaign=midcon-flywheel-gate`; otherwise render the current `VideoTemplate` unchanged.

```tsx
const campaign = new URLSearchParams(window.location.search).get("campaign");
return campaign === "midcon-flywheel-gate"
  ? <MidconFlywheelGateCommercial />
  : <VideoTemplate />;
```

- [ ] **Step 7: Validate and build**

Run:

```powershell
node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --scenes
pnpm --filter @workspace/vndrly-commercial run typecheck
pnpm --filter @workspace/vndrly-commercial run build
```

Expected: PASS with no change to the default commercial route.

- [ ] **Step 8: Commit**

```powershell
git add artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate artifacts/vndrly-commercial/src/App.tsx artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs
git commit -m "feat(commercial): animate Flywheel Gate campaign"
```

### Task 4: Source and approve field footage and brand assets

**Files:**
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/assets.json`
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/footage/README.md`
- Modify: `artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs`

**Interfaces:**
- Produces an asset manifest array with `id`, `kind`, `path`, `sourceUrl`, `license`, `licenseEvidence`, `approved`, and `usedInScenes`.
- Scene components reference assets by manifest ID, not ad hoc filenames.

- [ ] **Step 1: Add failing manifest validation**

Require every non-repository asset to include a source URL, named license, local license-evidence path, approval flag, and at least one scene use. Reject files with no provenance record.

- [ ] **Step 2: Run and verify the manifest check fails**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --assets`

Expected: FAIL because the manifest is absent.

- [ ] **Step 3: Inventory repository brand assets**

Register the existing Flywheel and Mid Consolutions pill, button, and AskV treatments. Record them as repository-owned assets with their exact paths. Select the clearest approved logo files available from organization branding; if only URL-backed logos exist, download copies only after confirming authorization and record the source.

- [ ] **Step 4: Research licensed field footage**

Collect candidates for exactly four needs: gate/truck arrival, field crew at work, active rig or production site, and wide Flywheel-style field context. Prefer footage with visible safe practices, no conflicting company marks, and no impossible equipment behavior. Record license evidence before importing any clip.

- [ ] **Step 5: Transcode approved clips**

Normalize each approved clip to H.264, 1920×1080, 30 fps, muted audio, and scene-specific lengths. Use filenames `gate-arrival.mp4`, `field-crew.mp4`, `active-site.mp4`, and `site-wide.mp4`.

- [ ] **Step 6: Validate and visually review**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --assets`

Expected: PASS with four approved, provenance-complete field clips and all brand assets resolved.

- [ ] **Step 7: Commit only assets whose licenses permit repository storage**

```powershell
git add artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/assets.json artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/footage/README.md artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs
git commit -m "docs(commercial): record Flywheel campaign asset provenance"
```

Keep externally licensed binaries outside Git when their license or size requires it; the manifest must still record the expected local delivery path.

### Task 5: Record narration, captions, music, and sound design

**Files:**
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/voiceover.wav`
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/music.wav`
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/CREDITS.md`
- Create: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/captions.vtt`
- Modify: `artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/assets.json`
- Modify: `artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs`

**Interfaces:**
- Produces 48 kHz WAV narration and music, plus WebVTT captions spanning 0:00–2:00.
- Voiceover follows the exact approved script; pronunciation notes force `VNDRLY` to be spoken as `Vendorly`.

- [ ] **Step 1: Add audio and caption validation**

Use `ffprobe` from the validator to require 48 kHz audio, voiceover length of 115–125 seconds, and music at least as long as voiceover. Parse WebVTT to require monotonic cues, no overlaps, and a final cue ending no later than 120 seconds.

- [ ] **Step 2: Generate a scratch narration for timing review**

Use the approved calm, authoritative male field-operations style. Do not purchase or publish a paid voice asset without the user’s explicit approval at execution time. Normalize spoken pacing so each scene fits its manifest duration with at least 500 ms of visual breathing room.

- [ ] **Step 3: Obtain narration approval before final audio**

Present the scratch narration for review. Confirm pronunciation of Vendorly, Mid Consolutions, Flywheel Energy, geofence, and Flywheel Energy Spur before creating the final track.

- [ ] **Step 4: Select licensed music and produce captions**

Choose restrained industrial/modern music without vocals. Record title, creator, license, source, and evidence in `CREDITS.md` and `assets.json`. Generate captions directly from the approved script, then manually align cue boundaries to narration.

- [ ] **Step 5: Validate audio package**

Run: `node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --audio`

Expected: PASS; narration, music, captions, and credits are complete and within duration limits.

- [ ] **Step 6: Commit metadata and captions; include binaries only when permitted**

```powershell
git add artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/CREDITS.md artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/captions.vtt artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/assets.json artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs
git commit -m "feat(commercial): add Flywheel narration and captions"
```

### Task 6: Extend deterministic video export for this campaign

**Files:**
- Modify: `artifacts/vndrly-commercial/scripts/export-video.mjs`
- Modify: `artifacts/vndrly-commercial/package.json`
- Create: `artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs`

**Interfaces:**
- Adds `--campaign midcon-flywheel-gate` to export modes.
- Produces `artifacts/vndrly-commercial/dist/video/midcon-flywheel-vendorly-gate.mp4`.
- Preserves current default output `vndrly-commercial.mp4` when no campaign flag is provided.

- [ ] **Step 1: Write a failing export-contract test**

Test that the campaign resolves to six scenes, 120 seconds, two chunks no longer than 70 seconds, the campaign query parameter, and the campaign-specific output filename. Also assert the default export configuration is unchanged.

- [ ] **Step 2: Run and verify failure**

Run: `node artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs`

Expected: FAIL because campaign export selection is not implemented.

- [ ] **Step 3: Refactor export configuration without changing capture behavior**

Introduce a configuration map:

```js
const EXPORT_CAMPAIGNS = {
  default: { query: "", durations: DEFAULT_DURATIONS, output: "vndrly-commercial.mp4" },
  "midcon-flywheel-gate": {
    query: "campaign=midcon-flywheel-gate",
    durations: [15_000, 17_000, 26_000, 20_000, 24_000, 18_000],
    output: "midcon-flywheel-vendorly-gate.mp4",
  },
};
```

Build capture URLs with `URLSearchParams` so `campaign`, `capture`, and `startScene` coexist correctly.

- [ ] **Step 4: Add the campaign export script**

Add:

```json
"export:midcon-flywheel-gate": "node scripts/export-video.mjs --campaign midcon-flywheel-gate all"
```

Keep the existing `export:video` command unchanged.

- [ ] **Step 5: Run contract checks, typecheck, and build**

Run:

```powershell
node artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs
pnpm --filter @workspace/vndrly-commercial run typecheck
pnpm --filter @workspace/vndrly-commercial run build
```

Expected: PASS; both campaign and default export configurations resolve.

- [ ] **Step 6: Commit**

```powershell
git add artifacts/vndrly-commercial/scripts/export-video.mjs artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs artifacts/vndrly-commercial/package.json
git commit -m "feat(commercial): export Midcon Flywheel Gate film"
```

### Task 7: Produce the review render and perform visual QA

**Files:**
- Create: `artifacts/vndrly-commercial/dist/video/midcon-flywheel-vendorly-gate.mp4` (generated, do not commit unless repository policy explicitly permits)
- Create: `artifacts/vndrly-commercial/dist/video/midcon-flywheel-vendorly-gate-contact-sheet.jpg` (generated review artifact)
- Create: `artifacts/vndrly-commercial/reviews/midcon-flywheel-gate-review.md`

**Interfaces:**
- Consumes all approved scene, capture, footage, audio, caption, and export assets.
- Produces a review MP4 and a completed QA record.

- [ ] **Step 1: Run all pre-export gates**

Run:

```powershell
node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --all
node artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs
pnpm --filter @workspace/vndrly-commercial run typecheck
pnpm --filter @workspace/vndrly-commercial run build
```

Expected: all commands pass before rendering begins.

- [ ] **Step 2: Export the review film**

Run: `pnpm --filter @workspace/vndrly-commercial run export:midcon-flywheel-gate`

Expected: a 1920×1080 H.264 MP4 with 30 fps video and AAC audio.

- [ ] **Step 3: Validate the rendered file**

Use `ffprobe` to assert:

```text
duration: 115–125 seconds
video: 1920×1080, H.264, 30 fps, yuv420p
audio: AAC, 48 kHz, stereo
```

Generate a contact sheet with one frame every ten seconds and inspect for blank frames, clipped titles, incorrect colors, unreadable screens, private data, and transition discontinuities.

- [ ] **Step 4: Complete content QA**

In the review document, record a pass or correction for every spec acceptance check. Explicitly verify that all product claims are visible, all demo identities are fictional, every external asset has license evidence, captions remain inside safe areas, and the final pilot CTA is held for at least four seconds.

- [ ] **Step 5: Present the review render to the user**

Provide the MP4 and contact sheet for review. Record requested revisions by scene and timestamp; do not overwrite the first review render.

- [ ] **Step 6: Commit the QA record**

```powershell
git add artifacts/vndrly-commercial/reviews/midcon-flywheel-gate-review.md
git commit -m "docs(commercial): review Flywheel Gate pitch render"
```

### Task 8: Apply approved revisions and package the final commercial

**Files:**
- Modify: campaign files identified by the review notes.
- Create: `artifacts/vndrly-commercial/dist/video/midcon-flywheel-vendorly-gate-final.mp4` (generated final artifact)
- Create: `artifacts/vndrly-commercial/dist/video/midcon-flywheel-vendorly-gate-final.vtt`
- Create: `artifacts/vndrly-commercial/deliverables/midcon-flywheel-gate-manifest.md`

**Interfaces:**
- Produces the final presentation MP4, standalone captions, and a manifest listing duration, resolution, checksum, source commit, license inventory, and approval date.

- [ ] **Step 1: Translate approved review notes into scene-specific changes**

Each change must name the scene, visible issue, exact replacement, and validation method. Do not make unrelated product or commercial-framework changes.

- [ ] **Step 2: Apply and validate revisions**

Run focused validation for each modified scene, then rerun `--all`, typecheck, build, and export-contract checks.

- [ ] **Step 3: Export the final film to a new filename**

Never overwrite the review render. Export the approved cut as `midcon-flywheel-vendorly-gate-final.mp4` and copy the approved WebVTT captions beside it.

- [ ] **Step 4: Run final acceptance checks**

Verify media properties, visual contact sheet, audio levels, captions, brand spelling, fictional data, license manifest, product claims, and the Flywheel Energy Spur CTA. Calculate a SHA-256 checksum and include it in the delivery manifest.

- [ ] **Step 5: Commit source and manifest, not restricted binaries**

```powershell
git add artifacts/vndrly-commercial/src/campaigns/midcon-flywheel-gate artifacts/vndrly-commercial/scripts artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate artifacts/vndrly-commercial/deliverables/midcon-flywheel-gate-manifest.md
git commit -m "feat(commercial): finalize Midcon Flywheel Gate pitch"
```

- [ ] **Step 6: Deliver without publishing**

Provide the local final MP4, captions, and delivery manifest for the user. Do not publish, email, upload externally, or distribute the commercial without a separate explicit instruction.

---

## Final Verification Commands

```powershell
node artifacts/vndrly-commercial/scripts/validate-midcon-flywheel-gate.mjs --all
node artifacts/vndrly-commercial/scripts/test-midcon-flywheel-export.mjs
pnpm --filter @workspace/vndrly-commercial run typecheck
pnpm --filter @workspace/vndrly-commercial run build
```

Expected result: all checks pass, the default VNDRLY commercial still builds, the new campaign resolves only through its explicit campaign selector, and no production data or unauthorized asset is present.
