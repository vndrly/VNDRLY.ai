ALTER TABLE work_hub_checklist_instances ADD COLUMN IF NOT EXISTS ticket_id integer REFERENCES tickets(id);
CREATE UNIQUE INDEX IF NOT EXISTS work_hub_checklist_instances_ticket_template_uidx ON work_hub_checklist_instances (template_id, ticket_id) WHERE ticket_id IS NOT NULL;
