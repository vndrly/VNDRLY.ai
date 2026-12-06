using System;
using System.Collections.Generic;
using System.Reflection;
internal static class PollCreationTests
{
 private static int checks;private static Type rules;
 private static void Check(bool good,string label){if(!good)throw new Exception(label);checks++;}
 private static object Config(string title,string question,string choices,int hours,string audience,int[] ids){return rules.GetMethod("Config",BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,new object[]{title,"Description",question,choices,hours,"America/Chicago",audience,ids});}
 private static void Reject(Action action,string label){try{action();}catch(TargetInvocationException e){if(e.InnerException is ArgumentException){checks++;return;}throw;}throw new Exception(label);}
 public static void Main(string[] args){rules=Assembly.LoadFrom(args[0]).GetType("PollCreationRules");if(rules==null)throw new Exception("Native poll creation implementation is missing.");
 var config=(Dictionary<string,object>)Config(" Safety ","Ready?","Yes\nNo",24,"all_active",new int[0]);Check((string)config["kind"]=="poll"&&(string)config["title"]=="Safety","Canonical poll kind and trimmed title");Check((int)config["maxSelections"]==1&&false.Equals(config["anonymous"]),"Existing creator single named vote defaults");Check(((Dictionary<string,object>)config["audience"])["mode"].Equals("all_active"),"All-active audience explicit");
 Reject(()=>Config("","Q","A\nB",24,"all_active",new int[0]),"Empty title");Reject(()=>Config("T"," ","A\nB",24,"all_active",new int[0]),"Empty question");Reject(()=>Config("T","Q","A",24,"all_active",new int[0]),"Needs two choices");Reject(()=>Config("T","Q",string.Join("\n",new string[21]).Replace("\n","A\n")+"A",24,"all_active",new int[0]),"At most20 choices");Reject(()=>Config("T","Q","A\nB",0,"all_active",new int[0]),"Duration range");Reject(()=>Config("T","Q","A\nB",24,"selected",new int[0]),"Selected audience required");
 var id=Guid.NewGuid().ToString();var saved=new Dictionary<string,object>{{"campaignId",id},{"canManage",true},{"config",config},{"state",new Dictionary<string,object>{{"status","draft"},{"version",0}}}};var match=rules.GetMethod("Matches",BindingFlags.Static|BindingFlags.NonPublic);Check((bool)match.Invoke(null,new object[]{saved,id,config,false}),"Saved draft config matches review");Check(!(bool)match.Invoke(null,new object[]{saved,id,config,true}),"Draft cannot count as published");((Dictionary<string,object>)saved["state"])["status"]="published";Check((bool)match.Invoke(null,new object[]{saved,id,config,true}),"Published exact readback accepted");saved["canManage"]=false;Check(!(bool)match.Invoke(null,new object[]{saved,id,config,true}),"No authority cannot count as saved");Console.WriteLine("Poll creation: "+checks+" synthetic canonical validation/readback checks passed.");
 }
}
