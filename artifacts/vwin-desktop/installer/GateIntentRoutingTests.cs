using System;
using System.Collections.Generic;
using System.Reflection;
internal static class GateIntentRoutingTests {
 static Type rules; static int checks;
 static bool Routes(string name,string form,string screen,string control,bool gateOpen) {return (bool)rules.GetMethod("UsesWeb",BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,new object[]{name,form,screen,control,gateOpen});}
 static void Check(bool value,string label){if(!value)throw new Exception(label);checks++;}
 static void Main(string[] args) {
 rules=Assembly.LoadFrom(args[0]).GetType("GateIntentRouting");Check(rules!=null,"Gate create intents need a desktop handoff to the canonical web form");
 Check(Routes("prefill_draft","gate-create","","",false),"Gate draft opens canonical form");
 Check(Routes("open_screen","","gate-map","",false),"Gate map remains in the canonical workspace for follow-up creation");
 Check(Routes("focus_control","","","gate-create-name",true),"Gate field edits use canonical verified controls");
 Check(Routes("focus_control","","","gate-create-save",true),"Explicit submit receives canonical save receipt");
 Check(Routes("prefill_gate_visit","","","",false),"Visitor check-in opens the canonical Gate entry form");
 Check(!Routes("focus_control","","","staff-profile-save",false),"Unrelated native controls retain their handler");
 Check(!Routes("prefill_draft","safety-report","","",false),"Gate repair does not capture unrelated drafts");
 var pathMethod=rules.GetMethod("IsGateWorkspacePath",BindingFlags.Static|BindingFlags.NonPublic);
 foreach(var path in new[]{"/gate","/gate/map","/site-security","/work-hub/site-security","/site-security?handoff=1"})
   Check((bool)pathMethod.Invoke(null,new object[]{path}),"SiteCom aliases use the registered web bridge: "+path);
 Check(!(bool)pathMethod.Invoke(null,new object[]{"/tickets"}),"Other VNDRLY products retain their own handler");
 var outcome=rules.GetMethod("Outcome",BindingFlags.Static|BindingFlags.NonPublic); Check(outcome!=null,"Verified Gate results must survive the realtime deadline without another model round");
 Check((string)outcome.Invoke(null,new object[]{"prefill_gate_visit","","","Review Synthetic Visitor. Nothing saved."})=="Review Synthetic Visitor. Nothing saved.","Canonical review returned unchanged");
 Check(outcome.Invoke(null,new object[]{"focus_control","","staff-profile-save","Saved"})==null,"Unrelated workflow still completes its existing model round");
 Console.WriteLine("Gate intent routing: "+checks+" checks passed.");
 }
}


