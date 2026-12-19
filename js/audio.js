/* Chocolate ticket hunt 3D: sound effects and a soft looping tune,
   all made with WebAudio (no sound files to download).
   CTHAudio.sfx.<name>() plays an effect; setSound/setMusic toggle;
   duck(true) silences everything while an ad plays. */
(function () {
  let ac = null, master, sfxBus, musicBus;
  let soundOn = true, musicOn = true, ducked = false;

  function ctx() {
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ac = new C();
      master = ac.createGain(); master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.connect(master);
      musicBus = ac.createGain(); musicBus.connect(master);
      apply();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  // Phones (iPhones especially) suspend or interrupt audio when the player switches
  // apps, and only let it resume from a tap, click or key press.
  ['touchend', 'click', 'keydown'].forEach(ev => addEventListener(ev, () => {
    if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume();
  }, { passive: true }));
  function apply() {
    if (!ac) return;
    master.gain.value = ducked ? 0 : 1;
    sfxBus.gain.value = soundOn ? 1 : 0;
    musicBus.gain.value = soundOn && musicOn ? .045 : 0;
  }
  // music: true for the music bus. The bus is picked here, after ctx() has made it:
  // the first sound of a visit can come before anything else has started the audio.
  function osc(f, d, type, v, when, music, slide) {
    const a = ctx(); if (!a) return;
    const bus = music ? musicBus : sfxBus;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + d);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(bus); o.start(t); o.stop(t + d + .02);
  }
  const tone = (f, d = .08, type = 'triangle', v = .08, when = 0, slide = 0) => { if (soundOn) osc(f, d, type, v, when, false, slide); };
  let noiseBuf;
  function noise(d = .15, v = .08, freq = 1200, q = 1, type = 'bandpass', when = 0) {
    const a = ctx(); if (!a || !soundOn) return;
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, a.sampleRate * .6, a.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const t = a.currentTime + when;
    const src = a.createBufferSource(); src.buffer = noiseBuf;
    const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain();
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    src.connect(f).connect(g).connect(sfxBus); src.start(t); src.stop(t + d + .02);
  }

  const sfx = {
    crate() { noise(.12, .14, 500, 1); tone(170, .12, 'triangle', .07, 0, .7); },
    open() { noise(.28, .16, 900, .7); noise(.14, .09, 2600, 1, 'bandpass', .1); tone(140, .1, 'square', .03, .05, .6); },
    unwrap() { noise(.2, .08, 4200, .6, 'highpass'); tone(330, .05, 'triangle', .04, .08); },
    wrap() { noise(.13, .06, 3000, 1.2); tone(440, .05, 'triangle', .05, .06); },
    seal() { noise(.4, .07, 2000, .4, 'highpass'); tone(520, .07, 'sine', .05, .05); },
    pack() { noise(.07, .07, 700, 1); tone(620, .07, 'triangle', .06, .03); },
    sell() { noise(.05, .08, 6000, 1, 'highpass'); tone(880, .12, 'sine', .1, .02); tone(1175, .2, 'sine', .08, .11); tone(1568, .25, 'sine', .05, .2); },
    ticket() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'square', .05, i * .1)); },
    buy() { tone(700, .1, 'sine', .08); tone(1050, .14, 'sine', .06, .07); },
    nope() { tone(170, .09, 'square', .03, 0, .8); },
    rush() { tone(988, .09, 'square', .045); tone(988, .09, 'square', .045, .15); tone(1319, .14, 'square', .045, .3); },
    step() { noise(.04, .015, 300, 1); },
    bump() { noise(.08, .06, 250, 1); },
    bonus() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .16, 'triangle', .06, i * .07)); }
  };

  /* ---- music: a cheerful 4-bar loop, scheduled a little ahead ---- */
  const N = { C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, C6: 1047, G4: 392, A4: 440, C3: 131, A2: 110, F2: 87, G2: 98 };
  const MEL = ['E5', 0, 'G5', 0, 'A5', 'G5', 'E5', 0, 'D5', 0, 'E5', 'G5', 0, 'E5', 'D5', 0,
               'C5', 0, 'E5', 0, 'G5', 'A5', 'G5', 0, 'E5', 'D5', 'C5', 0, 'D5', 0, 0, 0];
  const BASS = ['C3', 'A2', 'F2', 'G2'];
  const STEP = .22;
  let timer = null, nextT = 0, step = 0;
  function schedule() {
    const a = ctx(); if (!a) return;
    if (nextT < a.currentTime) nextT = a.currentTime + .05;
    while (nextT < a.currentTime + .35) {
      const when = nextT - a.currentTime, i = step % MEL.length;
      if (MEL[i]) osc(N[MEL[i]], STEP * 1.6, 'triangle', .5, when, true);
      if (i % 4 === 0) osc(N[BASS[(i / 8 | 0) % 4]], STEP * 3.5, 'sine', .9, when, true);
      if (i % 2 === 1) osc(2400, .03, 'square', .06, when, true);
      nextT += STEP; step++;
    }
  }
  function startMusic() {
    if (timer || !musicOn) return;
    if (!ctx()) return;
    nextT = 0;
    timer = setInterval(() => { if (document.visibilityState === 'visible') schedule(); }, 90);
  }
  function stopMusic() { clearInterval(timer); timer = null; }

  window.CTHAudio = {
    sfx,
    tone,
    unlock() { ctx(); },
    setSound(on) { soundOn = !!on; apply(); },
    setMusic(on) { musicOn = !!on; apply(); if (on) startMusic(); else stopMusic(); },
    startMusic,
    duck(on) { ducked = !!on; apply(); },
    get musicOn() { return musicOn; }
  };
})();
