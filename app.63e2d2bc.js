/* NULLTONE / DEV — page state and a local monitor that really runs.
   The monitor is a small synthesised patch (no samples, no network) so the
   panel has something honest to display. */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- the veil over the field ----------
     The field is brightest in the hero and recedes as the page moves down it,
     so type never fights the contour lines it sits on. */
  var veilQueued = false;

  function paintVeil() {
    veilQueued = false;
    var h = window.innerHeight || 800;
    // bright through the hero, then down hard before the first tool row
    var v = (window.scrollY - h * 0.18) / (h * 0.55);
    v = Math.min(1, Math.max(0, v));
    document.documentElement.style.setProperty('--veil', v.toFixed(3));
  }

  window.addEventListener('scroll', function () {
    if (veilQueued) return;
    veilQueued = true;
    requestAnimationFrame(paintVeil);
  }, { passive: true });
  window.addEventListener('resize', paintVeil);
  paintVeil();

  /* ---------- header + progress ---------- */
  var header = document.getElementById('header');
  var bar = document.querySelector('.progress i');

  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    if (header) header.classList.toggle('is-scrolled', y > 24);
    if (bar) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? Math.min(1, y / max) * 100 : 0) + '%';
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- reveal ---------- */
  var revealables = document.querySelectorAll('.reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    revealables.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealables.forEach(function (el) { io.observe(el); });
  }

  /* ---------- monitor ---------- */
  var canvas = document.getElementById('mon');
  var button = document.getElementById('monBtn');
  var readout = document.getElementById('monRead');
  var idleLabel = document.getElementById('monIdle');
  if (!canvas || !button) return;

  var g2 = canvas.getContext('2d');
  var audio = null;
  var running = false;
  var frame = 0;
  var peaks = [];
  var phase = 0;
  var dpr = 1;

  function fit() {
    var rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
  }
  fit();
  window.addEventListener('resize', function () { fit(); if (!running) drawIdle(); });

  function dims() {
    return { w: canvas.width / dpr, h: canvas.height / dpr };
  }

  function grid(w, h) {
    g2.clearRect(0, 0, w, h);
    g2.strokeStyle = 'rgba(237,233,227,0.07)';
    g2.lineWidth = 1;
    for (var x = 1; x < 8; x++) {
      g2.beginPath();
      g2.moveTo(Math.round((w / 8) * x) + 0.5, 0);
      g2.lineTo(Math.round((w / 8) * x) + 0.5, h);
      g2.stroke();
    }
    for (var y = 1; y < 4; y++) {
      g2.beginPath();
      g2.moveTo(0, Math.round((h / 4) * y) + 0.5);
      g2.lineTo(w, Math.round((h / 4) * y) + 0.5);
      g2.stroke();
    }
    g2.strokeStyle = 'rgba(237,233,227,0.16)';
    g2.beginPath();
    g2.moveTo(0, Math.round(h * 0.5) + 0.5);
    g2.lineTo(w, Math.round(h * 0.5) + 0.5);
    g2.stroke();
  }

  function drawIdle() {
    var d = dims();
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    grid(d.w, d.h);
    // a flat, unarmed floor line
    g2.strokeStyle = 'rgba(142,142,134,0.5)';
    g2.beginPath();
    g2.moveTo(0, Math.round(d.h * 0.72) + 0.5);
    g2.lineTo(d.w, Math.round(d.h * 0.72) + 0.5);
    g2.stroke();
  }

  function build() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ac = new AC();
    var master = ac.createGain();
    master.gain.value = 0;

    var analyser = ac.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.8;
    analyser.minDecibels = -92;

    master.connect(analyser);
    analyser.connect(ac.destination);

    // one noise buffer, reused for every hat hit
    var len = Math.floor(ac.sampleRate * 0.4);
    var noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    var nd = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    return { ac: ac, master: master, analyser: analyser, noise: noiseBuf };
  }

  // ---------------------------------------------------------------- the loop
  // One bar at 124 BPM: four-on-the-floor kick, offbeat hats and a sub that
  // walks A-A-C-A-G-A. It is here so the meter shows a signal with a shape,
  // instead of a synth drone that reads as mains hum.
  var BPM = 124;
  var STEP = 60 / BPM / 4;
  var BASS = { 0: 55, 3: 55, 6: 65.41, 8: 55, 11: 49, 14: 55 };
  var step = 0;
  var nextAt = 0;
  var timer = 0;

  function kick(ac, out, t) {
    var o = ac.createOscillator();
    var g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(148, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.95, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.32);
  }

  function bassNote(ac, out, t, freq) {
    var o = ac.createOscillator();
    var f = ac.createBiquadFilter();
    var g = ac.createGain();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(1100, t);
    f.frequency.exponentialRampToValueAtTime(170, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.22);
  }

  function hat(ac, buf, out, t, v) {
    var s = ac.createBufferSource();
    var hp = ac.createBiquadFilter();
    var g = ac.createGain();
    s.buffer = buf;
    hp.type = 'highpass';
    hp.frequency.value = 7600;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    s.connect(hp).connect(g).connect(out);
    s.start(t);
    s.stop(t + 0.06);
  }

  function scheduleStep(n, t) {
    var a = audio;
    if (n % 4 === 0) kick(a.ac, a.master, t);
    if (n % 4 === 2) hat(a.ac, a.noise, a.master, t, 0.2);
    else if (n % 2 === 1) hat(a.ac, a.noise, a.master, t, 0.07);
    var f = BASS[n];
    if (f) bassNote(a.ac, a.master, t, f);
  }

  // schedule slightly ahead, the way a sequencer has to
  function tick() {
    if (!running || !audio) return;
    var now = audio.ac.currentTime;
    // If the main thread stalled past the whole lookahead window - a janky
    // frame, a hidden tab - the missed steps would all be crammed in at `now`
    // and read as the loop doubling over itself. Drop them and pick the bar
    // back up on the next step instead.
    if (nextAt < now - STEP) {
      nextAt = now + STEP * 0.5;
      step = 0;
    }
    while (nextAt < now + 0.12) {
      scheduleStep(step, nextAt);
      step = (step + 1) % 16;
      nextAt += STEP;
    }
  }

  var freq = null;
  var time = null;
  var bins = 44;

  function drawLive() {
    var d = dims();
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    grid(d.w, d.h);

    var a = audio.analyser;
    if (!freq) {
      freq = new Uint8Array(a.frequencyBinCount);
      time = new Float32Array(a.fftSize);
    }
    a.getByteFrequencyData(freq);
    a.getFloatTimeDomainData(time);

    var floorY = d.h * 0.98;
    var span = d.h * 0.86;
    var gap = 2;
    var bw = Math.max(2, (d.w - gap * (bins - 1)) / bins);

    for (var i = 0; i < bins; i++) {
      // log-ish bin mapping so the low end is not one fat bar
      var t0 = Math.pow(i / bins, 1.7);
      var t1 = Math.pow((i + 1) / bins, 1.7);
      var lo = Math.floor(t0 * (freq.length - 1));
      var hi = Math.max(lo + 1, Math.floor(t1 * (freq.length - 1)));
      var peak = 0;
      for (var j = lo; j < hi; j++) if (freq[j] > peak) peak = freq[j];

      var v = peak / 255;
      var h = Math.max(1.5, Math.pow(v, 1.15) * span);
      var x = i * (bw + gap);

      g2.fillStyle = 'rgba(216,255,62,' + (0.24 + v * 0.76) + ')';
      g2.fillRect(x, floorY - h, bw, h);

      // peak hold, coral
      peaks[i] = Math.max(h, (peaks[i] || 0) - 1.6);
      if (peaks[i] > 2) {
        g2.fillStyle = 'rgba(255,106,61,0.9)';
        g2.fillRect(x, floorY - peaks[i] - 2, bw, 1.5);
      }
    }

    // waveform trace over the bars
    var mid = d.h * 0.34;
    g2.strokeStyle = 'rgba(237,233,227,0.4)';
    g2.lineWidth = 1;
    g2.beginPath();
    var step = Math.max(1, Math.floor(time.length / 320));
    for (var k = 0, n = 0; k < time.length; k += step, n++) {
      var px = (n / (time.length / step)) * d.w;
      var py = mid + time[k] * d.h * 0.5;
      if (n === 0) g2.moveTo(px, py); else g2.lineTo(px, py);
    }
    g2.stroke();

    // peak readout
    var absPeak = 0;
    for (var q = 0; q < time.length; q++) {
      var s = Math.abs(time[q]);
      if (s > absPeak) absPeak = s;
    }
    var db = 20 * Math.log10(absPeak || 1e-6);
    // hold the displayed value a touch so it reads like a meter
    phase = phase || 0;
    if (!running) return;
    readout.textContent = (db < -60 ? '<' : '') + Math.round(db) + ' dB';
  }

  function loop() {
    if (!running) { frame = 0; return; }
    drawLive();
    frame = requestAnimationFrame(loop);
  }

  function setArmed(on) {
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.textContent = on ? 'Mute monitor' : 'Arm monitor';
  }

  // Only one tab is ever armed: two open copies of this page each running the
  // same bar a few milliseconds apart is heard as one loop flamming itself.
  var channel = 'BroadcastChannel' in window ? new BroadcastChannel('nulltone-dev-monitor') : null;
  if (channel) {
    channel.onmessage = function (e) {
      if (e.data === 'armed' && running) {
        stop();
        setArmed(false);
      }
    };
  }

  function start() {
    if (!audio) {
      audio = build();
      if (!audio) {
        button.disabled = true;
        button.textContent = 'No audio here';
        return;
      }
    }
    var resume = audio.ac.state === 'suspended' ? audio.ac.resume() : Promise.resolve();
    resume.then(function () {
      var now = audio.ac.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setTargetAtTime(0.42, now, 0.25);
      if (!running) {
        running = true;
        idleLabel.classList.add('is-hidden');
        step = 0;
        nextAt = now + 0.06;
        tick();
        timer = setInterval(tick, 25);
        if (!frame) loop();
        if (channel) channel.postMessage('armed');
      }
    });
  }

  function stop() {
    running = false;
    clearInterval(timer);
    timer = 0;
    if (audio) {
      var now = audio.ac.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setTargetAtTime(0, now, 0.2);
    }
    readout.textContent = '—.— dB';
    idleLabel.classList.remove('is-hidden');
    drawIdle();
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  button.addEventListener('click', function () {
    var live = button.getAttribute('aria-pressed') === 'true';
    if (live) {
      setArmed(false);
      stop();
    } else {
      setArmed(true);
      start();
    }
  });

  drawIdle();
})();
