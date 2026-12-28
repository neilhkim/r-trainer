// Sound. All samples are made once at load, so a strum only has to start ready buffers.
const Synth = (sr) => {
  const make = (seconds, f) => Float32Array.from({ length: Math.round(seconds * sr) }, (x, i) => f(i / sr));
  const noise = () => Math.random() * 2 - 1;
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const cache = {};
  const once = (key, f) => (cache[key] ??= f());

  // Soft tone, close to an electric piano. The higher parts fade first, so it starts clear and ends mellow.
  function tone(midi, seconds) {
    const w = 2 * Math.PI * hz(midi), fade = 3 / seconds;
    return make(seconds, (t) => Math.min(1, t / 0.004, (seconds - t) / 0.05) * Math.exp(-t * fade) *
      (Math.sin(w * t) + 0.28 * Math.exp(-t * 5) * Math.sin(2 * w * t) + 0.1 * Math.exp(-t * 12) * Math.sin(4 * w * t)));
  }

  const beep = (f) => make(0.05, (t) => Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 90));
  const voices = {
    tick: () => beep(1100),
    tock: () => beep(1650),
    kick: () => make(0.28, (t) => Math.sin(2 * Math.PI * (48 * t + 3.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 13)),
    snare: () => make(0.2, (t) => (0.7 * noise() * Math.exp(-t * 24) + 0.5 * Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 30))),
    hat: () => { let last = 0; return make(0.06, (t) => { const n = noise(), y = n - last; last = n; return y * 0.5 * Math.exp(-t * 75); }); },
  };
  const LEVEL = { tick: 0.55, tock: 0.7, kick: 0.6, snare: 0.4, hat: 0.2, bass: 0.4, keys: 0.12, pad: 0.07 };

  function triad(chord) {
    const { pc, minor } = Core.parseChord(chord);
    return [0, minor ? 3 : 4, 7].map((i) => hz(60 + ((pc + i) % 12)));
  }
  function keys(chord) {
    const notes = triad(chord);
    return make(0.3, (t) => notes.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t), 0) * Math.min(1, t * 400) * Math.exp(-t * 11));
  }

  // Soft held chord. Two slightly different pitches per note make it move slowly.
  function pad(chord, seconds) {
    const notes = triad(chord).flatMap((f) => [f * 0.5, f * 1.002, f * 0.998]);
    return make(seconds, (t) => notes.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * Math.min(1, t / 0.2, (seconds - t) / 0.25));
  }

  function sample({ voice, chord, seconds }) {
    if (voice === 'pad') return once('pad' + chord + seconds, () => pad(chord, seconds));
    if (voice === 'bass') {
      const midi = 33 + ((Core.parseChord(chord).pc + 3) % 12); // A1..G#2
      return once('bass' + midi, () => tone(midi, 0.9));
    }
    if (voice === 'keys') return once('keys' + chord, () => keys(chord));
    return once(voice, voices[voice]);
  }

  // Mixes a list of cues into one buffer. Sample 0 is `lead` seconds before bar 1.
  function render(cues, lead, seconds) {
    const out = new Float32Array(Math.round(seconds * sr));
    for (const cue of cues) {
      const data = sample(cue), gain = LEVEL[cue.voice] * (cue.gain ?? 1);
      const at = Math.round((cue.t + lead) * sr);
      for (let i = 0; i < data.length && at + i < out.length; i++) out[at + i] += gain * data[i];
    }
    return out;
  }

  return { tone, render };
};

function createPlayer(volume) {
  const ctx = new AudioContext({ latencyHint: 0 }); // 0 = smallest buffer the device allows
  ctx.suspend(); // stay off until the first key or click, see restart()
  const synth = Synth(ctx.sampleRate);
  const toBuffer = (data) => { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); return b; };

  // No compressor on the output: it would add about 6 ms of delay.
  const bus = {};
  for (const name of ['guitar', 'click', 'band']) {
    bus[name] = ctx.createGain();
    bus[name].gain.value = volume[name];
    bus[name].connect(ctx.destination);
  }
  const strings = {};
  for (let m = 40; m <= 71; m++) strings[m] = toBuffer(synth.tone(m, 2.2));

  let ringing = null;
  function mute(at) {
    if (!ringing) return;
    ringing.gain.gain.setTargetAtTime(0, at, 0.02);
    for (const s of ringing.sources) s.stop(at + 0.15);
    ringing = null;
  }
  function strum(chord, up) {
    wake();
    const now = ctx.currentTime;
    mute(now);
    const gain = ctx.createGain();
    gain.gain.value = up ? 0.13 : 0.12;
    gain.connect(bus.guitar);
    const notes = Core.voicing(chord), order = up ? notes.slice(-4).reverse() : notes;
    const sources = order.map((m, i) => {
      const s = ctx.createBufferSource();
      s.buffer = strings[m];
      s.connect(gain);
      s.start(now + i * 0.004); // the first string sounds at once
      return s;
    });
    ringing = { gain, sources };
  }

  // Maps a key event time to the moment in the audio that you hear at that time.
  const samples = [];
  function sync() {
    const { contextTime, performanceTime } = ctx.getOutputTimestamp();
    if (!contextTime || !performanceTime) return;
    samples.push(contextTime - performanceTime / 1000);
    if (samples.length > 300) samples.shift(); // about 5 s, so a short glitch does not move the median
  }
  const offset = () => [...samples].sort((a, b) => a - b)[samples.length >> 1] ?? ctx.currentTime - performance.now() / 1000 - (ctx.outputLatency || 0);
  const heardAt = (ms) => ms / 1000 + offset();

  let tracks = [];
  function stop() {
    for (const s of tracks) s.stop();
    tracks = [];
  }
  // The first time Chrome opens the sound device, it often gets stuck with a delay of about 200 ms.
  // A restart brings it down to about 50 ms, so restart until the delay is low.
  let restarting = null, tries = 5;
  const restart = () => (restarting ??= (async () => {
    let slow = true;
    for (let i = 0; i < tries && slow; i++) {
      await ctx.suspend();
      await ctx.resume();
      await new Promise((r) => setTimeout(r, 200)); // the delay needs this long to show
      slow = ctx.outputLatency >= 0.08; // false if the browser does not report it
    }
    tries = slow ? 1 : 5; // the device itself is slow, so do not wait this long again
    samples.length = 0;
  })().finally(() => { restarting = null; }));
  const wake = () => { if (ctx.state !== 'running') restart(); };

  // Starts the click and the band. Returns the audio time of beat 1 of bar 1.
  async function play(plan) {
    stop();
    const lead = 4 * plan.beat, seconds = lead + plan.total + plan.bar + 1;
    const buffers = ['click', 'band'].map((name) => [name, toBuffer(synth.render(plan.cues[name], lead, seconds))]);
    await restart();
    const at = ctx.currentTime + 0.2;
    tracks = buffers.map(([name, buffer]) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(bus[name]);
      s.start(at);
      return s;
    });
    return at + lead;
  }

  return {
    ctx, strum, play, stop, sync, heardAt, wake,
    setVolume: (name, v) => { bus[name].gain.value = v; },
    delay: () => (samples.length ? (ctx.currentTime - heardAt(performance.now())) * 1000 : null), // ms from code to ear
  };
}
if (typeof module !== 'undefined') module.exports = Synth;
