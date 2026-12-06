package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"runtime"
	"sync/atomic"
	"time"
	"unsafe"
)

const voiceRate = 16000
const voiceFrame = voiceRate / 50

type microphoneBuffer struct {
	header  waveHeader
	samples [voiceFrame]int16
}

type utterance struct {
	samples                         []int16
	quietFrames, loudFrames, frames int
	floor                           float64
	heard                           bool
}

func (u *utterance) appendFrame(samples []int16) bool {
	u.samples = append(u.samples, samples...)
	u.frames++
	var energy float64
	for _, sample := range samples {
		value := float64(sample)
		energy += value * value
	}
	rms := math.Sqrt(energy / float64(len(samples)))
	if u.floor == 0 {
		u.floor = 45
	}
	threshold := min(max(u.floor*2.4, 100), 430)
	if rms >= threshold {
		u.loudFrames++
		u.quietFrames = 0
		if u.loudFrames >= 6 {
			u.heard = true
		}
	} else {
		u.quietFrames++
		if !u.heard {
			if u.quietFrames >= 8 {
				u.loudFrames = 0
			}
			u.floor = .96*u.floor + .04*rms
		}
	}
	return u.frames >= 1150 || (u.heard && u.quietFrames >= 90) || (!u.heard && u.frames >= 500)
}

func (u *utterance) writeWAV(output io.Writer) error {
	if len(u.samples) == 0 {
		return nil
	}
	var recording bytes.Buffer
	count := uint32(len(u.samples) * 2)
	recording.WriteString("RIFF")
	binary.Write(&recording, binary.LittleEndian, 36+count)
	recording.WriteString("WAVEfmt ")
	binary.Write(&recording, binary.LittleEndian, []uint32{16})
	binary.Write(&recording, binary.LittleEndian, []uint16{1, 1})
	binary.Write(&recording, binary.LittleEndian, []uint32{voiceRate, voiceRate * 2})
	binary.Write(&recording, binary.LittleEndian, []uint16{2, 16})
	recording.WriteString("data")
	binary.Write(&recording, binary.LittleEndian, count)
	binary.Write(&recording, binary.LittleEndian, u.samples)
	_, err := output.Write(recording.Bytes())
	return err
}

func captureUtterance() error {
	format := waveFormat{Format: 1, Channels: 1, Rate: voiceRate, BytesPerSecond: voiceRate * 2, Alignment: 2, Bits: 16}
	var microphone uintptr
	if err := waveCall("waveInOpen", uintptr(unsafe.Pointer(&microphone)), waveMapper, uintptr(unsafe.Pointer(&format)), 0, 0, 0); err != nil {
		return err
	}
	defer waveCall("waveInClose", microphone)
	buffers := make([]microphoneBuffer, 6)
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
		buffer := &buffers[i]
		pin.Pin(&buffer.header)
		pin.Pin(&buffer.samples[0])
		buffer.header.Data = uintptr(unsafe.Pointer(&buffer.samples[0]))
		buffer.header.Length = uint32(unsafe.Sizeof(buffer.samples))
		if err := bufferCall("waveInPrepareHeader", microphone, &buffer.header); err != nil {
			return err
		}
		prepared++
		if err := bufferCall("waveInAddBuffer", microphone, &buffer.header); err != nil {
			return err
		}
	}
	if err := waveCall("waveInStart", microphone); err != nil {
		return err
	}
	fmt.Fprintln(os.Stderr, "ready")
	finish := make(chan bool, 1)
	go func() { scanner := bufio.NewScanner(os.Stdin); finish <- scanner.Scan() && scanner.Text() == "finish" }()
	pulse := time.NewTicker(5 * time.Millisecond)
	defer pulse.Stop()
	timeout := time.NewTimer(26 * time.Second)
	defer timeout.Stop()
	next := 0
	var voice utterance
	for {
		select {
		case send := <-finish:
			if !send {
				return errors.New("capture canceled")
			}
			return voice.writeWAV(os.Stdout)
		case <-timeout.C:
			if voice.heard {
				return voice.writeWAV(os.Stdout)
			}
			return nil
		case <-pulse.C:
			for {
				buffer := &buffers[next]
				if atomic.LoadUint32(&buffer.header.Flags)&headerDone == 0 {
					break
				}
				length := int(buffer.header.Recorded / 2)
				if length > 0 && length <= len(buffer.samples) {
					heard := voice.heard
					ended := voice.appendFrame(buffer.samples[:length])
					if voice.heard && !heard {
						fmt.Fprintln(os.Stderr, "heard")
					}
					if ended {
						if voice.heard || voice.loudFrames >= 2 {
							return voice.writeWAV(os.Stdout)
						}
						return nil
					}
				}
				if err := bufferCall("waveInAddBuffer", microphone, &buffer.header); err != nil {
					return err
				}
				next = (next + 1) % len(buffers)
			}
		}
	}
}
