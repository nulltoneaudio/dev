// NULLTONE — the signal field.
//
// One continuous WebGL scene sits behind the whole site: a perspective contour
// terrain driven by fbm noise, a drift of particles, a pointer "well" and a
// sub-bass pulse you can drop by clicking. Scrolling the page flies the camera
// through the field, so the background is the same object the whole way down.
//
// The scene renders into a render target and is composited through a post pass
// (bloom, chromatic fringe, dither, scanlines, vignette). Everything is
// same-origin: three.js is vendored at assets/vendor/, no addons, no build step.
// If WebGL is unavailable the canvas is removed and the CSS never shows a hole.

import * as THREE from "./assets/vendor/three.module.min.js";

var canvas = document.getElementById("gl");
var reduceMotion =
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (canvas) {
  try {
    boot(canvas);
  } catch (err) {
    canvas.style.display = "none";
  }
}

function boot(canvas) {
  var small = window.innerWidth < 760;
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false
    });
  } catch (e) {
    canvas.style.display = "none";
    return;
  }
  if (!renderer) {
    canvas.style.display = "none";
    return;
  }

  var dprCap = small ? 1.25 : 1.6;
  var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x08090a, 1);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);

  // ---------------------------------------------------------------- uniforms
  var u = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uPulse: { value: new THREE.Vector4(0, 0, 99, 0) },
    uScroll: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }
  };

  var NOISE = [
    "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }",
    "float noise(vec2 p){",
    "  vec2 i = floor(p); vec2 f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);",
    "  float a = hash(i); float b = hash(i + vec2(1.0, 0.0));",
    "  float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));",
    "  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);",
    "}",
    "float fbm(vec2 p){",
    "  float v = 0.0; float a = 0.5;",
    "  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + 11.3; a *= 0.5; }",
    "  return v;",
    "}"
  ].join("\n");

  // ----------------------------------------------------------------- terrain
  var segments = small ? 110 : 200;
  var geo = new THREE.PlaneGeometry(130, 190, segments, segments);
  geo.rotateX(-Math.PI / 2);

  var terrainMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: [
      "uniform float uTime;",
      "uniform vec2 uPointer;",
      "uniform vec4 uPulse;",
      "varying float vH;",
      "varying vec3 vPos;",
      NOISE,
      "void main(){",
      "  vec3 pos = position;",
      "  vec2 g = pos.xz;",
      "  float t = uTime * 0.085;",
      "  float slow = fbm(g * 0.035 + vec2(t * 0.5, -t * 0.32));",
      "  float ridge = fbm(g * 0.11 - vec2(t * 0.8, t * 0.5));",
      "  float h = (slow - 0.5) * 7.4 + (ridge - 0.5) * 2.6;",
      // pointer well: the surface dips and lifts under the cursor
      "  vec2 spot = vec2(uPointer.x * 26.0, 12.0 - uPointer.y * 18.0);",
      "  float dp = length(g - spot);",
      "  h += exp(-dp * dp * 0.010) * 3.1;",
      // sub-bass pulse: an expanding ring through the surface
      "  float age = uPulse.z;",
      "  float r = age * 36.0;",
      "  float ring = exp(-pow(length(g - uPulse.xy) - r, 2.0) * 0.5);",
      "  h += ring * max(0.0, 1.0 - age * 0.5) * 4.6 * uPulse.w;",
      "  pos.y += h;",
      "  vH = h;",
      "  vPos = pos;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "precision highp float;",
      "uniform vec3 uLime;",
      "uniform vec3 uCoral;",
      "uniform float uScroll;",
      "varying float vH;",
      "varying vec3 vPos;",
      "void main(){",
      // contour bands from the height field
      "  float band = abs(fract(vH * 0.44) - 0.5);",
      "  float line = smoothstep(0.40, 0.5, band);",
      // a coarse grid so the surface reads as a measuring instrument
      "  float gx = abs(fract(vPos.x * 0.5) - 0.5);",
      "  float gz = abs(fract(vPos.z * 0.5) - 0.5);",
      "  float grid = smoothstep(0.45, 0.5, max(gx, gz));",
      "  float crest = smoothstep(1.6, 4.4, vH);",
      "  float dist = length(vPos.xz - cameraPosition.xz);",
      "  float fade = exp(-dist * 0.0125);",
      "  vec3 col = uLime * (line * 0.34 + grid * 0.13 + crest * 0.11) * fade;",
      "  col += uCoral * smoothstep(2.8, 5.8, vH) * 0.22 * fade;",
      // the field recedes as the page moves down it, so type always wins
      "  col *= mix(1.0, 0.66, uScroll);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  terrainMat.uniforms.uLime = { value: new THREE.Color(0xd8ff3e) };
  terrainMat.uniforms.uCoral = { value: new THREE.Color(0xff6a3d) };

  var terrain = new THREE.Mesh(geo, terrainMat);
  terrain.position.set(0, 0, -40);
  terrain.frustumCulled = false;
  scene.add(terrain);

  // --------------------------------------------------------------- particles
  var count = small ? 700 : 1700;
  var pGeo = new THREE.BufferGeometry();
  var pPos = new Float32Array(count * 3);
  var pSeed = new Float32Array(count);
  for (var i = 0; i < count; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 110;
    pPos[i * 3 + 1] = Math.random() * 24;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 150 - 30;
    pSeed[i] = Math.random();
  }
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 1));

  var pMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: [
      "attribute float aSeed;",
      "uniform float uTime;",
      "varying float vSeed;",
      "void main(){",
      "  vec3 p = position;",
      "  float t = uTime * 0.3;",
      "  p.y = mod(p.y + t * (0.35 + aSeed * 1.2), 26.0) - 2.0;",
      "  p.x += sin(t * 0.9 + aSeed * 31.4) * 0.9;",
      "  p.z += cos(t * 0.7 + aSeed * 17.2) * 0.9;",
      "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
      "  gl_Position = projectionMatrix * mv;",
      "  gl_PointSize = (1.1 + aSeed * 2.4) * (260.0 / max(1.0, -mv.z));",
      "  vSeed = aSeed;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "precision mediump float;",
      "varying float vSeed;",
      "void main(){",
      "  float d = 1.0 - smoothstep(0.08, 0.5, length(gl_PointCoord - 0.5));",
      "  if (d < 0.01) discard;",
      "  vec3 lime = vec3(0.847, 1.0, 0.243);",
      "  vec3 bone = vec3(0.929, 0.914, 0.890);",
      "  gl_FragColor = vec4(mix(lime, bone, vSeed * 0.65) * d * 0.34, 1.0);",
      "}"
    ].join("\n")
  });
  var points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);

  // ------------------------------------------------------------------- post
  var rt = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false
  });

  var postScene = new THREE.Scene();
  var postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  var post = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: rt.texture },
      uRes: u.uRes,
      uAberr: { value: small ? 0.0012 : 0.0022 }
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: [
      "varying vec2 vUv;",
      "void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"
    ].join("\n"),
    fragmentShader: [
      "precision highp float;",
      "uniform sampler2D tScene;",
      "uniform vec2 uRes;",
      "uniform float uAberr;",
      "varying vec2 vUv;",
      "void main(){",
      "  vec2 px = 1.0 / uRes;",
      // bloom: eight taps around the pixel
      "  vec3 glow = vec3(0.0);",
      "  for (int i = 0; i < 8; i++) {",
      "    float a = float(i) * 0.7853981;",
      "    vec2 o = vec2(cos(a), sin(a)) * px * 2.5;",
      "    glow += texture2D(tScene, vUv + o).rgb;",
      "  }",
      "  glow /= 8.0;",
      // chromatic fringe, strongest at the edges
      "  vec2 d = (vUv - 0.5) * uAberr;",
      "  vec3 col = vec3(",
      "    texture2D(tScene, vUv + d).r,",
      "    texture2D(tScene, vUv).g,",
      "    texture2D(tScene, vUv - d).b",
      "  );",
      "  col += glow * 0.42;",
      // ordered-ish dither so the dark field never bands
      "  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);",
      "  col += (n - 0.5) * 0.006;",
      // scanlines + vignette
      "  col *= 1.0 - 0.035 * (0.5 + 0.5 * sin(vUv.y * uRes.y * 1.5708));",
      "  float v = smoothstep(1.3, 0.35, length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0)));",
      "  col *= mix(0.5, 1.0, v);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));

  // ------------------------------------------------------------------ input
  var pointer = { x: 0, y: 0 };
  var eased = { x: 0, y: 0 };
  var scroll = 0;
  var pulseAge = 99;
  var pulseAmp = 0;

  function setPointer(x, y) {
    pointer.x = (x / window.innerWidth) * 2 - 1;
    pointer.y = -((y / window.innerHeight) * 2 - 1);
  }

  window.addEventListener(
    "pointermove",
    function (e) {
      setPointer(e.clientX, e.clientY);
    },
    { passive: true }
  );

  // A click or tap drops a sub-bass pulse through the surface.
  window.addEventListener("pointerdown", function (e) {
    if (e.target && e.target.closest && e.target.closest("a, button")) return;
    setPointer(e.clientX, e.clientY);
    var box = worldAtPointer();
    u.uPulse.value.set(box.x, box.z, 0, 1);
    pulseAge = 0;
    pulseAmp = 1;
    if (!reduceMotion && !running) start();
  });

  function worldAtPointer() {
    // approximate: project the pointer onto the terrain plane near the camera
    var x = pointer.x * 30;
    var z = 14 - pointer.y * 24 - 40;
    return { x: x, z: z };
  }

  function onScroll() {
    var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scroll = Math.min(1, Math.max(0, window.scrollY / max));
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // -------------------------------------------------------------- lifecycle
  var w = 1;
  var h = 1;

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    renderer.setSize(w, h, false);
    u.uRes.value.set(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    var buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    rt.setSize(buffer.x, buffer.y);
  }

  var contextLost = false;
  canvas.addEventListener("webglcontextlost", function (e) {
    e.preventDefault();
    contextLost = true;
    canvas.style.display = "none";
  });

  window.addEventListener("resize", resize);
  resize();

  var clock = new THREE.Clock();
  var elapsed = 0;
  var running = false;
  var frame = 0;
  var slowFrames = 0;
  var degraded = false;

  function draw(dt) {
    eased.x += (pointer.x - eased.x) * 0.05;
    eased.y += (pointer.y - eased.y) * 0.05;

    if (pulseAmp > 0) {
      pulseAge += dt;
      if (pulseAge > 3.2) pulseAmp = 0;
      u.uPulse.value.z = pulseAge;
      u.uPulse.value.w = pulseAmp * (1 - pulseAge / 3.2);
    }

    var px = eased.x;
    var py = eased.y;

    // frame 1: slightly above the horizon so the wordmark sits on sky, not on ridges
    // then the camera banks down into the field as the page scrolls
    camera.position.set(px * 3.2, 7.6 + scroll * 9 - py * 1.4, 32 - scroll * 36);
    camera.lookAt(px * 4.5, 10.2 + scroll * 1.2, -14 - scroll * 9);

    u.uPointer.value.set(px, py);
    u.uScroll.value = scroll;
    u.uTime.value = elapsed;

    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  }

  function loop() {
    frame = requestAnimationFrame(loop);
    var dt = Math.min(0.05, clock.getDelta());
    elapsed += dt;

    // one-way quality drop if the device cannot hold the frame budget
    if (!degraded && dt > 0.032) {
      slowFrames++;
      if (slowFrames > 90) {
        degraded = true;
        dpr = 1;
        renderer.setPixelRatio(1);
        resize();
      }
    } else if (slowFrames > 0) {
      slowFrames--;
    }

    draw(dt);
  }

  function start() {
    if (running || contextLost) return;
    running = true;
    clock.start();
    loop();
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frame);
  }

  if (reduceMotion) {
    // a single still frame: the field is part of the poster, not an animation
    elapsed = 12;
    draw(0);
  } else {
    start();
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop();
      else start();
    });
  }
}
