using System;
internal static class GateIntentRouting
{
    internal static string Outcome(string name, string form, string control, string message)
    {
        return name == "prefill_gate_visit" || (name == "prefill_draft" && form == "gate-create") ||
            (name == "focus_control" && (control == "save-check-in" || control.StartsWith("gate-create-", StringComparison.Ordinal)))
            ? message : null;
    }
    internal static bool IsGateWorkspacePath(string path)
    {
        var value = (path ?? "").Split('?', '#')[0].TrimEnd('/');
        return value == "/gate/map" || value == "/gate" || value == "/site-security" || value == "/work-hub/site-security";
    }
    internal static bool UsesWeb(string name, string form, string screen, string control, bool gateOpen)
    {
        return name == "prefill_gate_visit" || (name == "prefill_draft" && form == "gate-create") ||
            (name == "open_screen" && screen == "gate-map") ||
            (name == "focus_control" && gateOpen);
    }
}
