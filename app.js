// Page, keys and the running lesson.
const $ = (id) => document.getElementById(id);
const IN_TIME = 20;     // ms, shown as "on time"
const CHORD_GRACE = 60; // ms, a chord key this late still fixes the strum before it

const store = {
  offset: null, runs: [], bpm: {}, lesson: 'Quarter notes', playhead: true,
  volume: { guitar: 0.8, click: 0.6, band: 0.5 },
  ...JSON.parse(localStorage.getItem('r-trainer') || '{}'),
};
const save = () => localStorage.setItem('r-trainer', JSON.stringify(store));

const player = createPlayer(store.volume);
let lesson, cfg, plan;
let chord = 'E', heldLetter = null;
let run = null, starting = false, endedAt = -Infinity;
let log = []; // strums drawn in the timing chart

// ---------- Lesson and settings ----------
const FIELDS = ['rhythm', 'chords', 'click', 'band', 'silent'];
const isCustom = () => FIELDS.some((f) => cfg[f] !== lesson[f]);

function openLesson(next) {
  lesson = next;
  if (next !== Core.CALIBRATION) { store.lesson = next.id; save(); }
  $('result').replaceChildren();
  configure({ ...lesson, bpm: store.bpm[lesson.id] ?? lesson.bpm });
  document.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}

function configure(patch) {
  stopRun();
  $('popup').close();
  cfg = { ...cfg, ...patch };
  $('title').textContent = lesson.name;
  $('aim').textContent = lesson.aim;
  for (const f of ['bpm', 'bars', ...FIELDS]) $(f).value = cfg[f];
  $('oneKey').checked = cfg.oneKey;
  $('own-error').textContent = '';
  $('keys').innerHTML = cfg.oneKey
    ? 'Strum with any one letter key, or <kbd>Space</kbd>. The chords and the direction follow the chart. <kbd>Esc</kbd> stops.'
    : 'Right hand: <kbd>J</kbd> down, <kbd>K</kbd> up (or <kbd>↓</kbd> <kbd>↑</kbd>). Left hand: <kbd>A</kbd> to <kbd>G</kbd> for the chord, which stays until the next one. ' +
      'Add <kbd>Shift</kbd> for sharp, <kbd>Ctrl</kbd> <kbd>Shift</kbd> for flat, <kbd>Alt</kbd> for minor, <kbd>Ctrl</kbd> for 7. <kbd>Esc</kbd> stops.';
  plan = Core.buildPlan(cfg);
  setChord(plan.events[0].chord);
  log = [];
  drawSheet();
  drawChart();
  drawPath();
}

function drawPath() {
  $('path').replaceChildren(...Core.STAGES.flatMap(([stage]) => {
    const h = document.createElement('h3');
    h.textContent = stage;
    return [h, ...Core.LESSONS.filter((l) => l.stage === stage).map((l) => {
      const b = document.createElement('button');
      b.type = 'button';
      const passed = store.runs.filter((r) => r.id === l.id && r.pass && r.bpm >= l.bpm);
      b.append(l.name);
      if (passed.length) {
        const s = document.createElement('small');
        s.textContent = `✓ ${Math.min(...passed.map((r) => r.sd)).toFixed(0)} ms`;
        b.append(s);
      }
      if (l === lesson) b.setAttribute('aria-current', 'true');
      b.onclick = () => openLesson(l);
      return b;
    })];
  }));
}

// ---------- Chart to play ----------
const TALLY = { 4: ['1'], 8: ['1', '&'], 12: ['1', '·', '·'], 16: ['1', 'e', '&', 'a'] };
const ARROW = '<svg viewBox="0 0 16 38" aria-hidden="true"><path d="M8 3v31M2.5 27.5 8 34l5.5-6.5"/></svg>';
let boxes = []; // place of each bar, for the moving line

