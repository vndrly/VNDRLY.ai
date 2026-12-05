using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.WebSockets;
using System.Threading;
using System.Speech.Recognition;
using System.Threading.Tasks;
using System.Windows.Automation;

internal sealed partial class WorkHubDesk
{
    private Process voiceCapture;
    private byte[] recoverableRecording;

    private void ToggleVoice()
    {
        if (listening)
        {
            if (voiceCapture != null)
            {
                FinishVoiceCapture();
                return;
            }
            StopVoice();
            VoiceStatus("Voice input canceled.");
            return;
        }
        if (awaitingRecognition || closed || busy) return;
        ClearRecoverableRecording();
#if VWIN_TEST
        var recording = Environment.GetEnvironmentVariable("VWIN_TEST_CAPTURE_FILE");
        if (!string.IsNullOrEmpty(recording))
        {
            TestCapturedVoice(recording);
            return;
        }
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("VWIN_TEST_SPEECH_FILE")))
        {
            StartWindowsVoice();
            return;
        }
#endif
        var media = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "V-WIN-Media.exe");
        if (!File.Exists(media))
        {
            StartWindowsVoice();
            return;
        }
        CaptureVoice(media);
    }

#if VWIN_TEST
    private async void TestCapturedVoice(string recording)
    {
        await Run(() => SubmitCapturedSpeech(File.ReadAllBytes(recording)));
    }
#endif

    private async void CaptureVoice(string media)
    {
        StopSpeech();
        byte[] audio = null;
        bool failed = false;
        using (var worker = new Process
        {
            StartInfo = new ProcessStartInfo(media, "--askv-capture")
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true,
                RedirectStandardError = true, RedirectStandardInput = true
            }
        })
        {
            voiceCapture = worker;
            SetListening(true);
            VoiceStatus("Opening the microphone…");
            voice.Content = "Done";
            AutomationProperties.SetName(voice, "Finish speaking to AskV");
            worker.ErrorDataReceived += (sender, args) =>
            {
                if ((args.Data == "ready" || args.Data == "heard") && !window.Dispatcher.HasShutdownStarted)
                    window.Dispatcher.InvokeAsync(() =>
                    {
                        if (worker == voiceCapture)
                            VoiceStatus(args.Data == "ready" ? "Listening…" : "Listening · finish speaking or select Done");
                    });
            };
            try
            {
                if (!worker.Start()) throw new InvalidOperationException("Could not open audio capture.");
                worker.BeginErrorReadLine();
                using (var bytes = new MemoryStream())
                {
                    await worker.StandardOutput.BaseStream.CopyToAsync(bytes);
                    if (worker.WaitForExit(500) && worker.ExitCode == 0)
                        audio = bytes.ToArray();
                    else failed = true;
                }
            }
            catch (IOException) { failed = true; }
            catch (InvalidOperationException) { failed = true; }
            catch (System.ComponentModel.Win32Exception) { failed = true; }
            if (worker != voiceCapture || closed) return;
            voiceCapture = null;
            SetListening(false);
        }

        if (failed)
        {
            StartWindowsVoice();
            if (listening) VoiceStatus("Using Windows voice recognition. Speak now.");
            return;
        }
        if (audio == null || audio.Length <= 44)
        {
            VoiceStatus("AskV didn’t detect speech. Check your Windows microphone or select Done after speaking.");
            AddTranscript("AskV", transcriptStatus.Text);
            return;
        }
        await Run(() => SubmitCapturedSpeech(audio));
    }

    private void FinishVoiceCapture()
    {
        try
        {
            voiceCapture.StandardInput.WriteLine("finish");
            voiceCapture.StandardInput.Flush();
            VoiceStatus("Finishing your recording…");
        }
        catch (IOException) { }
        catch (InvalidOperationException) { }
    }

    private async Task SubmitCapturedSpeech(byte[] audio)
    {
        var session = desktopSession;
        if (closed || session == null) return;
        recoverableRecording = audio;
        retryVoice.Visibility = System.Windows.Visibility.Collapsed;
        VoiceStatus("AskV is transcribing your request…");
        var cloudText = await TranscribeCapturedSpeech(audio);
        if (closed || !ReferenceEquals(session, desktopSession)) return;
        var cloud = !string.IsNullOrWhiteSpace(cloudText);
        var text = cloudText;
        if (!cloud)
        {
            VoiceStatus("Trying Windows recognition on the same recording…");
            text = await Task.Run(() => RecognizeRecording(audio));
        }
        if (closed || !ReferenceEquals(session, desktopSession)) return;
        if (string.IsNullOrWhiteSpace(text))
        {
            VoiceStatus("AskV couldn’t transcribe that recording. Retry the audio or type your request.");
            retryVoice.Visibility = System.Windows.Visibility.Visible;
            AddTranscript("AskV", transcriptStatus.Text);
            return;
        }

        if (cloud && IsVoiceConfirmation(text))
        {
            var local = await Task.Run(() => RecognizeRecording(audio));
            if (closed || !ReferenceEquals(session, desktopSession)) return;
            if (!ConfirmsSameReview(text, local))
            {
                VoiceStatus("AskV couldn’t verify the confirmation. Say the confirmation shown on the review or click it.");
                TranscriptReply(transcriptStatus.Text, false);
                return;
            }
        }
        ClearRecoverableRecording();
        AddTranscript(cloud ? "You · voice heard" : "You · Windows recognition", text);
        transcriptStatus.Text = "";
        askText.Text = text;
        await Submit(text, true);
    }

    private async Task<string> TranscribeCapturedSpeech(byte[] audio)
    {
        // Use the same English whole-recording transcription as VNDRLY.
        using (var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10)))
        {
            try
            {
                var transcript = AskVSpeechRecognition.UsableTranscript(await api.TranscribeAskV(audio, deadline.Token));
                if (!string.IsNullOrWhiteSpace(transcript)) return transcript;
            }
            catch (HttpRequestException) { }
            catch (WorkHubRequestException error)
            {
                if (error.Status == HttpStatusCode.Unauthorized || error.Status == HttpStatusCode.Forbidden) throw;
            }
            catch (OperationCanceledException) { }
            catch (InvalidOperationException) { }
        }
