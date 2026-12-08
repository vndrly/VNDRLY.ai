using System;
using System.Collections.Generic;

// Only a structured canonical receipt ends a Gate task. Narration and reviews
// never authorize discarding the current task's context.
internal static class GateTaskCompletion
{
    internal static bool Verified(Dictionary<string, object> result)
    {
        if (result == null) return false;
        object ok, pending, review, proof, action;
        if (!result.TryGetValue("ok", out ok) || !true.Equals(ok) ||
            result.TryGetValue("pending", out pending) && true.Equals(pending) ||
            result.TryGetValue("requiresConfirmation", out review) && true.Equals(review) ||
            !result.TryGetValue("verification", out proof) || !"canonical_readback".Equals(proof)) return false;
        if (!result.TryGetValue("completedAction", out action)) result.TryGetValue("action", out action);
        return "visitor_checked_in".Equals(action) || "visitor_checked_out".Equals(action);
    }
}
