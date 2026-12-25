// The page. In the lab it plays the real steps that synthetix.py reports; without the machine it runs a simulation.
import { Machine, COLOURS } from './machine.js';

const T = {
  sub: ['فرز أغطية القناني حسب اللون', 'Sorting bottle caps by colour'], loading: ['لحظة، بنجهز الموديل…', 'Preparing the model…'],
  clear: ['جولة جديدة', 'New run'], lang: ['English', 'عربي'], play: ['تشغيل المحاكاة', 'Run the simulation'], pause: ['إيقاف مؤقت', 'Pause'], resume: ['كمّل المحاكاة', 'Resume'], back: ['ارجع للآلة', 'Back to the machine'],
  live: ['مباشر من الآلة', 'Live from the machine'], fake: ['مباشر من الكاميرا، بدون أردوينو', 'Live camera, no Arduino'], sim: ['محاكاة، مش من الآلة', 'Simulation, not the machine'], off: ['بانتظار synthetix.py', 'Waiting for synthetix.py'],
  viewAll: ['الآلة كاملة', 'Whole machine'], viewBox: ['صندوق الفحص', 'Light box'], viewChute: ['المزلق والكاسات', 'Chute and cups'], viewTop: ['من فوق', 'From above'], follow: ['تتبع الغطا', 'Follow the cap'], inside: ['شفاف', 'See inside'],
  decision: ['قرار الكاميرا', 'Camera decision'], none: ['بانتظار غطا', 'No cap yet'], reading: ['بنقرأ اللون…', 'Reading…'], agree: ['صور متفقة', 'pictures agree'],
  try: ['نزّل غطا بلون:', 'Drop a cap:'], R: ['أحمر', 'Red'], G: ['أخضر', 'Green'], B: ['أزرق', 'Blue'], X: ['غير ذلك', 'Other'],
  total: ['وصلت للكاسة', 'delivered'], avg: ['متوسط الثواني للغطا', 'average seconds per cap'],
  eyeSim: ['نظرة الكاميرا', 'Camera view'], eyeLive: ['صورة الكاميرا الحقيقية', 'Real camera picture'],
  miss: ['حساس الكاسة ما شاف الغطا. افحصوا المزلق.', 'The cup sensor did not see the cap. Check the chute.'], nocap: ['ما وصل غطا لصندوق الفحص. الأنبوب فاضي أو معلّق.', 'No cap reached the light box. The tube is empty or jammed.'],
  noWebgl: ['المتصفح ما قدر يشغل الـ 3D. افتحوا الصفحة بـ Chrome أو Edge.', 'This browser could not start 3D. Open the page in Chrome or Edge.'],
};
const STEPS = [
  [['التلقيم', 'Load'], ['الأغطية فوق بعض بالأنبوب', 'Caps are stacked in the tube']], [['غطا واحد بس', 'Release one'], ['السلايدر بيدفع اللي تحت', 'The slider pushes the bottom cap']],
  [['الوصول', 'Arrive'], ['حساس IR بيشوفه بالصندوق', 'An IR sensor sees it in the light box']], [['القراءة', 'Look'], ['الكاميرا بتاخد 5 صور', 'The camera takes 5 pictures']],
  [['القرار', 'Decide'], ['اللابتوب بيختار اللون بالتصويت', 'The laptop votes on the colour']], [['التوجيه', 'Aim'], ['المزلق بيلف على الكاسة', 'The chute turns to the cup']],
  [['النزول', 'Drop'], ['البوابة بتفتح والغطا بينزل', 'The gate opens and the cap slides down']], [['التأكيد', 'Confirm'], ['حساس الكاسة بيأكد الوصول', 'The cup sensor confirms it arrived']],
];
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let L = params.get('lang') === 'en' ? 1 : 0;
const t = k => T[k][L];
const ring = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48"/><circle cx="50" cy="50" r="33.6" class="in"/></svg>';
const pause = ms => new Promise(r => setTimeout(r, ms));

let machine, mode = 'off', follow = false;            // mode: live | sim | off
const fresh = () => ({ counts: { R: 0, G: 0, B: 0, X: 0 }, seconds: [], missed: 0, step: 0, label: null, votes: '', alert: null, hit: null, target: 10, mirrored: false, fake: false, waiting: [], reading: false, photo: null });
let S = fresh();

