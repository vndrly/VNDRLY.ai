The existing V/WIN native worker sources, go.mod and go.sum were copied unchanged
from C:/Users/JohnElerick/DEV/GlassWidget/NativeMedia on 2026-12-06 before adding
local microphone transcription events. The codec, media SDK and Windows audio
dependencies are the existing worker's dependencies; none were added.

Repository sources are now the packaging source of truth. NativeVideo remains
the existing separately supplied FFmpeg runtime, resolved beside the worker.
The worker's transcription event is opt-in, local microphone only, 500ms PCM16
mono at 16kHz, and suppressed while muted or past the microphone deadline.
Ask V utterance mode remains separate and unchanged.
