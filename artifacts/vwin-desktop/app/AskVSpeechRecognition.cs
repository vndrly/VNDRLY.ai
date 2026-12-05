using System;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class AskVSpeechRecognition
{
    private const int InputSampleRate = 16000;
    private const int RealtimeSampleRate = 24000;

    internal static async Task<string> Transcribe(WorkHubApi api, byte[] wave, CancellationToken cancel)
    {
        var audio = RealtimePcm(wave);
        if (audio == null) return null;
        var credentials = await api.BeginAskVNavigation(cancel).ConfigureAwait(false);
        var token = WorkHubApi.Text(credentials, "clientSecret");
        var model = WorkHubApi.Text(credentials, "model");
        if (token.Length == 0 || model.Length == 0) return null;
        using (var socket = new ClientWebSocket())
        {
            socket.Options.SetRequestHeader("Authorization", "Bearer " + token);
            await socket.ConnectAsync(new Uri("wss://api.openai.com/v1/realtime?model=" + Uri.EscapeDataString(model)), cancel).ConfigureAwait(false);
            var json = new JavaScriptSerializer();
            await Send(socket, json, new
            {
                type = "session.update",
                session = new
                {
                    type = "realtime",
                    audio = new
                    {
                        input = new
                        {
                            format = new { type = "audio/pcm", rate = RealtimeSampleRate },
                            noise_reduction = new { type = "near_field" },
                            transcription = new { model = "gpt-4o-transcribe", language = "en" },
                            turn_detection = (object)null
                        }
                    }
                }
            }, cancel).ConfigureAwait(false);

            while (true)
            {
                var frame = await AskVNavigationIntent.Receive(socket, json, cancel).ConfigureAwait(false);
                var kind = WorkHubApi.Text(frame, "type");
                if (frame == null || kind == "error") return null;
                if (kind == "session.updated") break;
            }

            const int chunkBytes = 9600;
            for (var offset = 0; offset < audio.Length; offset += chunkBytes)
                await Send(socket, json, new { type = "input_audio_buffer.append",
                    audio = Convert.ToBase64String(audio, offset, Math.Min(chunkBytes, audio.Length - offset)) }, cancel).ConfigureAwait(false);
            await Send(socket, json, new { type = "input_audio_buffer.commit" }, cancel).ConfigureAwait(false);

            string committed = null;
            var transcripts = new Dictionary<string, string>();
            while (true)
            {
                var frame = await AskVNavigationIntent.Receive(socket, json, cancel).ConfigureAwait(false);
                var kind = WorkHubApi.Text(frame, "type");
                var item = WorkHubApi.Text(frame, "item_id");
                if (frame == null || kind == "error") return null;
                if (kind == "input_audio_buffer.committed" && item.Length != 0) committed = item;
                if (kind == "conversation.item.input_audio_transcription.completed" && item.Length != 0)
                    transcripts[item] = UsableTranscript(WorkHubApi.Text(frame, "transcript"));
                if (kind == "conversation.item.input_audio_transcription.failed" && item.Length != 0)
                    transcripts[item] = null;
                string result;
                if (committed != null && transcripts.TryGetValue(committed, out result)) return result;
            }
        }
    }

    internal static string UsableTranscript(string value)
    {
        var text = (value ?? "").Trim();
        if (text.IndexOf("VNDRLY, AskV, Work Hub, Gate Map, gatekeeper, watch stander, Inner Circle and Outer Circle",
            StringComparison.OrdinalIgnoreCase) >= 0)
            return null;
        return System.Linq.Enumerable.Any(text, char.IsLetterOrDigit) ? text : null;
    }

    private static Task Send(ClientWebSocket socket, JavaScriptSerializer json, object message, CancellationToken cancel)
    {
        return socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(json.Serialize(message))),
            WebSocketMessageType.Text, true, cancel);
    }

    internal static byte[] RealtimePcm(byte[] wave)
    {
        if (wave == null || wave.Length < 44 || wave.Length > 4 * 1024 * 1024 ||
            Encoding.ASCII.GetString(wave, 0, 4) != "RIFF" || Encoding.ASCII.GetString(wave, 8, 4) != "WAVE")
            return null;
        var pcmOffset = 0;
        var pcmLength = 0;
        var supportedFormat = false;
        for (var offset = 12; offset <= wave.Length - 8;)
        {
            var size = BitConverter.ToInt32(wave, offset + 4);
            var data = offset + 8;
            if (size < 0 || size > wave.Length - data) return null;
            var chunk = Encoding.ASCII.GetString(wave, offset, 4);
            if (chunk == "fmt " && size >= 16)
                supportedFormat = BitConverter.ToInt16(wave, data) == 1 && BitConverter.ToInt16(wave, data + 2) == 1 &&
                    BitConverter.ToInt32(wave, data + 4) == InputSampleRate && BitConverter.ToInt16(wave, data + 14) == 16;
            else if (chunk == "data")
            {
                pcmOffset = data;
                pcmLength = size;
                break;
            }
            offset = data + size + (size & 1);
        }
        if (!supportedFormat || pcmLength < InputSampleRate / 5 || pcmLength % 2 != 0) return null;
        var inputCount = pcmLength / 2;
        var outputCount = inputCount * 3 / 2;
        var output = new byte[outputCount * 2];
        for (var index = 0; index < outputCount; index++)
        {
            var position = index * 2;
            var left = position / 3;
            var right = Math.Min(left + 1, inputCount - 1);
            var part = position % 3;
            var a = BitConverter.ToInt16(wave, pcmOffset + left * 2);
            var b = BitConverter.ToInt16(wave, pcmOffset + right * 2);
            var sample = (a * (3 - part) + b * part) / 3;
            output[index * 2] = (byte)sample;
            output[index * 2 + 1] = (byte)(sample >> 8);
        }
        return output;
    }
}

