// Effects for a good strum, and the streak. Both pages use this. Needs #meter or #pad, #leds and #streak.
const Hit = (() => {
  const PERFECT = 20, GOOD = 40; // ms. GOOD keeps the streak, PERFECT also gets the big effect.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const GREEN = '#41dd87'; // on the dark meter, same as its lights
  let n = 0, best = 0, next = 0, off = false; // next = first strum of the plan that is not judged yet

  const box = () => document.getElementById('streak');
  const meter = () => document.getElementById('meter') || document.getElementById('pad');
  const show = () => { box().textContent = n > 1 ? `${n} in a row` : best >= 5 ? `best ${best}` : ''; box().classList.toggle('on', n > 1); };

  function start(isOff = false) { n = best = next = 0; off = isOff; show(); }
  function miss() { if (n) { n = 0; show(); } }

  // A ring and a few sparks around the mark.
  function burst(spread, left) {
    const add = (cls, frames, ms) => {
      const el = document.createElement('b');
      el.className = cls;
      el.style.left = left;
      spread.append(el);
      el.animate(frames, { duration: ms, easing: 'ease-out' }).onfinish = () => el.remove();
    };
    add('ring', [{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(3)', opacity: 0 }], 380);
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) * Math.PI / 3, x = Math.cos(a) * 22, y = Math.sin(a) * 22;
      add('spark', [{ transform: 'none', opacity: 1 }, { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 0 }], 420);
    }
  }

  // i = index in the plan, slot = its place in the chart or null, ok = right chord and direction.
  function judge(hits, i, err, ok, slot, dot) {
    if (off) return;
    for (; next < i; next++) if (!hits[next]) miss();
    next = Math.max(next, i + 1);
    if (!ok || Math.abs(err) > GOOD) return miss();
    best = Math.max(best, ++n);
    show();
    const perfect = Math.abs(err) <= PERFECT, big = n % 10 === 0;
    if (perfect) navigator.vibrate?.(15); // Android only
    if (calm.matches) return;
    box().animate([{ transform: `scale(${big ? 1.7 : 1.2})` }], { duration: big ? 450 : 160, easing: 'ease-out' });
    if (perfect) meter().animate([{ backgroundColor: '#1f5a3a' }], { duration: 260, easing: 'ease-out' });
    if (big) [...document.getElementById('leds').children].forEach((led, k) =>
      led.animate([{ backgroundColor: GREEN }], { duration: 450, delay: Math.abs(k - 10) * 28, easing: 'ease-out' }));
    if (!slot) return;
    slot.querySelector('svg').animate([{ scale: perfect ? 1.45 : 1.15, ...(perfect && { stroke: 'var(--ontime)' }) }], { duration: perfect ? 300 : 160, easing: 'ease-out' });
    if (perfect) burst(dot.parentNode, dot.style.left);
  }

  // Ends the streak when a strum was due and did not come.
  function passed(plan, hits, t) {
    for (; next < plan.events.length && !hits[next] && t > plan.events[next].t + plan.window; next++) miss();
  }

  // Text for the popup. `before` = the longest streaks of earlier runs.
  function praise(before) {
    if (best < 5) return [];
    const record = Math.max(0, ...before.map((x) => x || 0));
    return [`Longest streak: ${best} in a row within ${GOOD} ms.${record && best > record ? ` A new record, up from ${record}.` : ''}`];
  }
  return { start, miss, judge, passed, praise, best: () => best };
})();
