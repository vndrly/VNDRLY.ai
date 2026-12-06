package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
)

type command struct {
	Op, ID, Kind          string
	Payload               json.RawMessage
	Offer, Muted, Enabled bool
	Until                 int64
	IceServers            []webrtc.ICEServer
}
type event struct {
	Op      string `json:"op"`
	ID      string `json:"id,omitempty"`
	Kind    string `json:"kind,omitempty"`
	Payload any    `json:"payload,omitempty"`
}
type peer struct {
	conn    *webrtc.PeerConnection
	pending []webrtc.ICECandidateInit
}
type bridge struct {
	api           *webrtc.API
	track         *webrtc.TrackLocalStaticSample
	config        webrtc.Configuration
	peers         map[string]*peer
	stop          chan struct{}
	muted         atomic.Bool
	muteDeadline  atomic.Int64
	outputMu      sync.Mutex
	output        io.Writer
	playback      bool
	video         *nativeVideo
	transcription pcmTranscription
}

func newBridge(output io.Writer, playback bool) (*bridge, error) {
	codecs := &webrtc.MediaEngine{}
	codec := webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypePCMU, ClockRate: 8000}
	if err := codecs.RegisterCodec(webrtc.RTPCodecParameters{RTPCodecCapability: codec, PayloadType: 0}, webrtc.RTPCodecTypeAudio); err != nil {
		return nil, err
	}
	track, err := webrtc.NewTrackLocalStaticSample(codec, "audio", "vwin")
	if err != nil {
		return nil, err
	}
	b := &bridge{api: webrtc.NewAPI(webrtc.WithMediaEngine(codecs)), track: track, peers: make(map[string]*peer), stop: make(chan struct{}), output: output, playback: playback}
	if playback {
		b.video = openNativeVideo()
		if b.video != nil {
			if err := codecs.RegisterCodec(webrtc.RTPCodecParameters{RTPCodecCapability: videoCodec, PayloadType: 96}, webrtc.RTPCodecTypeVideo); err != nil {
				b.video.close()
				return nil, err
			}
		}
	}
	b.muted.Store(true)
	return b, nil
}
func (b *bridge) write(e event) {
	b.outputMu.Lock()
	defer b.outputMu.Unlock()
	_ = json.NewEncoder(b.output).Encode(e)
}
func (b *bridge) sample(pcm []byte) error {
	return b.track.WriteSample(media.Sample{Data: pcm, Duration: 20 * time.Millisecond})
}
func (b *bridge) createPeer(id string) (*peer, error) {
	if p := b.peers[id]; p != nil {
		return p, nil
	}
	connection, err := b.api.NewPeerConnection(b.config)
	if err != nil {
		return nil, err
	}
	if err := attachMediaTrack(connection, b.track); err != nil {
		_ = connection.Close()
		return nil, err
	}
	if b.video != nil {
		if err := attachMediaTrack(connection, b.video.track); err != nil {
			_ = connection.Close()
			return nil, err
		}
	}
	connection.OnICECandidate(func(candidate *webrtc.ICECandidate) {
		if candidate != nil {
			b.write(event{Op: "signal", ID: id, Kind: "ice", Payload: candidate.ToJSON()})
		}
	})
	connection.OnConnectionStateChange(func(state webrtc.PeerConnectionState) {
		b.write(event{Op: "state", ID: id, Kind: state.String()})
	})
	if b.playback {
		connection.OnTrack(func(remote *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
			if remote.Kind() == webrtc.RTPCodecTypeVideo {
				if b.video != nil {
					b.video.startReceive(remote, id, b.write)
				}
				return
			}
			if err := play(remote); err != nil {
				b.write(event{Op: "error", ID: id, Kind: "speaker"})
			}
		})
	}
	p := &peer{conn: connection}
	b.peers[id] = p
	return p, nil
}
func attachMediaTrack(connection *webrtc.PeerConnection, track webrtc.TrackLocal) error {
	sender, err := connection.AddTrack(track)
	if err != nil {
		return err
	}
	go func() {
		for {
			if _, _, err := sender.ReadRTCP(); err != nil {
				return
			}
		}
	}()
	return nil
}

