using System;
using System.Collections.Generic;
using System.Threading.Tasks;
internal static class NativeTranscriptionTests {
 static void Check(bool ok,string name){if(!ok)throw new Exception(name);Console.WriteLine("PASS "+name);}
 public static void Main(){Run().GetAwaiter().GetResult();}
 static async Task Run(){
  var sent=new List<string>();var opening=new TaskCompletionSource<string>();var sending=new TaskCompletionSource<bool>();
  var stream=new NativeTranscriptionStream(()=>opening.Task,(id,n,pcm)=>{sent.Add(id+":"+n);return sending.Task;},id=>{sent.Add("close:"+id);return Task.FromResult(true);});
  var start=stream.Start();var duplicate=stream.Start();Check(Object.ReferenceEquals(start,duplicate),"duplicate start shares opening session");
  var stopping=stream.Stop();opening.SetResult("old");await start;await stopping;Check(sent.Count==1&&sent[0]=="close:old","stop during open closes stale session without capture");
  stream=new NativeTranscriptionStream(()=>Task.FromResult("new"),(id,n,pcm)=>{sent.Add(id+":"+n);return sending.Task;},id=>{sent.Add("close:"+id);return Task.FromResult(true);});
  await stream.Start();Check(!stream.TryFrame(new byte[2]),"reject malformed PCM");
  Check(stream.TryFrame(new byte[16000]),"accept exact 500ms PCM");
  for(int i=0;i<5;i++)stream.TryFrame(new byte[16000]);
  Check(!stream.IsActive,"bounded backlog stops capture");sending.SetResult(true);await stream.Stop();
  Check(sent.Contains("close:new"),"backpressure closes stream");
  var inference=new TaskCompletionSource<bool>();
  stream=new NativeTranscriptionStream(()=>Task.FromResult("native"),(id,n,pcm)=>inference.Task,id=>Task.FromResult(true),90);
  await stream.Start();bool admitted=true;for(int i=0;i<90;i++)admitted &= stream.TryFrame(new byte[16000]);Check(admitted,"native inference retains a bounded window during a slow response");
  Check(stream.IsActive&&!stream.TryFrame(new byte[16000]),"native inference tolerates 45 seconds but rejects unbounded backlog");inference.SetResult(true);await stream.Stop();
  int opens=0;stream=new NativeTranscriptionStream(()=>{opens++;return Task.FromResult("error");},(id,n,pcm)=>{throw new InvalidOperationException("denied");},id=>Task.FromResult(true));
  await stream.Start();stream.TryFrame(new byte[16000]);await stream.Stop();Check(!stream.IsActive&&opens==1,"rejection halts without duplicate opens");
  var wav=NativeTranscriptionStream.Wav(new byte[32000]);Check(wav.Length==32044&&wav[0]==82&&BitConverter.ToInt32(wav,24)==16000,"native provider WAV is PCM16 mono 16kHz");
 }
}
