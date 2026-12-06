package main

import (
	"encoding/base64"
	"encoding/binary"
	"sync"
	"time"
)

// Capture only the existing local microphone, never remote speaker audio.
// Disabled by default. Mute, expired audio ownership and disable discard partials.
type pcmTranscription struct {
	mu      sync.Mutex
	enabled bool
	frame   []byte
}

func (p *pcmTranscription) set(enabled bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.enabled = enabled
	p.frame = nil
}
func (b *bridge) transcribe(samples []int16) {
	p := &b.transcription
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.enabled || b.muted.Load() || time.Now().UnixMilli() >= b.muteDeadline.Load() {
		p.frame = nil
		return
	}
	for _, sample := range samples {
		// The established voice path is 8kHz mono. Upsample its PCM to the backend's
		// 16kHz mono PCM16 contract without changing call codec or device ownership.
		var encoded [4]byte
		binary.LittleEndian.PutUint16(encoded[:2], uint16(sample))
		copy(encoded[2:], encoded[:2])
		p.frame = append(p.frame, encoded[:]...)
		if len(p.frame) == 16000 {
			b.write(event{Op: "transcription-pcm", Payload: base64.StdEncoding.EncodeToString(p.frame)})
			p.frame = nil
		}
	}
}
