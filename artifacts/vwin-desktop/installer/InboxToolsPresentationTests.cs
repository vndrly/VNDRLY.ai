using System;
using System.Collections.Generic;
internal static class InboxToolsPresentationTests
{
 static void Check(bool value,string name){if(!value)throw new Exception(name);}
 static int Main(){try{
  Check(InboxToolsContract.Query("Sam & <sam@example.test>",false)=="&q=Sam%20%26%20%3Csam%40example.test%3E&sort=newest","Provider-wide plain search is encoded and newest sort uses canonical contract.");
  Check(InboxToolsContract.Query("",true)=="&sort=oldest","Oldest requests server ordering, never page-only sorting.");
  Check(InboxToolsContract.Counts(new Dictionary<string,object>{{"total",1000},{"unread",125}}).Contains("125 unread"),"Counts come from complete inbox summary.");
  bool rejected=false;try{InboxToolsContract.Counts(new Dictionary<string,object>{{"total",4},{"unread",5}});}catch(InvalidOperationException){rejected=true;}
  Check(rejected,"Invalid or missing counts cannot become fabricated totals.");
  Console.WriteLine("Inbox tools contracts: 4 checks passed; no network or favorite writes.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}}
}