// ------------------------------------------------------------------ drawing the page
function draw() {
  const sum = Object.values(S.counts).reduce((a, b) => a + b);
  $('status').className = 'status ' + mode;
  $('status').textContent = t(mode === 'live' && S.fake ? 'fake' : mode);
  $('play').textContent = mode === 'sim' ? (sim.liveReady ? t('back') : t(sim.on ? 'pause' : 'resume')) : t('play');
  $('play').hidden = mode === 'live';
  $('clear').hidden = mode !== 'sim'; $('try').hidden = mode !== 'sim';
  $('decision').style.setProperty('--c', S.label ? COLOURS[S.label] : '#cfd5cd');
  $('verdict').textContent = S.label ? t(S.label) : t(S.reading ? 'reading' : 'none');
  $('votes').innerHTML = S.label && S.votes ? [...S.votes].map(v => `<i style="background:${COLOURS[v] ?? '#ccc'}"></i>`).join('') + `<span>&nbsp;${[...S.votes].filter(v => v === S.label).length}/${S.votes.length} ${t('agree')}</span>` : '';
  [...$('steps').children].forEach((li, i) => { li.className = i + 1 === S.step ? 'now' : i + 1 < S.step ? 'past' : ''; });
  for (const c of 'RGBX') { $('n' + c).textContent = S.counts[c]; $('bin' + c).classList.toggle('hit', S.hit === c); }
  $('total').textContent = `${sum} / ${S.target}`;
  $('avg').textContent = S.seconds.length ? (S.seconds.reduce((a, b) => a + b) / S.seconds.length).toFixed(1) : '–';
  $('alert').hidden = !S.alert; $('alert').textContent = S.alert ? t(S.alert) : '';
  $('photo').hidden = !(mode === 'live' && S.photo);
  $('eyeText').textContent = t($('photo').hidden ? 'eyeSim' : 'eyeLive');
}

function layout() {                                   // everything that depends on the language or on the cup order
  document.documentElement.lang = L ? 'en' : 'ar'; document.documentElement.dir = L ? 'ltr' : 'rtl';
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  $('lang').textContent = t('lang');
  $('steps').innerHTML = STEPS.map(([a, b], i) => `<li><i>${i + 1}</i><div><b>${a[L]}</b><span>${b[L]}</span></div></li>`).join('');
  // same order as the cups in the model, seen from the front
  $('bins').innerHTML = (S.mirrored ? 'BXGR' : 'RGXB').split('').map(c => `<div class="bin" id="bin${c}" style="--c:${COLOURS[c]}">${ring}<div><b id="n${c}"></b><span>${t(c)}</span></div></div>`).join('')
    + `<div class="bin sum"><div><b id="total"></b><span dir="auto">${t('total')}</span></div></div><div class="bin sum"><div><b id="avg"></b><span dir="auto">${t('avg')}</span></div></div>`;
  $('tryCaps').innerHTML = [...'RGBX'].map(c => `<button data-cap="${c}" style="--c:${COLOURS[c]}" aria-label="${t(c)}" title="${t(c)}"></button>`).join('');
  draw();
}

function look(view) { if (follow) { machine.view(view); marks(); } }
function marks() {
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === machine.current_view));
  $('follow').setAttribute('aria-pressed', follow); $('clearParts').setAttribute('aria-pressed', machine.isClear);
}

// ------------------------------------------------------------------ one step of the machine -> page + 3D model
const left = () => Array(Math.max(0, Math.min(10, S.target - Object.values(S.counts).reduce((a, b) => a + b) - S.missed))).fill(null);
const at = (n, more = {}) => { Object.assign(S, { step: n }, more); draw(); };

async function play(e) {
  switch (e.type) {
    case 'hello': {
      S = { ...fresh(), target: e.target, mirrored: !!e.red_on_right, fake: !!e.fake };
      machine.reset({ mirrored: S.mirrored, waiting: e.waiting ?? left() }); layout(); break;
    }
    case 'reset': S = { ...fresh(), target: S.target, mirrored: S.mirrored, fake: S.fake }; machine.reset({ mirrored: S.mirrored, waiting: left() }); draw(); break;
    case 'run': at(1, { alert: null }); break;
    case 'feed': case 'retry':
      if (e.type === 'retry') machine.noCap();
      if (e.type === 'feed' && !machine.stack.children.length) machine.load(e.waiting ?? left());
      at(2, { label: null, votes: '', alert: null, hit: null, reading: false }); look('box'); await machine.feed(); break;
    case 'cap': at(3); machine.boxIR.userData.set(true); await machine.wait(260); at(4, { reading: true }); machine.scan(true); break;
    case 'nocap': machine.noCap(); at(0, { alert: 'nocap' }); break;
    case 'rescan': at(4, { reading: true }); machine.scan(true); break;
    case 'decision':
      machine.scan(false); machine.decide(e.label, e.seen); at(5, { label: e.label, votes: e.votes ?? '', reading: false });
      if (e.seen && mode === 'live') { S.photo = e.n; $('photo').src = 'last_cap.jpg?n=' + e.n; }
      await machine.wait(280); at(6); look('chute');
      { const drop = machine.sort(e.label); machine.until(() => machine.servo.gate.to === 90).then(() => { if (S.step === 6) at(7); }); await drop; }
      break;
    case 'done': S.counts[e.label]++; S.seconds.push(e.seconds); at(8, { hit: e.label }); await machine.result(true); break;
    case 'miss': S.missed++; S.seconds.push(e.seconds); at(8, { alert: 'miss' }); await machine.result(false); break;
    case 'stop': case 'quit': machine.scan(false); if (S.step !== 8) at(0); break;
  }
}

