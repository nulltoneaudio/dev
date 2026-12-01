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

    // low end: three saws through a slow-swept lowpass
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    lp.Q.value = 7;

    var sweep = ac.createOscillator();
    sweep.frequency.value = 0.055;
    var sweepAmt = ac.createGain();
    sweepAmt.gain.value = 190;
    sweep.connect(sweepAmt).connect(lp.frequency);
    sweep.start();

    var voices = [[55, 0.5], [82.41, 0.26], [110, 0.16], [164.81, 0.08]];
    var sum = ac.createGain();
    sum.gain.value = 0.55;
    voices.forEach(function (v) {
      var o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = v[0];
      var g = ac.createGain();
      g.gain.value = v[1];
      o.connect(g).connect(lp);
      o.start();
    });
    lp.connect(sum).connect(master);

    // air: band-limited noise, slowly swept
    var len = Math.floor(ac.sampleRate * 3);
    var buf = ac.createBuffer(1, len, ac.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.4;
    }
    var noise = ac.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 1.1;
    var nSweep = ac.createOscillator();
    nSweep.frequency.value = 0.03;
    var nAmt = ac.createGain();
    nAmt.gain.value = 720;
    nSweep.connect(nAmt).connect(bp.frequency);
    nSweep.start();
    var nGain = ac.createGain();
    nGain.gain.value = 0.22;
    noise.connect(bp).connect(nGain).connect(master);
    noise.start();

    return { ac: ac, master: master, analyser: analyser };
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
      audio.master.gain.setTargetAtTime(0.16, now, 0.35);
      if (!running) {
        running = true;
        idleLabel.classList.add('is-hidden');
        if (!frame) loop();
      }
    });
  }

  function stop() {
    running = false;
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
      button.setAttribute('aria-pressed', 'false');
      button.textContent = 'Arm monitor';
      stop();
    } else {
      button.setAttribute('aria-pressed', 'true');
      button.textContent = 'Mute monitor';
      start();
    }
  });

  drawIdle();
})();
