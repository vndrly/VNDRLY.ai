using System;
using System.Collections.Generic;
using System.Linq;
internal sealed class MailboxPageState
{
 private object session;private string account;private bool urgent;
 private readonly List<string> history=new List<string>();
 private readonly HashSet<string> displayed=new HashSet<string>(StringComparer.Ordinal);
 internal readonly HashSet<string> Selected=new HashSet<string>(StringComparer.Ordinal);
 internal int Page {get{return history.Count+1;}}
 internal string Cursor,Next;
 internal string PreviousCursor {get{return history.Count==0?null:history[history.Count-1];}}
 internal void Reset(object owner,string mailbox,bool important){session=owner;account=mailbox;urgent=important;history.Clear();displayed.Clear();Selected.Clear();Cursor=Next=null;}
 internal bool Matches(object owner,string mailbox,bool important){return ReferenceEquals(owner,session)&&mailbox==account&&important==urgent;}
 internal string CursorFor(int direction){return direction<0?PreviousCursor:direction>0?Next:null;}
 internal void Accept(int direction,string cursor,string next,IEnumerable<string> ids){
  if(direction>0)history.Add(Cursor);else if(direction<0&&history.Count>0)history.RemoveAt(history.Count-1);else if(direction==0)history.Clear();
  Cursor=cursor;Next=string.IsNullOrEmpty(next)?null:next;
  displayed.Clear();foreach(var id in ids.Where(x=>!string.IsNullOrEmpty(x)).Take(50))displayed.Add(id);Selected.Clear();
 }
 internal void Select(string id,bool value){if(!displayed.Contains(id))return;if(value)Selected.Add(id);else Selected.Remove(id);}
 internal void SelectAll(bool value){Selected.Clear();if(value)foreach(var id in displayed)Selected.Add(id);}
 internal void CompleteTrash(string id){Selected.Remove(id);displayed.Remove(id);}
}