// ------------------------------------------------------------------ live: read what synthetix.py wrote
const live = { session: '', n: 0, queue: [], busy: false };
async function poll() {
  let data = null;
  try {
    const r = await fetch(`events?session=${encodeURIComponent(live.session)}&after=${live.n}`);
    data = await r.json();
  } catch { /* no server: a plain website, or dashboard.py was closed */ }
  if (data?.synthetix !== true) return false;
  const ready = data.age !== null && data.age < 12 && (data.events.length > 0 || live.n > 0);
  sim.liveReady = ready;
  if (ready && mode !== 'live' && !sim.byHand) { sim.stop(); mode = 'live'; live.session = ''; live.n = 0; live.queue = []; S = fresh(); draw(); return true; }
  if (!ready && mode === 'live' && !live.busy) { mode = 'off'; draw(); }
  if (mode === 'live' && data.events.length) {
    if (data.events[0].session !== live.session) live.queue = [];
    live.session = data.events[0].session; live.n = data.events.at(-1).n;
    live.queue.push(...data.events);
    drain();
  } else if (mode === 'sim') draw();
  return true;
}
async function drain() {
  if (live.busy) return;
  live.busy = true;
  while (live.queue.length && mode === 'live') {
    machine.fast = live.queue.length > 5 || document.hidden;     // far behind (page opened late): jump to now
    await play(live.queue.shift());
  }
  machine.fast = false;
  live.busy = false;
}

// ------------------------------------------------------------------ simulation: the same steps with the firmware's timing
const sim = {
  on: false, byHand: false, liveReady: false, round: 0, plan: [],
  mix() { const a = [...'RRRGGBBBXX']; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  stop() { this.on = false; this.round++; },
  async start(clean) {
    const me = ++this.round;
    this.on = true; mode = 'sim';
    if (clean) { this.plan = this.mix(); await play({ type: 'hello', target: 10, waiting: this.plan }); }
    draw();
    while (this.on && me === this.round) {
      if (!this.plan.length) {
        await machine.wait(5000);
        if (!this.on || me !== this.round) return;
        this.plan = this.mix(); await play({ type: 'hello', target: 10, waiting: this.plan });
      }
      const c = this.plan.shift(), t0 = performance.now(), go = () => me === this.round;
      await play({ type: 'feed' }); if (!go()) return;
      await play({ type: 'cap' }); await machine.wait(750); if (!go()) return;
      await play({ type: 'decision', label: c, votes: c.repeat(5) }); if (!go()) return;
      await machine.wait(350); if (!go()) return;
      await play({ type: 'done', label: c, seconds: (performance.now() - t0) / 1000 });
      await machine.wait(700);
      if (!this.on) return;
    }
  },
  drop(c) {                                           // the visitor picks the next cap
    this.plan.unshift(c); S.target = Math.max(S.target, Object.values(S.counts).reduce((a, b) => a + b) + this.plan.length + (S.step > 1 && S.step < 8 ? 1 : 0));
    machine.load(this.plan); layout();
    if (!this.on) { if (S.step > 1 && S.step < 8) this.on = true; else this.start(false); }
  },
};

// ------------------------------------------------------------------ start
$('lang').onclick = () => { L = 1 - L; layout(); marks(); };
$('views').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'follow') { follow = !follow; if (!follow) machine.view('all'); else look(S.step >= 6 ? 'chute' : 'box'); }
  else if (b.id === 'clearParts') machine.transparent(!machine.isClear);
  else { follow = false; machine.view(b.dataset.view); }
  marks();
};
$('play').onclick = () => {
  if (mode === 'sim' && sim.liveReady) { sim.stop(); sim.byHand = false; mode = 'off'; draw(); }
  else if (mode === 'sim' && sim.on) { sim.on = false; draw(); }
  else { sim.byHand = true; const clean = mode !== 'sim'; if (!clean && S.step && S.step < 8) { sim.on = true; draw(); } else sim.start(clean); }
};
$('clear').onclick = () => { sim.byHand = true; sim.start(true); };
$('tryCaps').onclick = e => { const c = e.target.dataset.cap; if (c) sim.drop(c); };

layout();
try {
  await document.fonts.load('600 20px Plex');
  machine = await Machine.create($('canvas'));
  machine.inset = $('inset');
  machine.controls.enableZoom = !params.has('embed');  // inside another page the wheel must scroll that page
  machine.onmove = () => { follow = false; marks(); };
  $('loading').hidden = true;
  marks();
  const inLab = await poll();
  if (!inLab) sim.start(true);                        // on the website there is no machine to follow
  else (async () => { for (;;) { await pause(mode === 'live' ? 220 : 1500); await poll(); } })();
  window.synthetix = { machine, state: () => S };     // for checking from the browser console
} catch (err) {
  console.error(err);
  $('loading').textContent = t('noWebgl');
}