#if !VWIN_TEST
        using (var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(8)))
        {
            try { return await AskVSpeechRecognition.Transcribe(api, audio, deadline.Token); }
            catch (HttpRequestException) { }
            catch (WorkHubRequestException error)
            {
                if (error.Status == HttpStatusCode.Unauthorized || error.Status == HttpStatusCode.Forbidden) throw;
            }
            catch (WebSocketException) { }
            catch (OperationCanceledException) { }
            catch (InvalidOperationException) { }
            catch (ArgumentException) { }
        }
#endif
        return null;
    }

    private Task RetryVoiceRecording()
    {
        return recoverableRecording == null ? Task.FromResult(false) : SubmitCapturedSpeech(recoverableRecording);
    }

    private void ClearRecoverableRecording()
    {
        recoverableRecording = null;
        retryVoice.Visibility = System.Windows.Visibility.Collapsed;
    }

    private static string RecognizeRecording(byte[] audio)
    {
        try
        {
            using (var verifier = BuildRecognizer())
            using (var wave = new MemoryStream(audio, false))
            {
                verifier.SetInputToWaveStream(wave);
                var result = verifier.Recognize(TimeSpan.FromSeconds(10));
                return result == null ? null : result.Text;
            }
        }
        catch (InvalidOperationException) { return null; }
        catch (ArgumentException) { return null; }
    }

    private static bool IsVoiceConfirmation(string request)
    {
        var gate = GateControlCommand.Parse(request);
        return (gate != null && (gate.Kind.StartsWith("confirm-", StringComparison.Ordinal) || gate.Kind == "retry")) ||
            request.Trim().TrimEnd('.', '?', '!').Equals("submit reviewed ballot", StringComparison.OrdinalIgnoreCase);
    }
    private static bool ConfirmsSameReview(string cloud, string local)
    {
        if (string.IsNullOrWhiteSpace(local) || !IsVoiceConfirmation(local)) return false;
        var cloudCommand = GateControlCommand.Parse(cloud);
        var localCommand = GateControlCommand.Parse(local);
        return cloudCommand == null ? localCommand == null : localCommand != null && cloudCommand.Kind == localCommand.Kind;
    }

}