function drawSheet() {
  const bars = plan.bars.slice(0, plan.loop);
  $('sheet').innerHTML = bars.map((bar) => {
    const n = bar.slots.length, names = TALLY[n];
    const changes = bar.changes[0]?.at === 0 ? bar.changes : [{ at: 0, chord: bar.startChord, held: true }, ...bar.changes];
    const chords = changes.map((c) => `<div class="chord ${c.held ? 'held' : ''}" style="left:${c.at * 100}%"><b>${pretty(c.chord)}</b>${
      c.held || cfg.oneKey || c.chord.length === 1 ? '' : `<span>${Core.keysFor(c.chord).join(' ')}</span>`}</div>`).join('');
    const slots = [...bar.slots].map((d, i) => {
      const part = i % names.length, beat = part === 0;
      return `<div class="slot ${d === '-' ? 'gap' : d} ${beat ? 'beat' : ''}">${d === '-' ? '<svg></svg>' : ARROW}<div class="spread"></div><div class="tally">${
        beat ? i / names.length + 1 : names[part]}</div></div>`;
    }).join('');
    return `<div class="bar ${bar.silent ? 'silent' : ''}" style="--n:${n}"><div class="chords">${chords}</div><div class="slots">${slots}</div></div>`;
  }).join('') + '<div id="line" hidden></div>';
  measure();
}

function measure() {
  const wide = Math.max(...plan.bars.map((b) => b.slots.length)) > 8;
  const room = $('sheet').clientWidth;
  $('sheet').style.setProperty('--cols', room < 560 ? 1 : wide || room < 1000 ? 2 : 4);
  boxes = [...document.querySelectorAll('.bar')].map((b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }));
}

// ---------- Timing chart ----------
const H = 150, MID = 66, LEFT = 46;
const chartX = (t) => LEFT + 8 + (t / plan.total) * ($('chart').clientWidth - LEFT - 16);
const chartY = (err) => MID + Math.max(-100, Math.min(100, err)) * 0.58; // early is up
const kind = (err) => (err < -IN_TIME ? 'early' : err > IN_TIME ? 'late' : 'ontime');

function drawChart() {
  const w = $('chart').clientWidth;
  let s = '';
  plan.bars.forEach((b, i) => { if (b.silent) s += `<rect class="quiet" x="${chartX(i * plan.bar)}" y="4" width="${chartX(plan.bar) - chartX(0)}" height="124"/>`; });
  for (const [err, text] of [[-100, '100 early'], [-50, '50'], [0, '0 ms'], [50, '50'], [100, '100 late']]) {
    s += `<line class="grid" x1="${LEFT + 8}" x2="${w - 8}" y1="${chartY(err)}" y2="${chartY(err)}"/><text x="${LEFT}" y="${chartY(err) + 4}" text-anchor="end">${text.split(' ')[0]}</text>`;
  }
  s += `<text x="${LEFT + 12}" y="${chartY(-100) + 14}">early</text><text x="${LEFT + 12}" y="${chartY(100) - 5}">late</text>`;
  for (let i = 0; i < plan.bars.length; i += plan.bars.length > 16 ? 8 : 4) s += `<text x="${chartX(i * plan.bar)}" y="${H - 4}">bar ${i + 1}</text>`;
  $('chart').innerHTML = `<svg viewBox="0 0 ${w} ${H}" role="img" aria-label="Timing error of each strum">${s}</svg>`;
  log.forEach(drawDot);
}

function drawDot({ e, err }) {
  const svg = $('chart').firstChild, r = plan.events.length > 220 ? 3 : 4;
  const circle = (radius, cls) => {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', chartX(e.t)); c.setAttribute('cy', chartY(err)); c.setAttribute('r', radius); c.setAttribute('class', cls);
    svg.append(c);
  };
  if (e.chordChange || e.strumChange) circle(r + 2.5, 'ring');
  circle(r, kind(err));
}

const errText = (err) => (Math.abs(err) < 0.5 ? 'exactly on time' : `${Math.abs(err).toFixed(0)} ms ${err < 0 ? 'early' : 'late'}`);

