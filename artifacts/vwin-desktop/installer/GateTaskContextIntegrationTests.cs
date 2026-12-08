using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.Serialization;
internal static class GateTaskContextIntegrationTests
{
 const BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
 static void Check(bool ok,string name){if(!ok)throw new Exception(name);}
 static void Main(string[] args){
  var assembly=Assembly.LoadFrom(args[0]);var type=assembly.GetType("WorkHubDesk");var conversation=assembly.GetType("AskVLiveWorkspace+Conversation");
  var desk=FormatterServices.GetUninitializedObject(type);var task=Activator.CreateInstance(conversation,true);var turns=new Queue<object>();turns.Enqueue("old visitor");
  var transcript=new List<string>{"You: check in","AskV: saved canonical receipt"};
  type.GetField("liveAskV",F).SetValue(desk,task);type.GetField("recentAskVTurns",F).SetValue(desk,turns);type.GetField("currentAskVQuestion",F).SetValue(desk,"Confirm");type.GetField("transcriptArchive",F).SetValue(desk,transcript);
  var reset=type.GetMethod("ResetCompletedGateTask",F);
  Check(!(bool)reset.Invoke(desk,null),"Unverified task stays open");Check(turns.Count==1,"Unverified context retained");
  conversation.GetField("GateTaskCompleted",F).SetValue(task,true);
  Check((bool)reset.Invoke(desk,null),"Verified task reset");Check(turns.Count==0,"Old task context removed");
  Check(type.GetField("currentAskVQuestion",F).GetValue(desk)==null,"Current confirmation cleared");
  var next=type.GetField("liveAskV",F).GetValue(desk);Check(!ReferenceEquals(task,next),"Fresh task session");
  Check(!Equals(conversation.GetField("Id",F).GetValue(task),conversation.GetField("Id",F).GetValue(next)),"Fresh task identifier");
  Check(transcript.Count==2&&ReferenceEquals(transcript,type.GetField("transcriptArchive",F).GetValue(desk)),"Visible conversation and receipt preserved");
  Check(!(bool)reset.Invoke(desk,null),"Reset consumed once");Console.WriteLine("Actual native Gate context reset checks passed");
 }
}
