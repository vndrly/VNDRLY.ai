/** Procedural diesel/road ambience. Demonstration sound, never evidentiary camera audio. */
export function createTruckDemoAudio() {
  let context: AudioContext | undefined, output: GainNode | undefined, engine: OscillatorNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let selection: { idle: boolean; clock: () => number; playing: boolean } | undefined;
  let generation = 0;
  const stop = () => { ++generation; selection = undefined; clearInterval(timer); timer = undefined; if (output && context) output.gain.setTargetAtTime(0, context.currentTime, .04); };
  return {
    async start(idle: boolean, clock: () => number) {
      stop();
      const request = generation;
      if (!context) {
        context = new AudioContext();
        output = context.createGain(); output.gain.value = 0; output.connect(context.destination);
        const filter = context.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 240; filter.connect(output);
        engine = context.createOscillator(); engine.type = "sawtooth"; engine.frequency.value = 32; engine.connect(filter); engine.start();
        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = buffer.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * .35;
        const road = context.createBufferSource(); road.buffer = buffer; road.loop = true; road.connect(filter); road.start();
      }
      let resumeTimer: number | undefined;
      try { await Promise.race([context.resume(), new Promise<never>((_, reject) => { resumeTimer = window.setTimeout(() => reject(new Error("Audio resume timed out")), 1500); })]); }
      finally { window.clearTimeout(resumeTimer); }
      if (request !== generation) throw new Error("Audio selection changed");
      if (context.state !== "running") throw new Error("Demo audio is blocked");
      selection = { idle, clock, playing: true };
      const tick = () => {
        if (!selection || !context || !output || !engine) return;
        const seconds = selection.clock(), pass = Math.sin(Math.PI * ((seconds % 24) / 24)) ** 4;
        engine.frequency.setTargetAtTime(selection.idle ? 29 + Math.sin(seconds * 1.4) : 28 + pass * 24, context.currentTime, .15);
        output.gain.setTargetAtTime(selection.playing ? selection.idle ? .035 : .012 + pass * .065 : 0, context.currentTime, .12);
      };
      tick(); timer = setInterval(tick, 100);
    },
    setPlaying(playing: boolean) { if (selection) selection.playing = playing; },
    stop,
    async dispose() { stop(); await context?.close(); context = undefined; },
  };
}