$('chart').addEventListener('pointermove', (ev) => {
  const box = $('chart').getBoundingClientRect(), mx = ev.clientX - box.left, my = ev.clientY - box.top;
  let best = null, bestDist = 18;
  for (const p of log) {
    const d = Math.hypot(chartX(p.e.t) - mx, chartY(p.err) - my);
    if (d < bestDist) { best = p; bestDist = d; }
  }
  $('tip').hidden = !best;
  if (!best) return;
  const { e, err } = best, per = e.slots / 4, sub = TALLY[e.slots][e.slot % per];
  $('tip').textContent = `Bar ${e.bar + 1}, beat ${Math.floor(e.slot / per) + 1}${e.slot % per && sub !== '·' ? ` "${sub}"` : ''}: ${errText(err)}${e.chordChange ? `, change to ${pretty(e.chord)}` : ''}${e.strumChange ? ', new strum' : ''}`;
  const x = $('chart').offsetLeft + chartX(e.t), flip = x > $('report').clientWidth - 260;
  $('tip').style.left = `${x + (flip ? -10 : 10)}px`;
  $('tip').style.transform = flip ? 'translateX(-100%)' : '';
  $('tip').style.top = `${$('chart').offsetTop + chartY(err) - 32}px`;
});
$('chart').addEventListener('pointerleave', () => { $('tip').hidden = true; });

// ---------- Meter ----------
$('leds').innerHTML = '<i></i>'.repeat(21);
function showLed(err) {
  for (const led of $('leds').children) led.className = '';
  if (err !== null) $('leds').children[Math.max(0, Math.min(20, Math.round(err / 5) + 10))].className = kind(err);
}

// ---------- Running ----------
async function start() {
  if (starting || $('own-error').textContent) return;
  starting = true;
  $('popup').close();
  document.activeElement?.blur();
  log = [];
  $('result').replaceChildren();
  drawSheet();
  drawChart();
  showLed(null);
  Hit.start(lesson === Core.CALIBRATION);
  run = { zero: await player.play(plan), hits: [], extra: 0, waiting: [], last: null };
  starting = false;
  $('go-label').textContent = 'Stop';
  $('go-key').textContent = 'Esc';
}

function stopRun() {
  if (!run) return;
  run = null;
  player.stop();
  idle();
}
function idle() {
  Hit.start();
  $('go-label').textContent = 'Start';
  $('go-key').textContent = 'Space';
  $('count').textContent = '';
  if ($('line')) $('line').hidden = true;
}

function strum(dir, at) {
  const t = run ? player.heardAt(at) - run.zero - (store.offset || 0) / 1000 : 0;
  if (cfg.oneKey) {
    const e = run ? Core.nearest(plan, t) : plan.events[0];
    dir = e.dir;
    setChord(e.chord);
  }
  player.strum(chord, dir === 'U'); // sound first, drawing after
  if (!run) return;

  const i = Core.match(plan, run.hits, t);
  if (i < 0) { if (t > 0 && t < plan.total) { run.extra++; run.waiting.push({ extra: true }); } return; }
  const e = plan.events[i], err = (t - e.t) * 1000;
  run.hits[i] = { err, chordOk: Core.sameChord(chord, e.chord), dirOk: dir === e.dir };
  run.last = { hit: run.hits[i], e, dir, at };
  run.waiting.push({ e, err, i, at, hit: run.hits[i] });
}

const pretty = (name) => name.replace('#', '♯').replace('b', '♭');
function setChord(name) {
  chord = name;
  $('held').textContent = pretty(name);
}
function fretChord(ev) {
  setChord(Core.chordFromKeys(heldLetter, ev));
  // Both hands often land a few ms apart. If the chord key came just after the strum, fix that strum.
  const last = run?.last;
  if (last && !last.hit.chordOk && ev.timeStamp - last.at < CHORD_GRACE && Core.sameChord(chord, last.e.chord)) {
    last.hit.chordOk = true;
    player.strum(chord, last.dir === 'U');
  }
}

