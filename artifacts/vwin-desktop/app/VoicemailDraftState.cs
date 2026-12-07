using System;
internal sealed class VoicemailDraftState
{
 internal byte[] Audio;
 internal int DurationMs;
 internal readonly Guid OperationId=Guid.NewGuid();
 private object session;
 private bool cancelled,sending,completed;
 internal static bool Eligible(string status,int caller,int actor) { return actor>0&&caller==actor&&(status=="missed"||status=="declined"||status=="busy"||status=="unavailable"||status=="voicemail"); }
 internal void Prepare(object owner,byte[] audio,int duration) {
  if(cancelled||sending||completed)throw new InvalidOperationException("This draft is closed.");
  if(audio==null||audio.Length<64||audio.Length>4*1024*1024||duration<1||duration>120000)throw new InvalidOperationException("Record up to two minutes and 4 MB.");
  session=owner;Audio=audio;DurationMs=duration;
 }
 internal bool CanSend(object owner){return !cancelled&&!sending&&!completed&&Audio!=null&&ReferenceEquals(owner,session);}
 internal bool CanUpload(object owner){return !cancelled&&sending&&!completed&&Audio!=null&&ReferenceEquals(owner,session);}
 internal bool BeginSend(object owner){if(!CanSend(owner))return false;sending=true;return true;}
 internal void EndSend(bool success){sending=false;completed=success;if(success)Audio=null;}
 internal void Cancel(){cancelled=true;Audio=null;}
}
internal sealed class VoicemailComposerOwnership
{
 private Action close;
 internal bool IsOpen {get{return close!=null;}}
 internal bool TryOpen(Action cleanup){if(IsOpen)return false;close=cleanup;return true;}
 internal void Close(){var cleanup=close;close=null;if(cleanup!=null)cleanup();}
 internal void Release(){close=null;}
}
