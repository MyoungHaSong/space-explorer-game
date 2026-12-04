// Synthesised sound, no audio files: an ambient choir drone, engine rumble, a rising scan
// tone, discovery chimes and alarms. Starts on the first key or click (browser autoplay rules).

const PENTATONIC = [0, 3, 5, 7, 10, 12, 15];

export function createAudio() {
  let ctx = null;
  let master, thrustGain, scanOsc, scanGain, echo;
  let muted = false;
  let nextChoirNote = 0;

  function noiseBuffer(seconds) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function start() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);

    // A feedback delay gives every voice a hall-like tail.
    echo = ctx.createDelay(1.5);
    echo.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    echo.connect(fb).connect(echo);
    echo.connect(wet).connect(master);

    // Ambient drone: two detuned low saws under a slowly breathing filter.
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 380;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.06;
    for (const f of [55, 55.4, 82.4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(droneFilter);
      o.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(droneFilter.frequency);
    lfo.start();
    droneFilter.connect(droneGain).connect(master);

    // Engine: band-passed noise whose level follows the throttle.
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(2);
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.value = 520;
    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    noise.connect(bp).connect(thrustGain).connect(master);
    noise.start();

    // Scanner: a sine that climbs as the scan completes.
    scanOsc = ctx.createOscillator();
    scanOsc.type = 'sine';
    scanOsc.frequency.value = 300;
    scanGain = ctx.createGain();
    scanGain.gain.value = 0;
    scanOsc.connect(scanGain).connect(master);
    scanGain.connect(echo);
    scanOsc.start();
  }

  function tone(freq, when, dur, type = 'sine', vol = 0.15, toEcho = true) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(master);
    if (toEcho) g.connect(echo);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  const now = () => (ctx ? ctx.currentTime : 0);

  return {
    start,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    /** Called every frame: occasionally sings a soft choir note over the drone. */
    tick() {
      if (!ctx || muted) return;
      if (now() > nextChoirNote) {
        const n = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
        tone(220 * Math.pow(2, n / 12), now(), 3.2, 'triangle', 0.035);
        nextChoirNote = now() + 2.5 + Math.random() * 4;
      }
    },
    thrust(level) {
      if (thrustGain) thrustGain.gain.setTargetAtTime(muted ? 0 : level * 0.22, now(), 0.05);
    },
    scanTone(progress) {
      if (!scanGain) return;
      scanGain.gain.setTargetAtTime(progress > 0 && !muted ? 0.05 : 0, now(), 0.05);
      scanOsc.frequency.setTargetAtTime(300 + progress * 600 + Math.sin(now() * 40) * 12, now(), 0.03);
    },
    discovery(big) {
      const base = big ? 392 : 523;
      const steps = big ? [0, 4, 7, 12, 16, 19] : [0, 7, 12];
      steps.forEach((st, i) => tone(base * Math.pow(2, st / 12), now() + i * 0.09, 1.4, 'triangle', 0.12));
    },
    pickup() {
      tone(660, now(), 0.25, 'square', 0.05, false);
      tone(990, now() + 0.07, 0.3, 'triangle', 0.08);
    },
    alarm() {
      tone(880, now(), 0.15, 'square', 0.06, false);
      tone(660, now() + 0.18, 0.2, 'square', 0.06, false);
    },
    jump() {
      if (!ctx || muted) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(80, now());
      o.frequency.exponentialRampToValueAtTime(1200, now() + 1.2);
      g.gain.setValueAtTime(0.0001, now());
      g.gain.exponentialRampToValueAtTime(0.12, now() + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, now() + 1.5);
      o.connect(g).connect(master);
      g.connect(echo);
      o.start();
      o.stop(now() + 1.6);
    },
    click() {
      tone(1200, now(), 0.06, 'square', 0.03, false);
    },
    victory() {
      [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((st, i) => tone(262 * Math.pow(2, st / 12), now() + i * 0.16, 2.4, 'triangle', 0.1));
    },
    defeat() {
      [12, 10, 7, 3, 0].forEach((st, i) => tone(196 * Math.pow(2, st / 12), now() + i * 0.3, 2, 'sine', 0.1));
    },
  };
}