// Shows strums that wait in run.waiting. Silent bars hold them back, so your eyes cannot help.
function reveal(all) {
  // A strum with a wrong chord waits a moment, because the chord key may still come.
  const ready = (p) => all || p.extra || p.hit.chordOk || performance.now() - p.at > CHORD_GRACE;
  while (run.waiting.length && ready(run.waiting[0])) {
    const p = run.waiting.shift();
    if (p.extra) { Hit.miss(); continue; }
    const bar = document.querySelectorAll('.bar')[p.e.bar % plan.loop];
    const dot = document.createElement('i');
    dot.className = kind(p.err);
    dot.style.left = `${50 + (p.err / 1000 / (plan.bar / p.e.slots)) * 100}%`; // true scale: where the line was when you strummed
    const slot = bar.querySelectorAll('.slot')[p.e.slot];
    slot.querySelector('.spread').append(dot);
    log.push(p);
    drawDot(p);
    showLed(p.err);
    Hit.judge(run.hits, p.i, p.err, p.hit.chordOk && p.hit.dirOk, slot, dot);
  }
}

function frame() {
  requestAnimationFrame(frame);
  player.sync();
  if (!run) return;
  const t = player.heardAt(performance.now()) - run.zero - (store.offset || 0) / 1000; // same clock as the strums
  if (t > plan.total + 0.3) return finish();
  const b = Math.min(plan.bars.length - 1, Math.floor(t / plan.bar));
  const quiet = t >= 0 && plan.bars[b].silent;
  if (!quiet) { reveal(); Hit.passed(plan, run.hits, t); }
  if (quiet) showLed(null);

  const beat = Math.floor(t / plan.beat);
  $('count').textContent = quiet || beat < -4 || t >= plan.total ? '' : ((beat % 4) + 4) % 4 + 1;
  const line = $('line'), show = store.playhead && t >= 0 && t < plan.total && !quiet;
  line.hidden = !show;
  if (show) {
    const { bar, x } = Core.linePlace(plan, t), box = boxes[bar % plan.loop];
    line.style.height = `${box.h}px`;
    line.style.transform = `translate(${box.x + x * (box.w - 2)}px, ${box.y}px)`;
  }
}

function finish() {
  reveal(true);
  const { hits, extra } = run, streak = Hit.best();
  const praise = Hit.praise(store.runs.filter((r) => r.id === lesson.id).map((r) => r.streak));
  run = null;
  endedAt = performance.now();
  idle();
  const s = Core.score(plan, hits, extra);
  if (lesson === Core.CALIBRATION) return finishCalibration(s, hits);

  const advice = Core.advise(s, cfg.bpm, lesson.bpm, cfg.oneKey);
  const custom = isCustom();
  const last = store.runs.findLast((r) => r.id === lesson.id && r.oneKey === cfg.oneKey && r.custom === custom && r.bpm === cfg.bpm);
  const notes = Core.feedback(plan, hits, s, { calibrated: store.offset !== null, lastSd: last?.sd });
  notes.good.push(...praise);
  if (s.sd !== null) store.runs.push({ id: lesson.id, streak, custom, oneKey: cfg.oneKey, bpm: cfg.bpm, sd: s.sd, lean: s.lean, hit: 1 - s.missed / s.n, sec: plan.total, pass: !custom && advice.pass === true, at: Date.now() });
  store.runs = store.runs.slice(-10000);
  save();
  drawPath();
  showResult(s, advice);
  showPopup(advice, notes, s);
}

// Buttons for what to do next: a new tempo or the next lesson.
function nextSteps(advice, box) {
  const button = (text, onclick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.onclick = onclick;
    box.append(b);
  };
  if (advice.bpm !== cfg.bpm) button(`Set ${advice.bpm} BPM`, () => { setTempo(advice.bpm); start(); });
  const next = Core.LESSONS[Core.LESSONS.indexOf(lesson) + 1];
  if (next && advice.pass !== false) button(`Next: ${next.name}`, () => openLesson(next));
  return button;
}

