package main

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"testing"
	"time"
)

func TestTranscriptionOnlyEmitsAuthorizedLocalMicrophoneFrames(t *testing.T) {
	var output bytes.Buffer
	b, err := newBridge(&output, false)
	if err != nil {
		t.Fatal(err)
	}
	defer b.close()
	samples := make([]int16, 160)
	for i := range samples {
		samples[i] = 1234
	}
	for i := 0; i < 25; i++ {
		b.transcribe(samples)
	}
	if output.Len() != 0 {
		t.Fatal("disabled capture emitted audio")
	}
	if err = b.handle(command{Op: "transcription", Enabled: true}); err != nil {
		t.Fatal(err)
	}
	b.muteDeadline.Store(time.Now().Add(time.Minute).UnixMilli())
	for i := 0; i < 25; i++ {
		b.transcribe(samples)
	}
	if output.Len() != 0 {
		t.Fatal("muted capture emitted audio")
	}
	b.muted.Store(false)
	for i := 0; i < 24; i++ {
		b.transcribe(samples)
	}
	if output.Len() != 0 {
		t.Fatal("partial frame emitted")
	}
	b.transcribe(samples)
	var e event
	if err = json.Unmarshal(bytes.TrimSpace(output.Bytes()), &e); err != nil {
		t.Fatal(err)
	}
	if e.Op != "transcription-pcm" {
		t.Fatalf("unexpected event %s", e.Op)
	}
	data, err := base64.StdEncoding.DecodeString(e.Payload.(string))
	if err != nil {
		t.Fatal(err)
	}
	if len(data) != 16000 || binary.LittleEndian.Uint16(data) != 1234 {
		t.Fatal("expected 500ms PCM16 mono at 16kHz")
	}
	output.Reset()
	for i := 0; i < 10; i++ {
		b.transcribe(samples)
	}
	b.muted.Store(true)
	b.transcribe(samples)
	b.muted.Store(false)
	for i := 0; i < 24; i++ {
		b.transcribe(samples)
	}
	if output.Len() != 0 {
		t.Fatal("mute did not discard partial audio")
	}
	b.muteDeadline.Store(0)
	b.transcribe(samples)
	if output.Len() != 0 {
		t.Fatal("expired microphone lease emitted audio")
	}
}
