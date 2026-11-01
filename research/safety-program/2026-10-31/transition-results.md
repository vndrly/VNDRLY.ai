# Local safety-score transition — October 31, 2026

Implemented the authorized transition and supporting Library connection. This is not completion of the entire future evidence-review/appeals/renewal program and is not a production application release.

- New maturity calculation uses the approved six weights and credit levels; incident counts and fleet-compliance scores do not contribute to it.
- MidCon has no maturity assessment credit and displays incomplete. No legacy score was imported.
- Existing CompanyGo fixture identities were checked before adding example category assessments: GasGo 76.25, FieldGo 63.75, FleetGo 87.5, GateGo 51.25.
- Obsolete stored fleet score history/Partner preview fields were removed from one configuration. Operational evidence, credentials, incidents, company identities, and assignments were retained.
- Visible demo labels were removed at John's explicit correction. Internal fixture provenance remains separate from real verified evidence.
- Marketplace discovery now takes its safety input from maturity, retaining the existing 20% ranking weight. Eligibility remains separate.
- Web and mobile safety page/card sources use the maturity endpoint.
- Published 24 original program-level resources per company for the four CompanyGo organizations and MidCon: six categories, each with a program template, evidence form, preparation training, and evidence guide. These incorporate the 59-family research inventory and public references. They are not 236 completed specialist courses/procedures. No assignments or score credit were created by publishing resources.
- Each score category links to its four actual organization-owned Library items. Resource text preserves paragraphs and public references are clickable.
- Login-page dark-panel heading and body text are white. PIN handling now reports a temporary server problem rather than a raw JSON parsing error on empty responses. Passwords and PINs were not changed.

## Observed verification

- CompanyGo login and maturity API responses: HTTP 200 for all four organizations, expected scores, 24 resource links each.
- Authenticated browser: GateGo 51.25/100, no visible demo/synthetic labels, 24 links, successful navigation to the matching published Library resource.
- Login hero heading computed color: rgb(255, 255, 255).
- PIN status endpoint: HTTP 200, configured. The user's actual PIN value was not tested.
- Focused tests: 19 API maturity/marketplace tests, 2 mobile score-screen tests, and 3 PIN tests passed. Locale parity passed.
- Web-wide typecheck was attempted and reports errors outside these score changes, including generated marketplace types and site-location request types. It is not reported as passing.
- Local startup check reported web 5173, API 8080, mobile preview 8081 and proxy 8099 ready from the canonical checkout.

Database writes used the configured shared Supabase instance; application changes were verified on localhost, not deployed to the public web/API or shipped to iOS.
