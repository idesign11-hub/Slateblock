// All sound is synthesised, so there are no audio files or licences to manage.
let ctx, master, musicTimer, step = 0;
export const prefs = { sound: true, music: true };

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createDynamicsCompressor();
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
  return ctx;
}

function tone(freq, at = 0, dur = .12, { type = 'triangle', vol = .2, to } = {}) {
  const c = audio(), t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + .012);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + .02);
}

const arp = (notes, gap, dur, opts) => notes.forEach((n, i) => tone(n, i * gap, dur, opts));

const EFFECTS = {
  click: () => tone(660, 0, .06, { type: 'square', vol: .06 }),
  pick: () => tone(420, 0, .09, { to: 780, vol: .14 }),
  place: () => { tone(240, 0, .12, { to: 90, type: 'sine', vol: .35 }); tone(900, 0, .04, { type: 'square', vol: .05 }); },
  wrong: () => arp([190, 150], .08, .12, { type: 'sawtooth', vol: .08 }),
  // Pitch climbs with the combo.
  clear: (combo = 1) => {
    const k = Math.pow(2, Math.min(combo - 1, 6) / 12 * 2);
    arp([523, 659, 784, 1047, 1319].map(f => f * k), .06, .22, { vol: .2 });
    tone(1800, .05, .3, { to: 3600, type: 'sine', vol: .06 });
  },
  level: () => { arp([523, 659, 784, 1047, 784, 1047, 1319], .09, .2, { type: 'square', vol: .09 }); tone(262, 0, .7, { vol: .18 }); },
  record: () => arp([784, 988, 1175, 1568, 1175, 1568, 1976], .1, .25, { vol: .18 }),
  lose: () => { arp([392, 330, 262, 196], .18, .34, { type: 'sawtooth', vol: .1 }); tone(130, .72, .6, { to: 65, type: 'sine', vol: .3 }); }
};

export function play(name, arg) {
  if (!prefs.sound) return;
  try { EFFECTS[name](arg); } catch { /* sound is optional */ }
}

// Light background loop: bass plus a plucked melody over four chords.
const CHORDS = [[220, 262, 330], [175, 220, 262], [262, 330, 392], [196, 247, 294]];
const PATTERN = [0, 1, 2, 1, 2, 0, 2, 1];

export function syncMusic() {
  clearInterval(musicTimer);
  musicTimer = null;
  if (!prefs.music || document.hidden) return;
  musicTimer = setInterval(() => {
    try {
      const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
      if (step % 8 === 0) tone(chord[0] / 2, 0, 1.6, { type: 'sine', vol: .09 });
      if (step % 4 === 2) tone(chord[0] / 2, 0, .2, { type: 'sine', vol: .06 });
      tone(chord[PATTERN[step % 8]] * 2, 0, .22, { vol: .035 });
      step++;
    } catch { /* optional */ }
  }, 260);
}

// Silence while an ad is on screen or the app is in the background.
export function pause() { clearInterval(musicTimer); ctx?.suspend(); }
export function resume() { ctx?.resume(); syncMusic(); }
document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
