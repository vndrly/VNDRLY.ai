// Tests the RNW host boundary with an in-memory HTTP transport, never a DB.
// Actual React Native rendering is verified separately against the Windows build.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.Serialization;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
internal sealed class HostFixture : HttpMessageHandler
{
 internal int Sends; internal Action DuringSession; internal string Method,Path,Body,Key,Client,Auth,Revision;internal HttpStatusCode Status=HttpStatusCode.OK;internal string Content="{}",Mime="application/json";
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",2000000001},{"activeMembershipId",2000000002},{"vendorId",2000000003},{"partnerId",0},{"role","vendor"}};
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel)
 {
  Sends++;Method=request.Method.Method;Path=request.RequestUri.PathAndQuery;Body=request.Content==null?null:await request.Content.ReadAsStringAsync();
  Key=request.Headers.Contains("Idempotency-Key")?request.Headers.GetValues("Idempotency-Key").Single():null;
  Revision=request.Headers.Contains("X-Submission-Revision")?request.Headers.GetValues("X-Submission-Revision").Single():null;
  Client=request.Headers.GetValues("x-vndrly-client").Single();Auth=request.Headers.Authorization==null?null:request.Headers.Authorization.ToString();
  if(request.RequestUri.AbsolutePath=="/api/auth/me"){if(DuringSession!=null){var action=DuringSession;DuringSession=null;action();}return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(Session),Encoding.UTF8,"application/json")};}
  return new HttpResponseMessage(Status){Content=new StringContent(Content,Encoding.UTF8,Mime)};
 }
}
internal static class AdminPagesIntegrationTests
{
 static int checks;static Type apiType,deskType;static object api,desk;static HostFixture fixture;
 const BindingFlags F=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
 static object Call(object target,string name,params object[] args){return target.GetType().GetMethod(name,F).Invoke(target,args);}
 static object Wait(object target,string name,params object[] args){var task=(Task)Call(target,name,args);while(!task.IsCompleted){var frame=new System.Windows.Threading.DispatcherFrame();System.Windows.Threading.Dispatcher.CurrentDispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Background,new Action(()=>frame.Continue=false));System.Windows.Threading.Dispatcher.PushFrame(frame);}task.GetAwaiter().GetResult();var property=task.GetType().GetProperty("Result");return property==null?null:property.GetValue(task,null);}
 static void Check(bool value,string label){if(!value)throw new Exception(label);Console.WriteLine("PASS "+label);checks++;}
 static void Rejected(Action action,string label){try{action();}catch(Exception){Check(true,label);return;}throw new Exception("Expected rejection: "+label);}
 static void Set(object target,string key,object value){target.GetType().GetField(key,F).SetValue(target,value);}
 [STAThread] static int Main(string[] args)
 {
  try{
   SynchronizationContext.SetSynchronizationContext(new System.Windows.Threading.DispatcherSynchronizationContext(System.Windows.Threading.Dispatcher.CurrentDispatcher));
   var assembly=Assembly.LoadFrom(System.IO.Path.GetFullPath(args[0]));apiType=assembly.GetType("WorkHubApi");deskType=assembly.GetType("WorkHubDesk");
   api=Activator.CreateInstance(apiType,true);fixture=new HostFixture();Set(api,"client",new HttpClient(fixture){BaseAddress=new Uri("https://vndrly.ai")} );Set(api,"token","synthetic-token");
   var headers=new Dictionary<string,object>{{"Idempotency-Key","fixture-operation-1"}};
   var result=(Dictionary<string,object>)Wait(api,"NativeAdminRequest","POST","/api/work-hub/finance/invoices","{\"amount\":100}",headers);
   Check((int)result["status"]==200&&fixture.Method=="POST"&&fixture.Key=="fixture-operation-1","POST body and operation header reach actual host transport");
   Wait(api,"NativeAdminRequest","POST","/api/tickets/1/approve","{}",new Dictionary<string,object>{{"X-Submission-Revision","3"}});Check(fixture.Revision=="3","ticket submission revision header reaches authenticated transport");
   Check(fixture.Auth=="Bearer synthetic-token"&&fixture.Client=="vwin","host owns fixed client identity and bearer");
   foreach(var name in new[]{"Authorization","Cookie","x-vndrly-client"})Rejected(()=>Wait(api,"NativeAdminRequest","POST","/api/tickets","{}",new Dictionary<string,object>{{name,"injected"}}),"caller cannot override "+name);
   Rejected(()=>Wait(api,"NativeAdminRequest","POST","/api/tickets","{}",new Dictionary<string,object>{{"Idempotency-Key","bad\r\nheader"}}),"caller header newline rejected");
   var before=fixture.Sends;
   foreach(var path in new[]{"https://example.test/api/tickets","//example.test/api/tickets","/outside","/api/../outside","https://user@vndrly.ai/api/tickets"})Rejected(()=>Wait(api,"NativeAdminRequest","GET",path,"",null),"API scope rejects "+path);
   foreach(var path in new[]{"/api/auth/login","/api/auth/switch-context"})Rejected(()=>Wait(api,"NativeAdminRequest","POST",path,"{}",null),"JS cannot invoke authentication "+path);
   Rejected(()=>Wait(api,"NativeAdminUpload","/api/auth/login",new Dictionary<string,object>(),new byte[]{1},"fixture.txt","text/plain"),"multipart cannot invoke authentication");
   foreach(var path in new[]{"/api/Auth/login","/api/AUTH/switch-context","/api/%61uth/login","/api/auth%2Flogout","/api/%41UTH%2flogout","/api/auth"}){
    Rejected(()=>Wait(api,"NativeAdminRequest","POST",path,"{}",null),"alternate auth spelling rejected for JSON: "+path);
    Rejected(()=>Wait(api,"NativeAdminUpload",path,new Dictionary<string,object>(),new byte[]{1},"fixture.txt","text/plain"),"alternate auth spelling rejected for multipart: "+path);
    Rejected(()=>Wait(api,"NativeAdminDownloadRequest","POST",path,"{}",null,1024),"alternate auth spelling rejected for download: "+path);
   }
   Check(fixture.Sends==before,"rejected paths and headers send no request");
   Wait(api,"NativeAdminRequest","GET","/api/auth/me","",null);Check(fixture.Path=="/api/auth/me","native Admin retains read-only current-session access");
   Rejected(()=>Wait(api,"NativeAdminRequest","POST","/api/AUTH/ME","{}",null),"current-session spelling never permits a write");
   fixture.Status=HttpStatusCode.NoContent;fixture.Content="";result=(Dictionary<string,object>)Wait(api,"NativeAdminRequest","DELETE","/api/tickets/1/flag","",null);Check((int)result["status"]==204&&result["body"]==null,"204 succeeds without JSON parse");
   fixture.Status=HttpStatusCode.Forbidden;fixture.Content="{\"message\":\"Denied\"}";result=(Dictionary<string,object>)Wait(api,"NativeAdminRequest","POST","/api/tickets","{}",null);Check((int)result["status"]==403&&result["body"] is Dictionary<string,object>,"server permission rejection stays inspectable envelope");
   fixture.Status=HttpStatusCode.OK;fixture.Content="id,amount\n1,100\n";fixture.Mime="text/csv";
   var bytes=(byte[])Wait(api,"NativeAdminDownloadRequest","POST","/api/reports/export","{\"format\":\"csv\"}",headers,1024);Check(Encoding.UTF8.GetString(bytes)==fixture.Content&&fixture.Method=="POST"&&fixture.Body=="{\"format\":\"csv\"}"&&fixture.Key=="fixture-operation-1","audited binary POST preserves method payload and operation header");
   Rejected(()=>Wait(api,"NativeAdminDownloadRequest","GET","/api/reports/export",null,null,2),"download enforces streaming byte limit");
   fixture.Status=HttpStatusCode.Redirect;Rejected(()=>Wait(api,"NativeAdminDownload","/api/reports/export",1024),"redirect is rejected without following origin");
   desk=FormatterServices.GetUninitializedObject(deskType);Set(desk,"desktopSession",fixture.Session);Set(desk,"rnAdminSession",fixture.Session);Set(desk,"rnAdminContextKey","fixture-context");Set(desk,"api",api);
   Wait(desk,"EnsureAdminContext","fixture-context");Check(true,"current company preflight succeeds");
   fixture.DuringSession=()=>Set(desk,"desktopSession",new Dictionary<string,object>(fixture.Session));Rejected(()=>Wait(desk,"EnsureAdminContext","fixture-context"),"session identity switched during awaited preflight rejects before command");
   Set(desk,"desktopSession",fixture.Session);Rejected(()=>Wait(desk,"EnsureAdminContext","old-context"),"stale context key rejects");
   foreach(var route in new[]{"/","/vendors/2000000003","/vendor-catalog","/field-employees","/mapping","/mapping/sites/7","/mapping/sites/7/cameras","/mapping/crew/7","/tickets","/tickets/7","/invoices","/invoices/7","/flagged-tickets","/admin/billing-payroll","/admin/import-export","/analytics/vendor/2000000003","/reports"})Check((bool)Call(desk,"NativeAdminPath",route),"retained Admin route "+route);
   Check(!(bool)Call(desk,"NativeAdminPath","/admin/unknown"),"unknown Admin routes do not become a wrong page");
   var cameraType=assembly.GetType("AdminCameraPlayback");var camera=Activator.CreateInstance(cameraType,F,null,new object[]{new Uri("https://camera.example.test/live/index.m3u8?token=private"),DateTimeOffset.UtcNow.AddMinutes(1),(Func<bool>)(()=>true)},null);
   var listener=(System.Net.Sockets.TcpListener)cameraType.GetField("listener",F).GetValue(camera);listener.Start();
   try{
    var manifest=(string)Call(camera,"RewritePlaylist",new Uri("https://camera.example.test/live/index.m3u8?token=private"),"#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin?token=secret\"\nsegment.ts?token=secret\n");
    Check(!manifest.Contains("secret")&&!manifest.Contains("camera.example.test")&&manifest.Contains("http://127.0.0.1:"),"HLS keys and segments use local opaque capabilities without signed URLs");
    Rejected(()=>Call(camera,"LocalUrl",new Uri("https://other.example.test/segment.ts")),"camera playlist cannot change authorized remote origin");
   }finally{((IDisposable)camera).Dispose();}
   Rejected(()=>Wait(desk,"PlayAdminCamera","not-a-channel","Fixture","fixture-context"),"camera channel must be a UUID");
   fixture.Status=HttpStatusCode.OK;fixture.Content="{}";fixture.Mime="application/json";Set(desk,"companyName",new System.Windows.Controls.TextBlock{Text="Fixture Company"});Set(desk,"adminPath","/vendors/2000000003");
   var bootstrap=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new JavaScriptSerializer().Serialize(Wait(desk,"AdminBootstrap")));
   var brand=(Dictionary<string,object>)bootstrap["brand"];Check((string)brand["primary"]=="#e6ac00"&&brand["companyLogoUrl"]==null&&brand["squareLogoUrl"]==null,"missing brand uses web primary and nullable logos");
   Check((string)bootstrap["apiBaseUrl"]=="https://vndrly.ai","bootstrap exposes configured API origin only");
   var selections=Activator.CreateInstance(deskType.GetField("rnAdminFiles",F).FieldType);Set(desk,"rnAdminFiles",selections);Set(desk,"rnAdminJson",new JavaScriptSerializer{MaxJsonLength=24*1024*1024});
   byte[] picture;var bitmap=System.Windows.Media.Imaging.BitmapSource.Create(1,1,96,96,System.Windows.Media.PixelFormats.Bgra32,null,new byte[]{0,0,255,255},4);var encoder=new System.Windows.Media.Imaging.PngBitmapEncoder();encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bitmap));using(var output=new System.IO.MemoryStream()){encoder.Save(output);picture=output.ToArray();}
   for(var attempt=0;attempt<24;attempt++){
    var staged=Call(desk,"AdminStageSelection","fixture.png","image/png",picture,null);var original=(string)staged.GetType().GetProperty("selectionId").GetValue(staged,null);var selected=original;
    for(var crop=0;crop<3;crop++){var cropped=Call(desk,"AdminCropImage",selected,"{\"x\":0,\"y\":0,\"width\":1,\"height\":1}");selected=(string)cropped.GetType().GetProperty("selectionId").GetValue(cropped,null);if(((System.Collections.IDictionary)selections).Count>2)throw new Exception("Intermediate crop handles leaked");}
    Call(desk,"AdminReleaseSelection",original);if(((System.Collections.IDictionary)selections).Count!=0)throw new Exception("File release leaked root/cropped selection");
   }
   Check(true,"24 repeated choose/crop/release cycles retain no bytes or lifetime quota");
   Set(desk,"rnAdminUploadUrls",new Dictionary<string,string>());var retryFile=Call(desk,"AdminStageSelection","retry.png","image/png",picture,null);var retryId=(string)retryFile.GetType().GetProperty("selectionId").GetValue(retryFile,null);
   Wait(desk,"DispatchAdmin","upload",new string[]{"/api/storage/fixture-upload","{}",retryId,"fixture-context"});
   Check(((System.Collections.IDictionary)selections).Count==1&&Call(desk,"AdminSelectedFile",retryId)!=null,"successful upload retains original bytes for finalize or profile-save retry");
   Call(desk,"AdminReleaseSelection",retryId);Check(((System.Collections.IDictionary)selections).Count==0,"explicit committed-workflow release clears staged upload bytes");
   foreach(var path in new[]{"/work-hub","/work-hub/library","/safety-report","/visits/97"})Check((bool)Call(desk,"NativeAdminNavigationPath",path)&&!(bool)Call(desk,"NativeAdminPath",path),"retained non-Admin destination delegates outside Admin: "+path);
   Check(!(bool)Call(desk,"NativeAdminNavigationPath","/api/auth/login"),"navigation cannot open authentication API paths");
   Check((string)Call(desk,"NormalizeNativeAdminRoute","/mapping/crew/1?date=2026-12-01#sessions")=="/mapping/crew/1?date=2026-12-01#sessions","native route retains selected historical date and fragment");
   Check((string)Call(desk,"NormalizeNativeAdminRoute","/admin/subscriptions?employee=1#licenses")=="/field-employees?employee=1#licenses","legacy native alias preserves query and fragment");
   Check(Call(desk,"NormalizeNativeAdminRoute","//example.test/tickets/1")==null,"native route normalization rejects external origin");
   Console.WriteLine("RNW host boundary checks passed: "+checks);return 0;
  }catch(Exception error){Console.Error.WriteLine(error);return 1;}
 }
}

