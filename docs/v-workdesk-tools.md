# V work desk: tools and first release

V runs inside the existing VNDRLY ChatGPT plugin. The server remains the authority for identity, active company, module/site access and consent. The lists below inventory capability declarations, not a promise that every role receives every tool. Discovery filters them again; exact operational permission is checked on execution.

## Interactive entry

- `v_open_workdesk`: new full work desk; omit `view` to choose an authorized starting view.
- `v_show_workspace`: existing compact/legacy views remain compatible.
- `v_connection_context`: connection facts only; not proof of site access.
- `v_action_status`: recover an original operation before any retry.

Gate: select an authorized site and gate, inspect sourced records/counts and incoming runs. Work Hub: workday, tasks, calendar, notifications, library and own assignments. VNDRLY/U: read the exact assigned training and saved progress; never infer completion or fabricate answers.

The embedded desk filters loaded records only, shows current granted tools, supports host-approved expansion, and leaves ChatGPT in charge of conversation and voice. Opening a view does not perform business mutations.

## Boundaries for this release

No new database schema, elevated grants, customer impersonation, cross-company memory, AI training pipeline, mobile build or public demonstration data is introduced. Support delegation and improvement memory remain future scoped work.

## Read and preparation helpers

### `fleet:read`

Explicitly authorized Fleet company, runs, stops, loads, inspection reports and dispatch context

- `query_fleet_service_templates`
- `query_fleet_monitoring_rules`
- `query_fleet_assignment_delivery`
- `query_fleet_details`
- `query_fleet_rig_packages`
- `query_fleet_run_orders`
- `query_fleet_activity_commercial_review`
- `query_fleet_compliance_subjects`
- `query_fleet_retained_sources`
- `query_fleet_retained_work`
- `query_fleet_worker_day`
- `query_fleet_compliance_policy`
- `query_fleet_policy_impact`
- `query_fleet_billing_options`
- `query_fleet_inventory`
- `query_fleet_inventory_detail`
- `query_fleet_ticket_plan`
- `query_fleet_location_history`
- `query_fleet_commercial_settings`
- `recommend_fleet_destinations`
- `query_fleet_driver_availability`
- `query_fleet_review_packet`
- `query_fleet_equipment_replacements`
- `query_fleet_cargo_transfers`
- `query_fleet_evidence`
- `query_fleet_run_eta`
- `query_fleet_support`
- `query_fleet_site_activity`
- `query_fleet_gate_observations`
- `query_fleet_report`
- `query_fleet_saved_views`
- `query_fleet_maintenance`
- `query_fleet_settings`
- `query_fleet_capabilities`
- `query_fleet_briefing`
- `query_fleet_runs`
- `query_fleet_run_detail`
- `query_fleet_resources`
- `query_fleet_home`
- `query_fleet_yard_orders`
- `query_fleet_custody`
- `query_fleet_yard_operation`
- `query_fleet_custody_operation`
- `query_fleet_compliance_score`

### `marketplace:read`

Authorized service matches, partner demand, vendor comparisons and job offers

- `search_marketplace_services`
- `query_marketplace_demand`
- `query_marketplace_capabilities`
- `compare_marketplace_vendors`
- `explain_marketplace_match`
- `query_marketplace_job_offers`
- `prepare_marketplace_capability`

### `invitations:read`

Vendor administrator invitation enrollment and delivery status

- `query_account_invitations`
- `prepare_account_invitations_action`

### `workforce:read`

Authorized staffing coverage, field roster and assignment status

- `query_workforce_coverage`
- `prepare_workforce_coverage_action`
- `query_ticket_assignment_candidates`

### `tickets:read`

Assigned tickets, work details, and proof

- `lookup_open_tickets`
- `query_tickets`
- `query_ticket_detail`
- `query_ticket_proof_packet`
- `query_ticket_crew`
- `query_ticket_labor`
- `query_ticket_notes`
- `query_work_type_history`
- `query_flagged_tickets`
- `query_ticket_logged_miles`
- `query_ticket_mileage_audit`

### `sites:read`

Authorized sites and operational status

