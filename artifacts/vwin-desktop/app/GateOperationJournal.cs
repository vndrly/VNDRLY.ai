using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

internal sealed class GateOperation
{
    public string Scope { get; set; }
    public string Kind { get; set; }
    public string Label { get; set; }
    public string Station { get; set; }
    public string Shift { get; set; }
    public string OperationId { get; set; }
    public int Worker { get; set; }
    public int Version { get; set; }
    public Dictionary<string, object> Body { get; set; }

    [ScriptIgnore]
    public string Path
    {
        get
        {
            if (Kind == "schedule")
                return "work-hub/shifts/" + Guid.Parse(Shift) + "/assignments";
            var route = "gate-change-over/" + Guid.Parse(Station) + "/";
            switch (Kind)
            {
                case "close":
                case "activate": return route + "activity/status";
                case "assign":
                case "assume-admin": return route + "watch/admin";
                case "assume": return route + "watch/assume";
                default: throw new InvalidDataException("Unknown gate operation.");
            }
        }
    }

    [ScriptIgnore]
    public string Receipt
    {
        get
        {
            var id = Guid.Parse(OperationId);
            if (Kind == "close" || Kind == "activate")
                return Path + "/" + id;
            if (Kind == "schedule")
                return Path + "/operations/" + id;
            return "gate-change-over/" + Guid.Parse(Station) + "/watch/" +
                   (Kind == "assume" ? "operations/" : "admin-operations/") + id;
        }
    }
}

internal static class GateOperationJournal
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("V/WIN confirmed gate operation");

    public static string Scope(Dictionary<string, object> session)
    {
        return string.Join("_", Array.ConvertAll(new[] { "userId", "vendorId", "partnerId", "activeMembershipId" },
            key => WorkHubApi.Number(session, key).ToString(CultureInfo.InvariantCulture)));
    }

    private static string Location(string scope)
    {
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VWIN", "GateOperations");
#if VWIN_TEST
        folder = Path.Combine(Path.GetTempPath(), "VWIN-test-gate-operations");
#endif
        return Path.Combine(folder, scope + ".pending");
    }

    public static GateOperation Load(string scope)
    {
        var file = Location(scope);
        if (!File.Exists(file))
            return null;
        var bytes = ProtectedData.Unprotect(File.ReadAllBytes(file), Purpose, DataProtectionScope.CurrentUser);
        var operation = Json.Deserialize<GateOperation>(Encoding.UTF8.GetString(bytes));
        Guid id;
        if (operation == null || operation.Scope != scope || operation.Body == null ||
            !Guid.TryParse(operation.OperationId, out id) || WorkHubApi.Text(operation.Body, "operationId") != operation.OperationId)
            throw new InvalidDataException("The saved gate operation could not be verified.");
        return operation;
    }

    public static void Save(GateOperation operation)
    {
        var previous = Load(operation.Scope);
        if (previous != null)
        {
            if (previous.OperationId == operation.OperationId)
                return;
            throw new InvalidOperationException("Resolve the previous gate operation first.");
        }
        var file = Location(operation.Scope);
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var bytes = ProtectedData.Protect(Encoding.UTF8.GetBytes(Json.Serialize(operation)), Purpose, DataProtectionScope.CurrentUser);
            using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                output.Write(bytes, 0, bytes.Length);
                output.Flush(true);
            }
            File.Move(temporary, file);
        }
        finally { File.Delete(temporary); }
    }

    public static void Clear(GateOperation operation)
    {
        var previous = Load(operation.Scope);
        if (previous != null && previous.OperationId == operation.OperationId)
            File.Delete(Location(operation.Scope));
    }
}
