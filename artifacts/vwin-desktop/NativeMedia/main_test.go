package main

import (
	"bytes"
	"testing"
	"time"

	"github.com/pion/webrtc/v4"
)

func TestAudioAcrossPeerConnection(t *testing.T) {
	first, err := newBridge(&bytes.Buffer{}, false)
	if err != nil {
		t.Fatal(err)
	}
	defer first.close()
	second, err := newBridge(&bytes.Buffer{}, false)
	if err != nil {
		t.Fatal(err)
	}
	defer second.close()
	left, err := first.createPeer("right")
	if err != nil {
		t.Fatal(err)
	}
	right, err := second.createPeer("left")
	if err != nil {
		t.Fatal(err)
	}
	received := make(chan []byte, 1)
	right.conn.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		packet, _, err := track.ReadRTP()
		if err == nil {
			received <- packet.Payload
		}
	})
	offer, err := left.conn.CreateOffer(nil)
	if err != nil {
		t.Fatal(err)
	}
	install := func(from, to *webrtc.PeerConnection, description webrtc.SessionDescription) {
		t.Helper()
		finished := webrtc.GatheringCompletePromise(from)
		if err := from.SetLocalDescription(description); err != nil {
			t.Fatal(err)
		}
		select {
		case <-finished:
		case <-time.After(6 * time.Second):
			t.Fatal("ICE gathering timed out")
		}
		if err := to.SetRemoteDescription(*from.LocalDescription()); err != nil {
			t.Fatal(err)
		}
	}
	install(left.conn, right.conn, offer)
	answer, err := right.conn.CreateAnswer(nil)
	if err != nil {
		t.Fatal(err)
	}
	install(right.conn, left.conn, answer)
	sample := bytes.Repeat([]byte{encodeMuLaw(900)}, 160)
	ticker := time.NewTicker(20 * time.Millisecond)
	defer ticker.Stop()
	deadline := time.After(8 * time.Second)
	for {
		select {
		case <-deadline:
			t.Fatal("no test audio reached the peer")
		case <-ticker.C:
			if err := first.sample(sample); err != nil {
				t.Fatal(err)
			}
		case actual := <-received:
			if !bytes.Equal(sample, actual) {
				t.Fatal("audio payload changed in transit")
			}
			if decoded := decodeMuLaw(actual[0]); decoded < 860 || decoded > 940 {
				t.Fatalf("unexpected decoded sample: %d", decoded)
			}
			return
		}
	}
}
