using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;

// One stream, ordered bounded frames, and an awaited close before a replacement.
// The caller owns consent/audio-lease checks and must Stop before revoking capture.
internal sealed class NativeTranscriptionStream
{
    private readonly Func<Task<string>> open;
    private readonly Func<string,int,byte[],Task> send;
    private readonly Func<string,Task> close;
    private Task starting, processing = Task.FromResult(true);
    private string session;
    private bool stopped;
    private int pending, sequence;
    private readonly int maximumPending;
    internal bool IsActive { get { return !stopped && session != null; } }
    internal NativeTranscriptionStream(Func<Task<string>> open, Func<string,int,byte[],Task> send, Func<string,Task> close,int maximumPending=3)
    { this.open=open; this.send=send; this.close=close;this.maximumPending=maximumPending; }
    internal Task Start() { return starting ?? (starting=Begin()); }
    private async Task Begin()
    {
        try {
            var id=await open();
            if(stopped) { await close(id); return; }
            session=id;
        } catch { stopped=true; }
    }
    internal bool TryFrame(byte[] pcm)
    {
        if(!IsActive || pcm==null || pcm.Length!=16000) return false;
        if(pending>=maximumPending) { stopped=true; processing=FinishAfter(processing); return false; }
        pending++;
        processing=Append(processing,pcm);
        return true;
    }
    private async Task Append(Task previous,byte[] pcm)
    {
        await previous;
        try { if(!stopped && session!=null) await send(session,sequence++,pcm); }
        catch { stopped=true; }
        finally { pending--; }
        if(stopped) await Finish();
    }
    private async Task FinishAfter(Task previous) { await previous; await Finish(); }
    private async Task Finish()
    {
        var id=session;session=null;
        if(id!=null) try { await close(id); } catch { }
    }
    internal async Task Stop()
    {
        stopped=true;
        if(starting!=null)await starting;
        await processing;
        await Finish();
    }
    internal Task Drain() { return processing; }
    internal static byte[] Wav(byte[] pcm)
    {
        using(var output=new MemoryStream()) using(var writer=new BinaryWriter(output)) {
            writer.Write(Encoding.ASCII.GetBytes("RIFF"));writer.Write(36+pcm.Length);
            writer.Write(Encoding.ASCII.GetBytes("WAVEfmt "));writer.Write(16);writer.Write((short)1);
            writer.Write((short)1);writer.Write(16000);writer.Write(32000);writer.Write((short)2);writer.Write((short)16);
            writer.Write(Encoding.ASCII.GetBytes("data"));writer.Write(pcm.Length);writer.Write(pcm);return output.ToArray();
        }
    }
}
