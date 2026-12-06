package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sync"
	"syscall"
	"time"

	"github.com/pion/rtp/codecs"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
	"github.com/pion/webrtc/v4/pkg/media/samplebuilder"
)

const (
	videoScale  = "scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
	videoFPS    = 12
	maxVP8Frame = 4 * 1024 * 1024
)

var videoCodec = webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeVP8, ClockRate: 90000}
var directShowCamera = regexp.MustCompile(`(?m)"([^"\r\n]+)"\s+\(video\)`)

type nativeVideo struct {
	program       string
	track         *webrtc.TrackLocalStaticSample
	ctx           context.Context
	cancel        context.CancelFunc
	cameraCancel  context.CancelFunc
	cameraContext context.Context
	mu            sync.Mutex
	closed        bool
	processes     sync.WaitGroup
}

func openNativeVideo() *nativeVideo {
	executable, err := os.Executable()
	if err != nil {
		return nil
	}
	program := filepath.Join(filepath.Dir(executable), "NativeVideo", "ffmpeg.exe")
	if _, err := os.Stat(program); err != nil {
		return nil
	}
	track, err := webrtc.NewTrackLocalStaticSample(videoCodec, "camera", "vwin")
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &nativeVideo{program: program, track: track, ctx: ctx, cancel: cancel}
}

func ffmpegCommand(ctx context.Context, program string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	return cmd
}

func (v *nativeVideo) close() {
	v.mu.Lock()
	v.closed = true
	v.cancel()
	v.mu.Unlock()
	v.processes.Wait()
}

func (v *nativeVideo) camera(on bool, notify func(event)) {
	if !on {
		if v.cameraCancel != nil {
			v.cameraCancel()
			v.cameraCancel = nil
		}
		notify(event{Op: "camera", Kind: "off"})
		return
	}
	if v.cameraContext != nil && v.cameraContext.Err() == nil {
		return
	}
	ctx, cancel := context.WithCancel(v.ctx)
	v.cameraCancel = cancel
	v.cameraContext = ctx
	v.processes.Add(1)
	go func() {
		defer v.processes.Done()
		defer cancel()
		listing, _ := ffmpegCommand(ctx, v.program, "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy").CombinedOutput()
		match := directShowCamera.FindSubmatch(listing)
		if len(match) < 2 {
			if ctx.Err() == nil {
				notify(event{Op: "camera", Kind: "unavailable"})
			}
			return
		}
		var started bool
		var orientation string
		err := v.capture(ctx, []string{"-f", "dshow", "-rtbufsize", "16M", "-i", "video=" + string(match[1])}, func(frame []byte) error {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if !started {
				started = true
				notify(event{Op: "camera", Kind: "on"})
			}
			width, height := vp8Dimensions(frame)
			if width > 0 && height > 0 && width != height {
				shape := "landscape"
				if height > width {
					shape = "portrait"
				}
				if shape != orientation {
					orientation = shape
					notify(event{Op: "video-shape", Kind: shape})
				}
			}
			return v.track.WriteSample(media.Sample{Data: frame, Duration: time.Second / videoFPS})
		})
		if err != nil && ctx.Err() == nil {
			notify(event{Op: "camera", Kind: "unavailable"})
		}
	}()
}

func (v *nativeVideo) capture(ctx context.Context, source []string, write func([]byte) error) error {
	args := append([]string{"-hide_banner", "-nostdin", "-loglevel", "error"}, source...)
	args = append(args, "-an", "-vf", videoScale+",fps=12",
		"-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-threads", "2", "-lag-in-frames", "0", "-auto-alt-ref", "0", "-g", "12", "-b:v", "300k", "-f", "ivf", "pipe:1")
	cmd := ffmpegCommand(ctx, v.program, args...)
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err = cmd.Start(); err != nil {
		return err
	}
	defer func() { _ = cmd.Process.Kill(); _ = cmd.Wait() }()
	reader := bufio.NewReader(pipe)
	header := make([]byte, 32)
	if _, err = io.ReadFull(reader, header); err != nil {
		return err
	}
	if string(header[:4]) != "DKIF" || string(header[8:12]) != "VP80" {
		return fmt.Errorf("invalid camera video stream")
	}
	for {
		var frameHeader [12]byte
		if _, err := io.ReadFull(reader, frameHeader[:]); err != nil {
			return err
		}
		length := binary.LittleEndian.Uint32(frameHeader[:4])
		if length == 0 || length > maxVP8Frame {
			return fmt.Errorf("invalid camera frame size")
		}
		frame := make([]byte, length)
		if _, err := io.ReadFull(reader, frame); err != nil {
			return err
		}
		if err := write(frame); err != nil {
			return err
		}
	}
}