function showPopup(advice, { good, tips }, s) {
  const close = s.clean >= Core.GOAL.clean && s.sd !== null && s.sd <= Core.GOAL.sd * 1.5;
  $('popup-title').textContent = advice.pass === null ? 'Nice, you played to the end' : advice.pass ? 'Passed' : close ? 'Close. One more try' : 'Not steady yet';
  const item = (...parts) => { const li = document.createElement('li'); li.append(...parts); return li; };
  const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
  $('popup-good').replaceChildren(...good.map((g) => item(g)));
  $('popup-tips').replaceChildren(...tips.map((t) => item(el('b', t.what), el('span', t.how))));
  $('popup-work').hidden = !tips.length;
  $('popup-buttons').replaceChildren();
  const button = nextSteps(advice, $('popup-buttons'));
  button('Play again (Space)', start);
  if (store.offset === null) button('Calibrate', () => $('calibrate').click());
  button('See the chart (Esc)', () => $('popup').close());
  $('popup').showModal();
  $('popup').focus(); // not on a button, so a late strum cannot press it
}

function showResult(s, advice) {
  const ms = (x) => `${x.toFixed(0)} ms`;
  const wrong = [[s.missed, 'missed'], [s.wrongChord, 'wrong chord'], [s.wrongDir, 'wrong direction'], [s.extra, 'extra']]
    .filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(', ');
  const rows = [];
  if (s.sd !== null) {
    rows.push(['Steadiness', `±${ms(s.sd)}`, cfg.oneKey ? 'smaller is steadier' : `goal: ${Core.GOAL.sd} ms or less`]);
    rows.push(['Usual position', errText(s.lean), store.offset === null ? 'calibrate to trust this' : 'against the beat']);
  }
  if (s.silentBpm !== null) rows.push(['Your tempo in silence', `${s.silentBpm.toFixed(1)} BPM`, `goal: ${cfg.bpm}, within 2%`]);
  if (s.atChord !== null && s.elsewhere !== null) rows.push(['At chord changes', `±${ms(s.atChord)}`, `other strums: ±${ms(s.elsewhere)}`]);
  if (s.atStrum !== null && s.elsewhere !== null) rows.push(['When the strum changes', `±${ms(s.atStrum)}`, `other strums: ±${ms(s.elsewhere)}`]);
  rows.push(['Right strums', `${Math.round(s.clean * 100)}%`, wrong || 'no mistakes']);

  const past = store.runs.filter((r) => r.id === lesson.id && r.oneKey === cfg.oneKey && r.custom === isCustom()).slice(-8);
  $('result').innerHTML = `
    <div id="verdict"><p>${advice.text}</p></div>
    <dl id="stats">${rows.map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}<small>${c}</small></dd></div>`).join('')}</dl>
    ${past.length > 1 ? `<p id="history">Steadiness in your last ${past.length} runs of this lesson: ${past.map((r) => `${r.sd.toFixed(0)} ms at ${r.bpm}`).join(', ')}</p>` : ''}`;

  nextSteps(advice, $('verdict'));
}

// The middle error is the constant delay from the keyboard, the sound card and your tapping habit.
function finishCalibration(s, hits) {
  const errs = hits.filter(Boolean).map((h) => h.err).sort((a, b) => a - b);
  const ok = errs.length >= s.n * 0.75 && s.sd < 45;
  if (ok) { store.offset = (store.offset || 0) + errs[errs.length >> 1]; save(); }
  openLesson(Core.LESSONS.find((l) => l.id === store.lesson));
  $('result').innerHTML = `<div id="verdict"><p>${ok
    ? `Calibrated. The trainer now corrects every strum by ${(-store.offset).toFixed(0)} ms.`
    : 'The taps were too uneven to use. Press Calibrate and try again.'}</p></div>`;
}

// ---------- Input ----------
const STRUM = { KeyJ: 'D', ArrowDown: 'D', KeyK: 'U', ArrowUp: 'U' };
const typing = (el) => el.matches?.('input[type=text], input[type=number]');

addEventListener('keydown', (ev) => {
  const { code } = ev;
  if (typing(ev.target)) { if (code === 'Enter') ev.target.blur(); return; }
  if (code === 'Escape') { stopRun(); return; }
  if (/^Alt/.test(code)) ev.preventDefault(); // otherwise Alt moves the focus to the browser menu

  if (cfg.oneKey && (/^Key/.test(code) || STRUM[code] || (code === 'Space' && run))) {
    ev.preventDefault();
    if (!ev.repeat) strum('D', ev.timeStamp);
    return;
  }
  if (STRUM[code]) {
    ev.preventDefault();
    if (!ev.repeat) strum(STRUM[code], ev.timeStamp);
    return;
  }
  const letter = /^Key([A-G])$/.exec(code)?.[1];
  if (letter || (heldLetter && /^(Shift|Control|Alt)/.test(code))) {
    ev.preventDefault();
    if (ev.repeat) return;
    if (letter) heldLetter = letter;
    fretChord(ev);
    return;
  }
  if (code === 'Space' && (run || !ev.target.matches?.('button, summary, input, select'))) {
    ev.preventDefault();
    if (ev.repeat) return;
    if (run) stopRun();
    else if (performance.now() - endedAt > 1500) start(); // a late last strum must not restart the lesson
    return;
  }
  if (run && !/^F\d/.test(code)) ev.preventDefault(); // block browser shortcuts while you play
});
addEventListener('keyup', (ev) => {
  if (ev.code === `Key${heldLetter}`) heldLetter = null;
  if (/^Alt/.test(ev.code)) ev.preventDefault();
});
addEventListener('click', () => { if (!run && !starting) player.wake(); });
addEventListener('blur', () => { heldLetter = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopRun(); });
// The browser never lets a page block Ctrl+W, which is next to Ctrl+E. This asks before it closes.
addEventListener('beforeunload', (ev) => { if (run) ev.preventDefault(); });

// ---------- Controls ----------
const setTempo = (bpm) => {
  bpm = Math.max(30, Math.min(220, Math.round(bpm) || cfg.bpm));
  store.bpm[lesson.id] = bpm;
  save();
  configure({ bpm });
};
$('go').onclick = () => (run ? stopRun() : start());
$('bpm').onchange = (ev) => { setTempo(+ev.target.value); ev.target.blur(); };
for (const b of document.querySelectorAll('[data-step]')) b.onclick = () => setTempo(cfg.bpm + +b.dataset.step);
for (const id of ['click', 'band', 'silent', 'bars']) {
  $(id).onchange = (ev) => { configure({ [id]: id === 'bars' ? +ev.target.value : ev.target.value }); ev.target.blur(); };
}
$('oneKey').onchange = (ev) => { configure({ oneKey: ev.target.checked }); ev.target.blur(); };
for (const id of ['rhythm', 'chords']) {
  $(id).onchange = () => {
    const own = { rhythm: $('rhythm').value.trim().toUpperCase(), chords: $('chords').value.trim() };
    const error = Core.check(own);
    if (error) { stopRun(); $('own-error').textContent = error; } else configure(own);
  };
}
for (const name of ['guitar', 'click', 'band']) {
  $(`v-${name}`).value = store.volume[name];
  $(`v-${name}`).oninput = (ev) => { store.volume[name] = +ev.target.value; player.setVolume(name, store.volume[name]); save(); };
}
$('playhead').checked = store.playhead;
$('playhead').onchange = (ev) => { store.playhead = ev.target.checked; save(); ev.target.blur(); };
$('calibrate').onclick = () => { openLesson(Core.CALIBRATION); start(); };
const root = document.documentElement;
const nameTheme = () => { $('theme').textContent = root.dataset.theme === 'dark' ? 'Light theme' : 'Dark theme'; };
$('theme').onclick = () => {
  store.theme = root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  save();
  nameTheme();
};
nameTheme();
// After a mouse click, give the keys back to the instrument.
addEventListener('click', (ev) => { if (ev.detail) ev.target.closest?.('button, summary, input[type=range]')?.blur(); });

addEventListener('resize', () => { measure(); drawChart(); });
setInterval(() => {
  const d = player.delay();
  const cal = store.offset === null ? 'Not calibrated yet.' : `Calibrated: ${(-store.offset).toFixed(0)} ms.`;
  $('delay').textContent = `${d === null ? '' : `Sound delay: about ${Math.max(0, d).toFixed(0)} ms, plus more on Bluetooth. `}${cal}`;
}, 1000);

openLesson(Core.LESSONS.find((l) => l.id === store.lesson) || Core.LESSONS[3]);
requestAnimationFrame(frame);
