# Site Security service naming

John's correction, December 13, 2026: the service and service category are
**Site Security**, replacing the old service title **Gatekeeping** and category
**Gate Operations**. Existing test tickets are corrected in place, never deleted
and recreated for this naming change.

Keep ticket numbers, work-type IDs, canonical service ID, supplier capability
IDs, rates, AFE/site assignments, proof and historical audit evidence intact.
The legacy canonical code `gatekeeping` is an internal identity/search alias;
it does not determine the displayed service title. Legacy and current names
must both retain SiteCom staffing eligibility and gate-specific ticket behavior.
Keep “gate,” “gatekeeping” and related expressions as search synonyms resolving
to this same service. Vendor catalog search includes mapped aliases and service
descriptions; display titles must still say Site Security.

New work-type writes and catalog imports normalize the legacy service title and
category. Imported original bytes and source identifiers remain unmodified.
SiteCom operational startup uses the Site Security category. Do not reuse old
service labels from fixtures or historical tickets as the current catalog name.

This terminology change does not rename physical gates, user roles, technical
route names or immutable training-program identifiers.