- `query_company_operations`
- `query_site_locations`
- `lookup_site_detail`
- `lookup_site_operational_status`

### `crew:read`

Authorized crew locations, routes, GPS trails, and ETA

- `query_gate_coverage_map`
- `query_field_trips`
- `query_field_trip_eta`
- `prepare_field_trips_action`
- `query_live_crew`
- `lookup_crew_member_status`
- `query_crew_eta`
- `query_crew_route_summary`
- `query_gps_trail`
- `query_ticket_route_eta`
- `lookup_map_origin`
- `estimate_driving_route`

### `finance:read`

Authorized invoices, payment status, accounting status, and reports

- `query_gate_daily_billing`
- `query_ticket_invoice_candidates`
- `lookup_open_invoices`
- `query_invoice_summary`
- `query_invoices`
- `query_invoice_lines`
- `query_ar_aging`
- `query_revenue_summary`
- `query_crew_cost`
- `lookup_ticket_payment_status`
- `lookup_accounting_connection`
- `query_sales_tax_by_state`
- `query_nec1099_summary`
- `query_1099_k_summary`
- `query_1099_misc_summary`

### `catalog:read`

Catalog, Hotlist, approvals, certifications, and company contacts

- `query_hotlist_jobs`
- `query_hotlist_bids`
- `query_vendor_catalog`
- `query_partner_approvals`
- `query_certifications`
- `lookup_org_contacts`

### `safety:read`

Authorized safety events, safety metrics, and dictated drafts

- `query_safety_events`
- `lookup_safety_metrics`
- `query_incident_response`
- `prepare_incident_response_action`
- `draft_safety_report`

### `onboarding:read`

Your permitted onboarding progress

- `lookup_user_progress`

### `operations:read`

Authorized notifications, attention items, assets, subscriptions, and operating metrics

- `get_stock_quote`
- `get_crude_oil_price`
- `deep_link_to`
- `query_notifications`
- `query_attention_briefing`
- `query_vendor_performance`
- `query_field_metrics`
- `query_asset_custody`
- `query_asset_transfer_recipients`
- `query_asset_identifier_claims`
- `query_asset_identifier_review_queue`
- `prepare_asset_custody_action`
- `query_worker_subscriptions`
- `prepare_worker_subscriptions_action`
- `query_operations_displays`
- `prepare_operations_displays_action`

## Confirmation-bound changes

### `fleet:inventory`

Prepare Fleet Inventory pool creation, enrollment and metadata edits with current Fleet Manager and Inventory authority; no custody or Detail assignment

- `create_fleet_inventory_asset`
- `enroll_fleet_inventory_asset`
- `edit_fleet_inventory_asset`

### `company:settings`

Prepare company administrator Field/Fleet/Gate category changes for explicit approval

- `set_company_operations`

### `fleet:maintenance`

Prepare Fleet Manager maintenance and explicitly permitted hold release; no physical certification

- `manage_fleet_maintenance`
- `report_fleet_defect`

### `fleet:admin`

Prepare current company administrator Fleet settings and explicit role grants

- `manage_fleet_settings`

### `fleet:dispatch`

Prepare explicitly authorized Fleet dispatch actions

- `save_fleet_service_template`
- `create_fleet_ticketed_run`
- `act_on_fleet_ticketed_run`
- `edit_fleet_ticketed_draft`
- `save_fleet_monitoring_rule`
- `save_fleet_detail`
- `save_fleet_rig_package`
- `save_fleet_run_order`
- `save_fleet_ticket_plan`
- `save_fleet_destination`
- `record_fleet_driver_availability`
- `prepare_fleet_equipment_replacement`
- `cancel_fleet_equipment_replacement`
- `prepare_fleet_cargo_transfer`
- `complete_fleet_cargo_transfer`
- `cancel_fleet_cargo_transfer`
- `edit_fleet_draft`
- `manage_fleet_run`
- `set_fleet_preferences`
- `manage_fleet_saved_view`
- `reconcile_fleet_gate_visit`

### `fleet:run`

Prepare own assigned Fleet acknowledgement, inspection, stops, load/delivery and closeout

