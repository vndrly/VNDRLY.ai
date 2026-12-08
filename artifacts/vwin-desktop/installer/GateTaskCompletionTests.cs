using System;
using System.Collections.Generic;
internal static class GateTaskCompletionTests
{
 static void Require(bool value,string label){if(!value)throw new Exception(label);}
 static Dictionary<string,object> Receipt(string key,string action){return new Dictionary<string,object>{{"ok",true},{key,action},{"verification","canonical_readback"}};}
 static void Main(){
  Require(!GateTaskCompletion.Verified(null),"Missing receipt keeps task");
  foreach(var action in new[]{"visitor_checked_in","visitor_checked_out"})foreach(var key in new[]{"action","completedAction"}){
   var receipt=Receipt(key,action);Require(GateTaskCompletion.Verified(receipt),"Canonical crossing ends task");
   receipt["requiresConfirmation"]=true;Require(!GateTaskCompletion.Verified(receipt),"Review is not completed");receipt.Remove("requiresConfirmation");
   receipt["pending"]=true;Require(!GateTaskCompletion.Verified(receipt),"Pending is not completed");receipt.Remove("pending");
   receipt["ok"]=false;Require(!GateTaskCompletion.Verified(receipt),"Failed save keeps task");receipt["ok"]=true;
   receipt.Remove("verification");Require(!GateTaskCompletion.Verified(receipt),"Success without canonical proof keeps task");
  }
  Require(!GateTaskCompletion.Verified(new Dictionary<string,object>{{"ok",true},{"message","Check-in saved by the Gate form."}}),"Narration never resets task");
  Require(!GateTaskCompletion.Verified(Receipt("action","gate_created")),"Unrelated success keeps task");
  Require(!GateTaskCompletion.Verified(new Dictionary<string,object>{{"ok",false},{"requiresConfirmation",true}}),"Review keeps task");
  Console.WriteLine("Gate completion receipt checks passed");
 }
}
