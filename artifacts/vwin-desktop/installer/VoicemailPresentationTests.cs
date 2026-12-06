using System;
internal static class VoicemailPresentationTests {
 static void Require(bool pass,string message){if(!pass)throw new Exception(message);}
 static int Main(){try{
 var state=new VoicemailPlaybackState(); var first=state.Begin("first"); var next=state.Begin("next");
 Require(!state.Owns(first)&&state.Owns(next),"Switching messages must reject stale audio downloads.");
 state.Playing=true; state.Reset(); Require(!state.Playing&&state.MessageId==null&&!state.Owns(next),"Closing playback invalidates pending audio and resets play state.");
 Require(VoicemailPlaybackState.Clock(65)=="1:05"&&VoicemailPlaybackState.Clock(-1)=="0:00","Player clock formats minutes and clamps negative position.");
 var draft=new VoicemailDraftState(); var session=new object();
 Require(!draft.CanSend(session),"Empty draft cannot send.");
 Require(!VoicemailDraftState.Eligible("active",1,1)&&!VoicemailDraftState.Eligible("missed",2,1),"Active calls and other callers cannot record voicemail.");
 Require(VoicemailDraftState.Eligible("missed",1,1),"Missed outgoing call allows voicemail.");
 draft.Prepare(session,new byte[64],1000);
 Require(!draft.CanSend(new object()),"Session change rejects draft.");
 Require(draft.BeginSend(session)&&!draft.BeginSend(session),"Duplicate send is blocked.");
 var operation=draft.OperationId;draft.EndSend(false);
 Require(draft.BeginSend(session)&&draft.OperationId==operation,"Rejected or unconfirmed upload retries use the same operation id.");
 draft.EndSend(true);Require(!draft.CanSend(session),"Confirmed send cannot be resent.");
 var cancelled=new VoicemailDraftState();cancelled.Prepare(session,new byte[64],1000);cancelled.Cancel();Require(!cancelled.BeginSend(session),"Cancelled audio cannot enter transport.");
 var rejected=false;try{new VoicemailDraftState().Prepare(session,new byte[64],120001);}catch(InvalidOperationException){rejected=true;}
 Require(rejected,"Oversized duration is rejected before upload.");
 draft.Cancel();Require(!draft.CanSend(session),"Cancelled recording cannot send.");
 var delayed=new VoicemailDraftState();delayed.Prepare(session,new byte[64],1000);delayed.BeginSend(session);
 var preflight=new System.Threading.Tasks.TaskCompletionSource<bool>();var uploads=0;
 var pending=preflight.Task.ContinueWith(done=>{if(delayed.CanUpload(session))uploads++;});
 delayed.Cancel();preflight.SetResult(true);pending.Wait();Require(uploads==0,"Closing during delayed preflight must never upload.");
 var ownership=new VoicemailComposerOwnership();var stops=0;
 Require(ownership.TryOpen(()=>stops++),"First composer owns the recording lifecycle.");
 Require(!ownership.TryOpen(()=>stops+=100),"Second composer cannot acquire microphone ownership.");
 ownership.Close();Require(stops==1&&!ownership.IsOpen,"Session cleanup closes and stops the owned composer.");
 ownership.Close();Require(stops==1,"Repeated session cleanup is safe.");
 Require(ownership.TryOpen(()=>stops++),"A new session can create a fresh composer after cleanup.");ownership.Close();
 Console.WriteLine("Voicemail state: 19 checks passed; no network, recording or calls.");return 0;
 }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}}
}