- `create_fleet_ticketed_run`
- `act_on_fleet_ticketed_run`
- `record_fleet_quantity`
- `accept_fleet_equipment_replacement`
- `acknowledge_fleet_cargo_source`
- `acknowledge_fleet_cargo_recipient`
- `report_fleet_defect`
- `acknowledge_fleet_assignment`
- `transition_fleet_run`
- `set_fleet_preferences`
- `manage_fleet_saved_view`
- `reconcile_fleet_gate_visit`

### `fleet:yard`

Prepare explicitly authorized Yard Order assignment, start, and report actions

- `manage_fleet_yard_order`

### `fleet:custody`

Prepare an actual VNDRLY physical custody observation by an authorized Yard worker or Driver/self-dispatch worker

- `record_fleet_custody`

### `fleet:billing`

Prepare office finalization and submission of fully reviewed Fleet billing tickets; no approval or payment

- `approve_fleet_rate_agreement`
- `record_fleet_workday_adjustment`
- `review_fleet_quantities`
- `resolve_fleet_activity_price`
- `review_fleet_activity_charges`
- `adjust_fleet_reviewed_charge`
- `submit_fleet_reviewed_ticket`
- `review_fleet_compliance_source`
- `record_fleet_compliance_facts`
- `adopt_fleet_compliance_requirement`
- `reconcile_fleet_retained_work`
- `finalize_fleet_ticket`

### `fleet:policy`

Prepare explicit future partner compliance enforcement changes with impact review; current partner administrator only

- `activate_fleet_compliance_policy`

### `fleet:review`

Prepare Fleet Manager closeout review; no ticket or financial approval

- `review_fleet_closeout`

### `finance:write`

Prepare authorized canonical invoice drafts or ticket payment records; never transfer money

- `configure_gate_daily_billing`
- `invoice_gate_post`
- `prepare_ticket_invoices`
- `record_ticket_payment`
- `reverse_ticket_payment_record`

### `marketplace:write`

Prepare exact capabilities, service radii, partner rates and job offers for authenticated approval

- `confirm_marketplace_capability`
- `confirm_marketplace_service_area`
- `confirm_marketplace_rate`
- `confirm_marketplace_job_offer`
- `confirm_marketplace_job_offer_action`

### `workforce:write`

Prepare authorized shift assignments, acknowledgements, and coverage evaluation or escalation

- `confirm_workforce_coverage_action`

### `trips:write`

Prepare authorized trip start, pause, driver resume, completion, or one approval-device location update; never start a device collector

- `confirm_field_trips_action`

### `safety:write`

Prepare authorized incident response, acknowledgement, evidence, escalation, and closure

- `confirm_incident_response_action`

### `subscriptions:write`

Prepare employee subscription records and assignments under company employee-management authority

- `confirm_worker_subscriptions_action`

### `assets:write`

Prepare authorized asset creation, checkout, return, transfer, condition, and hold changes

- `confirm_asset_custody_action`

### `invitations:write`

Prepare vendor administrator account invitation creation, resends, and revocation

- `confirm_account_invitations_action`

### `onboarding:write`

Prepare your onboarding field changes and completion for authenticated approval

- `start_onboarding`
- `set_onboarding_field`
- `complete_onboarding_step`
- `finalize_onboarding`

### `tickets:write`

Prepare authorized ticket creation, edits, assignments, acknowledgements, line items, lifecycle changes, and role-appropriate review

- `manage_ticket_record`
- `acknowledge_ticket_assignment`
- `schedule_ticket_crew`
- `set_ticket_flag`
- `post_ticket_comment`
- `set_ticket_lifecycle`
- `close_ticket_for_review`

### `operations:write`

Prepare notification read status and authorized saved Operations Display monitor routing, meeting-room view or revocation; no pairing or physical-display proof

- `mark_notifications_read`
- `confirm_operations_displays_action`

## Publication evidence

Implementation and focused authorization/UI checks are separate from API deployment, OpenAI tool review, plugin submission, review approval and public availability. Record observed results in `.local/v-workdesk-release.json`. Preserve the existing public publisher and private package identities.
