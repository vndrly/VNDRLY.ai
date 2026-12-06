package main

import (
	"fmt"
	"runtime"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/pion/opus"
	"github.com/pion/webrtc/v4"
)

const (
	waveMapper      = 0xffffffff
	headerDone      = 1
	samplesPerFrame = 160
)

type waveFormat struct {
	Format, Channels       uint16
	Rate, BytesPerSecond   uint32
	Alignment, Bits, Extra uint16
}
type waveHeader struct {
	Data             uintptr
	Length, Recorded uint32
	User             uintptr
	Flags, Loops     uint32
	Next, Reserved   uintptr
}
type audioBuffer struct {
	header waveHeader
	pcm    [samplesPerFrame]int16
}

var winmm = syscall.NewLazyDLL("winmm.dll")
var pcmFormat = waveFormat{Format: 1, Channels: 1, Rate: 8000, BytesPerSecond: 16000, Alignment: 2, Bits: 16}

//go:uintptrescapes
func waveCall(name string, args ...uintptr) error {
	code, _, _ := winmm.NewProc(name).Call(args...)
	if code != 0 {
		return fmt.Errorf("%s returned %d", name, code)
	}
	return nil
}
func openDevice(name string) (uintptr, error) {
	var handle uintptr
	err := waveCall(name, uintptr(unsafe.Pointer(&handle)), waveMapper, uintptr(unsafe.Pointer(&pcmFormat)), 0, 0, 0)
	return handle, err
}
func bufferCall(name string, handle uintptr, h *waveHeader) error {
	return waveCall(name, handle, uintptr(unsafe.Pointer(h)), unsafe.Sizeof(*h))
}
func prepareBuffer(buffer *audioBuffer, pin *runtime.Pinner) {
	pin.Pin(&buffer.header)
	pin.Pin(&buffer.pcm[0])
	buffer.header.Data = uintptr(unsafe.Pointer(&buffer.pcm[0]))
	buffer.header.Length = uint32(unsafe.Sizeof(buffer.pcm))
}
func record(b *bridge) error {
	// Verify that Windows can open both endpoints before a user is admitted to the meeting.
	speaker, err := openDevice("waveOutOpen")
	if err != nil {
		b.write(event{Op: "error", Kind: "speaker"})
		return nil
	}
	_ = waveCall("waveOutClose", speaker)
	microphone, err := openDevice("waveInOpen")
	if err != nil {
		return err
	}
	defer waveCall("waveInClose", microphone)
	buffers := make([]audioBuffer, 4)
	var pin runtime.Pinner
	defer pin.Unpin()
	prepared := 0
	defer func() {
		_ = waveCall("waveInReset", microphone)
		for i := 0; i < prepared; i++ {
			_ = bufferCall("waveInUnprepareHeader", microphone, &buffers[i].header)
		}
	}()
	for i := range buffers {
		prepareBuffer(&buffers[i], &pin)
		if err := bufferCall("waveInPrepareHeader", microphone, &buffers[i].header); err != nil {
			return err
		}
		prepared++
		if err := bufferCall("waveInAddBuffer", microphone, &buffers[i].header); err != nil {
			return err
		}
	}
	if err := waveCall("waveInStart", microphone); err != nil {
		return err
	}
	b.write(event{Op: "ready"})
	ticker := time.NewTicker(4 * time.Millisecond)
	defer ticker.Stop()
	next := 0
	for {
		select {
		case <-b.stop:
			return nil
		case <-ticker.C:
			for {
				buffer := &buffers[next]
				if atomic.LoadUint32(&buffer.header.Flags)&headerDone == 0 {
					break
				}
				packet := make([]byte, samplesPerFrame)
				muted := b.muted.Load() || time.Now().UnixMilli() >= b.muteDeadline.Load()
				b.transcribe(buffer.pcm[:])
				for i, value := range buffer.pcm {
					if muted {
						value = 0
					}
					packet[i] = encodeMuLaw(value)
				}
				if err := b.sample(packet); err != nil {
					return err
				}
				if err := bufferCall("waveInAddBuffer", microphone, &buffer.header); err != nil {
					return err
				}
				next = (next + 1) % len(buffers)
			}
		}
	}
}
func play(remote *webrtc.TrackRemote) error {
	speaker, err := openDevice("waveOutOpen")
	if err != nil {
		return err
	}
	defer waveCall("waveOutClose", speaker)
	buffers := make([]audioBuffer, 8)
	var pin runtime.Pinner
	defer pin.Unpin()
	prepared := 0
	defer func() {
		_ = waveCall("waveOutReset", speaker)
		for i := 0; i < prepared; i++ {
			_ = bufferCall("waveOutUnprepareHeader", speaker, &buffers[i].header)
		}
	}()
	for i := range buffers {
		prepareBuffer(&buffers[i], &pin)
		if err := bufferCall("waveOutPrepareHeader", speaker, &buffers[i].header); err != nil {
			return err
		}
		prepared++
	}
	next := 0
	isOpus := remote.Codec().MimeType == webrtc.MimeTypeOpus
	decoder, err := opus.NewDecoderWithOutput(8000, 1)
	if err != nil {
		return err
	}
	pcm := make([]int16, 960)
	for {
		packet, _, err := remote.ReadRTP()
		if err != nil {
			return nil
		}
		count := len(packet.Payload)
		if isOpus {
			count, err = decoder.DecodeToInt16(packet.Payload, pcm)
			if err != nil {
				continue
			}
		} else {
			count = min(count, len(pcm))
			for i, sample := range packet.Payload[:count] {
				pcm[i] = decodeMuLaw(sample)
			}
		}
		for offset := 0; offset < count; offset += samplesPerFrame {
			buffer := &buffers[next]
			if atomic.LoadUint32(&buffer.header.Flags)&0x10 != 0 {
				break
			}
			payload := pcm[offset:min(offset+samplesPerFrame, count)]
			copy(buffer.pcm[:], payload)
			buffer.header.Length = uint32(2 * len(payload))
			if err := bufferCall("waveOutWrite", speaker, &buffer.header); err != nil {
				return err
			}
			next = (next + 1) % len(buffers)
		}
	}
}
func encodeMuLaw(sample int16) byte {
	value, sign := int(sample), 0
	if value < 0 {
		sign = 0x80
		value = -value
	}
	value = min(value, 32635) + 132
	exponent := 7
	for mask := 0x4000; value&mask == 0 && exponent > 0; mask >>= 1 {
		exponent--
	}
	return byte(^(sign | exponent<<4 | (value>>(exponent+3))&0xf))
}
func decodeMuLaw(value byte) int16 {
	value = ^value
	sample := ((int(value&15)<<3)+132)<<((value>>4)&7) - 132
	if value&128 != 0 {
		sample = -sample
	}
	return int16(sample)
}
