import type { Anthropic } from "@workspace/integrations-anthropic-ai/sdk";
import { capabilityInputContract } from "./input-contracts";

export interface ImplementationACapabilityTool {
  name: string;
  description: string;
  input_schema: Anthropic.Tool["input_schema"];
  mutating: boolean;
  confirmation: "none" | "required";
  roles: ("admin" | "partner" | "vendor" | "field_employee")[];
  authorityCapability: "directory.read" | "schedule.manage" | "export.read" | "location.read" | "events.subscribe" | "operations.display.view";
}

const objectSchema = (properties: Record<string, unknown> = {}): Anthropic.Tool["input_schema"] => ({ type: "object", properties, additionalProperties: true });

export function capabilityTools(domain: string, noun: string, authorityCapability: ImplementationACapabilityTool["authorityCapability"], roles: ImplementationACapabilityTool["roles"]): ImplementationACapabilityTool[] {
  const tools: ImplementationACapabilityTool[] = [
    { name: `query_${domain}`, description: `Read authorized ${noun}.`, input_schema: objectSchema(), mutating: false, confirmation: "none", roles, authorityCapability },
    { name: `prepare_${domain}_action`, description: `Read current authorized ${noun} context: observation only. This GET does not register a pending action or return an approval receipt. To prepare a requested change for review, call confirm_${domain}_action with its exact target and values.`, input_schema: objectSchema({ action: { type: "string" } }), mutating: false, confirmation: "none", roles, authorityCapability },
    { name: `confirm_${domain}_action`, description: `For a requested ${noun} change, first call this tool with exact authorized target, values and a fresh operationId UUID to register the server-owned pending preview; this first call does not execute the change. Show the returned preview and ask for a later explicit Confirm or Cancel. Only after that later explicit Confirm reuse the exact prepared arguments; the server enforces approval and executes. Do not invent a preparation receipt or supply confirmation authority.`, input_schema: objectSchema({ operationId: { type: "string" }, confirmed: { type: "boolean", const: true } }), mutating: true, confirmation: "required", roles, authorityCapability },
  ];
  return tools.map(tool => ({ ...tool, input_schema: capabilityInputContract(domain, tool.name.startsWith("query_") ? "query" : tool.name.startsWith("prepare_") ? "prepare" : "confirm") ?? tool.input_schema }));
}
