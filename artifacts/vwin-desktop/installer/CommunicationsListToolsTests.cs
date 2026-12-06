using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
internal static class CommunicationsListToolsTests
{
 private static int checks;private static Type rules;
 private static void Check(bool value,string name){if(!value)throw new Exception(name);checks++;}
 private static Dictionary<string,object> Row(params object[] values){var d=new Dictionary<string,object>();for(int i=0;i<values.Length;i+=2)d.Add((string)values[i],values[i+1]);return d;}
 private static List<Dictionary<string,object>> View(IEnumerable<Dictionary<string,object>> rows,string q,bool oldest,string mode){return ((IEnumerable<Dictionary<string,object>>)rules.GetMethod("FilterAndOrder",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{rows,q,oldest,mode})).ToList();}
 [STAThread]public static void Main(string[] args){rules=Assembly.LoadFrom(args[0]).GetType("CommunicationsListRules");if(rules==null)throw new Exception("Loaded communications filtering/order implementation is missing.");
  var newest=Row("recipientName","Alice Smith","createdAt","2026-12-06T18:00:00Z","incoming",false);var oldest=Row("callerName","Bob Jones","createdAt","2026-12-01T18:00:00Z","incoming",true);var missing=Row("senderName","Carol","transcript","Pump handoff notes");var all=new[]{oldest,newest,missing};
  Check(View(all,"",false,"calls").SequenceEqual(new[]{newest,oldest,missing}),"Newest order with undated last");Check(View(all,"",true,"calls").SequenceEqual(new[]{oldest,newest,missing}),"Oldest order with undated last");
  Check(View(all," ALICE ",false,"calls").SequenceEqual(new[]{newest}),"Name filter trims and ignores case");Check(View(all,"handoff",false,"voicemail").SequenceEqual(new[]{missing}),"Existing transcript content searchable");Check(View(all,"absent",false,"calls").Count==0,"No results honest");Check(View(all,"",false,"calls").Count==3,"Clearing filter recovers original items");
  var meeting=Row("meeting",Row("title","Safety sync","agenda","Rig training"),"occurrence",Row("startsAt","2026-12-07T12:00:00Z"));Check(View(new[]{meeting},"training",false,"meetings").Count==1,"Nested meeting agenda searchable");
  var meeting2=Row("meeting",Row("title","Earlier"),"occurrence",Row("startsAt","2026-12-06T12:00:00Z"));Check(View(new[]{meeting2,meeting},"",false,"meetings")[0]==meeting,"Scheduled order uses occurrence start");
  var isCall=rules.GetMethod("IsCall",BindingFlags.NonPublic|BindingFlags.Static);var outgoing=rules.GetMethod("Outgoing",BindingFlags.NonPublic|BindingFlags.Static);Check((bool)isCall.Invoke(null,new[]{newest})&&(bool)outgoing.Invoke(null,new[]{newest}),"Outgoing call structural direction");Check((bool)isCall.Invoke(null,new[]{oldest})&&!(bool)outgoing.Invoke(null,new[]{oldest}),"Incoming call structural direction");Check(!(bool)isCall.Invoke(null,new[]{meeting}),"Meeting does not become call bubble");
  Check(all[0]==oldest&&all[1]==newest&&all[2]==missing,"Filtering and ordering leave original collection intact");Console.WriteLine("Loaded communications: "+checks+" synthetic filter/order/direction checks passed; no requests or writes.");
 }
}
