// ================================================================== sound: physically modelled wood, rendered once offline.
// A move is a very short noise impulse exciting a few resonant band-pass filters (the piece and the board)
// plus a soft low "body" — dry, short and non-tonal, like a real wooden set. UI cues are quiet and low.
const Sound = (() => {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, SR = 44100;
  let ctx = null, master = null, ready = false; const bufs = {};
  let on = store.get("sound", true), volume = store.get("volume", 0.9);
  const rnd = (a) => 1 + (Math.random() - 0.5) * a;
  function noise(oc, dur) { const n = Math.ceil(SR * dur), b = oc.createBuffer(1, n, SR), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
  function room(oc) {                          // a very small, dark room so it isn't completely dry
    const inp = oc.createGain(), conv = oc.createConvolver(), wet = oc.createGain(), lp = oc.createBiquadFilter();
    const n = Math.ceil(SR * 0.12), ir = oc.createBuffer(2, n, SR);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4); }
    conv.buffer = ir; wet.gain.value = 0.07; lp.type = "lowpass"; lp.frequency.value = 3500;
    inp.connect(oc.destination); inp.connect(conv).connect(lp).connect(wet).connect(oc.destination); return inp;
  }
  // one wooden contact: impulse -> resonators (piece) + low thump (board)
  function wood(oc, out, t, o) {
    const g = o.gain || 1, pitch = (o.pitch || 1) * rnd(0.05);
    const src = oc.createBufferSource(); src.buffer = noise(oc, 0.012);
    const env = oc.createGain(); env.gain.setValueAtTime(1, t); env.gain.exponentialRampToValueAtTime(0.001, t + 0.004);
    src.connect(env);
    [[1150, 9, 0.9], [2350, 11, 0.55], [3700, 12, 0.32], [5200, 10, 0.16]].forEach(([f, q, a]) => {
      const bp = oc.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f * pitch; bp.Q.value = q * (o.ring || 1);
      const ga = oc.createGain(); ga.gain.value = a * g * 7;
      env.connect(bp).connect(ga).connect(out);
    });
    if (o.body !== 0) {                        // board resonance: short, low, slightly falling
      const ob = oc.createOscillator(), og = oc.createGain(), f = (o.body || 165) * rnd(0.06);
      ob.frequency.setValueAtTime(f, t); ob.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.05);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.32 * g, t + 0.002); og.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      ob.connect(og).connect(out); ob.start(t); ob.stop(t + 0.08);
    }
    src.start(t);
  }
  function tone(oc, out, t, f, d, g, attack = 0.008) {   // soft sine pad for UI cues (no bells)
    const o1 = oc.createOscillator(), o2 = oc.createOscillator(), ga = oc.createGain(), lp = oc.createBiquadFilter();
    o1.frequency.value = f; o2.frequency.value = f * 2.001; lp.type = "lowpass"; lp.frequency.value = f * 3;
    const g2 = oc.createGain(); g2.gain.value = 0.18;
    ga.gain.setValueAtTime(0.0001, t); ga.gain.exponentialRampToValueAtTime(g, t + attack); ga.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o1.connect(ga); o2.connect(g2).connect(ga); ga.connect(lp).connect(out);
    o1.start(t); o2.start(t); o1.stop(t + d + 0.05); o2.stop(t + d + 0.05);
  }
  const DEFS = {
    move:      [4, 0.2,  (oc, o) => wood(oc, o, 0.003, { gain: 0.9 })],
    capture:   [4, 0.22, (oc, o) => { wood(oc, o, 0.003, { gain: 1.05, pitch: 0.92, body: 135, ring: 0.85 }); wood(oc, o, 0.016, { gain: 0.55, pitch: 1.18, body: 0 }); }],
    castle:    [2, 0.3,  (oc, o) => { wood(oc, o, 0.003, { gain: 0.85 }); wood(oc, o, 0.105, { gain: 0.8, pitch: 1.06 }); }],
    check:     [2, 0.35, (oc, o) => { wood(oc, o, 0.003, { gain: 1, pitch: 1.04 }); tone(oc, o, 0.012, 740, 0.22, 0.05, 0.004); }],
    promote:   [1, 0.5,  (oc, o) => { wood(oc, o, 0.003, { gain: 0.9 }); tone(oc, o, 0.03, 587, 0.25, 0.035); tone(oc, o, 0.12, 784, 0.32, 0.035); }],
    start:     [1, 0.8,  (oc, o) => { tone(oc, o, 0.005, 392, 0.45, 0.05, 0.02); tone(oc, o, 0.14, 523, 0.6, 0.05, 0.02); }],
    end:       [1, 0.9,  (oc, o) => { tone(oc, o, 0.005, 523, 0.5, 0.05, 0.02); tone(oc, o, 0.16, 392, 0.7, 0.05, 0.02); }],
    correct:   [1, 0.5,  (oc, o) => { tone(oc, o, 0.003, 880, 0.18, 0.045, 0.004); tone(oc, o, 0.075, 1175, 0.3, 0.045, 0.004); }],
    wrong:     [1, 0.4,  (oc, o) => { wood(oc, o, 0.002, { gain: 0.5, pitch: 0.5, ring: 0.6 }); tone(oc, o, 0.02, 247, 0.28, 0.04, 0.01); }],
    brilliant: [1, 0.8,  (oc, o) => { tone(oc, o, 0.003, 784, 0.35, 0.035, 0.004); tone(oc, o, 0.06, 988, 0.4, 0.035, 0.004); tone(oc, o, 0.12, 1319, 0.5, 0.035, 0.004); }],
    tick:      [1, 0.08, (oc, o) => wood(oc, o, 0.002, { gain: 0.35, pitch: 1.6, body: 0, ring: 0.7 })],
    premove:   [1, 0.1,  (oc, o) => wood(oc, o, 0.002, { gain: 0.35, pitch: 1.25, body: 0 })],
    notify:    [1, 0.6,  (oc, o) => { tone(oc, o, 0.005, 659, 0.3, 0.04, 0.01); tone(oc, o, 0.1, 880, 0.4, 0.04, 0.01); }],
    illegal:   [1, 0.15, (oc, o) => wood(oc, o, 0.002, { gain: 0.45, pitch: 0.55, ring: 0.5, body: 110 })],
  };
  async function init() {
    if (!OAC) return;
    try {
      for (const [k, [variants, dur, fn]] of Object.entries(DEFS)) {
        bufs[k] = [];
        for (let v = 0; v < variants; v++) { const oc = new OAC(2, Math.ceil(SR * dur), SR); fn(oc, room(oc)); bufs[k].push(await oc.startRendering()); }
      }
      ready = true;
    } catch (e) { ready = false; }
  }
  function unlock() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination); } catch (e) { return; } }
    if (ctx.state === "suspended") ctx.resume();
  }
  function play(k, vol = 1) {
    if (!on || !ready) return; unlock(); if (!ctx) return;
    const list = bufs[k]; if (!list || !list.length) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = list[Math.floor(Math.random() * list.length)]; src.playbackRate.value = rnd(0.02); g.gain.value = vol;
    src.connect(g).connect(master); src.start();
  }
  return { init, unlock, play, names: Object.keys(DEFS), get ready() { return ready; },
    get on() { return on; }, set on(v) { on = v; store.set("sound", v); },
    get volume() { return volume; }, set volume(v) { volume = v; store.set("volume", v); if (master) master.gain.value = v; } };
})();
