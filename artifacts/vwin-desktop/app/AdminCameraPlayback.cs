using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

// A narrow native camera playback bridge; the existing call/media stack is untouched.
// Remote signed URLs stay in host memory. FFmpeg sees only a loopback capability URL.
internal sealed class AdminCameraPlayback : IDisposable
{
    private readonly Uri origin;
    private readonly DateTimeOffset expires;
    private readonly Func<bool> current;
    private readonly HttpClient http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){Timeout=TimeSpan.FromSeconds(20)};
    private readonly TcpListener listener=new TcpListener(IPAddress.Loopback,0);
    private readonly Dictionary<string,Uri> resources=new Dictionary<string,Uri>();
    private readonly string capability=Guid.NewGuid().ToString("N");
    private Window window;private Image image;private TextBlock status;private Process decoder;private bool disposed;
    private readonly DispatcherTimer timer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(1)};
    private string LocalUrl(Uri remote)
    {
        if(remote.Scheme!="https"||remote.UserInfo.Length>0||remote.GetLeftPart(UriPartial.Authority)!=origin.GetLeftPart(UriPartial.Authority))throw new InvalidDataException("The camera playlist changed its authorized origin.");
        var id=Guid.NewGuid().ToString("N");lock(resources){if(resources.Count>20000)throw new InvalidDataException("The camera session needs refreshing.");resources[id]=remote;}
        return "http://127.0.0.1:"+((IPEndPoint)listener.LocalEndpoint).Port+"/"+capability+"/"+id;
    }
    internal AdminCameraPlayback(Uri uri,DateTimeOffset expires,Func<bool> current)
    {this.origin=uri;this.expires=expires;this.current=current;}
    internal void Show(Window owner,string title,string ffmpeg)
    {
        if(!File.Exists(ffmpeg))throw new FileNotFoundException("The native camera decoder is missing from this installation.");
        listener.Start();var serving=Serve();
        image=new Image{Stretch=Stretch.Uniform};status=new TextBlock{Text="Connecting to camera…",Foreground=Brushes.White,Margin=new Thickness(12)};
        var grid=new Grid{Background=Brushes.Black};grid.RowDefinitions.Add(new RowDefinition());grid.RowDefinitions.Add(new RowDefinition{Height=GridLength.Auto});grid.Children.Add(image);Grid.SetRow(status,1);grid.Children.Add(status);
        window=new Window{Owner=owner,Title=string.IsNullOrWhiteSpace(title)?"Camera":title,Width=1000,Height=640,Content=grid,Background=Brushes.Black};window.Closed+=(s,e)=>Dispose();
        var start=new ProcessStartInfo(ffmpeg,"-hide_banner -nostdin -loglevel quiet -threads 2 -i "+LocalUrl(origin)+" -an -vf fps=8,scale=960:-2 -f image2pipe -vcodec mjpeg pipe:1"){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true};
        decoder=Process.Start(start);if(decoder==null)throw new InvalidOperationException("The camera decoder did not start.");var discard=decoder.StandardError.ReadToEndAsync();var frames=ReadFrames();
        timer.Tick+=(s,e)=>{if(!current()||DateTimeOffset.UtcNow>=expires)Dispose();};timer.Start();window.Show();
    }
    private async Task Serve()
    {
        try{while(!disposed){var socket=await listener.AcceptTcpClientAsync();var operation=ServeSocket(socket);}}catch(ObjectDisposedException){}catch(SocketException){}
    }
    private async Task ServeSocket(TcpClient socket)
    {
        using(socket)
        try{
            if(disposed||!current()||DateTimeOffset.UtcNow>=expires)return;
            socket.ReceiveTimeout=10000;socket.SendTimeout=10000;
            using(var stream=socket.GetStream())
            {
                var header=new MemoryStream();var one=new byte[1];var tail=0;
                while(header.Length<16384){if(await stream.ReadAsync(one,0,1)==0)return;header.WriteByte(one[0]);tail=(tail<<8)|one[0];if(tail==0x0d0a0d0a)break;}
                var lines=Encoding.ASCII.GetString(header.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None);var first=lines[0].Split(' ');Uri remote;
                if(first.Length!=3||first[0]!="GET"||!first[1].StartsWith("/"+capability+"/",StringComparison.Ordinal))return;
                var id=first[1].Substring(capability.Length+2);lock(resources){if(!resources.TryGetValue(id,out remote))return;}
                using(var request=new HttpRequestMessage(HttpMethod.Get,remote))
                {
                    foreach(var line in lines)if(line.StartsWith("Range:",StringComparison.OrdinalIgnoreCase)){var range=line.Substring(6).Trim();if(Regex.IsMatch(range,"^bytes=[0-9]+-[0-9]*$"))request.Headers.TryAddWithoutValidation("Range",range);}
                    using(var response=await http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead))
                    {
                        if(!response.IsSuccessStatusCode)return;var bytes=await ReadBytes(response,64*1024*1024);var mime=response.Content.Headers.ContentType==null?"application/octet-stream":response.Content.Headers.ContentType.MediaType;
                        if(mime.IndexOf("mpegurl",StringComparison.OrdinalIgnoreCase)>=0||(bytes.Length>=7&&Encoding.ASCII.GetString(bytes,0,7)=="#EXTM3U"))
                        {
                            bytes=Encoding.UTF8.GetBytes(RewritePlaylist(remote,new UTF8Encoding(false,true).GetString(bytes)));mime="application/vnd.apple.mpegurl";
                        }
                        if(disposed||!current()||DateTimeOffset.UtcNow>=expires)return;
                        var reply="HTTP/1.1 "+(int)response.StatusCode+" "+(response.StatusCode==HttpStatusCode.PartialContent?"Partial Content":"OK")+"\r\nContent-Type: "+mime+"\r\nContent-Length: "+bytes.Length+"\r\nConnection: close\r\n";
                        if(response.Content.Headers.ContentRange!=null)reply+="Content-Range: "+response.Content.Headers.ContentRange+"\r\n";
                        var prefix=Encoding.ASCII.GetBytes(reply+"\r\n");await stream.WriteAsync(prefix,0,prefix.Length);await stream.WriteAsync(bytes,0,bytes.Length);
                    }
                }
            }
        }catch(Exception error){if(!(error is IOException||error is HttpRequestException||error is TaskCanceledException||error is ObjectDisposedException||error is InvalidOperationException||error is ArgumentException))throw;}
    }
    private string RewritePlaylist(Uri remote,string manifest)
    {
        var output=new StringBuilder();
        foreach(var source in manifest.Split('\n')){var line=source.TrimEnd('\r');if(line.Length>0&&!line.StartsWith("#",StringComparison.Ordinal))line=LocalUrl(new Uri(remote,line));else if(line.StartsWith("#",StringComparison.Ordinal))line=Regex.Replace(line,"URI=\"([^\"]+)\"",match=>"URI=\""+LocalUrl(new Uri(remote,match.Groups[1].Value))+"\"");output.Append(line).Append('\n');}
        return output.ToString();
    }
    private static async Task<byte[]> ReadBytes(HttpResponseMessage response,int limit)
    {if(response.Content.Headers.ContentLength>limit)throw new InvalidDataException();using(var input=await response.Content.ReadAsStreamAsync())using(var output=new MemoryStream()){var block=new byte[81920];int count;while((count=await input.ReadAsync(block,0,block.Length))>0){if(output.Length+count>limit)throw new InvalidDataException();output.Write(block,0,count);}return output.ToArray();}}
    private async Task ReadFrames()
    {
        try{
            using(var frame=new MemoryStream())
            {
                var block=new byte[65536];var previous=-1;var inside=false;int count;
                while(!disposed&&(count=await decoder.StandardOutput.BaseStream.ReadAsync(block,0,block.Length))>0)
                for(var i=0;i<count;i++)
                {
                    var value=block[i];if(!inside&&previous==255&&value==216){frame.SetLength(0);frame.WriteByte(255);inside=true;}
                    if(inside){frame.WriteByte(value);if(frame.Length>8*1024*1024)throw new InvalidDataException();if(previous==255&&value==217){frame.Position=0;var bitmap=BitmapFrame.Create(frame,BitmapCreateOptions.None,BitmapCacheOption.OnLoad);bitmap.Freeze();image.Source=bitmap;status.Text="Live camera · closes when authorization expires";inside=false;}}
                    previous=value;
                }
            }
            if(!disposed)status.Text="Camera stream ended. Close this window and reconnect.";
        }catch(Exception error){if(!disposed)status.Text="Camera playback is unavailable. Close this window and reconnect.";if(!(error is IOException||error is InvalidOperationException||error is ObjectDisposedException||error is NotSupportedException))throw;}
    }
    public void Dispose()
    {
        if(disposed)return;disposed=true;timer.Stop();listener.Stop();http.Dispose();lock(resources)resources.Clear();
        if(decoder!=null){try{if(!decoder.HasExited)decoder.Kill();}catch(InvalidOperationException){}decoder.Dispose();decoder=null;}
        if(window!=null){var closing=window;window=null;closing.Close();}
    }
}

