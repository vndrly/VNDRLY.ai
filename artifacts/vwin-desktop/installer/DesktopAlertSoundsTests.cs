using System;
using System.Collections.Generic;
internal static class DesktopAlertSoundsTests {
 static void Check(bool ok,string name){if(!ok)throw new Exception(name);Console.WriteLine("PASS "+name);}
 public static void Main(){
 var log=new List<string>(); var sounds=new DesktopAlertSounds((asset,loop)=>log.Add(asset+":"+loop),()=>log.Add("stop"));
 sounds.UpdateIncoming("call1","meeting1"); sounds.UpdateIncoming("call1","meeting1");
 Check(log.Count==2&&log[1]=="vndrly_call_ring.wav:True","one existing default ringtone per incoming call");
 sounds.Message("message1");Check(log.Count==2,"message cannot interrupt ringing");
 sounds.UpdateIncoming(null,"meeting1");Check(log[log.Count-1]=="vndrly_bell_toll.wav:False","meeting uses existing distinct three strike toll");
 int count=log.Count;sounds.UpdateIncoming(null,"meeting1");Check(log.Count==count,"meeting alert does not repeat on polling");
 sounds.UpdateIncoming(null,null);sounds.Message("message1");sounds.Message("message1");Check(log[log.Count-1]=="vndrly_bell_ring.wav:False"&&log.Count==count+1,"one existing bell per message");
 sounds.Stop();Check(log[log.Count-1]=="stop","signout stops playback");
 sounds.UpdateIncoming(null,"meeting1");Check(log[log.Count-1]=="vndrly_bell_toll.wav:False","new session resets deduplication"); sounds.UpdateIncoming(null,null);
 for(int i=0;i<600;i++){sounds.Message("m"+i);sounds.UpdateIncoming(null,"meet"+i);}
 var flags=System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance;
 var messages=typeof(DesktopAlertSounds).GetField("messages",flags).GetValue(sounds);
 Check((int)messages.GetType().GetProperty("Count").GetValue(messages,null)<=512,"message dedup memory bounded at 512 entries");
 var meetings=typeof(DesktopAlertSounds).GetField("meetings",flags).GetValue(sounds);
 Check((int)meetings.GetType().GetProperty("Count").GetValue(meetings,null)<=512,"meeting dedup memory bounded at 512 entries");
 var retained=(Dictionary<string,DateTime>)messages;
 retained["expired"]=DateTime.UtcNow.AddMinutes(-3);int before=log.Count;sounds.Message("expired");Check(log.Count==before+1,"expired message entry is pruned");
 retained=(Dictionary<string,DateTime>)meetings;retained["expired-meeting"]=DateTime.UtcNow.AddDays(-2);before=log.Count;sounds.UpdateIncoming(null,"expired-meeting");Check(log.Count==before+1,"expired meeting entry is pruned");
 sounds.UpdateIncoming("pref-call",null);before=log.Count;sounds.UpdateIncoming(null,null);Check(log.Count==before+1&&log[log.Count-1]=="stop","preference removal stops active ringtone"); }
}

