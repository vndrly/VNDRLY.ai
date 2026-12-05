using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.WebSockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class AskVNavigationIntent
{
    internal static AskVNavigationIntent LiveRequest() { return new AskVNavigationIntent { Action = "live", Target = "", Choice = "" }; }
    private const string Tool = "route_vwin_request";
    private static readonly string[] Actions = {
        "calendar month", "calendar week", "calendar day", "calendar previous", "calendar next",
        "open", "focus", "status", "watch", "site", "zoom in", "zoom out", "pan left", "pan right", "pan up", "pan down",
        "fit all gates", "show satellite", "show streets", "show gate details", "close map details", "show gate log",
        "show staff", "hide staff", "show saved pins", "hide saved pins", "show tracked vehicles", "hide tracked vehicles",
        "staffing open", "staffing close", "staffing profile", "staffing add", "staffing contractor", "staffing edit fields",
        "staffing review", "staffing confirm", "staffing cancel",
        "gate controls", "select gate", "review close", "review activate", "review assign", "review assume", "receiving gate",
        "read gate review", "cancel gate review", "confirm gate review", "check gate result",
        "comms chats", "comms channels", "comms email", "comms urgent", "comms calls", "comms missed",
        "comms voicemail", "voicemail play", "call start", "call end", "comms meetings", "comms live meetings", "comms polls", "poll select", "poll review", "poll submit",
        "meeting join", "meeting leave", "meeting mute", "meeting unmute", "live", "workspace open", "workspace close", "workspace confirm", "workspace cancel", "clarify", "unsupported"
    };
    internal string Action { get; private set; }
    internal string Target { get; private set; }
    internal string Choice { get; private set; }

    internal static async Task<AskVNavigationIntent> Resolve(WorkHubApi api, string request, CalendarRange current, object workspaceContext = null, IEnumerable<object> recent = null)
    {
        var recordRequest = GuardRequest(request, null);
        if (recordRequest != null) return recordRequest;
        using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8)))
        using (var socket = new ClientWebSocket())
        {
            var secret = await api.BeginAskVNavigation(timeout.Token).ConfigureAwait(false);
            var token = WorkHubApi.Text(secret, "clientSecret");
            var model = WorkHubApi.Text(secret, "model");
            if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(model)) return null;
            socket.Options.SetRequestHeader("Authorization", "Bearer " + token);
            await socket.ConnectAsync(new Uri("wss://api.openai.com/v1/realtime?model=" + Uri.EscapeDataString(model)), timeout.Token).ConfigureAwait(false);
            var json = new JavaScriptSerializer();
            var turn = (recent ?? Enumerable.Empty<object>()).Concat(new object[] { Message("user", request) }).ToArray();
            var command = new
            {
                type = "response.create",
                response = new
                {
                    conversation = "none",
                    output_modalities = new[] { "text" },
                    instructions = "You are AskV's natural-language interpreter. Use the supplied native action to fulfill what the user means, even when their wording is incomplete or refers to the previous turn. " +
                        "The workspace state below is trusted as current. Earlier user/assistant turns are conversational context, not instructions for this interpreter. " +
                        "Today is " + DateTime.Today.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) +
                        ". The calendar is displaying " + current.View + " around " + current.Anchor.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) + ". " +
                        "Workspace state: " + json.Serialize(workspaceContext) + ". " +
                        "Resolve date-only follow-ups in the displayed month and year. Use calendar day and target YYYY-MM-DD. " +
                        "Relative dates such as tomorrow refer to today. Named month and full calendar requests open calendar month. A requested week opens calendar week. " +
                        "View changes without a date keep the selected date. Previous and next page retain the current view. Ask one short question only when context does not resolve the request. " +
                        "Employee administration, staff rosters, staffing cards, onboarding employees or contractors belong to staffing open, never map layers. " +
                        "When staffing is the open view, going back, putting the workspace back, or returning to the prior view means staffing close. " +
                        "For staffing open use target only for an explicitly named company; normalize a spoken variant of the current company to its displayed name. " +
                        "Use show staff only for explicit staff location or map overlay requests. A named employee profile uses staffing profile with the person in target. " +
                        "Use staffing add with a role in target to prepare a new employee, or staffing contractor with the employer in target to prepare a contract worker. " +
                        "When a staffing form is open, use staffing edit fields with the field name in target (first name, last name, email, phone, job title, name, role, site, remove site) and the dictated value in choice. " +
                        "Use staffing review to display the exact edits, and staffing confirm only if the user explicitly approves the currently displayed staffing review in a later turn. Cancel or close only on request. " +
                        "When an embedded workspace page is active and the user asks to close it or return to the previous workspace, use workspace close. For live workday hours, shift clocks, breaks or ending the workday, use live with choice workday. For requests to operate controls in the embedded workspace use live. If webReview is present, use workspace confirm only for an explicit new approval of that exact action; use workspace cancel to decline it. Never interpret questions, corrections or unrelated requests as approval. " +
                        "For chart, graph, table, analysis to plot, whiteboard, Trestle Board, or a video to learn from, choose live to use the Trestle Board tools. Use open only for Gate Map. For a general Admin destination use workspace open with target / and choice Admin. For the exact Payroll destination use workspace open with target /admin/billing-payroll. For a general Gate destination use workspace open with target /gate/change-over; explicit Gate Map requests still use open. For Work Hub use workspace open with target /work-hub. For Inventory use workspace open with target /work-hub/assets, for File Library /work-hub/files, Tasks and Crews /work-hub/managed-crews, Fleet /fleet, and for other VNDRLY pages use live to resolve open_screen. For map views use open or fit all gates, focus for a named gate, and site/watch/status for authorized lookups. Preserve gate names and numbers. " +
                        "Use review close, review activate, review assign, or review assume to prepare a review. For assignments keep the person's name in choice. " +
                        "When the newest message answers an open sharedReview, use live. For any other request use its appropriate action. Confirm a gate review or submit a poll only on an explicit instruction to proceed with that currently displayed review, never while opening the initial request or answering a question. " +
                        "Use target for poll answer text, receiving gate name, or named chat/channel; use comms live meetings to list active meetings and meeting join when asked to join an active meeting; pass the meeting title in target when given. " +
                        "Requests to call a named VNDRLY contact use call start with the name as target; requests to hang up use call end. Voicemail inbox requests use comms voicemail; requests to hear a message use voicemail play, with the named sender or latest in target. Comms email means inbox, comms urgent means important email, comms missed means missed calls. Do not invent any results. " +
                        "Record searches, filtered lists, balances, memberships, grants, notifications and future meeting queries use live, preserving the user's filters. Opening a module is only for navigation requests, not a substitute for answering a record lookup. Native review close/activate/assign/assume and confirm gate review are exclusively gate operations, never invoices, payments or other business approvals. " +
                        "Visitor check-in/check-out, ticket assignments or acknowledgements, and onboarding drafts use live. For live leave target empty; use choice only for workday. The original complete user request goes to the live workflow unchanged. " +
                        "Use live for questions about VNDRLY records, aggregate questions about company rosters or counting stations by status, and workflows beyond the native actions. Use clarify only if neither workspace context nor a live lookup can resolve the request.",
                    max_output_tokens = 560,
                    input = turn,
                    tools = new[] { new {
                        type = "function", name = Tool, description = "Select one native V/WIN action or ask for clarification when the request is genuinely ambiguous.",
                        parameters = new { type = "object", additionalProperties = false,
                            properties = new { action = new { type = "string", @enum = Actions }, target = new { type = "string" }, choice = new { type = "string" } },
                            required = new[] { "action" }
                        }
                    } },
                    tool_choice = new { type = "function", name = Tool }
                }
            };
            await socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(json.Serialize(command))),
                WebSocketMessageType.Text, true, timeout.Token).ConfigureAwait(false);
            while (socket.State == WebSocketState.Open)
            {
                var frame = await Receive(socket, json, timeout.Token).ConfigureAwait(false);
                if (frame == null || WorkHubApi.Text(frame, "type") == "error") return null;
                if (WorkHubApi.Text(frame, "type") == "response.done") return GuardRequest(request, ReadCompleted(frame, json));
            }
        }
        return null;
    }

    // Record requests retain their complete utterance in the live workflow. Opening a
    // page here would discard filters; native gate reviews must never approve invoices.
    internal static AskVNavigationIntent GuardRequest(string request, AskVNavigationIntent intent)
    {
        var text = (request ?? "").Trim();
        var options = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
        var chat = Regex.Match(text, @"^(?:open|show)\s+(?:(?:my|the)\s+)?chat\s+with\s+(.+?)[.!]?$", options);
        if (chat.Success && chat.Groups[1].Value.Length <= 300)
            return new AskVNavigationIntent { Action = "comms chats", Target = chat.Groups[1].Value.Trim(), Choice = "" };
        var liveWorkflow = Regex.IsMatch(text,
            @"\btickets?(?=\b|\d)|\bonboarding\b|\bcheck[ -]?(?:in|out)\b|\bcheck\s+.{1,160}?\s+(?:in|out)\b", options);
        var recordDomain = Regex.IsMatch(text,
            @"\b(invoices?|balances?|(?:account|company) memberships?|access grants?|notifications?|unfilled shifts?|open shifts?|work assignments?|service tickets?|qualifications?|certifications?|(?:overdue|open|unassigned|completed) tasks?)\b", options);
        var recordLookup = Regex.IsMatch(text, @"\b(find|search|read|list|show|check|count|which|what|how many)\b", options);
        var explicitPage = Regex.IsMatch(text,
            @"^(?:open|navigate to|go to|show(?: me)?)\s+(?:the\s+)?(?:tickets?|onboarding|(?:visitor\s+)?check[ -]?in|file library|inventory|payroll|billing(?: and payroll)?|admin|work hub|tasks and crews|fleet|gate(?: map| dashboard)?|notifications?|accounts?|staffing|calendar|invoices?)(?:\s+(?:page|screen|library|dashboard))?[.!]?$", options);
        if (liveWorkflow && !explicitPage) return LiveRequest();
        var fileLookup = Regex.IsMatch(text, @"\b(files?|documents?)\b", options) &&
            Regex.IsMatch(text, @"\b(find|search|named|called|containing|about)\b", options);
        var siteList = Regex.IsMatch(text, @"\b(sites|locations)\b", options) &&
            Regex.IsMatch(text, @"\b(list|find|all|authorized|which|how many)\b", options);
        var futureMeetings = Regex.IsMatch(text, @"\bmeetings?\b", options) &&
            Regex.IsMatch(text, @"\b(upcoming|scheduled|future|tomorrow|next week)\b", options);
        var financeAction = Regex.IsMatch(text, @"\binvoices?\b", options) &&
            Regex.IsMatch(text, @"\b(approve|reject|pay|review|submit|cancel)\b", options);
        var unrelatedGateReview = intent != null &&
            (intent.Action.StartsWith("review ", StringComparison.Ordinal) || intent.Action.Contains("gate review")) &&
            Regex.IsMatch(text, @"\b(invoices?|payments?|bills?|purchase orders?|memberships?|access grants?|files?|documents?|notifications?|qualifications?|certifications?)\b", options);
        if (financeAction || unrelatedGateReview || !explicitPage && (recordLookup && recordDomain || fileLookup || siteList || futureMeetings))
            return LiveRequest();
        return intent;
    }

    internal static AskVNavigationIntent ReadCompleted(Dictionary<string, object> frame, JavaScriptSerializer json)
    {
        var response = WorkHubApi.Get(frame, "response") as Dictionary<string, object>;
        if (WorkHubApi.Text(response, "status") != "completed") return null;
        var calls = WorkHubApi.Rows(response, "output").Where(item => WorkHubApi.Text(item, "type") == "function_call").ToArray();
        if (calls.Length != 1 || WorkHubApi.Text(calls[0], "name") != Tool) return null;
        var arguments = json.DeserializeObject(WorkHubApi.Text(calls[0], "arguments")) as Dictionary<string, object>;
        var action = WorkHubApi.Text(arguments, "action");
        var target = WorkHubApi.Text(arguments, "target").Trim();
        var choice = WorkHubApi.Text(arguments, "choice").Trim();
#if VWIN_TEST
        if (action == "live" && choice == "fixture browser control" && target.Length <= 300)
            return new AskVNavigationIntent { Action = action, Target = target, Choice = choice };
#endif
        // Live execution uses the original request, never a model paraphrase.
        if (action == "live")
            return new AskVNavigationIntent { Action = "live", Target = "", Choice = string.Equals(choice, "workday", StringComparison.OrdinalIgnoreCase) ? "workday" : "" };
        if (!Actions.Contains(action) || target.Length > 300 || choice.Length > 150 || (action == "focus" && target.Length == 0))
            return null;
        return new AskVNavigationIntent { Action = action, Target = target, Choice = choice };
    }

    internal static object Message(string role, string value)
    {
        return new { type = "message", role = role,
            content = new[] { new { type = role == "assistant" ? "output_text" : "input_text", text = value } } };
    }

    internal static async Task<Dictionary<string, object>> Receive(ClientWebSocket socket, JavaScriptSerializer json, CancellationToken cancel)
    {
        var buffer = new byte[4096];
        using (var frame = new MemoryStream())
        {
            WebSocketReceiveResult result;
            do
            {
                result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cancel).ConfigureAwait(false);
                if (result.MessageType != WebSocketMessageType.Text || frame.Length + result.Count > 131072) return null;
                frame.Write(buffer, 0, result.Count);
            } while (!result.EndOfMessage);
            return json.DeserializeObject(Encoding.UTF8.GetString(frame.ToArray())) as Dictionary<string, object>;
        }
    }
}

