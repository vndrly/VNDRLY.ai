using System;
using System.Collections.Generic;
using System.Linq;
using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class WorkHubApi : IDisposable
{
#if VWIN_TEST
    private static readonly Uri Origin = new Uri("http://127.0.0.1:17643");
#else
    private static readonly Uri Origin = new Uri("https://vndrly.ai");
#endif
    private readonly HttpClient client = new HttpClient(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false
    }) { BaseAddress = Origin, Timeout = TimeSpan.FromSeconds(20) };
    private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 };
    private string token;
    internal string NativeAdminOrigin {get {return Origin.GetLeftPart(UriPartial.Authority);}}
    internal string EmbeddedSessionToken { get { return token; } }

    public async Task SignIn(string username, string password)
    {
        token = null;
        var result = await Request("/api/auth/login", new { username, password });
        SetToken(result);
    }

    public Task<Dictionary<string, object>> Session() { return Request("/api/auth/me"); }

    public async Task SwitchCompany(int membershipId)
    {
        SetToken(await Request("/api/auth/switch-context", new { membershipId }));
    }

    public async Task SignOut()
    {
        await Request("/api/auth/logout", new { });
        ForgetSession();
    }

    public bool HasSession { get { return token != null; } }
    public void ForgetSession()
    {
        var previous = token;
        token = null;
        if (previous != null)
            DesktopSessionStore.Forget(previous);
    }

    public void RememberDesktopSession(Dictionary<string, object> session)
    {
        if (token != null)
            DesktopSessionStore.Save(token, DesktopScope(session));
    }

    public async Task<Dictionary<string, object>> RestoreDesktopSession()
    {
        var saved = DesktopSessionStore.Load();
        if (saved == null || string.IsNullOrEmpty(saved.Token) || string.IsNullOrEmpty(saved.Scope))
            return null;
        token = saved.Token;
        Dictionary<string, object> session;
        try { session = await Session(); }
        catch (WorkHubRequestException error)
        {
            if (error.Status == HttpStatusCode.Unauthorized || error.Status == HttpStatusCode.Forbidden)
            {
                ForgetSession();
                return null;
            }
            token = null;
            throw;
        }
        catch
        {
            token = null;
            throw;
        }
        if (saved.Scope != DesktopScope(session) || true.Equals(Get(session, "requiresContextChoice")) ||
            true.Equals(Get(session, "mustChangePassword")))
        {
            ForgetSession();
            return null;
        }
        return session;
    }

    private static string DesktopScope(Dictionary<string, object> session)
    {
        return GateOperationJournal.Scope(session) + "_" + Text(session, "role");
    }

    public Task<Dictionary<string, object>> Brand(int vendorId, int partnerId)
    {
        var key = partnerId > 0 ? "partnerId=" + partnerId : "vendorId=" + vendorId;
        return Request("/api/public/login-brand?" + key);
    }

    public async Task<byte[]> CompanyLogo(string path)
    {
        Uri uri;
        if (!Uri.TryCreate(Origin, path, out uri) || !uri.GetLeftPart(UriPartial.Authority).Equals(Origin.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase))
            return null;
        if (!uri.AbsolutePath.StartsWith("/api/storage/", StringComparison.Ordinal))
            return null;
        using (var request = new HttpRequestMessage(HttpMethod.Get, uri))
        {
            Authorize(request);
            using (var response = await client.SendAsync(request))
            {
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 4 * 1024 * 1024)
                    return null;
                var bytes = await response.Content.ReadAsByteArrayAsync();
                return bytes.Length <= 4 * 1024 * 1024 ? bytes : null;
            }
        }
    }

    public Task<Dictionary<string, object>> Calendar(DateTime start, DateTime end)
    {
        var from = Uri.EscapeDataString(start.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture));
        var until = Uri.EscapeDataString(end.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture));
        return Request("/api/work-hub/calendar?start=" + from + "&end=" + until);
    }

    public Task<Dictionary<string, object>> GateStations()
    {
        return Request("/api/gate-change-over/map");
    }

    public DateTimeOffset? MapHistoryAt;
    public Task<Dictionary<string, object>> GateCoverage() { return Request("/api/gate-change-over/coverage-map" + (MapHistoryAt.HasValue ? "?at=" + Uri.EscapeDataString(MapHistoryAt.Value.ToUniversalTime().ToString("o")) : "")); }
    public Task<Dictionary<string, object>> MapEquipment() { return Request("/api/equipment"); }
    public Task<Dictionary<string, object>> MapPinOptions(string id) { return Request("/api/gate-change-over/map-pins/" + Uri.EscapeDataString(id) + "/share-options"); }
    public Task<Dictionary<string, object>> MapPinAction(string id,string action,object body) { return Request("/api/gate-change-over/map-pins/" + Uri.EscapeDataString(id) + "/" + action,body); }
    internal Task<Dictionary<string, object>> TrestleInvoiceCount(string status) { return Request("/api/invoices?countOnly=true&status=" + Uri.EscapeDataString(status)); }
    internal Task<Dictionary<string, object>> TrestleTicketSummary() { return Request("/api/dashboard/summary"); }
    internal Task<Dictionary<string, object>> MarketBulletin() { return Request("/api/market/ticker"); }
    public Task<Dictionary<string, object>> CommunicationsRead(string path) { return Request("/api/work-hub/" + path, null, true); }
    public Task<Dictionary<string, object>> CommunicationsSend(string path, object body, HttpMethod method = null) { return Request("/api/work-hub/" + path, body, false, method); }
    internal async Task UploadLibraryBytes(string url,byte[] bytes,string contentType)
    {
        Uri target;if(!Uri.TryCreate(Origin,url,out target)||target.UserInfo.Length>0||!(target.Scheme=="https"||target.IsLoopback))throw new InvalidOperationException("Invalid library upload destination.");
        // Signed storage URLs never receive the application session token.
        using(var transfer=new HttpClient(new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false}) {Timeout=TimeSpan.FromSeconds(120)})
        using(var body=new ByteArrayContent(bytes)){
            body.Headers.ContentType=new MediaTypeHeaderValue(contentType);
            using(var response=await transfer.PutAsync(target,body))if(!response.IsSuccessStatusCode)throw new InvalidOperationException("File transfer was not confirmed. Retry Add file to Library to resume the same upload.");
        }
    }
    internal async Task<Dictionary<string,object>> SendCallVoicemail(string callId, byte[] wav, int durationMs, Guid operationId)
    {
        if (string.IsNullOrWhiteSpace(callId) || wav==null || wav.Length==0 || wav.Length>4*1024*1024 || durationMs<=0 || durationMs>120000 || operationId==Guid.Empty)
            throw new ArgumentException("A valid voicemail recording and operation are required.");
        using(var request=new HttpRequestMessage(HttpMethod.Post,"/api/work-hub/calls/"+Uri.EscapeDataString(callId)+"/voicemail"))
        {
            Authorize(request);
            request.Content=new ByteArrayContent(wav);
            request.Content.Headers.ContentType=new MediaTypeHeaderValue("audio/wav");
            request.Headers.Add("x-operation-id",operationId.ToString());
            request.Headers.Add("x-duration-ms",durationMs.ToString(CultureInfo.InvariantCulture));
            using(var response=await client.SendAsync(request))
            {
                if(!response.IsSuccessStatusCode) throw new WorkHubRequestException(response.StatusCode);
                return json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Dictionary<string,object>;
            }
        }
    }
    internal async Task<Tuple<byte[], string>> GetVoicemailAudio(string id)
    {
        using (var request = new HttpRequestMessage(HttpMethod.Get, "/api/work-hub/voicemail/" + Uri.EscapeDataString(id) + "/audio"))
        {
            Authorize(request);
            using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead))
            {
                if (!response.IsSuccessStatusCode) throw new WorkHubRequestException(response.StatusCode);
                var type = response.Content.Headers.ContentType;
                string extension;
                switch (type == null ? "" : type.MediaType.ToLowerInvariant())
                {
                    case "audio/wav": case "audio/x-wav": case "audio/wave": extension = ".wav"; break;
                    case "audio/mp4": extension = ".m4a"; break;
                    case "audio/webm": case "video/webm": extension = ".webm"; break;
                    case "audio/mpeg": extension = ".mp3"; break;
                    case "audio/ogg": extension = ".ogg"; break;
                    default: throw new InvalidOperationException("VNDRLY returned an unsupported voicemail audio format.");
                }
                await response.Content.LoadIntoBufferAsync(20 * 1024 * 1024);
                return Tuple.Create(await response.Content.ReadAsByteArrayAsync(), extension);
            }
        }
    }

    public Task<Dictionary<string, object>> GateWatches() { return Request("/api/gate-change-over/watches"); }
    public Task<Dictionary<string, object>> GateState(Guid station)
    {
        return Request("/api/gate-change-over/" + station + "/state");
    }

    public Task<Dictionary<string, object>> ManagedSubcontractors(int vendorId)
    {
        return Request("/api/vendors/" + vendorId.ToString(CultureInfo.InvariantCulture) + "/managed-subcontractors");
    }

    public Task<Dictionary<string, object>> StaffingRead(string path)
    {
        return Request("/api/" + path, null, true);
    }

    public Task<Dictionary<string, object>> StaffingSave(string path, object body, HttpMethod method)
    {
        return Request("/api/" + path, body, false, method);
    }

    public async Task<Dictionary<string,object>> AdminAcceptOffer(string offerId,object version,string operationId)
    {
        int id;Guid operation;
        if(!int.TryParse(offerId,out id)||id<=0||!Guid.TryParse(operationId,out operation))throw new ArgumentException("A valid offer and operation are required.");
        using(var request=new HttpRequestMessage(HttpMethod.Post,"/api/service-marketplace/job-offers/"+id+"/accept"))
        {
            Authorize(request);request.Headers.Add("Idempotency-Key",operationId);
            request.Content=new StringContent(json.Serialize(new{version}),Encoding.UTF8,"application/json");
            using(var response=await client.SendAsync(request))
            {
                if(!response.IsSuccessStatusCode)throw new WorkHubRequestException(response.StatusCode);
                return json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Dictionary<string,object> ?? new Dictionary<string,object>();
            }
        }
    }

    public async Task<byte[]> AdminDownload(string path, object body = null)
    {
        if (string.IsNullOrWhiteSpace(path) || path.StartsWith("/", StringComparison.Ordinal) || path.Contains(":") || path.Contains(".."))
            throw new ArgumentException("An internal API download is required.");
        using (var request = new HttpRequestMessage(body == null ? HttpMethod.Get : HttpMethod.Post, "/api/" + path))
        {
            Authorize(request);
            if(body != null) request.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
            using(var response = await client.SendAsync(request))
            {
                if(!response.IsSuccessStatusCode) throw new WorkHubRequestException(response.StatusCode);
                return await response.Content.ReadAsByteArrayAsync();
            }
        }
    }

    public async Task<string> AdminUploadImage(string name, byte[] bytes)
    {
        var originalToken = token;
        if(bytes==null || bytes.Length==0 || bytes.Length>10*1024*1024)throw new ArgumentException("Choose an image under 10 MB.");
        var upload=await Request("/api/storage/uploads/request-url",new{name,size=bytes.Length,contentType="image/png"});
        Uri signed;
        if(!Uri.TryCreate(Text(upload,"uploadURL"),UriKind.Absolute,out signed)||signed.Scheme!="https")throw new InvalidOperationException("A secure upload URL is required.");
        using(var anonymous=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(60)})
        using(var body=new ByteArrayContent(bytes))
        {
            body.Headers.ContentType=new MediaTypeHeaderValue("image/png");
            using(var result=await anonymous.PutAsync(signed,body))if(!result.IsSuccessStatusCode)throw new WorkHubRequestException(result.StatusCode);
        }
        if(token != originalToken)throw new InvalidOperationException("Company changed during upload.");
        await Request("/api/storage/uploads/finalize",new{objectURL=signed.AbsoluteUri,visibility="public"});
        return "/api/storage"+Text(upload,"objectPath");
    }

    public Task<Dictionary<string, object>> PeopleAccess(int vendorId)
    {
        return Request("/api/vendors/" + vendorId.ToString(CultureInfo.InvariantCulture) + "/people-access");
    }

    internal Task<Dictionary<string, object>> CompanyWorkedHours(DateTime from, DateTime to)
    {
        return CommunicationsRead("workday/dashboard-hours?start=" +
            Uri.EscapeDataString(from.ToUniversalTime().ToString("o",CultureInfo.InvariantCulture)) +
            "&end=" + Uri.EscapeDataString(to.ToUniversalTime().ToString("o",CultureInfo.InvariantCulture)));
    }

    internal Task<Dictionary<string, object>> GateCrossings(int siteId, Guid station, DateTime from, DateTime to)
    {
        var filters = new Dictionary<string, object> {
            { "siteId", siteId }, { "range", "custom" }, { "recordType", "all" },
            { "from", from.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture) },
            { "to", to.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture) }
        };
        if (station != Guid.Empty) filters["stationId"] = station;
        return Request("/api/gate-report/query", new { reportKind = "history", filters });
    }

    public Task<Dictionary<string, object>> GateSelectors() { return Request("/api/gate-change-over/selector-options"); }
    public Task<Dictionary<string, object>> GateActionRead(string path) { return Request("/api/" + path); }
    public Task<Dictionary<string, object>> GateActionSave(string path, Dictionary<string, object> body)
    {
        return Request("/api/" + path, body);
    }
    public Task<Dictionary<string, object>> GateActivity(Guid station)
    {
        return Request("/api/gate-change-over/" + station + "/map-activity");
    }

    public async Task<byte[]> AskVSpeech(string message)
    {
        var response = await Request("/api/assistant/tts", new { text = message, voice = "cedar" });
        var audio = Text(response, "audioBase64");
        return audio.Length == 0 ? null : Convert.FromBase64String(audio);
    }

    public async Task<string> TranscribeAskV(byte[] audio, CancellationToken cancel = default(CancellationToken))
    {
        var response = await Request("/api/assistant/transcribe",
            new { audioBase64 = Convert.ToBase64String(audio), mimeType = "audio/wav" }, false, null, cancel);
        return Text(response, "text");
    }

    private string mapKey;

    public async Task<byte[]> GateBasemap(string camera, bool satellite = false)
    {
        if (mapKey == null)
            mapKey = Text(await Request("/api/public-config"), "mapboxAccessToken");
        if (!mapKey.StartsWith("pk.", StringComparison.Ordinal))
            return null;
        var style = satellite ? "satellite-streets-v12" : "dark-v11";
        var imageUrl = "https://api.mapbox.com/styles/v1/mapbox/" + style + "/static/" + camera +
                       "?access_token=" + Uri.EscapeDataString(mapKey);
        // The VNDRLY bearer stays on VNDRLY. Only the public map credential
        // and camera viewport are sent to the basemap provider.
        using (var response = await client.GetAsync(imageUrl))
            return response.IsSuccessStatusCode ? await response.Content.ReadAsByteArrayAsync() : null;
    }

    private void SetToken(Dictionary<string, object> response)
    {
        var signed = Text(response, "token");
        if (string.IsNullOrWhiteSpace(signed))
            throw new InvalidOperationException("VNDRLY did not start a desktop session.");
        token = signed;
    }

    private void Authorize(HttpRequestMessage request)
    {
        request.Headers.TryAddWithoutValidation("x-vndrly-client", "vwin");
        if (token != null)
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }

    internal async Task<Dictionary<string,object>> NativeAdminRequest(string method,string path,string body,Dictionary<string,object> headers)
    {
        var uri=NativeAdminUri(path);
        NativeAdminValidateMethod(method,uri);
        using(var request=new HttpRequestMessage(new HttpMethod(method),uri))
        {
            Authorize(request);
            NativeAdminHeaders(request,headers);
            if(!string.IsNullOrEmpty(body)&&method!="GET")request.Content=new StringContent(body,Encoding.UTF8,"application/json");
            using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead))
            {
                var bytes=await NativeAdminReadBytes(response,24*1024*1024);
                object value=null;
                if(bytes.Length>0)
                {
                    var type=response.Content.Headers.ContentType;
                    if(type!=null&&(type.MediaType=="application/json"||type.MediaType.EndsWith("+json",StringComparison.OrdinalIgnoreCase)))value=json.DeserializeObject(Encoding.UTF8.GetString(bytes));
                    else value=new {base64=Convert.ToBase64String(bytes),mimeType=type==null?"application/octet-stream":type.MediaType};
                }
                return new Dictionary<string,object>{{"status",(int)response.StatusCode},{"body",value}};
            }
        }
    }
    internal static Uri NativeAdminUri(string path)
    {
        Uri uri;if(!Uri.TryCreate(Origin,path,out uri)||uri.GetLeftPart(UriPartial.Authority)!=Origin.GetLeftPart(UriPartial.Authority)||uri.UserInfo.Length>0||!uri.AbsolutePath.StartsWith("/api/",StringComparison.Ordinal)||path.Contains("\\"))throw new ArgumentException("Only the current VNDRLY API origin is allowed.");
        return uri;
    }
    private static void NativeAdminValidateMethod(string method,Uri uri)
    {
        if(!new[]{"GET","POST","PUT","PATCH","DELETE"}.Contains(method))throw new ArgumentException("Unsupported API method.");
        // Match the server's case-insensitive route boundary after decoding URI
        // escapes, so alternate spellings cannot move authentication into JS.
        var path=Uri.UnescapeDataString(uri.AbsolutePath);
        if((path.Equals("/api/auth",StringComparison.OrdinalIgnoreCase)||path.StartsWith("/api/auth/",StringComparison.OrdinalIgnoreCase))&&!(method=="GET"&&path.Equals("/api/auth/me",StringComparison.OrdinalIgnoreCase)))throw new ArgumentException("Authentication stays in the desktop host.");
    }
    private static void NativeAdminHeaders(HttpRequestMessage request,Dictionary<string,object> headers)
    {
        foreach(var header in headers ?? new Dictionary<string,object>())
        {
            if(!header.Key.Equals("Idempotency-Key",StringComparison.OrdinalIgnoreCase)&&!header.Key.Equals("If-Match",StringComparison.OrdinalIgnoreCase)&&!header.Key.Equals("X-Submission-Revision",StringComparison.OrdinalIgnoreCase))throw new ArgumentException("Unsupported caller header.");
            var value=header.Value as string;if(value==null||value.Length>250||value.Contains("\r")||value.Contains("\n"))throw new ArgumentException("Invalid caller header.");
            request.Headers.Add(header.Key,value);
        }
    }
    internal Task<byte[]> NativeAdminDownload(string path,int limit=64*1024*1024)
    {return NativeAdminDownloadRequest("GET",path,null,null,limit);}
    internal async Task<byte[]> NativeAdminDownloadRequest(string method,string path,string body,Dictionary<string,object> headers,int limit=64*1024*1024)
    {
        var uri=NativeAdminUri(path);NativeAdminValidateMethod(method,uri);
        using(var request=new HttpRequestMessage(new HttpMethod(method),uri))
        {
            Authorize(request);NativeAdminHeaders(request,headers);
            if(!string.IsNullOrEmpty(body)&&method!="GET")request.Content=new StringContent(body,Encoding.UTF8,"application/json");
            using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead))
            {if(!response.IsSuccessStatusCode)throw new WorkHubRequestException(response.StatusCode);return await NativeAdminReadBytes(response,limit);}
        }
    }
    internal async Task<Dictionary<string,object>> NativeAdminUpload(string path,Dictionary<string,object> fields,byte[] bytes,string filename,string mime)
    {
        var uri=NativeAdminUri(path);NativeAdminValidateMethod("POST",uri);
        using(var request=new HttpRequestMessage(HttpMethod.Post,uri))
        using(var multipart=new MultipartFormDataContent())
        {
            Authorize(request);
            foreach(var pair in fields){if(!System.Text.RegularExpressions.Regex.IsMatch(pair.Key,"^[a-zA-Z0-9_-]{1,80}$"))throw new ArgumentException("Invalid upload field.");multipart.Add(new StringContent(Convert.ToString(pair.Value,System.Globalization.CultureInfo.InvariantCulture)),pair.Key);}
            var file=new ByteArrayContent(bytes);file.Headers.ContentType=new MediaTypeHeaderValue(mime);multipart.Add(file,"file",filename);request.Content=multipart;
            using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead))
            {var result=await NativeAdminReadBytes(response,8*1024*1024);return new Dictionary<string,object>{{"status",(int)response.StatusCode},{"body",result.Length==0?null:json.DeserializeObject(Encoding.UTF8.GetString(result))}};}
        }
    }
    private static async Task<byte[]> NativeAdminReadBytes(HttpResponseMessage response,int limit)
    {
        if(response.Content.Headers.ContentLength>limit)throw new InvalidOperationException("The response exceeds the native file limit.");
        using(var input=await response.Content.ReadAsStreamAsync())using(var output=new System.IO.MemoryStream())
        {var buffer=new byte[81920];int count;while((count=await input.ReadAsync(buffer,0,buffer.Length))>0){if(output.Length+count>limit)throw new InvalidOperationException("The response exceeds the native file limit.");await output.WriteAsync(buffer,0,count);}return output.ToArray();}
    }

    internal Task<Dictionary<string, object>> BeginAskVNavigation(CancellationToken cancel, string path = "/gate/map")
    {
        return Request("/api/assistant/voice/session", new { path, manualAudioResponses = true }, false, null, cancel);
    }

    internal Task<Dictionary<string, object>> RunAskVLiveTool(string name, string arguments, string sessionId,
        string eventId, string utterance, string callId, string path, CancellationToken cancel, string idempotencyKey = null)
    {
        return Request("/api/assistant/voice/actions", new { name, arguments, sessionId, callId, path, idempotencyKey,
            clientSurface = "web", utterance = new { eventId, text = utterance } }, false, null, cancel);
    }

    private async Task<Dictionary<string, object>> Request(string path, object body = null, bool allowList = false,
        HttpMethod method = null, CancellationToken cancel = default(CancellationToken))
    {
        using (var request = new HttpRequestMessage(method ?? (body == null ? HttpMethod.Get : HttpMethod.Post), path))
        {
            Authorize(request);
            if (body != null)
                request.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
            using (var response = await client.SendAsync(request, cancel))
            {
                if (!response.IsSuccessStatusCode)
                {
                    string code = null;
                    try {
                        var errorFields=json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Dictionary<string, object>;
                        code=Text(errorFields,"code");
                        if(string.IsNullOrEmpty(code))code=Text(errorFields,"error");
                        var nested=Get(errorFields,"error") as Dictionary<string,object>;
                        if(nested!=null)code=Text(nested,"code");
                    } catch (ArgumentException) { }
                    throw new WorkHubRequestException(response.StatusCode, code);
                }
                if (response.StatusCode == HttpStatusCode.NoContent)
                    return new Dictionary<string, object>();
                var result = json.DeserializeObject(await response.Content.ReadAsStringAsync());
                var fields = result as Dictionary<string, object>;
                if (fields != null)
                    return fields;
                if (allowList && result is System.Collections.IList)
                    return new Dictionary<string, object> { { "items", result } };
                throw new InvalidOperationException("VNDRLY returned an unexpected response.");
            }
        }
    }

    public static object Get(Dictionary<string, object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key, out value) ? value : null;
    }

    public static string Text(Dictionary<string, object> data, string key)
    {
        return Get(data, key) as string ?? "";
    }

    public static int Number(Dictionary<string, object> data, string key)
    {
        var value = Get(data, key);
        return value is int ? (int)value : 0;
    }

    public static IEnumerable<Dictionary<string, object>> Rows(Dictionary<string, object> data, string key)
    {
        var values = Get(data, key) as System.Collections.IEnumerable;
        if (values == null)
            yield break;
        foreach (var entry in values)
        {
            var row = entry as Dictionary<string, object>;
            if (row != null)
                yield return row;
        }
    }

    public void Dispose() { client.Dispose(); }
}

internal sealed class WorkHubRequestException : Exception
{
    public readonly HttpStatusCode Status;
    public readonly string Code;
    public WorkHubRequestException(HttpStatusCode status, string code = null) { Status = status; Code = code; }
}

