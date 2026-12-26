/* The graphite sheet (three.js r188, self-hosted in vendor/three).
 * Graphite = graphene sheets stacked. Drawn as three thin matte sheets of graphite, not as balls and sticks:
 * the honeycomb (few, large cells) is cut into the surface and only shows where a light passes over it,
 * like a real material, so it stays background and never competes with the photo.
 * Where it sits is a function of the scroll (window.FILM from script.js) and of placeholder slots in the page:
 *   hero     #slot-hero   soft and out of focus behind the portrait
 *   research #slot-table  lies flat as the table under SATE
 *   projects #slot-stack  the three sheets separate (the project layers sit in front of them)
 *   awards / outside      fades out (the page turns bright: graphite becomes diamond)
 *   contact  #slot-hex    only the centre cell is left: one graphite hexagon beside the email
 */
import * as THREE from './vendor/three/three.module.js';

const canvas = document.getElementById('gl');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const small = matchMedia('(max-width: 760px)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
} catch (e) { canvas.remove(); }
if (!renderer) { window.__noGL = true; document.documentElement.classList.remove('film'); }   // no film without WebGL: the static layout stays

if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small.matches ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);
  renderer.localClippingEnabled = true;             // the recorder rises out of the table: everything below it is clipped

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  camera.position.set(0, 0, 60);
  const VIEW_H = 2 * 60 * Math.tan(THREE.MathUtils.degToRad(15));   // world height visible at z = 0

  /* ---------- One sheet = one plane with the lattice in its shader ---------- */
  const CELLS = 5.6;                      // honeycomb cells across a sheet: few and large
  const vert = /* glsl */`
    varying vec2 vUv;
    varying vec3 vW;
    varying vec3 vN;
    void main() { vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const frag = /* glsl */`
    precision highp float;
    varying vec2 vUv;
    varying vec3 vW;
    varying vec3 vN;
    uniform float uGraze;                                  // film: lines glow when the sheet is seen edge-on
    uniform vec4 uNear;                                    // film: faces / lines this close to the camera fade (no grey slab)
    uniform float uScale, uOpacity, uSoft, uHex, uFace, uShift, uWarm, uFlipY, uGlow, uFocus, uHole;
    uniform vec2 uLight, uPointer, uRip;
    uniform vec2 uRimHalf;                                 // film C: the slab's half size on the sheet
    uniform float uRim, uSilver;                           // film C: only a band at the slab's edge stays; edges turn silver               // film B: a ring of lit cells spreading from the hole
    uniform float uLightI, uPointerI;
    uniform vec4 uAp;                                      // aperture: centre (sheet units), how far open (0 = shut), light through it
    uniform vec3 uApAx;                                    // aperture: half axes, turn
    const vec2 S = vec2(1.0, 1.7320508);
    float hexDist(vec2 p) { p = abs(p); return max(dot(p, S * 0.5), p.x); }
    vec4 hexCoords(vec2 uv) {
      vec4 hC = floor(vec4(uv, uv - vec2(0.5, 1.0)) / S.xyxy) + 0.5;
      vec4 h = vec4(uv - hC.xy * S, uv - (hC.zw + 0.5) * S);
      return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hC.xy) : vec4(h.zw, hC.zw + 0.5);
    }
    void main() {
      vec2 q = vUv - 0.5;
      q.y *= uFlipY;                                       // seen from the other side: mirrored so it draws the same
      float r = length(q) * 2.0;
      vec4 h = hexCoords(q * uScale + vec2(0.5 + uShift, 0.8660254));
      // the aperture: cells whose centre lies inside the device's footprint (an ellipse) shrink, twist and vanish,
      // nearest first; at uAp.z = 0 nothing changes
      vec2 cc = q - h.xy / uScale, ca = vec2(cos(uApAx.z), sin(uApAx.z));
      vec2 ar = cc - uAp.xy; ar = vec2(dot(ar, ca), dot(ar, vec2(-ca.y, ca.x))) / uApAx.xy;
      float ec = length(ar), oc = clamp((uAp.z - ec) / 0.35, 0.0, 1.0);
      float tw = oc * 1.047 * (fract((h.z + h.w) * 0.5) < 0.25 ? 1.0 : -1.0);
      vec2 hp = mat2(cos(tw), sin(tw), -sin(tw), cos(tw)) * h.xy;
      float d = oc > 0.0 ? 0.5 * (1.0 - oc) - hexDist(hp) : 0.5 - hexDist(h.xy);   // 0 on a cell edge
      float gone = smoothstep(0.8, 1.0, oc), inside = oc > 0.0 ? smoothstep(-0.02, 0.0, d) : 1.0;
      d = abs(d);
      float centre = 1.0 - step(0.01, length(h.zw - vec2(0.5)));
      float keep = mix(1.0, centre, uHex);                 // hex mode: only the centre cell stays
      float fade = mix(1.0 - smoothstep(0.35, 1.0, r), 1.0, uHex * centre);   // soft edge, no hard outline
      vec2 rq = abs(q) / uRimHalf; float rdd = max(rq.x, rq.y);
      float band = smoothstep(0.84, 0.95, rdd) * (1.0 - smoothstep(0.99, 1.03, rdd));
      fade = mix(fade, band, uRim);
      fade *= mix(1.0, smoothstep(-0.32, 0.12, q.y), uSoft);   // out-of-focus (hero) sheet: upper half only, never under the knees
      float w = mix(mix(0.016, 0.075, uSoft), 0.05, uHex);
      float line = 1.0 - smoothstep(0.0, w, d);
      float halo = (1.0 - smoothstep(0.0, w * 6.0 + 0.05, d)) * 0.28 * (1.0 - 0.85 * uHex);
      vec2 dl = q - uLight, dp = q - uPointer;
      float L = uLightI * exp(-dot(dl, dl) / 0.045) + uPointerI * exp(-dot(dp, dp) / 0.01);
      float hole = centre * uHole;                         // the film: the centre cell opens, its edge lit
      float rd = length(q - h.xy / uScale);                // distance of this cell's centre from the hole
      float rip = uRip.y * exp(-pow((rd - uRip.x) / 0.07, 2.0));
      float apOn = clamp(uAp.z * 4.0, 0.0, 1.0);
      float rimA = apOn * (1.1 * sin(3.14159 * oc) + 0.7 * exp(-pow((ec - uAp.z) / 0.3, 2.0)) * (1.0 - oc));   // the opening's rim is lit
      float lit = clamp(L + uGlow + uHex * centre * 0.85 + hole * 1.1 + rip * 1.2 + rimA, 0.0, 1.6);
      vec3 cool = vec3(0.70, 0.85, 1.0), warm = vec3(1.0, 0.74, 0.44);
      vec3 lc = mix(cool, warm, uWarm * smoothstep(0.15, -0.55, q.x + q.y));
      // C: diamond. Edges silver, then the slab rim's prism colours round the band; each cell a facet
      float ang = fract(atan(q.y, q.x) / 6.2831853 + 0.08) * 4.0;
      vec3 prism = ang < 1.0 ? mix(vec3(0.62, 0.83, 1.0), vec3(1.0), ang) : ang < 2.0 ? mix(vec3(1.0), vec3(1.0, 0.85, 0.63), ang - 1.0)
                 : ang < 3.0 ? mix(vec3(1.0, 0.85, 0.63), vec3(0.91, 0.72, 1.0), ang - 2.0) : mix(vec3(0.91, 0.72, 1.0), vec3(0.62, 0.83, 1.0), ang - 3.0);
      lc = mix(lc, mix(vec3(0.93, 0.96, 1.0), prism, uRim), uSilver); lit = clamp(lit + 0.75 * uSilver, 0.0, 1.6);
      float facetH = fract(sin(dot(h.zw, vec2(12.9898, 78.233))) * 43758.5453);
      float foc = mix(1.0, exp(-dot(q, q) / 0.012), uFocus);   // the rest falls into the dark
      float la = (line + halo) * lit * mix(1.0, 0.55, uSoft) * mix(foc, 1.0, hole) * (1.0 - gone);
      // the face: matte graphite, a little lighter where the light is
      vec3 face = vec3(0.10, 0.11, 0.13) + vec3(0.09, 0.12, 0.16) * L + vec3(0.05) * (0.5 - q.y) * 0.3;
      float fa = (mix(uFace * (0.55 + 0.45 * clamp(L, 0.0, 1.0)), 0.9, uHex * centre) + 0.18 * rip) * (1.0 - hole) * foc * inside * (1.0 - gone);
      face = mix(face, mix(vec3(0.58, 0.63, 0.71), vec3(0.96, 0.97, 1.0), facetH), uSilver); fa = mix(fa, 0.62, uSilver * 0.85);
      float dc = distance(vW, cameraPosition);
      float gz = uGraze * pow(1.0 - abs(dot(vN, normalize(cameraPosition - vW))), 6.0);
      la *= 1.0 + 3.0 * gz; fa += 0.25 * gz * smoothstep(0.0, 0.25, lit);
      fa *= smoothstep(uNear.x, uNear.y, dc); la *= smoothstep(uNear.z, uNear.w, dc);
      if (uNear.z > 0.0) la = min(la, 0.8);                 // the dive: no edge ever blows out to white
      float k = fade * keep * uOpacity;
      vec3 col = face * fa + lc * la;
      // soft light coming up through the opening (where the cells have gone)
      vec2 aq = q - uAp.xy; aq = vec2(dot(aq, ca), dot(aq, vec2(-ca.y, ca.x))) / uApAx.xy;
      float lb = uAp.w * (1.0 - smoothstep(0.2, 1.0, length(aq))) * (1.0 - inside * (1.0 - gone)) * 0.32;
      col += lc * lb; float al = clamp(fa + la * 0.8 + lb, 0.0, 1.0);
      gl_FragColor = vec4(col * k, al * k);
    }`;

  const sheet = new THREE.Group();
  scene.add(sheet);
  const geo = new THREE.PlaneGeometry(1, 1);
  const LAYERS = [0, 1, 2].map(l => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
      uniforms: {
        uScale: { value: CELLS }, uOpacity: { value: 1 }, uSoft: { value: 0 }, uHex: { value: 0 }, uFace: { value: 0.5 },
        uShift: { value: l === 1 ? 0.5 : 0 }, uWarm: { value: 0.3 }, uFlipY: { value: 1 }, uGlow: { value: 0 }, uFocus: { value: 0 }, uHole: { value: 0 }, uNear: { value: new THREE.Vector4(-2, -1, -2, -1) }, uGraze: { value: 0 },
        uAp: { value: new THREE.Vector4(0, 0, 0, 0) }, uApAx: { value: new THREE.Vector3(1, 1, 0) },
        uRip: { value: new THREE.Vector2() }, uRimHalf: { value: new THREE.Vector2(0.46, 0.33) }, uRim: { value: 0 }, uSilver: { value: 0 },
        uLight: { value: new THREE.Vector2() }, uPointer: { value: new THREE.Vector2(9, 9) }, uLightI: { value: 1 }, uPointerI: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = l;
    sheet.add(mesh);
    return mesh;
  });
  const FRONT = LAYERS[2];
  const portalMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.AdditiveBlending,
    uniforms: { uO: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uO; void main() { float r = length(vUv - 0.5) * 2.0; float a = uO * exp(-r * r * 3.2) * (1.0 - smoothstep(0.85, 1.0, r));
      gl_FragColor = vec4(vec3(0.62, 0.78, 1.0) * a, a); }`,
  });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), portalMat); portal.visible = false; sheet.add(portal);

  /* ---------- Contact: one solid graphite tile (an extruded hexagon with a bevel), not a flat cell ---------- */
  const hexShape = new THREE.Shape();
  for (let i = 0; i < 6; i++) { const t = Math.PI / 6 + i * Math.PI / 3; i ? hexShape.lineTo(Math.cos(t), Math.sin(t)) : hexShape.moveTo(Math.cos(t), Math.sin(t)); }
  hexShape.closePath();
  const tileGeo = new THREE.ExtrudeGeometry(hexShape, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 1 });
  tileGeo.center();
  // a small studio painted into an environment map, so the graphite reads as a material (soft sheen, bright bevels)
  const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x05070b);
  const card = (w, h, pos, col, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); envScene.add(m); };
  card(4, 3, [-3, 3.5, 4], 0xdfeeff, 3.2); card(1.2, 5, [4.5, 0.5, -2.5], 0x6fb8ff, 5); card(5, 1.4, [1, -3.5, 3], 0xffb45a, 1.6); card(6, 4, [0, 0.5, 7], 0x8da3c0, 0.5);
  const pmrem = new THREE.PMREMGenerator(renderer), envTex = pmrem.fromScene(envScene, 0.03).texture; pmrem.dispose();
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.6, roughness: 0.27, envMap: envTex, envMapIntensity: 2.1, transparent: true, opacity: 0 });
  const tile = new THREE.Mesh(tileGeo, tileMat);
  // the lit rim of the front face, and a faint inner groove: crisp lines, so it reads as a cut tile
  const ring = r => new THREE.BufferGeometry().setFromPoints(Array.from({ length: 7 }, (_, i) => { const t = Math.PI / 6 + i * Math.PI / 3; return new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r, 0.151); }));
  const rimMat = new THREE.LineBasicMaterial({ color: 0xc4e6ff, transparent: true, opacity: 0 });
  const grooveMat = new THREE.LineBasicMaterial({ color: 0x8fb6dc, transparent: true, opacity: 0 });
  tile.add(new THREE.Line(ring(1.0), rimMat), new THREE.Line(ring(0.7), grooveMat));
  const tileKey = new THREE.DirectionalLight(0xcfe6ff, 2.6); tileKey.position.set(3, 4, 6);
  const tileRim = new THREE.DirectionalLight(0x2f9fd0, 2.2); tileRim.position.set(-4, 2, -3);
  scene.add(tile, tileKey, tileRim, new THREE.AmbientLight(0x1a2333, 0.6));
  tile.visible = false;

  /* ---------- Research: the SATE recorder, built here so it stands on the table in the same camera ---------- */
  // Proportions from assets/img/sate-device.webp: a thin slate card (width : height = 0.63), rounded corners, a darker
  // edge band, a recessed front panel with the logo, and a glossy black window with the OLED icons, a round
  // brushed-metal button and a small slider. Device units: height 1. No opening, only a gentle turn with the scroll.
  const SATE = (() => {
    if (reduce.matches) return null;                 // reduced motion: the photo stays
    const DW = 0.63, DH = 1, DT = 0.042, BEV = 0.008, CR = 0.058;
    const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
    const shapeRound = (w, h, r) => { const s = new THREE.Shape();   // rounded rectangle with true arcs at the corners
      const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
      s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h);
      s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };

    // front face: frame, recessed panel, window recess, logo (one canvas); a matching height map for the recess
    const FW = small.matches ? 630 : 1008, FH = Math.round(FW / DW);
    const fc = document.createElement('canvas'); fc.width = FW; fc.height = FH;
    const bc = document.createElement('canvas'); bc.width = FW >> 1; bc.height = FH >> 1;
    const X = f => f * FW, Y = f => f * FH;
    const WIN = { x: 0.055, y: 0.033, w: 0.89, h: 0.132, r: 0.052 };   // window, as fractions of width / height
    const PAN = { x: 0.05, y: 0.186, w: 0.9, h: 0.78, r: 0.042 };
    let logo = null;
    function paintFace() {
      const c = fc.getContext('2d');
      let g = c.createLinearGradient(0, 0, FW, FH); g.addColorStop(0, '#5d626c'); g.addColorStop(1, '#4c515a');
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      // window recess: a dark lip around the glass
      rrect(c, X(WIN.x) - 6, Y(WIN.y) - 6, X(WIN.w) + 12, Y(WIN.h) + 12, Y(WIN.r) + 6); c.fillStyle = '#25282e'; c.fill();
      // panel: a shade darker, with a shadow on its upper edge and a lit lower edge (it sits lower than the frame)
      rrect(c, X(PAN.x), Y(PAN.y), X(PAN.w), Y(PAN.h), Y(PAN.r));
      g = c.createLinearGradient(0, Y(PAN.y), 0, Y(PAN.y + PAN.h)); g.addColorStop(0, '#34383f'); g.addColorStop(1, '#43474f');
      c.fillStyle = g; c.fill();
      c.save(); c.clip();
      c.lineWidth = FW * 0.012; c.strokeStyle = 'rgba(0,0,0,.35)'; c.filter = `blur(${FW * 0.006}px)`;
      rrect(c, X(PAN.x) + 2, Y(PAN.y) + FW * 0.004, X(PAN.w) - 4, Y(PAN.h), Y(PAN.r)); c.stroke(); c.restore();
      c.lineWidth = Math.max(1.5, FW * 0.0025);
      c.strokeStyle = 'rgba(190,200,215,.35)';
      c.save(); c.beginPath(); c.rect(0, Y(PAN.y + PAN.h * 0.5), FW, FH); c.clip();
      rrect(c, X(PAN.x) - 1, Y(PAN.y) - 1, X(PAN.w) + 2, Y(PAN.h) + 2, Y(PAN.r) + 1); c.stroke(); c.restore();
      c.strokeStyle = 'rgba(10,12,15,.55)'; c.save(); c.beginPath(); c.rect(0, 0, FW, Y(PAN.y + 0.06)); c.clip();
      rrect(c, X(PAN.x) - 1, Y(PAN.y) - 1, X(PAN.w) + 2, Y(PAN.h) + 2, Y(PAN.r) + 1); c.stroke(); c.restore();
      // logo, light grey, centred near the top of the panel
      if (logo) {
        const lw = X(0.34), lh = lw * logo.height / logo.width;
        const tmp = document.createElement('canvas'); tmp.width = logo.width * 2; tmp.height = logo.height * 2;
        const t = tmp.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(logo, 0, 0, tmp.width, tmp.height);
        t.globalCompositeOperation = 'source-in'; t.fillStyle = '#c9ccd1'; t.fillRect(0, 0, tmp.width, tmp.height);
        c.drawImage(tmp, X(0.5) - lw / 2, Y(0.262) - lh / 2, lw, lh);
      }
      // height map: frame high, panel and window low, soft edges
      const b = bc.getContext('2d'), k = 0.5;
      b.fillStyle = '#fff'; b.fillRect(0, 0, bc.width, bc.height); b.filter = `blur(${FW * 0.004}px)`; b.fillStyle = '#777';
      rrect(b, X(PAN.x) * k, Y(PAN.y) * k, X(PAN.w) * k, Y(PAN.h) * k, Y(PAN.r) * k); b.fill();
      rrect(b, (X(WIN.x) - 6) * k, (Y(WIN.y) - 6) * k, (X(WIN.w) + 12) * k, (Y(WIN.h) + 12) * k, (Y(WIN.r) + 6) * k); b.fill();
      b.filter = 'none';
      faceTex.needsUpdate = true; bumpTex.needsUpdate = true;
    }
    const faceTex = tex(fc), bumpTex = new THREE.CanvasTexture(bc);
    for (const t of [faceTex, bumpTex]) { t.repeat.set(1 / DW, 1 / DH); t.offset.set(0.5, 0.5); }   // cap UVs are shape coordinates
    paintFace();
    const img = new Image(); img.onload = () => { logo = img; paintFace(); dirty = true; }; img.src = 'assets/img/sate-logo-white.png';

    // OLED icons (cyan) on the glass: mic off, battery, a small square + NOTE
    const IW = small.matches ? 700 : 1120, IH = Math.round(IW * (WIN.h * DH) / (WIN.w * DW));
    const ic = document.createElement('canvas'); ic.width = IW; ic.height = IH;
    const iconTex = tex(ic);
    function paintIcons() {
      const c = ic.getContext('2d'), u = IH / 88; c.clearRect(0, 0, IW, IH);
      c.strokeStyle = c.fillStyle = '#62d4f5'; c.shadowColor = 'rgba(80,200,255,.85)'; c.shadowBlur = 3 * u; c.lineCap = 'round'; c.lineJoin = 'round';
      // mic with a slash
      const mx = IW * 0.135, my = IH * 0.38; c.lineWidth = 3.2 * u;
      rrect(c, mx - 5 * u, my - 15 * u, 10 * u, 20 * u, 5 * u); c.stroke();
      c.beginPath(); c.arc(mx, my, 9.5 * u, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      c.beginPath(); c.moveTo(mx, my + 9.5 * u); c.lineTo(mx, my + 16 * u); c.stroke();
      c.beginPath(); c.moveTo(mx - 12 * u, my - 17 * u); c.lineTo(mx + 12 * u, my + 15 * u); c.stroke();
      // battery, full
      const bx = IW * 0.235, by = IH * 0.27; c.lineWidth = 3 * u;
      rrect(c, bx, by, 34 * u, 17 * u, 3 * u); c.stroke(); c.fillRect(bx + 35.5 * u, by + 5 * u, 3.5 * u, 7 * u);
      for (let i = 0; i < 4; i++) c.fillRect(bx + (4 + i * 7.3) * u, by + 4 * u, 5 * u, 9 * u);
      // square + NOTE
      rrect(c, IW * 0.115, IH * 0.62, 18 * u, 18 * u, 3 * u); c.fill();
      c.font = `500 ${23 * u}px system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`; c.textBaseline = 'middle';
      c.fillText('NOTE', IW * 0.115 + 24 * u, IH * 0.62 + 10 * u);
      iconTex.needsUpdate = true;
    }
    paintIcons();

    // brushed metal: fine concentric rings
    const mc = document.createElement('canvas'); mc.width = mc.height = 256;
    { const c = mc.getContext('2d'); const g = c.createRadialGradient(110, 100, 10, 128, 128, 128);
      g.addColorStop(0, '#c9ced5'); g.addColorStop(0.5, '#8d949d'); g.addColorStop(0.86, '#565c64'); g.addColorStop(1, '#2c3036'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
      for (let r = 2; r < 128; r += 1.1) { c.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${(Math.random() * 0.22).toFixed(3)})`; c.beginPath(); c.arc(128, 128, r, 0, 7); c.stroke(); }
      c.fillStyle = '#3a3f46'; c.beginPath(); c.arc(128, 128, 3, 0, 7); c.fill(); }
    const metalTex = tex(mc);

    const env = { envMap: envTex, transparent: true };
    const faceMat = new THREE.MeshStandardMaterial({ ...env, map: faceTex, bumpMap: bumpTex, bumpScale: 0.6, roughness: 0.6, metalness: 0.18, envMapIntensity: 0.55 });
    const edgeMat = new THREE.MeshStandardMaterial({ ...env, color: 0x1d2025, roughness: 0.42, metalness: 0.35, envMapIntensity: 0.9 });
    const glassMat = new THREE.MeshPhysicalMaterial({ ...env, color: 0x15171c, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5 });
    const iconMat = new THREE.MeshBasicMaterial({ map: iconTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const metalMat = new THREE.MeshStandardMaterial({ ...env, map: metalTex, color: 0xffffff, roughness: 0.3, metalness: 0.45, envMapIntensity: 1.9, emissive: 0x1a1d22, emissiveIntensity: 0.5 });
    const metalSide = new THREE.MeshStandardMaterial({ ...env, color: 0x8a919b, roughness: 0.28, metalness: 0.6, envMapIntensity: 1.9, emissive: 0x1a1d22, emissiveIntensity: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ ...env, color: 0x1b1e23, roughness: 0.2, metalness: 0.2, envMapIntensity: 1.4 });
    const mats = [faceMat, edgeMat, glassMat, iconMat, metalMat, metalSide, darkMat];
    const clip = new THREE.Plane(); mats.forEach(m => { m.clippingPlanes = [clip]; });

    const pivot = new THREE.Group();
    // body: extruded rounded rectangle; caps get the face, the sides and bevel the darker edge band
    const bodyGeo = new THREE.ExtrudeGeometry(shapeRound(DW - 2 * BEV, DH - 2 * BEV, CR - BEV), { depth: DT - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 3, curveSegments: 10 });
    bodyGeo.translate(0, 0, -(DT - 2 * BEV) / 2);
    const body = new THREE.Mesh(bodyGeo, [faceMat, edgeMat]);
    const FZ = DT / 2;                                 // front face
    const wx = 0, wy = DH / 2 - (WIN.y + WIN.h / 2) * DH, ww = WIN.w * DW, wh = WIN.h * DH;
    const glassGeo = new THREE.ExtrudeGeometry(shapeRound(ww - 0.004, wh - 0.004, WIN.r * DH - 0.002), { depth: 0.001, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.002, bevelSegments: 2, curveSegments: 10 });
    const glass = new THREE.Mesh(glassGeo, glassMat); glass.position.set(wx, wy, FZ - 0.0005);
    const icons = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), iconMat); icons.position.set(wx, wy, FZ + 0.0032);
    // button: brushed cap in a dark ring
    const bx = wx + 0.12 * ww, by = wy - 0.01 * wh, br = 0.044;
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(br, br * 1.02, 0.007, 40), [metalSide, metalMat, metalSide]);
    btn.rotation.x = Math.PI / 2; btn.position.set(bx, by, FZ + 0.0045);
    const btnRing = new THREE.Mesh(new THREE.RingGeometry(br, br * 1.16, 40), darkMat); btnRing.position.set(bx, by, FZ + 0.0026);
    // slider: a dark pill with a round metal knob at the top
    const sx = wx + 0.37 * ww, sy = wy + 0.0 * wh, sw = 0.044, sh = 0.1;
    const pillMat = new THREE.MeshStandardMaterial({ ...env, color: 0x3c414a, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.8 }); mats.push(pillMat); pillMat.clippingPlanes = [clip];
    const pill = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeRound(sw, sh, sw / 2 - 0.0005), { depth: 0.002, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 10 }), pillMat);
    pill.position.set(sx, sy, FZ + 0.0016);
    const knobMat = new THREE.MeshStandardMaterial({ ...env, color: 0x5d636c, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.8 }); knobMat.clippingPlanes = [clip]; mats.push(knobMat);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(sw * 0.42, 24, 16), knobMat); knob.scale.z = 0.55; knob.position.set(sx, sy + sh / 2 - sw / 2, FZ + 0.0045);
    // the back: plain slate grey, nothing on it (it shows when you turn the recorder round)
    const backMat = new THREE.MeshStandardMaterial({ ...env, color: 0x3b4048, roughness: 0.58, metalness: 0.22, envMapIntensity: 0.7 }); backMat.clippingPlanes = [clip]; mats.push(backMat);
    const back = new THREE.Mesh(new THREE.ShapeGeometry(shapeRound(DW - 0.004, DH - 0.004, CR - 0.002), 12), backMat);
    back.rotation.y = Math.PI; back.position.z = -DT / 2 - 0.0004;
    pivot.add(body, glass, icons, btn, btnRing, pill, knob, back);
    pivot.position.y = DH / 2;                        // the bottom edge is the foot
    pivot.traverse(o => { if (o.isMesh) o.renderOrder = o === icons ? -1 : -2; });

    const stand = new THREE.Group(); stand.add(pivot);
    const root = new THREE.Group(); root.add(stand);
    const flip = new THREE.Group(); flip.add(root);   // turned half a turn when the table is seen from its other side
    // where it touches: a tight contact shadow and a faint cool glow on the table
    const blob = (rgba0, rgba1) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
      const g = x.createRadialGradient(128, 32, 0, 128, 32, 128); g.addColorStop(0, rgba0); g.addColorStop(1, rgba1); x.fillStyle = g;
      x.setTransform(1, 0, 0, 0.25, 0, 24); x.beginPath(); x.arc(128, 32, 128, 0, 7); x.fill(); return new THREE.CanvasTexture(c); };
    const shadowMat = new THREE.MeshBasicMaterial({ map: blob('rgba(0,0,0,.85)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false });
    const glowMat = new THREE.MeshBasicMaterial({ map: blob('rgba(90,190,255,.55)', 'rgba(90,190,255,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(DW * 2.1, 0.5), glowMat); glow.position.set(0, 0.02, 0.003); glow.renderOrder = 3;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(DW * 1.35, 0.16), shadowMat); shadow.position.set(0, 0.005, 0.004); shadow.renderOrder = 4;
    root.add(glow, shadow);
    root.visible = false;
    sheet.add(flip);
    return { root, stand, pivot, flip, clip, DH, mats, shadowMat, glowMat, iconMat, FOOT: { x: 0.0, y: 0.03 }, SIZE: 0.56 };
  })();
  if (SATE) document.querySelector('.research__stage')?.classList.add('has-3d');

  /* ---------- Poses ---------- */
  const SHEET_D = 1, HEX_D = (1 / CELLS) * 1.08;   // plane is 1 unit; the centre cell is 1/CELLS of it
  const slots = { hero: '#slot-hero', table: '#slot-table', stack: '#slot-stack', hex: '#slot-hex' };
  for (const k in slots) slots[k] = document.querySelector(slots[k]);
  let W = innerWidth, H = innerHeight;
  const wpp = () => VIEW_H / H;
  function slotPose(el, ref, atY) {               // atY: where the slot would be with the page scrolled to atY
    const r = el.getBoundingClientRect(), top = r.top + (atY == null ? 0 : scrollY - atY);
    return { x: (r.left + r.width / 2 - W / 2) * wpp(), y: -(top + r.height / 2 - H / 2) * wpp(), sc: (r.width * wpp()) / ref };
  }
  // per scene: slot, orientation, separation, hexagon, opacity, softness (out of focus), face strength
  const SCENES = [
    { slot: 'hero', ref: SHEET_D, rx: -0.42, ry: 0.5, rz: 0.12, ex: 0, hex: 0, op: 0.95, soft: 1, face: 0.55 },
    { slot: 'table', ref: SHEET_D * 0.92, rx: -1.25, ry: 0.0, rz: 0.1, ex: 0, hex: 0, op: 1, soft: 0.15, face: 0.7 },
    { slot: 'stack', ref: SHEET_D * 0.62, rx: 0.08, ry: -0.42, rz: 0.03, ex: 0, hex: 0, op: 1, soft: 0.12, face: 0.5 },   // the wall behind Projects
    { slot: 'stack', ref: SHEET_D * 0.62, rx: 0.2, ry: -0.7, rz: 0.06, ex: 0, hex: 0, op: 0, soft: 0.3, face: 0.45 },
    { slot: 'hex', ref: HEX_D, rx: -0.4, ry: 0.5, rz: 0.2, ex: 0, hex: 1, op: 0, soft: 0, face: 0.6 },
    { slot: 'hex', ref: HEX_D, rx: -0.36, ry: 0.5, rz: 0.24, ex: 0, hex: 1, op: 1, soft: 0, face: 0.6 },
  ];
  function pose(i, atY) {
    const S = SCENES[i]; const p = slotPose(slots[S.slot], S.ref, atY);
    if (S.slot === 'stack' && !window.FILM?.pinned) p.sc *= 0.8;
    return { ...S, ...p };
  }

  /* ---------- Pointer ---------- */
  let px = 0, py = 0, tx = 0, ty = 0, mouse = null, pI = 0;
  const raycaster = new THREE.Raycaster(), plane = new THREE.Plane(), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), nrm = new THREE.Vector3();
  if (fine.matches) addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (turn.drag) return;                          // the page's lean holds still while the recorder is being turned
    tx = (e.clientX / W) * 2 - 1; ty = (e.clientY / H) * 2 - 1; mouse = { x: e.clientX, y: e.clientY }; dirty = true;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; tx = ty = 0; dirty = true; });

  /* ---------- The film (wide screens): one camera move from the hero into Research ---------- */
  // The camera is described relative to the sheet (position in sheet units, orientation), and drawn by moving the
  // sheet inversely in front of the fixed camera: the same thing on screen, and the page slots keep working.
  // 0-.10 the sheet wakes up | .10-.35 dolly to the centre cell, which opens | .35-.66 one swing around the cell:
  // the camera dives in, crosses the sheet inside the open cell (the sheet edge-on for an instant), and pulls back
  // under it, always looking at the cell, so the same sheet is on screen the whole time; seen from below it is the
  // Research table | .66-.84 the recorder rises out of the cell | .86-1 the Research text
  const CAM = new THREE.Vector3(0, 0, 60), qI = new THREE.Quaternion();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), eul = new THREE.Euler();
  const mB = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
  const nl = t => { t = clamp(t); return 0.6 * t + 0.4 * smooth(t); };   // near-linear: speed never above 1.2x the average
  const slerpV = (a, b, t, out) => { const an = a.clone().normalize(), bn = b.clone().normalize(), d = clamp(an.dot(bn), -1, 1), w = Math.acos(d);
    if (w < 1e-4) return out.copy(bn); const sw = Math.sin(w); return out.copy(an.multiplyScalar(Math.sin((1 - t) * w) / sw)).add(bn.multiplyScalar(Math.sin(t * w) / sw)); };
  function relCam(pos, quat, sc, outC, outQ) {   // camera position / orientation in the sheet's frame
    outQ.copy(quat).invert(); outC.copy(CAM).sub(pos).applyQuaternion(outQ).divideScalar(sc);
  }
  function lookQ(c, target, out) {               // camera at c looking at target, its right edge kept along the sheet's x
    bz.copy(c).sub(target).normalize();          // camera +z points away from what it looks at
    bx.set(1, 0, 0).addScaledVector(bz, -bz.x).normalize(); by.crossVectors(bz, bx);
    return out.setFromRotationMatrix(mB.makeBasis(bx, by, bz));
  }
  // .35-.48 straight down the cell's axis (looking down, at the light below it): the cell grows past the screen
  // edges and the camera passes the plane in its middle, never near an edge | .48-.66 below the sheet, an orbit
  // around that light: the view turns from down, through level, to up at the underside, which settles into the table
  const D1 = 0.5, GZ = 0.12, ZB = -0.05, UX = 0.42;   // dolly distance; depth of the light; depth when the turn begins; share of the descent
  const vG = new THREE.Vector3();
  function filmPose(fp, H, T, out) {             // H, T: { pos, quat, sc } of the hero sheet and of the table seen from below
    const c0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), cE = new THREE.Vector3(), qE = new THREE.Quaternion();
    relCam(H.pos, H.quat, H.sc, c0, q0); relCam(T.pos, T.quat, T.sc, cE, qE);
    const c = out.c, q = out.q;
    out.u = -1;
    if (fp <= 0.10) { c.copy(c0); q.copy(q0); out.sc = H.sc; }
    else if (fp <= 0.35) {                       // dolly: direction swings onto the cell's axis, distance shrinks at a steady zoom rate
      const t = nl((fp - 0.10) / 0.25);
      slerpV(c0, vA.set(0, 0, 1), t, c).multiplyScalar(Math.exp(lerp(Math.log(c0.length()), Math.log(D1), t)));
      q.copy(q0).slerp(qI, t); out.sc = H.sc;
    } else if (fp < 0.66) {
      const u = (fp - 0.35) / 0.31; out.u = u;
      vG.set(0, 0, -GZ);
      if (u < UX) {                              // the dive: on the axis, looking straight down (at the light)
        const t = u / UX, e = 0.55 * t + 0.45 * t * t;   // speeding up a little into the cell
        c.set(0, 0, lerp(D1, ZB, e)); q.copy(qI);
      } else {                                   // the orbit around the light, radius growing to the table view
        const t0 = (u - UX) / (1 - UX), t = 1 - (1 - t0) * (1 - t0), sy = cE.y >= 0 ? 1 : -1;   // quick out from under the cell, slow settle
        let phE = Math.atan2(cE.z + GZ, Math.abs(cE.y));   // end angle, measured on the camera's side
        const R0 = GZ + ZB, RE = Math.hypot(cE.y, cE.z + GZ);
        // the radius may only grow as the angle drops, so the camera stays a little under the sheet (never back up to it)
        const tr = 1 - Math.pow(1 - t, 2.2), r = Math.exp(lerp(Math.log(R0), Math.log(RE), 0.5 * smooth(t) + 0.5 * tr * tr));   // out from under the cell early
        const ph = Math.min(lerp(Math.PI / 2, phE, Math.pow(t, 0.65)), Math.asin(Math.min(1, R0 / r)));
        c.set(lerp(0, cE.x, smooth(t)), sy * r * Math.cos(ph), -GZ + r * Math.sin(ph));
        lookQ(c, vG, q);
        if (t > 0.55) q.slerp(qE, smooth((t - 0.55) / 0.45));   // settle exactly on the Research framing
        if (t > 0.97) c.lerp(cE, (t - 0.97) / 0.03);
      }
      out.sc = Math.exp(lerp(Math.log(H.sc), Math.log(T.sc), smooth(u)));
    } else { c.copy(cE); q.copy(qE); out.sc = T.sc; }
    return out;
  }
  const FP = { c: new THREE.Vector3(), q: new THREE.Quaternion(), sc: 1, u: -1 };

  /* ---------- Turning the recorder by hand (mouse or finger) ---------- */
  // A transparent box over the recorder's bounds takes the drag. Sideways turns it freely (all the way round),
  // up/down tilts it a little. On release it carries on with the hand's speed and springs back to its rest pose
  // (the same pose the films end on). touch-action: pan-y, so a vertical swipe still scrolls the page.
  const grab = document.createElement('div'); grab.className = 'sate-grab'; grab.setAttribute('aria-hidden', 'true'); document.body.appendChild(grab);
  const turn = { yaw: 0, vy: 0, pitch: 0, vp: 0, ty: 0, drag: false, id: -1, x: 0, y: 0, t: 0, on: false, sway: -1, restSince: -1 };
  grab.addEventListener('pointerdown', e => {
    if (!turn.on) return;
    turn.drag = true; turn.id = e.pointerId; turn.x = e.clientX; turn.y = e.clientY; turn.t = performance.now(); turn.vy = turn.vp = 0; turn.sway = -1;
    grab.setPointerCapture(e.pointerId); grab.classList.add('is-drag'); dirty = true;
  });
  grab.addEventListener('pointermove', e => {
    if (!turn.drag || e.pointerId !== turn.id) return;
    const now = performance.now(), dt = Math.max(8, now - turn.t) / 1000, dx = e.clientX - turn.x, dy = e.clientY - turn.y;
    const k = Math.PI * 2 / 560;                     // a full turn for 560 px of drag
    turn.yaw += dx * k; turn.vy = lerp(turn.vy, dx * k / dt, 0.5);
    turn.pitch = clamp(turn.pitch + dy * 0.004, -0.35, 0.35);   // about +-20 deg
    turn.x = e.clientX; turn.y = e.clientY; turn.t = now; dirty = true;
  });
  const release = e => {
    if (!turn.drag || (e && e.pointerId !== turn.id)) return;
    turn.drag = false; grab.classList.remove('is-drag');
    if (performance.now() - turn.t > 80) turn.vy = 0;  // held still before letting go: no throw
    turn.vy = clamp(turn.vy, -14, 14);
    turn.ty = Math.round((turn.yaw + turn.vy * 0.12) / (Math.PI * 2)) * Math.PI * 2;   // back to the nearest whole turn
    dirty = true;
  };
  addEventListener('film-cut', () => { if (turn.drag) release(); turn.yaw = turn.ty = turn.vy = turn.pitch = turn.vp = 0; turn.sway = -1; dirty = true; });   // a menu jump: rest pose at once
  grab.addEventListener('pointerup', release); grab.addEventListener('pointercancel', release); grab.addEventListener('lostpointercapture', release);
  function stepTurn(dt) {                            // spring (with the throw as its start speed); true while moving
    if (turn.drag) return true;
    const w = 7.5, z = 0.8;                          // settles in about 0.7 s
    turn.vy += (-w * w * (turn.yaw - turn.ty) - 2 * z * w * turn.vy) * dt; turn.yaw += turn.vy * dt;
    turn.vp += (-81 * turn.pitch - 18 * turn.vp) * dt; turn.pitch += turn.vp * dt;
    const moving = Math.abs(turn.yaw - turn.ty) > 1e-4 || Math.abs(turn.vy) > 1e-3 || Math.abs(turn.pitch) > 1e-4 || Math.abs(turn.vp) > 1e-3;
    if (!moving) { turn.yaw = turn.ty = turn.vy = turn.pitch = turn.vp = 0; }
    return moving;
  }
  const box = new THREE.Box3(), corner = new THREE.Vector3();
  function placeGrab() {                             // the recorder's bounds on screen
    box.setFromObject(SATE.pivot);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      const sx = (corner.x + 1) / 2 * W, sy = (1 - corner.y) / 2 * H;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    grab.style.transform = `translate(${x0.toFixed(0)}px, ${y0.toFixed(0)}px)`;
    grab.style.width = (x1 - x0).toFixed(0) + 'px'; grab.style.height = (y1 - y0).toFixed(0) + 'px';
  }
  const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);   // the table, seen from the sheet's other side

  /* ---------- Frame ---------- */
  let dirty = true, lastVersion = -1;
  const t0 = performance.now();
  function size() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    dirty = true;
  }
  addEventListener('resize', size); size();
  // build the recorder's shaders and textures ahead of time (after the opening), so its first frame in the film doesn't stall
  setTimeout(() => (window.requestIdleCallback || (f => f()))(() => {
    const v = SATE.root.visible; SATE.root.visible = true;
    SATE.root.traverse(o => [].concat(o.material || []).forEach(m => ['map', 'bumpMap', 'alphaMap', 'emissiveMap'].forEach(k => m[k] && renderer.initTexture(m[k]))));
    renderer.compile(scene, camera); SATE.root.visible = v;
  }), 2600);

  // the recorder's size on the table: as tall as the photo it replaces, about three quarters of the stage height
  const devScale = () => clamp(0.74 * slots.table.parentElement.getBoundingClientRect().height * wpp() / pose(1).sc, 0.2, SATE.SIZE);
  let lastNow = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dtS = Math.min(0.05, Math.max(0, (now - (lastNow || now)) / 1000)); lastNow = now;
    const turning = SATE ? stepTurn(dtS) || turn.sway >= 0 || (turn.on && !turn.swayed) : false;
    if (turning) dirty = true;
    const F = window.FILM || { s: 0, version: 0 };
    const t = (now - t0) / 1000;
    const intro = reduce.matches ? 1 : smooth((t - 0.4) / 0.6);
    const sweepT = reduce.matches ? 1 : smooth((t - 0.5) / 1.6);
    const introRunning = !reduce.matches && t < 2.3;
    const easing = Math.abs(px - tx) > 0.0005 || Math.abs(py - ty) > 0.0005 || Math.abs(pI - (mouse ? 1 : 0)) > 0.01;
    if (!(dirty || introRunning || easing || F.version !== lastVersion)) return;
    dirty = false; lastVersion = F.version;

    const s = clamp(F.s, 0, SCENES.length - 1);
    const i = Math.min(Math.floor(s), SCENES.length - 2), f = smooth(s - i);
    const inB = !!(F.filmOn && F.film2Playing), f2 = inB ? clamp(F.film2) : 0;
    // film B: Research's table and the Projects wall, each where it stands when the page rests at its end
    const a = inB && i === 1 ? pose(1, F.filmY1) : pose(i), b = inB && i === 1 ? pose(2, F.filmY2) : pose(i + 1);
    const P = {}; for (const k of ['x', 'y', 'sc', 'rx', 'ry', 'rz', 'ex', 'hex', 'op', 'soft', 'face']) P[k] = lerp(a[k], b[k], f);
    // film C (Projects -> Awards): the wall tightens into the certificate slab's rim, then hands over to it
    const inC = !!(F.filmOn && F.film3Playing), f3 = inC ? clamp(F.film3) : 0;
    const crystal = inC ? smooth((f3 - 0.2) / 0.45) : 0, rimOn = inC ? smooth((f3 - 0.42) / 0.26) : 0;
    let rimHalfY = 0.33;
    if (inC) {
      const A = pose(2, F.filmY2), card = document.querySelector('.slab.is-on .slab__card');
      const r = card.getBoundingClientRect(), top = r.top + scrollY - F.filmY3;
      const Rm = { x: (r.left + r.width / 2 - W / 2) * wpp(), y: -(top + r.height / 2 - H / 2) * wpp(), sc: (r.width * wpp()) / 0.92, rx: 0, ry: -0.19, rz: 0 };
      rimHalfY = 0.46 * r.height / r.width;
      const u = nl((f3 - 0.18) / 0.5);
      for (const k of ['x', 'y', 'rx', 'ry', 'rz']) P[k] = lerp(A[k], Rm[k], u);
      P.sc = Math.exp(lerp(Math.log(A.sc), Math.log(Rm.sc), u));
      P.ex = 0; P.hex = 0; P.op = 1 - smooth((f3 - 0.74) / 0.14);
      P.soft = lerp(A.soft, 0, u); P.face = lerp(A.face, 0.25, u);
    }
    if (!reduce.matches && fine.matches) { px = lerp(px, tx, 0.08); py = lerp(py, ty, 0.08); } else { px = py = 0; }
    const tilt = s < 1.5 ? 0.6 : 0.3;
    const fp = F.filmOn ? clamp(F.film ?? 1) : 1, inFilm = !!(F.filmOn && F.filmPlaying);
    let flipped = false;
    if (inFilm) {
      const h = pose(0, 0), tb = pose(1, F.filmY1), still = 1 - nl(fp / 0.1);   // the pointer tilt fades as the film starts
      // the end of the film IS the resting Research state: same table pose (pointer tilt included), same light,
      // same softness, all reached before the last frame, so nothing moves when the film hands over
      const rest = smooth((fp - 0.66) / 0.24), tT = 0.6;   // tilt at s = 1 (s < 1.5)
      const Hp = { pos: vA.set(h.x, h.y, 0).clone(), quat: qA.setFromEuler(eul.set(h.rx + py * 0.06 * tilt * still, h.ry + px * 0.1 * tilt * still, h.rz)).clone(), sc: h.sc * lerp(0.96, 1, intro) };
      const Tp = { pos: vB.set(tb.x, tb.y, 0).clone(), quat: qB.setFromEuler(eul.set(tb.rx + py * 0.06 * tT * rest, tb.ry + px * 0.1 * tT * rest, tb.rz)).clone().multiply(qFlip), sc: tb.sc };
      filmPose(fp, Hp, Tp, FP);
      flipped = FP.c.z < 0;                      // the camera is on the far side of the sheet
      sheet.quaternion.copy(FP.q).invert();
      sheet.position.copy(FP.c).applyQuaternion(sheet.quaternion).multiplyScalar(-FP.sc).add(CAM);
      sheet.scale.setScalar(FP.sc);
      P.soft = Math.max(1 - smooth(fp / 0.22), SCENES[1].soft * rest); P.op = 1; P.ex = 0; P.hex = 0; P.face = lerp(SCENES[0].face, SCENES[1].face, smooth(fp / 0.6));
    } else {
    sheet.position.set(P.x, P.y, 0);
    sheet.rotation.set(P.rx + py * 0.06 * tilt, P.ry + px * 0.1 * tilt, P.rz);
    sheet.scale.setScalar(Math.max(0.0001, P.sc * lerp(0.96, 1, intro)));
    }
    // film uniforms: glow on waking, focus on the centre cell, the cell open from the dolly until the recorder stands
    const wake = inFilm ? smooth(fp / 0.12) : 0;
    const glow = inFilm ? lerp(0.55 * wake, 0.8, smooth((fp - 0.38) / 0.08)) * (1 - smooth((fp - 0.6) / 0.12)) : 0;   // edges glow brightest through the swing
    const focus = inFilm ? smooth((fp - 0.15) / 0.2) * (1 - smooth((fp - 0.38) / 0.1)) : 0;   // the other cells come back before the swing
    const holeOpen = inFilm ? smooth((fp - 0.22) / 0.1) * (1 - smooth((fp - 0.68) / 0.03)) : 0;   // the cell the camera dives through
    // the aperture the recorder passes through: open (iris) -> rise / sink -> shut around its foot
    // A: open .60-.68, rise .68-.82, shut .82-.92 | B: open 0-.08, sink .08-.27, shut .27-.36 | phones / no film: with the scroll
    const apOpen = inFilm ? smooth((fp - 0.60) / 0.08) * (1 - smooth((fp - 0.82) / 0.10))
      : inB ? smooth(f2 / 0.08) * (1 - smooth((f2 - 0.27) / 0.09))
      : SATE ? smooth((s - 0.33) / 0.1) * (1 - smooth((s - 0.95) / 0.05)) : 0;
    const ripR = inB ? lerp(0, 0.8, clamp((f2 - 0.2) / 0.6)) : 0, ripA = inB ? smooth((f2 - 0.18) / 0.06) * (1 - smooth((f2 - 0.66) / 0.24)) : 0;

    // the light: crosses the sheet once at the start, then moves with the scroll
    let lx = lerp(-0.85, -0.12, sweepT) + Math.sin(s * 2.1) * 0.22 + px * 0.08;
    let ly = lerp(0.3, 0.14, sweepT) - Math.cos(s * 1.7) * 0.06 - py * 0.06;
    const onWall = clamp(1 - Math.abs(s - 2));   // Projects: the light drifts across the wall as the projects change
    lx += onWall * ((F.k ?? 0) - 1) * 0.16;
    const lx0 = lx, ly0 = ly;                    // where the light rests at Research (no film)
    if (inFilm) {                                // a light crosses the sheet as you start, then settles on the centre cell
      const sw = fp / 0.15, home = smooth((fp - 0.15) / 0.15);
      lx = lerp(fp < 0.15 ? lerp(lx, 0.7, sw) : 0.7, 0, home); ly = lerp(ly, 0, home);
      const cross = clamp((fp - 0.48) / 0.18);       // after the crossing a light sweeps over the underside
      if (fp > 0.48) { lx = lerp(-0.45, 0.25, cross); ly = lerp(-0.1, -0.2, cross) ; }
      const rest = smooth((fp - 0.66) / 0.24); lx = lerp(lx, lx0, rest); ly = lerp(ly, ly0, rest);
    }
    const gW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gW')) || 0.3;

    // pointer light, hero only
    pI = lerp(pI, mouse && s < 0.6 && fp < 0.08 && !reduce.matches ? 1 : 0, 0.12);
    if (pI > 0.01 && mouse) {
      sheet.updateMatrixWorld(true);
      ndc.set((mouse.x / W) * 2 - 1, -(mouse.y / H) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      nrm.set(0, 0, 1).applyQuaternion(FRONT.getWorldQuaternion(tmpQ));
      plane.setFromNormalAndCoplanarPoint(nrm, FRONT.getWorldPosition(tmpV));
      if (raycaster.ray.intersectPlane(plane, hit)) { FRONT.worldToLocal(hit); FRONT.material.uniforms.uPointer.value.set(hit.x, hit.y); }
    }

    // the recorder: only around Research; stands on the front sheet, upright to it, and turns a few degrees
    // film: it rises out of the open cell (.66-.84); elsewhere (phones) it rises as Research arrives
    const rise = inFilm ? nl((fp - 0.68) / 0.14) : inB ? 1 - nl((f2 - 0.08) / 0.19) : nl((s - 0.45) / 0.5);   // B: back down through the opening
    const devOp = !SATE ? 0 : inFilm ? (fp > 0.66 ? 1 : 0) : inB ? (rise > 0 ? 1 : 0) : (s <= 1 ? (s > 0.3 ? 1 : 0) : 1 - smooth((s - 1.18) / 0.32));
    const devL = inB ? 1 - smooth(f2 / 0.4) : devOp;   // how much the light gathers at the recorder's foot
    const footX = SATE ? SATE.FOOT.x : 0, footY = SATE ? SATE.FOOT.y : 0;
    if (SATE) {
      SATE.root.visible = devOp > 0.002 && rise > 0.001;
      if (!SATE.root.visible) { turn.on = false; turn.swayed = false; turn.restSince = -1; grab.style.display = 'none'; if (turn.drag) release(); }
      if (SATE.root.visible) {
        const rp = smooth(clamp(F.research ?? 0.5));
        SATE.flip.rotation.set(flipped ? Math.PI : 0, 0, 0);
        SATE.root.position.set(footX, footY, 0.0005);
        // as tall as the photo it replaces: about three quarters of the stage height, whatever the window shape
        SATE.root.scale.setScalar(devScale());
        // one small sway once it has come to rest: the only sign that it can be turned
        let sway = 0;
        if (turn.sway >= 0) { const u = (now - turn.sway) / 1400; if (u >= 1) turn.sway = -1; else if (u > 0) sway = 0.1 * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI); }
        SATE.root.rotation.set(0, 0, lerp(0.46, 0.22, rp) + (1 - rise) * 0.18 + px * 0.05 + turn.yaw + sway);   // yaw about the table's normal (+ the hand's turn)
        SATE.pivot.position.y = SATE.DH / 2 - (1 - rise) * SATE.DH * 1.03;
        sheet.updateMatrixWorld(true);                                      // the clip plane is the table, facing up
        SATE.root.getWorldPosition(tmpV); nrm.set(0, 0, 1).applyQuaternion(SATE.root.getWorldQuaternion(tmpQ));
        SATE.clip.setFromNormalAndCoplanarPoint(nrm, tmpV);
        SATE.stand.rotation.set(Math.PI / 2 - lerp(0.09, 0.04, rp) - turn.pitch, 0, 0);   // upright on the table, leaning back a little
        const solid = devOp > 0.995;
        SATE.mats.forEach(m => { m.opacity = devOp; m.depthWrite = m === SATE.iconMat ? false : solid; });
        // the hand can turn it only while it stands still at Research (never during a film)
        const resting = !inFilm && !inB && devOp > 0.995 && rise > 0.995 && !reduce.matches;
        if (resting && !turn.on) { turn.restSince = now; }
        if (resting && turn.restSince >= 0 && now - turn.restSince > 900 && !turn.swayed) { turn.sway = now; turn.swayed = true; }
        turn.on = resting; grab.style.display = resting ? 'block' : 'none';
        if (resting) placeGrab();
        SATE.shadowMat.opacity = devOp * rise; SATE.glowMat.opacity = devOp * (0.8 + 1.2 * Math.sin(Math.PI * rise) * (inFilm ? 1 : 0.5));
      }
    }
    const side = flipped ? -1 : 1;
    const apS = SATE ? devScale() : 0.4, apRot = lerp(0.46, 0.22, smooth(clamp(F.research ?? 0.5))) + 0.09;
    const apA = 0.315 * apS * 1.08 + 0.115, apB = 0.05 * apS + 0.115;
    // the light below the cell during the dive and the orbit
    const portalO = inFilm && FP.u >= 0 ? smooth(FP.u / 0.25) * (1 - smooth((FP.u - 0.72) / 0.2)) * 0.42 : 0;
    portal.visible = portalO > 0.001;
    if (portal.visible) {
      portal.position.set(0, 0, -GZ); portal.scale.setScalar(Math.min(0.16, 0.55 * FP.c.distanceTo(vG.set(0, 0, -GZ))));   // a soft spot, never filling the frame
      sheet.updateMatrixWorld(true); portal.quaternion.copy(sheet.quaternion).invert();   // faces the camera (which looks along -z)
      portal.renderOrder = flipped ? 5 : 1; portalMat.uniforms.uO.value = portalO;
    }
    // the film shows ONE sheet: the two faint sheets behind it are hidden throughout, and only come back as
    // the stack separates for Projects
    LAYERS.forEach((m, l) => {
      const U = m.material.uniforms;
      m.position.z = side * (l - 2) * (0.012 + P.ex * 0.16) * (1 - P.hex);   // the back sheets stay on the far side
      m.position.x = side * (l - 2) * 0.012 * (1 - P.ex) * (1 - P.hex);   // a hint of thickness at rest
      const back = l < 2;
      U.uOpacity.value = back ? 0 : 1 - P.hex;   // one sheet only (the two behind are retired); at Contact the solid tile takes over
      m.visible = !back;
      U.uFlipY.value = side;
      const nearOn = inFilm && fp > 0.36 && fp < 0.68, sc = sheet.scale.x;
      U.uGraze.value = nearOn ? (FP.u >= 0 && FP.u < UX + 0.1 ? 0.25 : 0.8) : 0;
      if (nearOn) U.uNear.value.set(0.06 * sc, 0.45 * sc, 0.12 * sc, 0.3 * sc); else U.uNear.value.set(-2, -1, -2, -1); U.uGlow.value = glow; U.uFocus.value = focus; U.uHole.value = l === 2 ? holeOpen : 0;
      U.uRip.value.set(ripR, ripA);
      U.uAp.value.set(footX, footY, apOpen * 1.35, apOpen * (inFilm || inB ? 1 : 0.6)); U.uApAx.value.set(apA, apB, apRot); U.uRim.value = rimOn; U.uSilver.value = crystal; U.uRimHalf.value.set(0.46, rimHalfY);
      U.uScale.value = CELLS * (1 + 1.5 * crystal);   // C: the cells tighten U.uSoft.value = P.soft; U.uHex.value = P.hex; U.uFace.value = P.face * (back ? 0.6 : 1);
      U.uLight.value.set(lerp(lx, footX, devL * 0.8), lerp(ly, footY - 0.03, devL * 0.8)); U.uLightI.value = 1;
      U.uWarm.value = 0.15 + gW * 0.6 + 0.35 * wake * (1 - smooth((fp - 0.3) / 0.2));
      U.uPointerI.value = l === 2 ? pI * 0.9 : 0;
    });

    // the tile: sits on the hexagon slot, turns slowly with the scroll and a little toward the pointer
    tile.visible = P.hex > 0.01;
    if (tile.visible) {
      const tp = slotPose(slots.hex, 2.25);
      tile.position.set(tp.x, tp.y, 0); tile.scale.setScalar(tp.sc * lerp(0.85, 1, P.hex));
      tile.rotation.set(-0.42 + py * 0.12, 0.55 + (s - 5) * 0.9 + px * 0.25, 0.08);
      tileMat.opacity = P.hex; rimMat.opacity = P.hex * 0.95; grooveMat.opacity = P.hex * 0.35;
    }
    const op = P.op * intro;
    canvas.style.opacity = op.toFixed(3);
    // the sheet is out of focus behind the portrait, sharpening as it becomes the table
    const soften = inFilm ? 1 - smooth(fp / 0.12) : s < 1 ? 1 - smooth(s / 0.9) : 0;
    canvas.style.filter = soften > 0.002 ? `blur(${(soften * (small.matches ? 1.5 : 2.5)).toFixed(2)}px)` : '';
    if (op > 0.001) renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  window.__film = () => ({ c: FP.c.toArray(), u: FP.u, sc: FP.sc, near: camera.near, right: new THREE.Vector3(1, 0, 0).applyQuaternion(FP.q).toArray(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(FP.q).toArray() });
  window.__apCheck = () => {                       // max sheet coverage over the recorder's slice through the table (0 = clear)
    if (!SATE || !SATE.root.visible) return null;
    const U = FRONT.material.uniforms, sideY = U.uFlipY.value, sc = U.uScale.value, [cx, cy, open] = U.uAp.value.toArray(), [ax, ay, rot] = U.uApAx.value.toArray();
    const inv = new THREE.Matrix4().copy(FRONT.matrixWorld).invert(), pts = [], a = new THREE.Vector3(), b = new THREE.Vector3();
    SATE.pivot.updateMatrixWorld(true);
    SATE.pivot.traverse(o => {
      if (!o.isMesh) return; const pos = o.geometry.attributes.position, idx = o.geometry.index, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const n = idx ? idx.count : pos.count, vi = k => idx ? idx.getX(k) : k;
      for (let t = 0; t < n; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
        a.fromBufferAttribute(pos, vi(t + i)).applyMatrix4(m); b.fromBufferAttribute(pos, vi(t + j)).applyMatrix4(m);
        if ((a.z > 0) !== (b.z > 0)) { const k = a.z / (a.z - b.z); pts.push([a.x + (b.x - a.x) * k, (a.y + (b.y - a.y) * k) * sideY]); }
      }
    });
    if (!pts.length) return { n: 0, cover: 0 };
    const hexDist = (x, y) => { x = Math.abs(x); y = Math.abs(y); return Math.max(x * 0.5 + y * 0.8660254, x); };
    const fl = Math.floor, Sx = 1, Sy = 1.7320508;
    let cover = 0, worst = null, minOc = 1, maxEc = 0;
    for (const [qx, qy] of pts) {
      const ux = qx * sc + 0.5, uy = qy * sc + 0.8660254;
      const h1x = fl(ux / Sx) + 0.5, h1y = fl(uy / Sy) + 0.5, h2x = fl((ux - 0.5) / Sx) + 0.5, h2y = fl((uy - 1) / Sy) + 0.5;
      const ax1 = ux - h1x * Sx, ay1 = uy - h1y * Sy, ax2 = ux - (h2x + 0.5) * Sx, ay2 = uy - (h2y + 0.5) * Sy;
      const first = ax1 * ax1 + ay1 * ay1 < ax2 * ax2 + ay2 * ay2, hx = first ? ax1 : ax2, hy = first ? ay1 : ay2;
      const ccx = qx - hx / sc - cx, ccy = qy - hy / sc - cy, cr = Math.cos(rot), sr = Math.sin(rot);
      const ec = Math.hypot((ccx * cr + ccy * sr) / ax, (-ccx * sr + ccy * cr) / ay), oc = clamp((open - ec) / 0.35);
      const gone = smooth((oc - 0.8) / 0.2); let c = 0; minOc = Math.min(minOc, oc); maxEc = Math.max(maxEc, ec);
      if (gone < 1) { const hzw = first ? [h1x, h1y] : [h2x, h2y + 0.5], tw = oc * 1.047 * ((((hzw[0] + hzw[1]) * 0.5) % 1 + 1) % 1 < 0.25 ? 1 : -1);
        const px2 = Math.cos(tw) * hx - Math.sin(tw) * hy, py2 = Math.sin(tw) * hx + Math.cos(tw) * hy, d = 0.5 * (1 - oc) - hexDist(px2, py2);
        c = (1 - gone) * (d > -0.03 ? 1 : 0); }   // inside the shrunk cell or on its edge line
      if (c > cover) { cover = c; worst = [qx, qy, oc]; }
    }
    return { n: pts.length, cover, worst, open, minOc, maxEc };
  };
}
