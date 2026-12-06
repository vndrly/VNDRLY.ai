using System;
using System.Linq;
internal static class MailboxPagingSelectionTests
{
 static void Require(bool value,string reason){if(!value)throw new Exception(reason);}
 static int Main(){try{
  var state=new MailboxPageState();var session=new object();state.Reset(session,"a",false);
  state.Accept(0,null,"opaque+/==?&",Enumerable.Range(1,50).Select(x=>x.ToString()));
  Require(state.Page==1&&state.Next=="opaque+/==?&","Opaque provider cursor is retained.");
  state.SelectAll(true);Require(state.Selected.Count==50,"Select all selects current page up to fifty.");
  state.Select("foreign",true);Require(state.Selected.Count==50,"Off-page ids cannot enter selection.");
  state.Accept(1,state.Next,null,new[]{"next"});Require(state.Page==2&&state.Selected.Count==0&&state.PreviousCursor==null,"Next clears selection and preserves first-page cursor.");
  Require(state.CursorFor(-1)==null,"Previous uses the original cursor.");
  state.Reset(session,"b",false);Require(state.Page==1&&state.Selected.Count==0&&state.Next==null,"Account change clears cursor history and selection.");
  Require(!state.Matches(new object(),"b",false),"Session drift invalidates operations.");
  state.Accept(0,null,null,new[]{"failed","success"});state.SelectAll(true);state.CompleteTrash("success");
  Require(state.Selected.SequenceEqual(new[]{"failed"}),"Partial success removes only saved messages; failures remain selected for retry.");
  state.Reset(new object(),"a",false);Require(state.Selected.Count==0,"New session has no old selection.");
  Console.WriteLine("Mailbox paging/selection: 9 checks passed; no network or deletes.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}}
}
