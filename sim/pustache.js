'use strict';
/* SYNTHETIX (project 6): feed tube -> servo slider (one cap at a time) -> light box (IR + camera)
   -> 5-picture colour vote -> gate -> servo swing chute -> 4 bins (RED / GREEN / BLUE / OTHER). Units: cm */
(() => {
  const G = 260, DEG = Math.PI / 180, CX = 22, CY = 22, TX = 18, RC = 19, RO = 14.5, ZG1 = 34, ZDECK = 39.4, STROKE = 4.1, CR = 1.5, HOME = 90;
  const KINDS = [
    { id: 'red', name: 'Red', hex: '#e53935', hue: 2 }, { id: 'green', name: 'Green', hex: '#2ecc71', hue: 135 },
    { id: 'blue', name: 'Blue', hex: '#3498db', hue: 207 }, { id: 'yellow', name: 'Yellow', hex: '#f1c40f', hue: 51 },
    { id: 'white', name: 'White', hex: '#f2f4f6', plain: true }, { id: 'black', name: 'Black', hex: '#2b2f36', plain: true }];
  const BINS = [{ name: 'Red bin', hex: '#e74c3c' }, { name: 'Green bin', hex: '#2ecc71' }, { name: 'Blue bin', hex: '#3498db' }, { name: 'Other bin (grey)', hex: '#8a949e' }];
  const BANG = [36, 72, 144, 108], CLS = ['red', 'green', 'blue'], BTXT = ['RED', 'GREEN', 'BLUE', 'OTHER'];
  const cup = i => [CX + RC * Math.cos(BANG[i] * DEG), CY + RC * Math.sin(BANG[i] * DEG)];
  const zf = r => 26 - (11 / 19) * r;
  const randn = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
  const hueClass = h => { h = (h + 360) % 360; if (h < 20 || h > 340) return 'red'; if (h >= 90 && h <= 160) return 'green'; if (h >= 190 && h <= 250) return 'blue'; return 'other'; };
  const colOf = c => (KINDS.find(k => k.id === c) || { hex: '#8a949e' }).hex;
  const slot = k => { const i = k % 3, a = i * 2.094 + .5; return [1.9 * Math.cos(a), 1.9 * Math.sin(a), Math.floor(k / 3)]; };
  const rank = { feed: 0, tube: 0, push: 1, drop1: 1, chamber: 1, scan: 2, decide: 3, aim: 3, fall2: 4, slide: 4, air: 5 };

  const sim = {
    num: '06', title: 'SYNTHETIX', subtitle: 'Sorts bottle caps by colour for recycling · tube + slider · light box with camera · swing chute · 4 bins', shapes: ['cap'], rejLabel: 'Other',
    kinds: KINDS, bins: BINS, options: [
      { id: 'noise', label: 'Noisy camera (forces re-scan / Other)', value: false },
      { id: 'light', label: 'Venue lighting changed (colours shift)', value: false },
      { id: 'teach', label: 'Teach mode applied (re-calibrated to lighting)', value: false }],
    opts: {}, bounds: { x: [-3, 48], y: [12, 48], z: [0, 62] }, floor: [-6, 50, 10, 50],
    queue: [], log: [], counts: [0, 0, 0, 0], stats: { sorted: 0, correct: 0, rejected: 0 }, stage: 'IDLE', progress: 0, time: 0,
    parts: [
      { n: 1, cat: 'struct', name: 'Red backboard', func: 'Main wall; everything mounts on it', anchor: [44, 15, 24], side: 'R' },
      { n: 2, cat: 'bin', name: 'Feed tube (cap entry)', func: 'Holds a stack of flat caps; too narrow for a cap to flip', anchor: [18, 22, 54], side: 'L' },
      { n: 3, cat: 'act', name: 'Slider + servo', func: 'Pushes out exactly ONE cap', anchor: [8, 22, 40], side: 'L' },
      { n: 4, cat: 'sense', name: 'IR beam', func: 'Sees that a cap entered / checks for jams', anchor: [25, 22, 35], side: 'R' },
      { n: 5, cat: 'struct', name: 'Light box + LED strips', func: 'Same light for every cap', anchor: [19.4, 22, 37.5], side: 'L' },
      { n: 6, cat: 'sense', name: 'Camera', func: 'Takes 5 pictures; OpenCV reads the colour', anchor: [22, 34.5, 36], side: 'R' },
      { n: 7, cat: 'act', name: 'Gate servo + flap', func: 'Holds the cap for the scan, then drops it', anchor: [19.6, 18, 33], side: 'L' },
      { n: 8, cat: 'struct', name: 'Swing chute', func: 'Slides the cap into the chosen bin', anchor: [22, 30, 22], side: 'L' },
      { n: 9, cat: 'act', name: 'Chute servo S2', func: 'Aims the chute at 1 of 4 bins', anchor: [22, 22, 21], side: 'L' },
      { n: 10, cat: 'bin', name: 'Bins ×4', func: 'Red / green / blue / other', anchor: [37.4, 33.2, 9], side: 'R' },
      { n: 11, cat: 'sense', name: 'IR drop-confirm ×4', func: 'Proves the cap reached its bin', anchor: [6.6, 33.2, 13], side: 'L' },
      { n: 12, cat: 'ctrl', name: 'Raspberry Pi 4', func: 'Reads the colour and chooses the bin', anchor: [6, 18.5, 47.6], side: 'L' },
      { n: 13, cat: 'ctrl', name: 'Arduino Uno', func: 'Moves the servos, reads the IR sensors', anchor: [31.5, 18, 47.6], side: 'R' },
      { n: 14, cat: 'ctrl', name: 'Breadboard / terminal block', func: 'Power + signal distribution', anchor: [33, 24, 48], side: 'R' },
      { n: 15, cat: 'ctrl', name: '5 V supplies ×2', func: 'One for Pi + Arduino, one for servos', anchor: [40, 18, 50], side: 'R' },
      { n: 16, cat: 'struct', name: 'Camera arm', func: 'Keeps the camera at a fixed distance', anchor: [27.3, 28, 36.5], side: 'R' },
      { n: 17, cat: 'struct', name: 'Top shelf', func: 'Electronics level', anchor: [2, 24, 46.6], side: 'L' },
      { n: 18, cat: 'struct', name: 'Middle shelf', func: 'Carries the chute servo', anchor: [13, 26, 18.6], side: 'L' },
      { n: 19, cat: 'struct', name: 'Base plate + braces', func: 'Stable base; bins sit in an arc', anchor: [-2, 40, 1], side: 'L' },
      { n: 20, cat: 'act', name: 'Emergency stop switch', func: 'Cuts servo power', anchor: [43.4, 44.9, 6], side: 'R' },
    ],

    reset() {
      this.objs = []; this.bins_ = [[], [], [], []]; this.log = []; this.time = 0; this.stats = { sorted: 0, correct: 0, rejected: 0 }; this.counts = [0, 0, 0, 0];
      this.stage = 'IDLE'; this.progress = 0; this.nextId = 1; this.queue.length = 0; this.focus = null; this.lastDone = null; this.irT = 0; this.camT = 0; this.spawnCd = 0;
      this.sl = { s: 0, target: 0 }; this.ph = 'idle'; this.g1 = { th: 0, target: 0, wig: 0 }; this.s2 = { a: HOME, target: HOME }; this.irD = [0, 0, 0, 0]; this.ledOn = false;
      ['red', 'green', 'blue', 'yellow', 'white', 'red', 'blue'].forEach(k => this.enqueue(k, 'cap'));
      this.say('System ready. Press ▶ Start.');
    },
    say(t) { this.log.push(`<b>${this.time.toFixed(1)}s</b> ${t}`); },
    enqueue(kind, shape) { if (this.queue.length < 30) this.queue.push({ kind, shape }); },

    frame(o) {
      const shift = this.opts.light && !this.opts.teach ? 26 : 0, n = this.opts.noise, hue = o.k.hue + shift + randn() * (n ? 14 : 3);
      const ratio = clampv(.9 - Math.abs(randn()) * (n ? .16 : .04) - (shift ? .12 : 0), .2, .98);
      return { hue, c: o.k.plain ? 'other' : hueClass(hue), ratio };
    },

    update(dt, running) {
      if (dt > 0) this.time += dt;
      for (const k of ['irT', 'camT']) if (this[k] > 0) this[k] -= dt;
      for (let i = 0; i < 4; i++) if (this.irD[i] > 0) this.irD[i] -= dt;
      if (this.spawnCd > 0) this.spawnCd -= dt;
      const O = this.objs, stepMode = window.shell && window.shell.stepMode, E = this.sl, g1 = this.g1, s2 = this.s2;
      // servos
      E.s += clampv(E.target - E.s, -9 * dt, 9 * dt); g1.th += clampv(g1.target - g1.th, -420 * dt, 420 * dt); if (g1.wig > 0) g1.wig -= dt;
      s2.a += clampv(s2.target - s2.a, -150 * dt, 150 * dt);
      // feed
      const stackN = O.filter(o => o.st === 'tube' || o.st === 'feed').length;
      if (running && this.queue.length && stackN < 8 && this.spawnCd <= 0 && !O.some(o => o.st === 'feed' && o.z > 52) && !(stepMode && O.length)) {
        const q = this.queue.shift(), k = KINDS.find(k => k.id === q.kind), r = .7;
        O.push({ id: this.nextId++, kind: q.kind, k, shape: q.shape, r, x: TX, y: CY, z: 62, vz: 0, yaw: Math.random(), st: 'feed', rescans: 0 });
        this.spawnCd = .9; this.say(`Object #${this.nextId - 1} (${k.name} cap) dropped into the feed tube`);
      }
      // tube stack (resting on the escapement pins)
      const st = O.filter(o => o.st === 'tube' || o.st === 'feed').sort((a, b) => a.z - b.z);
      st.forEach((o, i) => {
        const base = E.s > .02 || this.ph === 'push' ? ZDECK + 1.4 : ZDECK, tz = i === 0 ? base + o.r : st[i - 1].z + st[i - 1].r + o.r;
        if (o.z > tz + .001 || o.st === 'feed') { o.vz -= G * dt; o.z += o.vz * dt; if (o.z <= tz) { o.z = tz; o.vz = 0; o.st = 'tube'; } } else { o.z = tz; o.vz = 0; }
      });
      // slider controller: push the bottom cap over the drop hole, then return
      const busy = O.some(o => ['push', 'drop1', 'chamber', 'scan', 'decide', 'aim'].includes(o.st));
      if (this.ph === 'idle' && running && !busy && E.s < .01 && st[0] && st[0].st === 'tube' && Math.abs(st[0].z - (ZDECK + st[0].r)) < .05) { st[0].st = 'push'; E.target = STROKE; this.ph = 'push'; this.say('Slider pushes out ONE cap; the cap above stays in the tube'); }
      else if (this.ph === 'push') { const o = O.find(o => o.st === 'push'); if (o) o.x = TX + Math.max(0, E.s - .1); if (o && E.s >= STROKE - .01) { o.x = CX; o.st = 'drop1'; o.vz = 0; E.target = 0; this.ph = 'back'; } }
      else if (this.ph === 'back' && E.s <= .01) this.ph = 'idle';
      // chamber objects
      for (const o of O) {
        if (o.st === 'drop1') {
          const rest = ZG1 + .25 + o.r; o.vz -= G * dt; o.z += o.vz * dt;
          if (!o.ir && o.z <= 36) { o.ir = 1; this.irT = .8; this.say(`#${o.id}: IR break-beam → cap entered the light box`); }
          if (o.z <= rest) { o.z = rest; o.vz = 0; o.st = 'chamber'; o.t = 0; }
        } else if (o.st === 'chamber') { o.t += dt; if (o.t > .4) { o.st = 'scan'; o.t = 0; o.fr = []; this.say(`#${o.id}: settled → LED on, camera taking 5 pictures`); } }
        else if (o.st === 'scan') {
          o.t += dt; if (o.t >= .15 * (o.fr.length + 1) && o.fr.length < 5) { o.fr.push(this.frame(o)); this.camT = .12; }
          if (o.fr.length === 5 && o.t > .85) {
            const cnt = {}; o.fr.forEach(f => { cnt[f.c] = (cnt[f.c] || 0) + 1; }); const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], votes = cnt[best], ratio = o.fr.reduce((s, f) => s + f.ratio, 0) / 5;
            o.vote = { c: best, n: votes, ratio }; const sure = votes >= 4 && ratio >= .6, ok = CLS.includes(best) && sure;
            if (ok) { o.cls = best; o.bin = CLS.indexOf(best); o.rule = `${votes}/5 pictures agree, area ${Math.round(ratio * 100)}%`; o.st = 'decide'; o.t = 0; }
            else if (!sure && o.rescans < 1) { o.rescans++; g1.wig = .5; o.st = 'chamber'; o.t = 0; this.say(`#${o.id}: unsure (${best} ${votes}/5, ${Math.round(ratio * 100)}%) → nudge + <b>re-scan</b>`); }
            else { o.cls = 'other'; o.bin = 3; o.rule = sure ? 'not red, green or blue' : `still unsure (${votes}/5, ${Math.round(ratio * 100)}%)`; o.st = 'decide'; o.t = 0; o.rej = true; }
            if (o.st === 'decide') this.say(`#${o.id}: decision <b>${o.cls.toUpperCase()}</b> → ${BINS[o.bin].name} (${o.rule}) → serial "C:${o.cls === 'other' ? 'X' : o.cls[0].toUpperCase()}"`);
          }
        } else if (o.st === 'decide') { o.t += dt; if (o.t > .5) o.st = 'aim'; }
      }
      // aim + release
      const chuteBusy = O.some(o => o.st === 'fall2' || o.st === 'slide'), cur = O.find(o => o.st === 'fall2' || o.st === 'slide') || O.find(o => o.st === 'aim' && !chuteBusy);
      s2.target = cur ? BANG[cur.bin] : HOME;
      for (const o of O.filter(o => o.st === 'aim')) if (!chuteBusy && Math.abs(s2.a - BANG[o.bin]) < .8) { g1.target = 85; if (g1.th > 70) { o.st = 'fall2'; o.vz = 0; this.say(`#${o.id}: chute aimed at ${BANG[o.bin]}° → gate opens`); } }
      for (const o of O.filter(o => o.st === 'fall2')) {
        const rest = zf(0) + 1.15 * o.r; o.vz -= G * dt; o.z += o.vz * dt; if (o.z < 32) g1.target = 0;
        if (o.z <= rest) { o.z = rest; o.st = 'slide'; o.rr = 0; o.v = 7; }
      }
      for (const o of O.filter(o => o.st === 'slide')) {
        o.v += G * .5 * .5 * dt; o.rr += o.v * dt * .866; const a = BANG[o.bin] * DEG; o.x = CX + o.rr * Math.cos(a); o.y = CY + o.rr * Math.sin(a); o.z = zf(o.rr) + 1.15 * o.r; o.yaw += o.v * dt * .05;
        if (o.rr >= RO) {
          const n = this.bins_[o.bin].length, sl = slot(n), [cx, cy] = cup(o.bin), tz = 2.8 + o.r + sl[2] * o.r * 2, dz = Math.max(.5, o.z - tz), T = Math.sqrt(2 * dz / G) + .05;
          o.tgt = [cx + sl[0], cy + sl[1], tz]; o.T = T; o.t0 = 0; o.hx = (o.tgt[0] - o.x) / T; o.hy = (o.tgt[1] - o.y) / T; o.vz = -10; o.st = 'air';
        }
      }
      for (const o of O.filter(o => o.st === 'air')) {
        o.vz -= G * dt; o.z += o.vz * dt; o.x += o.hx * dt; o.y += o.hy * dt; o.t0 += dt;
        if (!o.conf && o.z <= 13) { o.conf = 1; this.irD[o.bin] = .7; this.say(`#${o.id}: IR drop-confirm on the ${BINS[o.bin].name} ✔`); }
        if (o.t0 >= o.T || o.z <= o.tgt[2]) {
          [o.x, o.y, o.z] = o.tgt; o.st = 'bin'; this.bins_[o.bin].push(o); this.counts[o.bin]++;
          const truth = CLS.includes(o.kind) ? CLS.indexOf(o.kind) : 3, ok = truth === o.bin; this.stats.sorted++; if (ok) this.stats.correct++; if (o.bin === 3) this.stats.rejected++;
          this.lastDone = o; this.say(`#${o.id} (${o.k.name}) → <b>${BINS[o.bin].name}</b> ${ok ? '✔ correct' : '✘ wrong'}`); if (this.onDone) this.onDone();
        }
      }
      this.objs = O.filter(o => o.st !== 'bin');
      this.ledOn = this.objs.some(o => ['scan', 'chamber', 'decide'].includes(o.st));
      const act = this.objs.filter(o => o.st !== 'tube' && o.st !== 'feed'), f = act.slice().sort((a, b) => rank[b.st] - rank[a.st])[0]; this.focus = f || null;
      if (f) { const r = rank[f.st]; this.stage = r <= 1 ? 'DETECTING' : r === 2 ? 'CLASSIFYING' : r === 3 ? 'DECISION' : 'SORTING'; this.progress = [.05, .2, .2 + .3 * clampv((f.t || 0) / .85, 0, 1) + .1, .66, .8, .95][r] || .5; }
      else if (this.objs.length) { this.stage = 'DETECTING'; this.progress = .05; }
      else { this.stage = this.stats.sorted ? 'COMPLETED' : 'IDLE'; this.progress = this.stats.sorted ? 1 : 0; }
    },

    activeParts() {
      const s = new Set(); if (!this.running) return s; s.add(15);
      for (const o of this.objs) {
        const r = rank[o.st]; if (o.st === 'feed' || o.st === 'tube') s.add(2); else if (r === 1) { [2, 3, 4, 13].forEach(n => s.add(n)); } else if (r === 2) { [5, 6, 12, 16].forEach(n => s.add(n)); } else if (r === 3) { [12, 13, 9].forEach(n => s.add(n)); } else if (r === 4) { [7, 8, 9, 13].forEach(n => s.add(n)); } else s.add(11), s.add(10);
      }
      if (this.ph !== 'idle') s.add(3);
      return s;
    },
    tags() {
      const t = [{ anchor: [18, 22, 58.5], text: 'CAPS IN', dx: -40, dy: -22 }];
      const f = this.focus; if (f && f.bin !== undefined) { const [cx, cy] = cup(f.bin); t.push({ anchor: [cx, cy, 12], text: 'TARGET: ' + BINS[f.bin].name.toUpperCase(), dx: 0, dy: 46, col: f.bin === 3 ? '#c0392b' : '#1e9e55' }); }
      return t;
    },
    info() {
      const f = this.focus || this.lastDone, v = f && f.vote;
      return [['Object', f ? `#${f.id} · ${f.k.name} cap` : '—'],
        ['Pictures (5)', f && f.fr && f.fr.length ? f.fr.map(x => `<span style="color:${colOf(x.c)}">●</span>`).join(' ') : '—'],
        ['Vote / confidence', v ? `<b>${v.c.toUpperCase()}</b> ${v.n}/5 · area ${Math.round(v.ratio * 100)}%` : '—'], ['Decision', f && f.cls ? `<b>${f.cls.toUpperCase()}</b> → ${BINS[f.bin].name}` : '—'],
        ['Rule applied', f && f.rule ? f.rule : '—'], ['Slider', `${Math.round(this.sl.s * 10)} mm`],
        ['Gate', `${Math.round(this.g1.th)}°`], ['Chute S2', `${Math.round(this.s2.a)}°`], ['IR in light box', this.irT > 0 ? '<b style="color:#c47f00">BROKEN</b>' : 'clear'],
        ['In tube', this.objs.filter(o => o.st === 'tube' || o.st === 'feed').length], ['Throughput', this.stats.sorted && this.time ? `${(this.stats.sorted / this.time * 60).toFixed(1)} caps/min` : '—']];
    },
    cameraView(c, W, H) {
      c.fillStyle = '#0b0f16'; c.fillRect(0, 0, W, H); c.font = '10px ui-monospace,Menlo,monospace'; c.fillStyle = '#6fa0d8'; c.fillText('LIGHT BOX CAM · ROI + HSV vote', 6, 12);
      c.fillStyle = this.ledOn ? '#e6e9ee' : '#2a303b'; c.fillRect(30, 22, W - 60, H - 52);
      const o = this.objs.find(o => ['chamber', 'scan', 'decide', 'aim'].includes(o.st));
      if (!o) { c.fillStyle = '#5b6b82'; c.textAlign = 'center'; c.fillText('light box empty', W / 2, 84); c.textAlign = 'left'; return; }
      const x = W / 2, y = 82, s = 30; c.fillStyle = o.k.hex; c.beginPath(); c.roundRect(x - s, y - 14, s * 2, 28, 5); c.fill(); c.strokeStyle = '#555'; c.lineWidth = 1; c.stroke();
      c.strokeStyle = '#1b8a4a'; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.strokeRect(x - 40, y - 40, 80, 80); c.setLineDash([]);
      (o.fr || []).forEach((f, i) => { c.fillStyle = colOf(f.c); c.beginPath(); c.arc(40 + i * 18, H - 14, 6, 0, 7); c.fill(); });
      c.fillStyle = '#9fb3cf'; c.fillText(o.vote ? `${o.vote.c.toUpperCase()} ${o.vote.n}/5` : `frame ${(o.fr || []).length}/5`, W - 100, H - 10);
    },

    drawObj(g, o, lay) { g.frust(o.x, o.y, o.z - o.r, o.r * 2, CR, CR, o.k.hex, { layer: lay }); },
    draw(g) {
      const { ALU, ACR, WOOD } = Parts, blink = this.running && Math.floor(performance.now() / 250) % 2, tm = this.time, E = this.sl, s2 = this.s2;
      g.box(-2, 12, 0, 48, 36, 2, WOOD, { layer: 0 });
      g.box(0, 14, 2, 44, 2, 52, '#c0392b');
      g.box(0, 14, 46, 44, 14, 1.2, '#f4f6f8'); g.box(12, 14, 18, 20, 14, 1.2, '#f4f6f8');
      Parts.post(g, 1, 26, 2, 44, 1.6); Parts.post(g, 41.4, 26, 2, 44, 1.6); g.box(2.6, 26.4, 45.2, 38.8, .8, .8, ALU);
      // electronics on the top shelf
      Parts.rpi(g, 2, 16, 47.2); Parts.arduino(g, 28, 15.5, 47.2, 7.4, 5, 'UNO'); g.box(29, 22, 47.2, 8, 4.5, .8, '#e9ecef'); g.toptext(29.6, 25.6, 48, 'BREADBOARD', .8, '#556');
      Parts.psu(g, 36.8, 15.5, 47.2, 6.2, 5, 3.4, '5V 3A'); g.sphere(31, 17.5, 48.4, .3, blink ? '#ffe400' : '#6b5d00', 3); g.sphere(8, 17, 49, .3, this.running ? '#22ff55' : '#116622', 3);
      // tube, deck and slider
      g.box(3.6, 16, 39, 22, 9.5, .4, '#dfe5ec', { a: .55 });
      const sx = this.sl.s; g.box(4 + sx, 21.4, 39.4, 6.4, 1.2, .8, '#ff9a40'); g.box(10.4 + sx, 20.4, 39.4, 6, 3.2, 1.2, '#ff7a00');
      Parts.servo(g, 6.7, 23.3, 36.2, 2.9, 1.2, 2.8); g.frust(8.4, 23.9, 39.4, .8, 1.3, 1.3, '#9aa3ad');
      g.frust(TX, CY, 40.9, 17.6, 1.8, 1.8, '#e08a2a', { a: .35 }); g.frust(TX, CY, 58.5, .6, 2.1, 2.1, '#e08a2a', { a: .6 });
      // light box
      g.box(19.7, 19.7, 34, 4.6, 4.6, 5, '#ffffff', { a: .2 });
      const lc = this.ledOn ? '#fffbd0' : '#d8d2a0'; g.box(19.2, 20, 36.2, .4, 4, 2.4, lc, { layer: 3 }); g.box(24.4, 20, 36.2, .4, 4, 2.4, lc, { layer: 3 });
      if (this.ledOn) g.over(gg => { const [x, y] = gg.T(CX, CY, 36.5), c = gg.ctx, gr = c.createRadialGradient(x, y, 2, x, y, 46); gr.addColorStop(0, 'rgba(255,255,210,.4)'); gr.addColorStop(1, 'rgba(255,255,210,0)'); c.fillStyle = gr; c.fillRect(x - 48, y - 48, 96, 96); });
      g.box(18.7, 21.35, 34.6, 1, 1.3, 1, '#202226'); g.box(24.3, 21.35, 34.6, 1, 1.3, 1, '#202226');
      g.line3([[19.7, 22, 35.1], [24.3, 22, 35.1]], this.irT > 0 ? '#ffd400' : '#e53935', this.irT > 0 ? 3.4 : 1.6, this.irT > 0 ? null : [4, 3]);
      // camera + arm (beside the light box)
      g.box(26.6, 16, 35.5, 1.4, 20.6, 1.4, ALU); g.box(24.6, 35, 35.5, 2, 1.6, 1.4, ALU); Parts.camera(g, 20, 33.4, 34.5, 4.6, 3.2, 3.4); g.sphere(22, 33.4, 36.2, .9, '#101214', 3);
      // gate
      const th = (g1 => g1.th + (g1.wig > 0 ? 9 * Math.sin(tm * 50) : 0))(this.g1) * DEG; Parts.servo(g, 18.4, 16, 32.1, 2.3, 2.8, 1.2);
      g.quad([[19.9, 19.9, 33.8], [19.9, 24.1, 33.8], [19.9 + 4.4 * Math.cos(th), 24.1, 33.8 - 4.4 * Math.sin(th)], [19.9 + 4.4 * Math.cos(th), 19.9, 33.8 - 4.4 * Math.sin(th)]], '#ff7a00', 1, 3);
      // emergency stop
      g.box(41.5, 43, 2, 3.8, 3.8, 2.2, '#f1c40f'); g.frust(43.4, 44.9, 4.2, .8, .8, .8, '#555'); g.frust(43.4, 44.9, 5, 1, 1.5, 1.5, '#e01b24');
      // chute servo + swing chute
      g.box(20.85, 21.4, 19.2, 2.3, 1.2, 4.2, '#2a6fdb'); g.frust(CX, CY, 23.4, 1.6, 1.4, 1.4, '#c8cdd2');
      const a = s2.a * DEG, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, w = 2.2, r0 = -2.1, r1 = RO, P = (r, k, z) => [CX + r * ux + k * nx, CY + r * uy + k * ny, z];
      g.quad([P(r0, w, zf(r0)), P(r1, w, zf(r1)), P(r1, -w, zf(r1)), P(r0, -w, zf(r0))], '#3b4a63', 1, 3);
      g.quad([P(r0, w, zf(r0)), P(r1, w, zf(r1)), P(r1, w, zf(r1) + 1.6), P(r0, w, zf(r0) + 1.6)], ACR, .5, 3); g.quad([P(r0, -w, zf(r0)), P(r1, -w, zf(r1)), P(r1, -w, zf(r1) + 1.6), P(r0, -w, zf(r0) + 1.6)], ACR, .5, 3);
      // cups + IR drop confirm
      for (let i = 0; i < 4; i++) {
        const [cx, cy] = cup(i), an = BANG[i] * DEG, ux0 = Math.cos(an), uy0 = Math.sin(an); for (const ob of this.bins_[i]) this.drawObj(g, ob, 1);
        g.frust(cx, cy, 2, 10, 4.2, 4.6, BINS[i].hex, { a: .45 }); g.frust(cx, cy, 10.6, 1.4, 4.6, 5.6, BINS[i].hex, { a: .5 });
        for (const sg of [-1, 1]) g.box(cx + sg * 5.8 * ux0 - .5, cy + sg * 5.8 * uy0 - .5, 12, 1, 1, 1.4, '#202226');
        g.line3([[cx - 5.3 * ux0, cy - 5.3 * uy0, 12.7], [cx + 5.3 * ux0, cy + 5.3 * uy0, 12.7]], this.irD[i] > 0 ? '#ffd400' : 'rgba(229,57,53,.7)', this.irD[i] > 0 ? 3 : 1.2, this.irD[i] > 0 ? null : [3, 3]);
        g.over(gg => { const [x, y] = gg.T(cx, cy + 5.5, 1), c = gg.ctx, tw = BTXT[i].length * 7 + 14; c.fillStyle = i === 3 ? '#c0392b' : 'rgba(15,27,45,.85)'; c.beginPath(); c.roundRect(x - tw / 2, y + 2, tw, 16, 8); c.fill(); c.fillStyle = '#fff'; c.font = '700 10px Helvetica,Arial'; c.textAlign = 'center'; c.fillText(BTXT[i], x, y + 13.5); c.textAlign = 'left'; });
      }
      for (const o of this.objs) this.drawObj(g, o, 4);
      for (const o of this.objs) { if (o.st === 'tube' && o.z > 47) continue; const txt = `#${o.id}`; g.over(gg => { const [x, y] = gg.T(o.x, o.y, o.z + o.r + 1), c = gg.ctx, w2 = 28; c.fillStyle = 'rgba(15,27,45,.88)'; c.beginPath(); c.roundRect(x - w2 / 2 + 22, y - 12, w2, 15, 7); c.fill(); c.fillStyle = '#fff'; c.font = '700 10px Helvetica,Arial'; c.textAlign = 'center'; c.fillText(txt, x + 22, y - 1); c.textAlign = 'left'; }); }
      const sc = this.objs.find(o => o.st === 'scan'); if (sc && this.camT > 0) g.line3([[22, 33.4, 36.2], [sc.x, sc.y, sc.z]], '#ffd400', 3);
      g.line3([[18, 22, 57], [18, 22, 42]], 'rgba(255,122,0,.5)', 2.4, [8, 6]); g.line3([[22, 22, 33], [22, 22, 27]], 'rgba(255,122,0,.5)', 2.4, [6, 5]);
    },
  };
  sim.reset();
  window.addEventListener('DOMContentLoaded', () => { window.shell = new Shell(sim); });
})();
