# Safety Library publication and requirement links

The 236 original resources are published through the existing company-owned Library records. All 155 existing company Libraries have 59 requirement families with four resource types each. The import verified 36,580 resource copies. The 24 category directories per company link the family resources from the existing safety-resource entry points.

## Update and verification path

- Publish using `corepack pnpm --filter @workspace/scripts exec tsx publish-safety-family-resources.ts --apply`.
- Verify using `node scripts/verify-safety-family-resources.mjs`. This authenticates directly to the Library API and verifies the resource counts, representative authored content and all 236 directory link targets locally and online.
- Optional rendered-page evidence is a separate `--ui` check. It does not determine whether publication happened or whether API verification passed.

**PIN setup has no role in publication or API verification.** Neither script requires, creates, changes or verifies an admin PIN. A browser PIN prompt is not an update failure, an approval requirement or evidence that publishing is blocked. Do not alter account/PIN settings to run these updates. Report publication/API evidence and browser evidence separately.

## Recorded evidence

- `publication.json`: 155 company Libraries; 236 resources and 236 links per Library; zero assignments and zero maturity credit awarded by the import.
- `rendered-verification.json` and screenshots: authenticated local and live Library pages inspected using an existing account. Both list the 236 resources and resolve all 236 directory targets across 59 families.
- `api-verification.json`: separate API-only verification report on subsequent default runs.

The direct per-requirement safety-page view is implemented locally for web/mobile and the local API exposes 59 requirements/236 links. The live API does not yet expose that new safety-maturity response; live requirement links are available through the published Library category directories. No web/API release is claimed by this publication.

## Code and validation

The shared catalog defines 59 family IDs, categories and applicability. Resource metadata records family, type, source version and SHA-256. Company scoping stays enforced by Library authority. Forms are native structured Library forms, training is native lessons/checkoff/quiz content, and evidence examples retain their synthetic labels. Completion never writes maturity credit.

Focused API, web and mobile checks passed (11 tests). Shared schema build, API typecheck and API build passed. The broader web typecheck reports marketplace/client and site-location contract errors outside these Library changes; it is not reported as passing. No destructive database changes, assigned records or scores were made by this import.