func (b *bridge) setCamera(enabled bool) {
	if b.video == nil {
		b.write(event{Op: "camera", Kind: "unavailable"})
		return
	}
	b.video.camera(enabled, b.write)
}

func (b *bridge) handle(c command) error {
	switch c.Op {
	case "transcription":
		b.transcription.set(c.Enabled)
		return nil
	case "camera":
		b.setCamera(c.Enabled)
		return nil
	case "init":
		b.config = webrtc.Configuration{ICEServers: c.IceServers}
		return nil
	case "mute":
		b.muteDeadline.Store(c.Until)
		b.muted.Store(c.Muted)
		return nil
	case "remove":
		if p := b.peers[c.ID]; p != nil {
			delete(b.peers, c.ID)
			return p.conn.Close()
		}
		return nil
	}
	if c.ID == "" {
		return fmt.Errorf("missing peer")
	}
	p, err := b.createPeer(c.ID)
	if err != nil {
		return err
	}
	switch c.Op {
	case "peer":
		if !c.Offer {
			return nil
		}
		offer, err := p.conn.CreateOffer(nil)
		if err != nil {
			return err
		}
		return b.sendDescription(c.ID, p, "offer", offer)
	case "signal":
		if c.Kind == "ice" {
			var candidate webrtc.ICECandidateInit
			if err := json.Unmarshal(c.Payload, &candidate); err != nil {
				return err
			}
			if p.conn.RemoteDescription() == nil {
				if len(p.pending) < 128 {
					p.pending = append(p.pending, candidate)
				}
				return nil
			}
			return p.conn.AddICECandidate(candidate)
		}
		if c.Kind != "offer" && c.Kind != "answer" {
			return fmt.Errorf("unknown signal")
		}
		var description webrtc.SessionDescription
		if err := json.Unmarshal(c.Payload, &description); err != nil {
			return err
		}
		if err := p.conn.SetRemoteDescription(description); err != nil {
			return err
		}
		for _, candidate := range p.pending {
			_ = p.conn.AddICECandidate(candidate)
		}
		p.pending = nil
		if c.Kind == "offer" {
			answer, err := p.conn.CreateAnswer(nil)
			if err != nil {
				return err
			}
			return b.sendDescription(c.ID, p, "answer", answer)
		}
		return nil
	}
	return fmt.Errorf("unknown command")
}
func (b *bridge) sendDescription(id string, p *peer, kind string, description webrtc.SessionDescription) error {
	if err := p.conn.SetLocalDescription(description); err != nil {
		return err
	}
	b.write(event{Op: "signal", ID: id, Kind: kind, Payload: description})
	return nil
}
func (b *bridge) close() {
	close(b.stop)
	for _, p := range b.peers {
		_ = p.conn.Close()
	}
	if b.video != nil {
		b.video.close()
	}
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "--workhub-call" {
		runNativeCall()
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "--askv-capture" {
		if err := captureUtterance(); err != nil {
			os.Exit(1)
		}
		return
	}
	b, err := newBridge(os.Stdout, true)
	if err != nil {
		os.Exit(1)
	}
	defer b.close()
	go func() {
		if err := record(b); err != nil {
			b.write(event{Op: "error", Kind: "microphone"})
		}
	}()
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 4096), 262144)
	for scanner.Scan() {
		var c command
		if err := json.Unmarshal(scanner.Bytes(), &c); err != nil {
			continue
		}
		if c.Op == "quit" {
			break
		}
		if err := b.handle(c); err != nil {
			b.write(event{Op: "error", ID: c.ID, Kind: "negotiation"})
		}
	}
	b.muted.Store(true)
	// Returning exits the isolated Windows audio process and closes its device handles.
}
