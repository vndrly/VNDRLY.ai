import { useMemo } from "react";
import { FormCampaignSummarySchema } from "@workspace/api-zod";
import { z } from "zod/v4";
import { useCampaign } from "./form-campaigns/use-campaign";

const PollListSchema = z.object({ campaigns: z.array(FormCampaignSummarySchema) });
export type PollSummary = z.infer<typeof FormCampaignSummarySchema>;

export function usePollCampaigns(enabled = true) {
  const api = useCampaign("/form-campaigns", value => PollListSchema.parse(value), enabled);
  const polls = useMemo(() => api.data?.campaigns.filter(campaign => campaign.kind === "poll" || campaign.kind === "acknowledgement"), [api.data]);
  return { ...api, polls };
}
