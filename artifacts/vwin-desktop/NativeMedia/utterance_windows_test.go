package main

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func TestUtteranceWaitsThroughBriefPause(t *testing.T) {
	var u utterance
	quiet := make([]int16, voiceFrame)
	voice := make([]int16, voiceFrame)
	for i := range voice {
		voice[i] = 640
		if i%2 == 0 {
			voice[i] = -640
		}
	}
	for i := 0; i < 70; i++ {
		if u.appendFrame(quiet) {
			t.Fatal("recording ended while waiting for speech")
		}
	}
	for i := 0; i < 16; i++ {
		if u.appendFrame(voice) {
			t.Fatal("recording ended while speaking")
		}
	}
	if !u.heard {
		t.Fatal("voice was not detected")
	}
	for i := 0; i < 78; i++ {
		if u.appendFrame(quiet) {
			t.Fatal("recording ended during a pause")
		}
	}
	for i := 0; i < 16; i++ {
		if u.appendFrame(voice) {
			t.Fatal("recording ended while speaking again")
		}
	}
	ended := false
	for i := 0; i < 100; i++ {
		if u.appendFrame(quiet) {
			ended = true
			break
		}
	}
	if !ended {
		t.Fatal("microphone stayed open after final silence")
	}
	var wave bytes.Buffer
	if err := u.writeWAV(&wave); err != nil {
		t.Fatal(err)
	}
	data := wave.Bytes()
	if string(data[:4]) != "RIFF" || string(data[8:12]) != "WAVE" || binary.LittleEndian.Uint32(data[24:28]) != voiceRate ||
		int(binary.LittleEndian.Uint32(data[40:44])) != len(data)-44 {
		t.Fatal("invalid 16 kHz audio for transcription")
	}
}
