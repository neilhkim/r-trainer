// Chords, lessons, run plan and scoring. No DOM and no audio, so Node can test it.
const Core = (() => {
  // ---------- Chords ----------
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // "Bbm" -> { letter: 'B', acc: 'b', minor: true, seventh: false, pc: 10 }
  function parseChord(name) {
    const m = /^([A-G])([#b]?)(m?)(7?)$/.exec(name);
    if (!m) return null;
    const shift = { '#': 1, b: 11, '': 0 }[m[2]];
    return { name, letter: m[1], acc: m[2], minor: !!m[3], seventh: !!m[4], pc: (PC[m[1]] + shift) % 12 };
  }

  // A# and Bb count as the same chord.
  function sameChord(a, b) {
    const x = parseChord(a), y = parseChord(b);
    return x.pc === y.pc && x.minor === y.minor && x.seventh === y.seventh;
  }

  // Shift = sharp, Ctrl+Shift = flat, Alt = minor, Ctrl alone = 7.
  function chordFromKeys(letter, { shiftKey, ctrlKey, altKey }) {
    const acc = shiftKey ? (ctrlKey ? 'b' : '#') : '';
    return letter + acc + (altKey ? 'm' : '') + (ctrlKey && !shiftKey ? '7' : '');
  }

  // "Bbm" -> ['Ctrl', 'Shift', 'Alt', 'B']. Null if no key gives this chord (e.g. "F#7").
  function keysFor(name) {
    const c = parseChord(name);
    if (!c || (c.acc && c.seventh)) return null;
    const keys = [];
    if (c.acc === 'b' || c.seventh) keys.push('Ctrl');
    if (c.acc) keys.push('Shift');
    if (c.minor) keys.push('Alt');
    return [...keys, c.letter];
  }

  const TUNING = [40, 45, 50, 55, 59, 64]; // E A D G B E
  const _ = null; // string not played
  const OPEN = {
    C: [_, 3, 2, 0, 1, 0], D: [_, _, 0, 2, 3, 2], G: [3, 2, 0, 0, 0, 3], Dm: [_, _, 0, 2, 3, 1],
    C7: [_, 3, 2, 3, 1, 0], D7: [_, _, 0, 2, 1, 2], G7: [3, 2, 0, 0, 0, 1], B7: [_, 2, 1, 2, 0, 2],
    Dm7: [_, _, 0, 2, 1, 1],
  };
  const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0] };
  const A_SHAPE = { '': [_, 0, 2, 2, 2, 0], m: [_, 0, 2, 2, 1, 0], 7: [_, 0, 2, 0, 2, 0], m7: [_, 0, 2, 0, 1, 0] };

  // MIDI notes, low string first. Uses an open shape, or the barre shape nearest the nut.
  function voicing(name) {
    const c = parseChord(name);
    let frets = OPEN[name];
    if (!frets) {
      const kind = (c.minor ? 'm' : '') + (c.seventh ? '7' : '');
      const eFret = (c.pc + 8) % 12, aFret = (c.pc + 3) % 12;
      const [shape, fret] = eFret <= aFret ? [E_SHAPE, eFret] : [A_SHAPE, aFret];
      frets = shape[kind].map((f) => (f === _ ? _ : f + fret));
    }
    return frets.map((f, i) => (f === _ ? _ : TUNING[i] + f)).filter((n) => n !== _);
  }

  // ---------- Lessons ----------
  // rhythm: one 4/4 bar between each "|". D = down, U = up, - = no strum.
  //         4 characters = quarters, 8 = eighths, 12 = triplets, 16 = sixteenths.
  // chords: tokens split the bar evenly. "." keeps the chord. "G D" changes on beat 3.
  // silent: "2/6" = 2 bars with sound, then 6 bars without.
  // oneKey: any key strums. The chords and the strum direction follow the lesson.
  const L = (name, rhythm, chords, bpm, aim, opt = {}) => ({
    name, rhythm, chords, bpm, aim, click: 'beats', band: 'none', silent: '', oneKey: false, bars: 16, ...opt,
  });
  const PUSH = 'C . . . . . . G | . . . . . . . Am | . . . . . . . F | . . . . . . . C';
  const RELAX = { oneKey: true, band: 'soft', click: 'off', bars: 32 };
  const STAGES = [
    ['Relax with one key', [
      L('Slow quarters', 'DDDD', 'C | G | Am | F', 60, 'Press any one key on each beat. The chords change by themselves.', RELAX),
      L('Slow pop strum', 'D-DU-UDU', 'G | D | Em | C', 65, 'One key, one easy strum. Settle into the band.', RELAX),
      L('Slow swing', 'D-UD-UD-UD-U', 'C | Am | F | G', 60, 'Long, short, long, short.', RELAX),
    ]],
    ['One steady pulse', [
      L('Quarter notes', 'DDDD', 'E', 60, 'Strum down on each click. When you are on time, your strum hides the click.'),
      L('Half notes', 'D-D-', 'E', 60, 'Strum on 1 and 3. Count all four beats out loud to fill the space.'),
      L('Eighth notes', 'DUDUDUDU', 'E', 60, 'Down on the beat, up on the "and". Make both halves of the beat the same length.'),
      L('Quarters and eighths', 'D-DUD-DU', 'E', 65, 'Keep the same pulse when the number of strums changes.'),
      L('Quarters, click stops', 'DDDD', 'E', 70, 'The click stops for 2 bars, then returns. Keep going, and check that you land with it.', { silent: '2/2' }),
    ]],
    ['Leave gaps', [
      L('Skip one up-strum', 'D-DUDUDU', 'E', 70, 'Keep your hand feeling the skipped "and" after beat 1.'),
      L('Skip beat 3', 'D-DU-UDU', 'E', 70, 'The common pop strum. Nothing sounds on beat 3, so count it.'),
      L('Only the "ands"', '-U-U-U-U', 'E', 60, 'Strum between the clicks. Do not let the strums slide onto the beat.'),
      L('Click on 2 and 4', 'D-DU-UDU', 'E', 70, 'You supply beats 1 and 3 yourself.', { click: 'backbeat' }),
      L('Click on 1 only', 'D-DU-UDU', 'E', 70, 'One click per bar. You supply the other three beats.', { click: 'one' }),
      L('Pop strum, click stops', 'D-DU-UDU', 'E', 75, 'Two bars with the click, two bars alone.', { silent: '2/2' }),
    ]],
    ['Change chords', [
      L('Change every 2 bars', 'DDDD', 'G | G | D | D', 65, 'Press the new chord before beat 1. The strum must not wait for it.'),
      L('Change every bar', 'DDDD', 'C | G | Am | F', 65, 'Same pulse, more changes.'),
      L('Change with eighths', 'D-DUD-DU', 'C | G | Am | F', 65, 'You now have half a beat to change. Keep the last up-strum on time.'),
      L('Change twice a bar', 'D-DUD-DU', 'G D | Em C', 65, 'Changes land on beats 1 and 3.'),
      L('Change before the bar', 'D-DU-UDU', PUSH, 65, 'The new chord comes on the "and" of 4, half a beat early.'),
      L('Sharps and sevenths', 'D-DUD-DU', 'A | F#m | Bm | E7', 60, 'Shift is sharp, Alt is minor, Ctrl is 7.'),
      L('Flats', 'D-DUD-DU', 'Bb | Gm | Eb | F', 60, 'Ctrl + Shift is flat.'),
      L('Chords, click stops', 'D-DU-UDU', 'C | G | Am | F', 70, 'Change chords through two silent bars.', { silent: '2/2' }),
    ]],
    ['Change the strum', [
      L('Quarters to eighths', 'DDDD | DDDD | DUDUDUDU | DUDUDUDU', 'E', 65, 'Most people speed up when the eighths start. Listen for it.'),
      L('Straight to skipped', 'D-DUD-DU | D-DUD-DU | D-DU-UDU | D-DU-UDU', 'G | G | C | C', 70, 'The strum and the chord change together.'),
      L('Eighths to triplets', 'DUDUDUDU | DUDUDUDU | DUDUDUDUDUDU | DUDUDUDUDUDU', 'E', 60, 'Two per beat, then three per beat. The beat itself stays still.'),
      L('Sixteenths', 'D-DUD-DUD-DUD-DU', 'E', 60, 'Four slots per beat. Start slower if the strums bunch up.'),
      L('Skipped sixteenths', 'D-DU-UDUD-DU-UDU', 'Em | C | G | D', 60, 'The pop strum at double speed.'),
      L('All of it, click stops', 'D-DUD-DU | D-DU-UDU | D-DUD-DU | D-DU-UDU', 'C | G | Am | F', 70, 'New strum, new chord, and two silent bars.', { silent: '2/2' }),
    ]],
    ['Play with music', [
      L('Simple band', 'D-DU-UDU', 'C | G | Am | F', 80, 'Drums and bass keep the beat for you. Lock your down-strums to the kick and snare.', { band: 'simple', click: 'off' }),
      L('Busy band, same strum', 'D-DU-UDU', 'C | G | Am | F', 80, 'The band plays off the beat. Your part does not change.', { band: 'complex', click: 'off' }),
      L('Shuffle', 'D-UD-UD-UD-U', 'A | A | D | E7', 80, 'Long, short, long, short. The up-strum lands on the third triplet.', { band: 'simple', click: 'off' }),
      L('Busy band, busy strum', 'D-DU-UDUD-DU-UDU', 'Em | C | G | D', 70, 'Sixteenths against a busy band.', { band: 'complex', click: 'off' }),
      L('Band stops', 'D-DU-UDU', 'C | G | Am | F', 80, 'The band leaves for 2 bars. Be on time when it returns.', { band: 'complex', click: 'off', silent: '2/2' }),
    ]],
    ['Play alone', [
      L('6 bars alone: quarters', 'DDDD', 'E', 75, 'Two bars with the click, then six without.', { silent: '2/6' }),
      L('6 bars alone: song', 'D-DU-UDU', 'C | G | Am | F', 75, 'The same test with a full strum and chord changes.', { silent: '2/6' }),
      L('6 bars alone: sing', 'D-DU-UDU', 'C | G | Am | F', 75, 'Sing any song over it. Compare the numbers with the lesson before this one.', { silent: '2/6' }),
    ]],
  ];
  const LESSONS = STAGES.flatMap(([stage, list]) => list.map((l) => ({ ...l, stage, id: l.name })));
  const CALIBRATION = { ...L('Calibrate', 'DDDD', 'E', 90, 'Press any one key on each click for 16 bars. Play the way you normally would.', { oneKey: true }), id: 'calibrate' };

  // ---------- Run plan ----------
  const splitBars = (s) => s.split('|').map((b) => b.trim());

  // Returns an error message, or '' if the text is valid.
  function check({ rhythm, chords }) {
    for (const bar of splitBars(rhythm)) {
      const b = bar.replace(/\s/g, '');
      if (!/^[DU-]+$/.test(b) || ![4, 8, 12, 16].includes(b.length)) return `Rhythm bar "${bar}" needs 4, 8, 12 or 16 characters from D, U and -.`;
    }
    if (!/[DU]/.test(rhythm)) return 'The rhythm needs at least one strum.';
    for (const bar of splitBars(chords)) {
      for (const c of bar.split(/\s+/)) if (c !== '.' && !keysFor(c)) return `No key gives the chord "${c}". Try C, F#, Bb, Am, E7 or Am7.`;
    }
    if (chords.trim().startsWith('.')) return 'The first chord cannot be ".".';
    return '';
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const lcm = (a, b) => (a * b) / gcd(a, b);

  // Times are in seconds from beat 1 of bar 1. The count-in has negative times.
  function buildPlan(cfg) {
    const beat = 60 / cfg.bpm, bar = 4 * beat;
    const rhythm = splitBars(cfg.rhythm).map((b) => b.replace(/\s/g, ''));
    const chordBars = splitBars(cfg.chords).map((b) => b.split(/\s+/));
    const [on, off] = cfg.silent ? cfg.silent.split('/').map(Number) : [1, 0];
    const isSilent = (b) => b % (on + off) >= on;

    const bars = [], events = [];
    let chord = null, lastChord = null;
    for (let b = 0; b < cfg.bars; b++) {
      const slots = rhythm[b % rhythm.length], tokens = chordBars[b % chordBars.length];
      const changes = []; // { at: 0..1 within the bar, chord }
      tokens.forEach((c, i) => { if (c !== '.') changes.push({ at: i / tokens.length, chord: c }); });
      const newStrum = b > 0 && slots !== bars[b - 1].slots;
      let first = true;
      const startChord = chord;
      [...slots].forEach((dir, slot) => {
        if (dir === '-') return;
        const at = slot / slots.length;
        chord = startChord;
        for (const c of changes) if (c.at <= at + 1e-6) chord = c.chord;
        events.push({
          t: (b + at) * bar, bar: b, slot, slots: slots.length, dir, chord, silent: isSilent(b),
          chordChange: lastChord !== null && !sameChord(chord, lastChord),
          strumChange: newStrum && first,
        });
        lastChord = chord;
        first = false;
      });
      if (changes.length) chord = changes[changes.length - 1].chord;
      bars.push({ slots, changes, startChord: startChord || changes[0].chord, silent: isSilent(b) });
    }

    let gap = Infinity;
    for (let i = 1; i < events.length; i++) gap = Math.min(gap, events[i].t - events[i - 1].t);
    const loop = Math.min(cfg.bars, 16, [rhythm.length, chordBars.length, on + off].reduce(lcm, 4));
    return { bpm: cfg.bpm, beat, bar, bars, events, loop, total: cfg.bars * bar, window: Math.min(0.25, gap * 0.45), cues: buildCues(cfg, beat, bars) };
  }

  // Sounds for the click and the band.
  function buildCues(cfg, beat, bars) {
    const click = [], band = [];
    const countBar = (b) => { for (let i = 0; i < 4; i++) click.push({ t: (b * 4 + i) * beat, voice: i ? 'tick' : 'tock' }); };
    countBar(-1);
    bars.forEach((bar, b) => {
      if (bar.silent) return;
      const t0 = b * 4 * beat;
      const beats = { beats: [0, 1, 2, 3], backbeat: [1, 3], one: [0], off: [] }[cfg.click];
      for (const i of beats) click.push({ t: t0 + i * beat, voice: i ? 'tick' : 'tock' });
      if (cfg.band === 'none') return;

      const swing = bar.slots.length === 12;
      const chordAt = (x) => bar.changes.reduce((c, ch) => (ch.at <= x + 1e-6 ? ch.chord : c), bar.startChord);
      // s = sixteenth slot, 0..15. In a triplet bar, the "and" moves to the third triplet.
      const add = (voice, slots, gain) => slots.forEach((s) => {
        const q = s % 4;
        if (swing && (q === 1 || q === 3)) return;
        const inBeat = swing ? (q === 2 ? 2 / 3 : 0) : q / 4;
        band.push({ t: t0 + (Math.floor(s / 4) + inBeat) * beat, voice, gain, chord: chordAt(s / 16) });
      });
      if (cfg.band === 'soft') {
        const starts = bar.changes.some((c) => c.at === 0) ? bar.changes : [{ at: 0, chord: bar.startChord }, ...bar.changes];
        starts.forEach((c, i) => {
          const end = starts[i + 1]?.at ?? 1;
          band.push({ t: t0 + c.at * 4 * beat, voice: 'pad', chord: c.chord, seconds: (end - c.at) * 4 * beat });
        });
        add('hat', [0, 4, 8, 12], 0.5); add('bass', [0], 0.8);
      } else if (cfg.band === 'simple') {
        add('kick', [0, 8], 1); add('snare', [4, 12], 1); add('hat', [0, 2, 4, 6, 8, 10, 12, 14], 0.8);
        add('bass', [0, 8], 1);
      } else {
        const odd = b % 2, fill = b % 4 === 3;
        add('kick', odd ? [0, 3, 6, 10] : [0, 6, 10, 11], 1);
        add('snare', [4, 12], 1); add('snare', fill ? [7, 9, 13, 14, 15] : [7, 9, 15], 0.3);
        add('hat', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 0.45); add('hat', [2, 6, 10, 14], 0.6);
        add('bass', odd ? [0, 3, 6, 10, 14] : [0, 3, 6, 11, 14], 1);
        add('keys', odd ? [3, 6, 11] : [2, 7, 10, 14], 1);
      }
    });
    // If the run ends in silence, play one more bar of clicks so you hear where the beat was.
    if (bars[bars.length - 1].silent) countBar(bars.length);
    return { click, band };
  }

  // ---------- Scoring ----------
  // The strum closest to time t, open or not. One-key mode uses its chord and direction.
  const nearest = (plan, t) => plan.events.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));

  // Index of the closest strum that is still open, or -1.
  function match(plan, hits, t) {
    let best = -1, bestDist = plan.window;
    plan.events.forEach((e, i) => {
      const d = Math.abs(e.t - t);
      if (!hits[i] && d <= bestDist) { best = i; bestDist = d; }
    });
    return best;
  }

  // Where the moving line is at time t: the bar, and x from 0 to 1 inside it.
  // Beat 1 sits half a slot into its bar, so the line enters the next bar a little before beat 1.
  function linePlace(plan, t) {
    const b = Math.max(0, Math.min(plan.bars.length - 1, Math.floor(t / plan.bar)));
    const half = (i) => 0.5 / plan.bars[i].slots.length, x = t / plan.bar - b;
    if (b + 1 < plan.bars.length && x - 1 + half(b + 1) >= 0) return { bar: b + 1, x: x - 1 + half(b + 1) };
    return { bar: b, x: Math.min(1, x + half(b)) };
  }

  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

  // hits[i] = { err (ms, negative = early), chordOk, dirOk } for plan.events[i], or undefined.
  function score(plan, hits, extra) {
    const got = plan.events.map((e, i) => ({ e, h: hits[i] })).filter((x) => x.h);
    const n = plan.events.length;
    const lean = got.length ? mean(got.map((x) => x.h.err)) : null;
    const sd = got.length > 1 ? Math.sqrt(got.reduce((s, x) => s + (x.h.err - lean) ** 2, 0) / (got.length - 1)) : null;

    // Average distance from your own usual timing, at changes and everywhere else.
    const spread = (list) => (list.length >= 3 ? mean(list.map((x) => Math.abs(x.h.err - lean))) : null);
    const isChange = (x) => x.e.chordChange || x.e.strumChange;

    // Slope of error over time in the silent bars gives the tempo you really played.
    let sxy = 0, sxx = 0, quiet = 0;
    const groups = new Map();
    for (const x of got) if (x.e.silent) {
      const key = plan.bars.slice(0, x.e.bar).filter((b) => !b.silent).length; // same value within one silent stretch
      groups.set(key, [...(groups.get(key) || []), x]);
    }
    for (const g of groups.values()) {
      const mt = mean(g.map((x) => x.e.t)), me = mean(g.map((x) => x.h.err / 1000));
      for (const x of g) { sxy += (x.e.t - mt) * (x.h.err / 1000 - me); sxx += (x.e.t - mt) ** 2; quiet++; }
    }
    return {
      n, extra, lean, sd,
      missed: n - got.length,
      wrongChord: got.filter((x) => !x.h.chordOk).length,
      wrongDir: got.filter((x) => !x.h.dirOk).length,
      clean: got.filter((x) => x.h.chordOk && x.h.dirOk).length / n,
      atChord: spread(got.filter((x) => x.e.chordChange)),
      atStrum: spread(got.filter((x) => x.e.strumChange)),
      elsewhere: spread(got.filter((x) => !isChange(x))),
      silentBpm: quiet >= 6 && sxx > 0 ? plan.bpm / (1 + sxy / sxx) : null,
    };
  }

  const GOAL = { clean: 0.9, sd: 25, drift: 0.02 };

  // One sentence about the biggest problem, plus the tempo to use next.
  function advise(s, bpm, lessonBpm, oneKey) {
    if (oneKey) return { pass: null, bpm, text: s.sd !== null && s.sd <= GOAL.sd ? 'Steady and relaxed.' : 'No pass or fail here. Listen to the beat and let your hand follow.' };
    const slower = Math.max(40, bpm - 10);
    const worse = (x) => x !== null && s.elsewhere !== null && x > s.elsewhere * 1.5 && x - s.elsewhere > 8;
    const drift = s.silentBpm === null ? 0 : s.silentBpm / bpm - 1;

    if (s.clean < GOAL.clean || s.extra > s.n * 0.1) {
      const worst = Object.entries({
        'You missed too many strums.': s.missed,
        'The timing can wait. Get the chords right first.': s.wrongChord,
        'Many strums went the wrong way. Follow the arrows.': s.wrongDir,
        'You played many strums that are not in the rhythm.': s.extra,
      }).sort((a, b) => b[1] - a[1])[0][0];
      return { pass: false, bpm: slower, text: `${worst} Slow down until it feels easy.` };
    }
    if (s.sd > GOAL.sd) {
      if (worse(s.atChord)) return { pass: false, bpm: slower, text: 'Your timing breaks at the chord changes. Slow down, and press each new chord a little earlier.' };
      if (worse(s.atStrum)) return { pass: false, bpm: slower, text: 'Your timing breaks when the strum changes. Slow down, and count the new strum in your head before it starts.' };
      if (Math.abs(drift) <= GOAL.drift) return { pass: false, bpm, text: 'The space between strums varies too much. Stay at this tempo and count out loud.' };
    }
    if (Math.abs(drift) > GOAL.drift) return { pass: false, bpm, text: `You ${drift > 0 ? 'speed up' : 'slow down'} when the sound stops. Count out loud through the silent bars.` };
    if (s.sd > GOAL.sd) return { pass: false, bpm, text: 'The space between strums varies too much. Stay at this tempo and count out loud.' };
    if (bpm < lessonBpm) return { pass: true, bpm: Math.min(lessonBpm, bpm + 5), text: 'Steady. Raise the tempo a little.' };
    return { pass: true, bpm, text: 'Steady. You can move on.' };
  }

  // Stretches of 6 or more strums that keep moving the same way, 40 ms or more in total.
  // With these limits, fewer than 1% of random 64-strum runs show 3 more slides one way than the other.
  // dir = 1 finds strums that get later, -1 finds strums that get earlier.
  function slides(errs, dir) {
    const found = [];
    for (let i = 0; i < errs.length - 1;) {
      let j = i;
      for (; j + 1 < errs.length; j++) {
        const step = (errs[j + 1] - errs[j]) * dir;
        if (step <= -12 || step > 50) break; // a small step back is fine, a jump is not
      }
      if (j - i >= 5 && (errs[j] - errs[i]) * dir >= 40) found.push({ strums: j - i + 1, ms: Math.abs(errs[j] - errs[i]) });
      i = Math.max(j, i + 1);
    }
    return found;
  }

  // Feedback for the popup: what went well, and up to 3 problems, each with a way to fix it.
  function feedback(plan, hits, s, { calibrated, lastSd }) {
    const good = [], tips = [];
    const tip = (what, how) => tips.push({ what, how });
    const ms = (x) => `${Math.abs(x).toFixed(0)} ms`;
    const side = (x) => (x < 0 ? 'early' : 'late');
    const got = plan.events.map((e, i) => ({ e, err: hits[i]?.err })).filter((x) => x.err !== undefined);
    if (got.length < 8) return { good, tips: [{ what: 'You played too few strums to judge the timing.', how: 'Lower the tempo, and play along until the end.' }] };
    const errs = got.map((x) => x.err);
    const spread = (a) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));

    if (s.clean === 1 && !s.extra) good.push('You played every strum, with no mistakes.');
    if (s.sd <= GOAL.sd) good.push(`Your timing was steady: ±${ms(s.sd)}.`);
    if (lastSd && s.sd < lastSd * 0.9) good.push(`You were steadier than last time: ±${ms(s.sd)}, down from ±${ms(lastSd)}.`);
    const half = errs.length >> 1, a = spread(errs.slice(0, half)), b = spread(errs.slice(half));
    if (b < a * 0.8 && a - b > 5) good.push(`You settled in: ±${ms(a)} in the first half, ±${ms(b)} in the second.`);

    if (s.wrongChord > s.n * 0.05) tip(`${s.wrongChord} strums had the wrong chord.`, 'Practice only the chord keys first, without strumming. Press the next chord right after the last strum of the bar.');
    if (s.wrongDir > s.n * 0.05) tip(`${s.wrongDir} strums went the wrong way.`, 'Strums on the beat go down and strums between beats go up. Say "down, up" as you play.');
    if (s.missed > s.n * 0.05) tip(`You missed ${s.missed} of ${s.n} strums.`, 'Slow down by 10 BPM. If you make a mistake, skip it and join again on the next beat 1.');
    if (s.extra > s.n * 0.05) tip(`You played ${s.extra} extra strums.`, 'Count out loud, and leave the gaps in the chart empty.');

    const drift = s.silentBpm === null ? 0 : s.silentBpm / plan.bpm - 1;
    if (Math.abs(drift) > GOAL.drift) tip(`In the silent bars you ${drift > 0 ? 'sped up' : 'slowed down'} to ${s.silentBpm.toFixed(1)} BPM.`, 'Keep counting out loud when the sound stops. Tap your foot, and do not let the foot follow your hand.');
    const worse = (x) => x !== null && s.elsewhere !== null && x > s.elsewhere * 1.5 && x - s.elsewhere > 8;
    if (worse(s.atChord)) tip(`Chord changes throw you off: ±${ms(s.atChord)} there, ±${ms(s.elsewhere)} elsewhere.`, 'Move the left hand half a beat before the change, while the old chord still rings.');
    if (worse(s.atStrum)) tip(`A new strum throws you off: ±${ms(s.atStrum)} there, ±${ms(s.elsewhere)} elsewhere.`, 'Hear the new strum in your head during the last beat before it starts.');

    if (s.sd > GOAL.sd) {
      const later = slides(errs, 1), earlier = slides(errs, -1);
      const isLater = later.length > earlier.length, main = isLater ? later : earlier;
      if (Math.abs(later.length - earlier.length) >= 3) {
        tip(`You ${isLater ? 'slow down' : 'speed up'} a little, then jump back. This happened ${main.length} times, by about ${ms(mean(main.map((x) => x.ms)))} each time.`,
          `You fix the timing in one big jump. Compare every strum with its click, and correct a little each time.`);
      }
    }
    if (s.sd > GOAL.sd) {
      const slow = plan.bpm <= 70 && plan.events.every((e) => e.slots === 4);
      tip(`The space between your strums is uneven: ±${ms(s.sd)}.`, `Count "1 and 2 and" out loud, to split each gap in half.${slow ? ' If it is still hard, try 75 BPM. Short gaps are easier to judge than long ones.' : ''} Aim for ±${Math.max(GOAL.sd, Math.round(s.sd * 0.85))} ms next.`);
    }
    if (Math.abs(errs[0] - s.lean) > 50 && got[0].e === plan.events[0]) tip(`Your first strum was ${ms(errs[0])} ${side(errs[0])}.`, 'Count "1, 2, 3, 4" out loud with the four clicks before bar 1. Strum on the next "1".');

    // One place in the bar that is off compared with the rest, e.g. beat 2 or the "and" of 4.
    const places = new Map();
    for (const x of got) { const at = (x.e.slot / x.e.slots) * 4; places.set(at, [...(places.get(at) || []), x.err]); }
    const off = [...places].filter(([, v]) => v.length >= 4 && places.size > 1)
      .map(([at, v]) => ({ at, d: mean(v) - s.lean, noise: spread(v) / Math.sqrt(v.length) }))
      .filter((p) => Math.abs(p.d) > 12 && Math.abs(p.d) > 2.5 * p.noise).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
    if (off) {
      const beat = Math.floor(off.at) + 1, name = off.at % 1 ? `The strum after beat ${beat}` : `Beat ${beat}`;
      tip(`${name} is usually ${ms(off.d)} ${off.d < 0 ? 'earlier' : 'later'} than your other strums.`, 'Listen for that one strum in the next run, and leave the others alone.');
    }

    if (Math.abs(s.lean) > 15) {
      if (!calibrated) tip(`You were ${ms(s.lean)} ${side(s.lean)} on average, but part of this may be delay from your sound device.`, 'Press Calibrate once, so the trainer can remove that delay.');
      else tip(`You play ${ms(s.lean)} ${side(s.lean)} on average.`, s.lean < 0 ? 'Wait until you hear the click. Aim to hide it under your strum.' : 'Start the hand sooner. Expect the click, and do not react to it.');
    }
    return { good, tips: tips.slice(0, 3) };
  }

  return { feedback, parseChord, sameChord, chordFromKeys, keysFor, voicing, STAGES, LESSONS, CALIBRATION, check, buildPlan, linePlace, nearest, match, score, advise, GOAL };
})();
if (typeof module !== 'undefined') module.exports = Core;