internal sealed partial class WorkHubDesk
{
    private AdminCameraPlayback rnAdminCamera;
    private void StopAdminCamera(){if(rnAdminCamera!=null){rnAdminCamera.Dispose();rnAdminCamera=null;}}
    private async Task<bool> PlayAdminCamera(string channelId,string title,string context)
    {
        Guid id;if(!Guid.TryParse(channelId,out id))throw new ArgumentException("Choose a valid camera channel.");await EnsureAdminContext(context);
        var response=await api.NativeAdminRequest("POST","/api/camera-channels/"+id.ToString()+"/playback","{\"protocol\":\"hls\"}",null);await EnsureAdminContext(context);
        var body=WorkHubApi.Get(response,"body") as Dictionary<string,object>;Uri uri;DateTimeOffset expires;
        if(WorkHubApi.Number(response,"status")!=200||WorkHubApi.Text(body,"protocol")!="hls"||!Uri.TryCreate(WorkHubApi.Text(body,"url"),UriKind.Absolute,out uri)||uri.Scheme!="https"||uri.UserInfo.Length>0||!DateTimeOffset.TryParse(WorkHubApi.Text(body,"expiresAt"),CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out expires)||expires<=DateTimeOffset.UtcNow)throw new InvalidOperationException("An authorized camera stream is unavailable.");
        StopAdminCamera();var captured=rnAdminSession;
        rnAdminCamera=new AdminCameraPlayback(uri,expires,()=>ReferenceEquals(captured,desktopSession)&&rnAdminContextKey==context);
        try{rnAdminCamera.Show(window,title,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"NativeVideo","ffmpeg.exe"));return true;}catch{StopAdminCamera();throw;}
    }
}
