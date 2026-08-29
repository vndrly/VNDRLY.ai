# Mid Consolutions → Flywheel Energy VNDRLY.ai Gate final-candidate QA

**Status:** Ready for whole-video user review; not published

**Media:** `dist/video/midcon-flywheel-vndrly-ai-gate-final-candidate.mp4`

The user selected Kokoro `am_fenrir` after reviewing three equal-loudness American male samples containing the campaign's important names and terminology. The final-candidate narration uses the exact approved 287-word script. Visible branding remains `VNDRLY.ai`; speech preprocessing alone produces “Vendor-ly.”

Final review corrected the controlled Word/PDF export source from stale `VNDRLY Gate Log` to exact `VNDRLY.ai Gate Log`. The privacy-safe capture was regenerated from the real export flow with zero external responses; both the web unit test and campaign capture regression reject the stale title.

## Verification

| Check | Result |
|---|---|
| Narrator | PASS — Kokoro `am_fenrir`, user-selected, Apache-2.0 provenance and hashes recorded |
| Timeline | PASS — six scene windows `[15, 17, 26, 20, 24, 18]`, exactly 5,760,000 source-audio frames at 48 kHz |
| Breathing room | PASS — 750 ms silent tail in every scene (minimum required: 500 ms) |
| Captions | PASS — 30 exact-copy cues aligned to recorded speech windows and contained inside scene-safe regions |
| Big-screen format | PASS — H.264 High, 1920×1080, 30 fps, yuv420p; AAC LC 48 kHz stereo |
| A/V duration | PASS — container/audio 119.893333 s; video 119.833333 s; 0.060000 s delta |
| Mix | PASS — −24.8 LUFS integrated, 3.8 LU range, −7.6 dBFS true peak; no clipping |
| Campaign content | PASS — six scenes, exact logos/spelling including `VNDRLY.ai Gate Log`, current Gate microphone, 12 fictional vehicle records, privacy firewall, footage licensing, and exact pilot CTA |
| Visual inspection | PASS — contact, transition-boundary, and caption-safe sheets show no clipped lockup, stale brand, private data, or unsafe text placement |
| Production checks | PASS — campaign validators, export contract, typecheck, and production build |

Final-candidate SHA-256: `f915b6bcc036e0771f7eacf284a92c7a76bb2ca67d75616ea94ed4de7e767c47` (28,416,747 bytes).

The previous review MP4 remains untouched. No media was published or pushed.
