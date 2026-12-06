using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Media;
using System.Reflection;

/** UI-thread owned. Uses the same bundled VNDRLY defaults as the mobile app. */
internal sealed class DesktopAlertSounds {
 private readonly Action<string,bool> play;
 private readonly Action stop;
 private string callId;
 private readonly Dictionary<string,DateTime> meetings=new Dictionary<string,DateTime>();
 private readonly Dictionary<string,DateTime> messages=new Dictionary<string,DateTime>();
 private SoundPlayer player;
 private Stream stream;
 internal DesktopAlertSounds(){play=PlayResource;stop=StopPlayer;}
 internal DesktopAlertSounds(Action<string,bool> play,Action stop){this.play=play;this.stop=stop;}
 internal void UpdateIncoming(string call,string meeting){
  if(callId!=call){stop();callId=call;if(!string.IsNullOrEmpty(call))play("vndrly_call_ring.wav",true);}
  if(string.IsNullOrEmpty(call)&&!string.IsNullOrEmpty(meeting)&&Remember(meetings,meeting,TimeSpan.FromDays(1)))play("vndrly_bell_toll.wav",false);
 }
 internal void Message(string id){
  if(!string.IsNullOrEmpty(callId)||string.IsNullOrEmpty(id)||!Remember(messages,id,TimeSpan.FromMinutes(2)))return;
  play("vndrly_bell_ring.wav",false);
 }
  private static bool Remember(Dictionary<string,DateTime> seen,string id,TimeSpan ttl){
  var now=DateTime.UtcNow;
  foreach(var expired in seen.Where(pair=>now-pair.Value>ttl).Select(pair=>pair.Key).ToArray())seen.Remove(expired);
  if(seen.ContainsKey(id))return false;
  if(seen.Count>=512)seen.Remove(seen.OrderBy(pair=>pair.Value).First().Key);
  seen[id]=now;return true;
 }
 internal void Stop(){stop();callId=null;meetings.Clear();messages.Clear();}
 private void PlayResource(string name,bool loop){
  StopPlayer();
  try{
   stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
   if(stream==null)return;
   player=new SoundPlayer(stream);player.Load();
   if(loop)player.PlayLooping();else player.Play();
  }catch(InvalidOperationException){StopPlayer();}catch(IOException){StopPlayer();}
 }
 private void StopPlayer(){if(player!=null){player.Stop();player.Dispose();player=null;}if(stream!=null){stream.Dispose();stream=null;}}
}