func vp8Dimensions(frame []byte) (uint16, uint16) {
	if len(frame) < 10 || frame[0]&1 != 0 || frame[3] != 0x9d || frame[4] != 1 || frame[5] != 0x2a {
		return 0, 0
	}
	return binary.LittleEndian.Uint16(frame[6:8]) & 0x3fff, binary.LittleEndian.Uint16(frame[8:10]) & 0x3fff
}

func writeIVFHeader(w io.Writer, width, height uint16) error {
	var header [32]byte
	copy(header[:], "DKIF")
	binary.LittleEndian.PutUint16(header[6:], 32)
	copy(header[8:], "VP80")
	binary.LittleEndian.PutUint16(header[12:], width)
	binary.LittleEndian.PutUint16(header[14:], height)
	binary.LittleEndian.PutUint32(header[16:], 90000)
	binary.LittleEndian.PutUint32(header[20:], 1)
	_, err := w.Write(header[:])
	return err
}

func writeIVFFrame(w io.Writer, frame []byte, timestamp uint64) error {
	if len(frame) == 0 || len(frame) > maxVP8Frame {
		return fmt.Errorf("invalid incoming video frame")
	}
	var header [12]byte
	binary.LittleEndian.PutUint32(header[:], uint32(len(frame)))
	binary.LittleEndian.PutUint64(header[4:], timestamp)
	if _, err := w.Write(header[:]); err != nil {
		return err
	}
	_, err := w.Write(frame)
	return err
}

func (v *nativeVideo) startReceive(track *webrtc.TrackRemote, id string, notify func(event)) {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.closed {
		return
	}
	v.processes.Add(1)
	go func() {
		defer v.processes.Done()
		v.receive(track, id, notify)
	}()
}

func (v *nativeVideo) openVideoDecoder(id string, width, height uint16, notify func(event)) (io.Writer, func(), error) {
	ctx, cancel := context.WithCancel(v.ctx)
	cmd := ffmpegCommand(ctx, v.program, "-hide_banner", "-nostdin", "-loglevel", "error", "-threads", "2", "-probesize", "32",
		"-analyzeduration", "0", "-f", "ivf", "-i", "pipe:0", "-an", "-vf",
		videoScale, "-c:v", "png", "-threads", "1", "-fps_mode", "passthrough", "-f", "image2pipe", "pipe:1")
	input, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return nil, nil, err
	}
	output, err := cmd.StdoutPipe()
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		cancel()
		_ = input.Close()
		if output != nil {
			_ = output.Close()
		}
		return nil, nil, err
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		reader := bufio.NewReader(output)
		for {
			frame, err := png.Decode(reader)
			if err != nil {
				return
			}
			var jpegFrame bytes.Buffer
			if jpeg.Encode(&jpegFrame, frame, &jpeg.Options{Quality: 68}) == nil {
				notify(event{Op: "video-frame", ID: id, Payload: jpegFrame.Bytes()})
			}
		}
	}()
	closeDecoder := func() {
		cancel()
		_ = input.Close()
		<-done
		_ = cmd.Wait()
	}
	if err := writeIVFHeader(input, width, height); err != nil {
		closeDecoder()
		return nil, nil, err
	}
	return input, closeDecoder, nil
}

func (v *nativeVideo) receive(track *webrtc.TrackRemote, id string, notify func(event)) {
	if track.Codec().MimeType != webrtc.MimeTypeVP8 {
		return
	}
	var input io.Writer
	var closeDecoder func()
	defer func() {
		if closeDecoder != nil {
			closeDecoder()
		}
		notify(event{Op: "video-ended", ID: id})
	}()
	builder := samplebuilder.New(64, &codecs.VP8Packet{}, 90000, samplebuilder.WithMaxTimeDelay(250*time.Millisecond))
	var first uint32
	var width, height uint16
	for {
		packet, _, err := track.ReadRTP()
		if err != nil {
			return
		}
		builder.Push(packet)
		for sample := builder.Pop(); sample != nil; sample = builder.Pop() {
			w, h := vp8Dimensions(sample.Data)
			if w != 0 && h != 0 && (w != width || h != height) {
				// FFmpeg fixes the image output size for the life of the encoder.
				if closeDecoder != nil {
					closeDecoder()
				}
				input, closeDecoder, err = v.openVideoDecoder(id, w, h, notify)
				if err != nil {
					return
				}
				width, height = w, h
				first = sample.PacketTimestamp
			}
			if input != nil && writeIVFFrame(input, sample.Data, uint64(sample.PacketTimestamp-first)) != nil {
				return
			}
		}
	}
}
