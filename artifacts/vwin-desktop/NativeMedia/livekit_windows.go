package main

import (
	"bufio"
	"encoding/json"
	"os"

	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4"
)

func runNativeCall() {
	b, err := newBridge(os.Stdout, true)
	if err != nil {
		return
	}
	defer b.close()
	scanner := bufio.NewScanner(os.Stdin)
	if !scanner.Scan() {
		return
	}
	var credentials struct {
		URL, Token string
		Until      int64
	}
	if json.Unmarshal(scanner.Bytes(), &credentials) != nil {
		return
	}

	callback := lksdk.NewRoomCallback()
	callback.OnDisconnected = func() { b.write(event{Op: "disconnected"}) }
	callback.OnTrackSubscribed = func(track *webrtc.TrackRemote, _ *lksdk.RemoteTrackPublication, peer *lksdk.RemoteParticipant) {
		if track.Kind() == webrtc.RTPCodecTypeVideo && b.video != nil {
			b.video.startReceive(track, peer.Identity(), b.write)
		}
		if track.Kind() == webrtc.RTPCodecTypeAudio {
			go func() {
				b.write(event{Op: "peer-audio"})
				if play(track) != nil {
					b.write(event{Op: "error", Kind: "speaker"})
				}
			}()
		}
	}
	room, err := lksdk.ConnectToRoomWithToken(credentials.URL, credentials.Token, callback, lksdk.WithCodecs([]livekit.Codec{
		{Mime: webrtc.MimeTypeOpus},
		{Mime: webrtc.MimeTypePCMU},
		{Mime: webrtc.MimeTypeVP8},
	}))
	if err != nil {
		b.write(event{Op: "error", Kind: "room connection"})
		return
	}
	defer room.Disconnect()
	_, err = room.LocalParticipant.PublishTrack(b.track, &lksdk.TrackPublicationOptions{Name: "microphone"})
	if err != nil {
		b.write(event{Op: "error", Kind: "microphone publication"})
		return
	}

	b.muteDeadline.Store(credentials.Until)
	b.muted.Store(false)
	go func() {
		if record(b) != nil {
			b.write(event{Op: "error", Kind: "microphone"})
		}
	}()
	var publishedVideo bool
	for scanner.Scan() {
		var c command
		if json.Unmarshal(scanner.Bytes(), &c) != nil {
			continue
		}
		if c.Op == "quit" {
			return
		}
		if c.Op == "camera" {
			if c.Enabled && b.video != nil && !publishedVideo {
				if _, err := room.LocalParticipant.PublishTrack(b.video.track, &lksdk.TrackPublicationOptions{Name: "camera", Source: livekit.TrackSource_CAMERA}); err != nil {
					b.write(event{Op: "camera", Kind: "unavailable"})
					continue
				}
				publishedVideo = true
			}
			b.setCamera(c.Enabled)
		}
		if c.Op == "mute" {
			if c.Until > 0 {
				b.muteDeadline.Store(c.Until)
			}
			b.muted.Store(c.Muted)
		}
		if c.Op == "transcription" {
			b.transcription.set(c.Enabled)
		}
	}
}
