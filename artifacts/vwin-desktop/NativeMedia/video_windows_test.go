package main

import (
	"bytes"
	"context"
	"fmt"
	"image/jpeg"
	"os"
	"testing"
	"time"

	"github.com/livekit/protocol/auth"
	lksdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
)

func TestNativeVideoLoopback(t *testing.T) {
	t.Run("Landscape", func(t *testing.T) { testNativeVideoLoopback(t, 320, 180) })
	t.Run("Portrait", func(t *testing.T) { testNativeVideoLoopback(t, 180, 320) })
}

func testNativeVideoLoopback(t *testing.T, width, height int) {
	program := os.Getenv("VWIN_VIDEO_TEST_FFMPEG")
	if program == "" {
		t.Skip("set VWIN_VIDEO_TEST_FFMPEG to exercise native VP8 video")
	}
	left, err := webrtc.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	defer left.Close()
	right, err := webrtc.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	defer right.Close()
	track, err := webrtc.NewTrackLocalStaticSample(videoCodec, "camera", "test")
	if err != nil {
		t.Fatal(err)
	}
	if err := attachMediaTrack(left, track); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	clip := &nativeVideo{program: program, ctx: ctx, cancel: cancel}
	frame := make(chan []byte, 1)
	right.OnTrack(func(incoming *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		clip.startReceive(incoming, "synthetic", func(e event) {
			if e.Op != "video-frame" {
				return
			}
			select {
			case frame <- e.Payload.([]byte):
			default:
			}
		})
	})
	defer func() { _ = right.Close(); clip.close() }()
	offer, err := left.CreateOffer(nil)
	if err != nil {
		t.Fatal(err)
	}
	gatheredOffer := webrtc.GatheringCompletePromise(left)
	if err = left.SetLocalDescription(offer); err != nil {
		t.Fatal(err)
	}
	<-gatheredOffer
	if err = right.SetRemoteDescription(*left.LocalDescription()); err != nil {
		t.Fatal(err)
	}
	answer, err := right.CreateAnswer(nil)
	if err != nil {
		t.Fatal(err)
	}
	gatheredAnswer := webrtc.GatheringCompletePromise(right)
	if err = right.SetLocalDescription(answer); err != nil {
		t.Fatal(err)
	}
	<-gatheredAnswer
	if err = left.SetRemoteDescription(*right.LocalDescription()); err != nil {
		t.Fatal(err)
	}
	checkShape := func(width, height int) {
		t.Helper()
		captureCtx, stopCapture := context.WithCancel(ctx)
		captureDone := make(chan error, 1)
		go func() {
			captureDone <- clip.capture(captureCtx, []string{"-re", "-f", "lavfi", "-i", fmt.Sprintf("testsrc=size=%dx%d:rate=12", width, height)}, func(data []byte) error {
				return track.WriteSample(media.Sample{Data: data, Duration: time.Second / videoFPS})
			})
		}()
		defer func() { stopCapture(); <-captureDone }()
		for {
			select {
			case image := <-frame:
				decoded, err := jpeg.Decode(bytes.NewReader(image))
				if err != nil {
					t.Fatal(err)
				}
				if decoded.Bounds().Dx() == width && decoded.Bounds().Dy() == height {
					return
				}
			case <-ctx.Done():
				t.Fatalf("the remote peer did not render a %dx%d frame", width, height)
			}
		}
	}
	checkShape(width, height)
	checkShape(height, width)
}

func TestNativeLiveKitVideo(t *testing.T) {
	program := os.Getenv("VWIN_VIDEO_TEST_FFMPEG")
	url := os.Getenv("VWIN_VIDEO_TEST_LIVEKIT")
	if program == "" || url == "" {
		t.Skip("set loopback LiveKit URL and FFmpeg path")
	}
	makeToken := func(identity string) string {
		value, err := auth.NewAccessToken("devkey", "secret").SetIdentity(identity).
			SetVideoGrant(&auth.VideoGrant{Room: "video-verification", RoomJoin: true}).ToJWT()
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	v := &nativeVideo{program: program, ctx: ctx, cancel: cancel}
	frames := make(chan []byte, 1)
	cb := lksdk.NewRoomCallback()
	cb.OnTrackSubscribed = func(track *webrtc.TrackRemote, _ *lksdk.RemoteTrackPublication, _ *lksdk.RemoteParticipant) {
		v.startReceive(track, "synthetic", func(e event) {
			if e.Op == "video-frame" {
				select {
				case frames <- e.Payload.([]byte):
				default:
				}
			}
		})
	}
	viewer, err := lksdk.ConnectToRoomWithToken(url, makeToken("video-viewer"), cb)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { viewer.Disconnect(); v.close() }()
	publisher, err := lksdk.ConnectToRoomWithToken(url, makeToken("video-publisher"), lksdk.NewRoomCallback())
	if err != nil {
		t.Fatal(err)
	}
	defer publisher.Disconnect()
	track, err := webrtc.NewTrackLocalStaticSample(videoCodec, "camera", "video")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = publisher.LocalParticipant.PublishTrack(track, &lksdk.TrackPublicationOptions{Name: "synthetic camera"}); err != nil {
		t.Fatal(err)
	}
	captureDone := make(chan error, 1)
	go func() {
		captureDone <- v.capture(ctx, []string{"-re", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=12"}, func(data []byte) error {
			return track.WriteSample(media.Sample{Data: data, Duration: time.Second / videoFPS})
		})
	}()
	defer func() { cancel(); <-captureDone }()
	select {
	case frame := <-frames:
		if _, err := jpeg.Decode(bytes.NewReader(frame)); err != nil {
			t.Fatal(err)
		}
	case <-ctx.Done():
		t.Fatal("the LiveKit peer did not render a frame")
	}
}
