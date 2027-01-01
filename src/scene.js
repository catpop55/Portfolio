/* ============================================================
   Catalin Pop — Fondo 3D: "una mente que absorbe conocimiento"
   Three.js + GLSL propio + EffectComposer

   Estructura:
     1. CONFIG
     2. Utilidades y ruido simplex
     3. Cerebro procedural (nube de puntos + sinapsis)
     4. Atlas de glifos (letras, números, código)
     5. Chunks GLSL compartidos
     6. Escena: cerebro, aura, caracteres, estelas, postproceso
     7. Interacción (ratón, tacto, scroll, giroscopio)
     8. Layout / resize
     9. Bucle principal
   ============================================================ */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ------------------------------------------------------------
   1. CONFIG — todo lo ajustable vive aquí
   ------------------------------------------------------------ */
const CONFIG = {
  colors: {
    bg: 0x070912,
    // Estado tranquilo (azul acero / cian suave / gris azulado)
    steel: 0x3a6ea5,
    cyan: 0x5ec8e5,
    mist: 0x8aa0b8,
    // Modo poder (dorado energético)
    gold: 0xffd23f,
    amber: 0xffb800,
    warm: 0xfff2c4,
  },

  // Cerebro: posición desplazada a la derecha y algo al fondo
  brain: {
    position: [5.1, 0.1, -3.6],
    scale: 2.25,
    positionTablet: [2.8, -1.9, -3.6],
    scaleTablet: 1.5,
    positionMobile: [0.9, -3.8, -3.8],
    scaleMobile: 1.05,
    points: 9500,
    pointsLow: 4800,
    pointSize: 0.012, // tamaño de punto en unidades locales
    nodeEvery: 5, // 1 de cada N puntos de la corteza es nodo sináptico
    nodeEveryLow: 8,
    neighbours: 3, // conexiones por nodo
    linkRadius: 0.2,
    longLinks: 130, // conexiones largas (a través del interior)
    spin: 0.1, // rad/s
    breathe: 0.025,
    mouseYaw: 0.4,
    mousePitch: 0.22,
    // La opacidad global del cerebro baja al hacer scroll por debajo del hero
    dimMobile: 0.6,
  },

  // Caracteres que fluyen hacia el cerebro
  chars: {
    count: 2200,
    countLow: 900,
    chars: [
      '0',
      '1',
      'A',
      'B',
      'C',
      'D',
      'E',
      'F',
      '2',
      '3',
      '5',
      '7',
      '9',
      'x',
      'e',
      'n',
      'f',
      'k',
      'z',
    ],
    symbols: [
      '{',
      '}',
      '<',
      '>',
      '/',
      ';',
      '=>',
      '( )',
      '[ ]',
      '</>',
      '&&',
      '||',
      '=',
      '++',
      '$',
      '%',
      '*',
      '!=',
      '0x',
      'FF',
      '1F',
      'A3',
      '#',
      '0b',
    ],
    words: [
      'JS',
      'PHP',
      'SQL',
      'API',
      'HTML',
      'CSS',
      'React',
      'Git',
      'Java',
      'Angular',
      'Spring',
      'MySQL',
      'Node',
      'TS',
      'REST',
      'JSON',
      'Docker',
      'AI',
      'DAW',
      'Linux',
    ],
    mix: { chars: 0.55, symbols: 0.2, words: 0.25 },
    opacity: 0.36, // opacidad base (baja: es un fondo)
    sizeMin: 0.14,
    sizeMax: 0.36,
    spawnRadiusMin: 12,
    spawnRadiusMax: 34,
    swirl: 2.6, // radianes máx. de espiral
    densityCalm: 0.45, // fracción visible en reposo
    densityPower: 1.0, // fracción visible en modo poder
    leftDim: 0.5, // atenúa el lado izquierdo (zona del texto) en escritorio
  },

  // Velocidad de flujo (ciclos por segundo por unidad de "rate")
  flow: {
    normal: 0.12,
    power: 6.5, // multiplicador en modo poder
    scroll: 0.2, // aceleración extra por scroll
  },

  // Estelas largas de hiperespacio (solo se ven en modo poder)
  streaks: { count: 800, countLow: 350 },

  // Modo poder
  power: {
    rise: 5.0, // 1/s al pulsar
    fall: 2.6, // 1/s al soltar (~1.7 s para volver)
    minHold: 0.4, // s mínimos aunque sea un toque corto
    fovOpen: 12, // grados extra de FOV
    shake: 0.045,
    synapseCalm: 0.03,
    synapsePower: 0.6,
  },

  camera: { fov: 60, z: 7, parallax: 0.5, scrollY: 0.9 },

  bloom: { base: 0.5, power: 0.85, radius: 0.55, threshold: 0.9 },
  post: {
    ca: 0.0008,
    caPower: 0.006,
    grain: 0.02,
    vignette: 0.85,
    blurPower: 0.05,
  },

  intro: { assemble: 2.6 }, // s que tarda el cerebro en formarse
  scrollDim: 0.2, // opacidad mínima del fondo al bajar por las secciones
  textOverlayOpacity: 0.72,
};

const canvas = document.getElementById('bg');
const reduceMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches;
const isTouch = window.matchMedia('(hover: none), (pointer: coarse)').matches;

// Expone la opacidad del overlay de texto al CSS
document.documentElement.style.setProperty(
  '--text-overlay-opacity',
  String(CONFIG.textOverlayOpacity),
);

/* ------------------------------------------------------------
   2. Utilidades + ruido simplex 3D
   ------------------------------------------------------------ */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

function makeRng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function makeSimplex(seed) {
  const rnd = makeRng(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const p = new Uint8Array(512);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const g = [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
  ];
  const F3 = 1 / 3;
  const G3 = 1 / 6;
  const corner = (x, y, z, gi) => {
    let t = 0.6 - x * x - y * y - z * z;
    if (t < 0) return 0;
    t *= t;
    const gr = g[gi % 12];
    return t * t * (gr[0] * x + gr[1] * y + gr[2] * z);
  };
  return (x, y, z) => {
    const s = (x + y + z) * F3;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const k = Math.floor(z + s);
    const t = (i + j + k) * G3;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const z0 = z - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 1;
        k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      } else {
        i1 = 0;
        j1 = 0;
        k1 = 1;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      }
    } else if (y0 < z0) {
      i1 = 0;
      j1 = 0;
      k1 = 1;
      i2 = 0;
      j2 = 1;
      k2 = 1;
    } else if (x0 < z0) {
      i1 = 0;
      j1 = 1;
      k1 = 0;
      i2 = 0;
      j2 = 1;
      k2 = 1;
    } else {
      i1 = 0;
      j1 = 1;
      k1 = 0;
      i2 = 1;
      j2 = 1;
      k2 = 0;
    }
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    return (
      32 *
      (corner(x0, y0, z0, p[ii + p[jj + p[kk]]]) +
        corner(
          x0 - i1 + G3,
          y0 - j1 + G3,
          z0 - k1 + G3,
          p[ii + i1 + p[jj + j1 + p[kk + k1]]],
        ) +
        corner(
          x0 - i2 + 2 * G3,
          y0 - j2 + 2 * G3,
          z0 - k2 + 2 * G3,
          p[ii + i2 + p[jj + j2 + p[kk + k2]]],
        ) +
        corner(
          x0 - 1 + 3 * G3,
          y0 - 1 + 3 * G3,
          z0 - 1 + 3 * G3,
          p[ii + 1 + p[jj + 1 + p[kk + 1]]],
        ))
    );
  };
}

/* ------------------------------------------------------------
   3. Cerebro procedural
      - Dos hemisferios con circunvoluciones (surcos de ruido simplex)
      - Cisura central, lóbulo frontal, cerebelo y tronco
      - Nube de puntos + red de conexiones (sinapsis)
   ------------------------------------------------------------ */
const BRAIN_AXES = { x: 0.95, y: 0.88, z: 1.3 };

function buildBrain(lowPower) {
  const rnd = makeRng(20260101);
  const noise = makeSimplex(7);
  const total = lowPower ? CONFIG.brain.pointsLow : CONFIG.brain.points;
  const nCortex = Math.floor(total * 0.82);
  const nCereb = Math.floor(total * 0.14);
  const nStem = total - nCortex - nCereb;

  const pos = new Float32Array(total * 3);
  const seeds = new Float32Array(total * 2);
  const scatter = new Float32Array(total * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));

  function put(i, x, y, z) {
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    seeds[i * 2] = rnd();
    seeds[i * 2 + 1] = rnd();
    // Posición dispersa de la que parte el ensamblado inicial
    const a = rnd() * Math.PI * 2;
    const b = Math.acos(2 * rnd() - 1);
    const r = 2.5 + rnd() * 5.5;
    scatter[i * 3] = Math.sin(b) * Math.cos(a) * r;
    scatter[i * 3 + 1] = Math.cos(b) * r * 0.8;
    scatter[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r;
  }

  // --- Corteza cerebral ---
  for (let i = 0; i < nCortex; i++) {
    const t = (i + 0.5) / nCortex;
    const uy = 1 - 2 * t;
    const rad = Math.sqrt(1 - uy * uy);
    const th = golden * i;
    const ux = Math.cos(th) * rad;
    const uz = Math.sin(th) * rad;

    let x = ux * BRAIN_AXES.x;
    let y = uy * BRAIN_AXES.y;
    let z = uz * BRAIN_AXES.z;

    // Lóbulo frontal más estrecho, occipital redondeado
    const front = smooth(0.2, 1.3, z);
    x *= 1 - 0.17 * front;
    y *= 1 - 0.1 * front;
    // Lóbulo temporal: abultamiento lateral inferior
    const temporal =
      smooth(0.1, -0.5, uy) *
      smooth(0.3, 0.8, Math.abs(ux)) *
      smooth(-0.9, -0.1, z) *
      smooth(0.9, 0.2, z);
    x *= 1 + 0.06 * temporal;
    y -= 0.07 * temporal;

    // Circunvoluciones: surcos a lo largo de los cruces por cero del ruido.
    // Se muestrea con |x| para que ambos hemisferios sean casi simétricos.
    const ax = Math.abs(ux);
    const n1 = noise(ax * 2.7 + 3.1, uy * 2.7, uz * 2.7);
    const n2 = noise(ax * 6.4 + 9.7, uy * 6.4 + 2.2, uz * 6.4);
    const n3 = noise(ax * 13 + 1.3, uy * 13, uz * 13 + 5.5);
    const groove1 = Math.exp(-Math.pow(n1 * 5.2, 2));
    const groove2 = Math.exp(-Math.pow(n2 * 5.6, 2));
    let f = 1 - 0.085 * groove1 - 0.05 * groove2 + 0.018 * n3;
    f *= 1 - Math.pow(rnd(), 3) * 0.06; // grosor de la nube
    x *= f;
    y *= f;
    z *= f;

    // Cisura interhemisférica
    const fis = Math.exp(-Math.pow(x / 0.055, 2)) * smooth(-0.2, 0.45, uy);
    y -= 0.15 * fis;
    x += Math.sign(x || 1) * 0.03 * fis;

    // Base ligeramente aplanada
    if (y < -0.35) y = -0.35 + (y + 0.35) * 0.5;

    put(i, x, y, z);
  }

  // --- Cerebelo (pliegues horizontales finos) ---
  for (let i = 0; i < nCereb; i++) {
    const t = (i + 0.5) / nCereb;
    const uy = 1 - 2 * t;
    const rad = Math.sqrt(1 - uy * uy);
    const th = golden * i;
    let x = Math.cos(th) * rad * 0.58;
    let y = uy * 0.3 - 0.55;
    let z = Math.sin(th) * rad * 0.4 - 0.95;
    const fold = 1 + 0.045 * Math.sin(y * 62 + noise(x * 3, y * 3, z * 3) * 4);
    x *= fold;
    z = (z + 0.95) * fold - 0.95;
    put(nCortex + i, x, y, z);
  }

  // --- Tronco encefálico ---
  for (let i = 0; i < nStem; i++) {
    const t = rnd();
    const a = rnd() * Math.PI * 2;
    const r = 0.13 * (1 - t * 0.35);
    put(
      nCortex + nCereb + i,
      Math.cos(a) * r,
      -0.52 - t * 0.62,
      -0.28 - t * 0.2 + Math.sin(a) * r,
    );
  }

  /* --- Sinapsis: red de conexiones entre nodos cercanos --- */
  const every = lowPower ? CONFIG.brain.nodeEveryLow : CONFIG.brain.nodeEvery;
  const nodes = [];
  for (let i = 0; i < nCortex + nCereb; i += every) nodes.push(i);

  const cell = CONFIG.brain.linkRadius;
  const grid = new Map();
  const keyOf = (x, y, z) =>
    `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  nodes.forEach((pi, ni) => {
    const k = keyOf(pos[pi * 3], pos[pi * 3 + 1], pos[pi * 3 + 2]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(ni);
  });

  const edgeSet = new Set();
  const edges = []; // [nodePointIdxA, nodePointIdxB, long]
  const r2 = cell * cell;
  nodes.forEach((pi, ni) => {
    const px = pos[pi * 3];
    const py = pos[pi * 3 + 1];
    const pz = pos[pi * 3 + 2];
    const cx = Math.floor(px / cell);
    const cy = Math.floor(py / cell);
    const cz = Math.floor(pz / cell);
    const cand = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (const nj of list) {
            if (nj === ni) continue;
            const qj = nodes[nj];
            const ddx = pos[qj * 3] - px;
            const ddy = pos[qj * 3 + 1] - py;
            const ddz = pos[qj * 3 + 2] - pz;
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 < r2) cand.push([d2, nj]);
          }
        }
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (let c = 0; c < Math.min(CONFIG.brain.neighbours, cand.length); c++) {
      const nj = cand[c][1];
      const key = ni < nj ? ni * 100003 + nj : nj * 100003 + ni;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push([pi, nodes[nj], 0]);
    }
  });

  // Conexiones largas que cruzan el interior
  let tries = 0;
  let longs = 0;
  while (longs < CONFIG.brain.longLinks && tries < 4000) {
    tries++;
    const a = nodes[Math.floor(rnd() * nodes.length)];
    const b = nodes[Math.floor(rnd() * nodes.length)];
    const dx = pos[a * 3] - pos[b * 3];
    const dy = pos[a * 3 + 1] - pos[b * 3 + 1];
    const dz = pos[a * 3 + 2] - pos[b * 3 + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > 0.55 && d < 1.3) {
      edges.push([a, b, 1]);
      longs++;
    }
  }

  const ec = edges.length * 2;
  const ePos = new Float32Array(ec * 3);
  const eScatter = new Float32Array(ec * 3);
  const eT = new Float32Array(ec);
  const eSeed = new Float32Array(ec);
  const eNode = new Float32Array(ec);
  const eMid = new Float32Array(ec * 3);
  const eLong = new Float32Array(ec);
  edges.forEach(([a, b, lng], e) => {
    const es = rnd();
    const mx = (pos[a * 3] + pos[b * 3]) / 2;
    const my = (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2;
    const mz = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
    [a, b].forEach((pi, k) => {
      const v = e * 2 + k;
      ePos.set([pos[pi * 3], pos[pi * 3 + 1], pos[pi * 3 + 2]], v * 3);
      eScatter.set(
        [scatter[pi * 3], scatter[pi * 3 + 1], scatter[pi * 3 + 2]],
        v * 3,
      );
      eT[v] = k;
      eSeed[v] = es;
      eNode[v] = seeds[pi * 2];
      eMid.set([mx, my, mz], v * 3);
      eLong[v] = lng;
    });
  });

  return {
    total,
    pos,
    seeds,
    scatter,
    edgeCount: edges.length,
    ePos,
    eScatter,
    eT,
    eSeed,
    eNode,
    eMid,
    eLong,
  };
}

/* ------------------------------------------------------------
   4. Atlas de glifos — letras, números, símbolos y palabras tech
      Un único canvas con celdas 256x128; se pinta en blanco y el
      color lo pone el shader.
   ------------------------------------------------------------ */
const ATLAS_COLS = 4;
const CELL_W = 256;
const CELL_H = 128;

function buildGlyphAtlas() {
  const list = [
    ...new Set([
      ...CONFIG.chars.chars,
      ...CONFIG.chars.symbols,
      ...CONFIG.chars.words,
    ]),
  ];
  const rows = Math.ceil(list.length / ATLAS_COLS);
  const cv = document.createElement('canvas');
  cv.width = ATLAS_COLS * CELL_W;
  cv.height = rows * CELL_H;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;

  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    list.forEach((text, i) => {
      const cx = (i % ATLAS_COLS) * CELL_W + CELL_W / 2;
      const cy = Math.floor(i / ATLAS_COLS) * CELL_H + CELL_H / 2;
      let size = 86;
      ctx.font = `700 ${size}px 'JetBrains Mono', 'Courier New', monospace`;
      const w = ctx.measureText(text).width;
      if (w > CELL_W * 0.86) {
        size = Math.floor((size * CELL_W * 0.86) / w);
        ctx.font = `700 ${size}px 'JetBrains Mono', 'Courier New', monospace`;
      }
      ctx.fillText(text, cx, cy + 4);
    });
    tex.needsUpdate = true;
  }
  draw();
  // Repinta cuando JetBrains Mono ya esté cargada
  if (document.fonts && document.fonts.load) {
    document.fonts
      .load("700 40px 'JetBrains Mono'")
      .then(draw)
      .catch(() => {});
  }

  const index = new Map(list.map((t, i) => [t, i]));
  return { tex, rows, index };
}

/* ------------------------------------------------------------
   5. Chunks GLSL compartidos
   ------------------------------------------------------------ */
const IMPACTS = 24;

const GLSL_COMMON = /* glsl */ `
  float hash11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
`;

// Destellos de absorción sobre la superficie + ondas de energía (modo poder)
const GLSL_FLARE = /* glsl */ `
  #define IMP ${IMPACTS}
  uniform vec4 uImp[IMP];
  uniform float uTime;
  uniform float uPower;

  float flareAt(vec3 p){
    float f = 0.0;
    for (int i = 0; i < IMP; i++) {
      float age = uTime - uImp[i].w;
      if (age < 0.0 || age > 1.7) continue;
      float d = distance(p, uImp[i].xyz);
      float core = exp(-d * d * 42.0) * exp(-age * 5.0);
      float front = exp(-pow((d - age * 1.15) * 7.0, 2.0)) * exp(-age * 2.3) * 0.75;
      f += core * 1.7 + front;
    }
    return f;
  }

  float waveShell(vec3 p){
    float r = length(p * vec3(0.92, 1.1, 0.72));
    float w = 0.0;
    for (int i = 0; i < 3; i++) {
      float ph = fract(uTime * 0.55 + float(i) / 3.0);
      w += exp(-pow((r - ph * 2.4) * 6.0, 2.0)) * (1.0 - ph);
    }
    return w * uPower;
  }
`;

// Ensamblado inicial: de partículas dispersas al cerebro
const GLSL_ASSEMBLE = /* glsl */ `
  uniform float uAssemble;
  vec3 assemble(vec3 pos, vec3 scat, float seed, out float a){
    a = clamp((uAssemble - seed * 0.42) / 0.58, 0.0, 1.0);
    a = a * a * (3.0 - 2.0 * a);
    float ang = (1.0 - a) * 2.6;
    float c = cos(ang), s = sin(ang);
    vec3 sc = vec3(scat.x * c - scat.z * s, scat.y, scat.x * s + scat.z * c);
    return mix(sc, pos, a);
  }
`;

// Trayectoria curva (espiral) hacia el cerebro, acelerando al acercarse
const GLSL_TRAJ = /* glsl */ `
  uniform float uSwirl;
  vec3 trajectory(float p, vec3 start, vec3 target, float swirl){
    float r = 1.0 - pow(p, 1.9);
    vec3 d = start - target;
    float ang = swirl * uSwirl * r;
    float c = cos(ang), s = sin(ang);
    d.xy = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
    return target + d * r;
  }
`;

/* ============================================================
   6. ESCENA
   ============================================================ */
function createScene() {
  if (!canvas) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    document.body.classList.add('no-webgl');
    return null;
  }

  const isMobile = window.innerWidth <= 760 || isTouch;
  const lowPower =
    isMobile ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);

  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(CONFIG.colors.bg, 1);
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CONFIG.colors.bg);

  const camera = new THREE.PerspectiveCamera(
    CONFIG.camera.fov,
    window.innerWidth / window.innerHeight,
    0.1,
    260,
  );
  camera.position.set(0, 0, CONFIG.camera.z);

  const col = (hex) => new THREE.Color(hex);

  // Uniforms compartidos entre materiales (se actualizan una vez por frame)
  const shared = {
    uTime: { value: 0 },
    uSynT: { value: 0 },
    uPower: { value: 0 },
    uAssemble: { value: 0 },
    uDim: { value: 1 },
    uImp: {
      value: Array.from(
        { length: IMPACTS },
        () => new THREE.Vector4(0, 0, 0, -100),
      ),
    },
    uSteel: { value: col(CONFIG.colors.steel) },
    uCyan: { value: col(CONFIG.colors.cyan) },
    uMist: { value: col(CONFIG.colors.mist) },
    uGold: { value: col(CONFIG.colors.gold) },
    uAmber: { value: col(CONFIG.colors.amber) },
    uWarm: { value: col(CONFIG.colors.warm) },
  };

  /* ----------------------------------------------------------
     CEREBRO — grupo + nube de puntos + sinapsis
     ---------------------------------------------------------- */
  const brainData = buildBrain(lowPower);
  const brain = new THREE.Group();
  scene.add(brain);

  const brainUniforms = {
    uCenterZ: { value: -10 },
    uBrainScale: { value: 1 },
    uHeightPx: { value: window.innerHeight * dpr },
    uSizeW: { value: CONFIG.brain.pointSize },
    uMinPx: { value: dpr },
    uSynapse: { value: CONFIG.power.synapseCalm },
  };

  const brainVertCommon = /* glsl */ `
    uniform float uCenterZ;
    uniform float uBrainScale;
    uniform float uDim;
    ${GLSL_COMMON}
    ${GLSL_FLARE}
    ${GLSL_ASSEMBLE}
  `;

  // --- Puntos ---
  const ptsGeo = new THREE.BufferGeometry();
  ptsGeo.setAttribute('position', new THREE.BufferAttribute(brainData.pos, 3));
  ptsGeo.setAttribute('aSeed', new THREE.BufferAttribute(brainData.seeds, 2));
  ptsGeo.setAttribute(
    'aScatter',
    new THREE.BufferAttribute(brainData.scatter, 3),
  );
  ptsGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);

  const points = new THREE.Points(
    ptsGeo,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, ...brainUniforms },
      vertexShader: /* glsl */ `
        ${brainVertCommon}
        uniform float uHeightPx;
        uniform float uSizeW;
        uniform float uMinPx;
        uniform vec3 uSteel;
        uniform vec3 uCyan;
        uniform vec3 uMist;
        uniform vec3 uGold;
        uniform vec3 uAmber;
        uniform vec3 uWarm;
        attribute vec2 aSeed;
        attribute vec3 aScatter;
        varying vec3 vCol;
        varying float vAlpha;

        void main(){
          float a;
          vec3 p = assemble(position, aScatter, aSeed.x, a);

          float fl = flareAt(p) * a + waveShell(p) * a;
          vec3 cool = mix(mix(uSteel, uMist, aSeed.x), uCyan, aSeed.y * aSeed.y * 0.55);
          vec3 gold = mix(uAmber, uGold, aSeed.x);
          vec3 base = mix(cool * 0.62, gold * 0.5, uPower);
          vec3 hot = mix(uCyan * 1.7, uWarm * 1.15, uPower);
          vCol = base * (1.0 + uPower * 0.2) + hot * fl;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float depthRel = clamp((mv.z - uCenterZ) / (uBrainScale * 1.4) * 0.5 + 0.5, 0.0, 1.0);
          float tw = 0.82 + 0.18 * sin(uTime * 1.3 + aSeed.y * 40.0);
          vAlpha = (0.5 + 0.4 * aSeed.y) * (0.55 + 0.45 * depthRel) * tw * (0.35 + 0.65 * a) * uDim;

          gl_Position = projectionMatrix * mv;
          float px = uSizeW * (1.0 + fl * 0.8 + uPower * 0.12) * projectionMatrix[1][1] * uHeightPx * 0.5 / gl_Position.w;
          gl_PointSize = max(px, uMinPx);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vAlpha;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.15, d);
          gl_FragColor = vec4(vCol, vAlpha * a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 2;
  brain.add(points);

  // --- Sinapsis (líneas finas con destellos que viajan) ---
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(brainData.ePos, 3),
  );
  edgeGeo.setAttribute(
    'aScatter',
    new THREE.BufferAttribute(brainData.eScatter, 3),
  );
  edgeGeo.setAttribute('aT', new THREE.BufferAttribute(brainData.eT, 1));
  edgeGeo.setAttribute('aSeed', new THREE.BufferAttribute(brainData.eSeed, 1));
  edgeGeo.setAttribute('aNode', new THREE.BufferAttribute(brainData.eNode, 1));
  edgeGeo.setAttribute('aMid', new THREE.BufferAttribute(brainData.eMid, 3));
  edgeGeo.setAttribute('aLong', new THREE.BufferAttribute(brainData.eLong, 1));
  edgeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);

  const edges = new THREE.LineSegments(
    edgeGeo,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, ...brainUniforms },
      vertexShader: /* glsl */ `
        ${brainVertCommon}
        uniform float uSynT;
        uniform float uSynapse;
        attribute vec3 aScatter;
        attribute float aT;
        attribute float aSeed;
        attribute float aNode;
        attribute vec3 aMid;
        attribute float aLong;
        varying float vT;
        varying float vAct;
        varying float vProg;
        varying float vFlare;
        varying float vAlpha;

        void main(){
          float a;
          vec3 p = assemble(position, aScatter, aNode, a);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);

          // Sinapsis aleatorias: un destello recorre la conexión de vez en cuando
          float cycle = uSynT * (0.9 + 0.9 * hash11(aSeed * 31.7)) + aSeed * 13.0;
          float idx = floor(cycle);
          vAct = step(1.0 - uSynapse, hash11(aSeed * 91.7 + idx * 3.1));
          vProg = fract(cycle) * 1.5 - 0.25;
          vT = aT;

          vFlare = flareAt(aMid) * a + waveShell(aMid) * a * 0.8;

          float depthRel = clamp((mv.z - uCenterZ) / (uBrainScale * 1.4) * 0.5 + 0.5, 0.0, 1.0);
          float base = mix(0.12, 0.05, aLong);
          vAlpha = base * (0.5 + 0.5 * depthRel) * smoothstep(0.7, 1.0, uAssemble) * uDim;

          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSteel;
        uniform vec3 uCyan;
        uniform vec3 uGold;
        uniform vec3 uAmber;
        uniform float uPower;
        varying float vT;
        varying float vAct;
        varying float vProg;
        varying float vFlare;
        varying float vAlpha;

        void main(){
          float pulse = vAct * exp(-pow((vT - vProg) * 6.0, 2.0));
          float lit = clamp(pulse + vFlare, 0.0, 1.0);
          vec3 base = mix(uSteel, uAmber, uPower);
          vec3 hot = mix(uCyan, uGold, uPower);
          vec3 c = mix(base, hot, lit) * (1.0 + lit * 1.6 + uPower * 0.15);
          float a = clamp(vAlpha * (1.0 + pulse * 6.0 + vFlare * 4.0) * (1.0 + uPower * 0.35), 0.0, 1.0);
          gl_FragColor = vec4(c, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  edges.frustumCulled = false;
  edges.renderOrder = 1;
  brain.add(edges);

  /* ----------------------------------------------------------
     AURA (modo poder) — halo + ondas de energía en un billboard
     ---------------------------------------------------------- */
  const auraUniforms = {
    uTime: shared.uTime,
    uPower: shared.uPower,
    uBurstT: { value: -100 },
    uGold: shared.uGold,
    uAmber: shared.uAmber,
    uWarm: shared.uWarm,
    uDim: shared.uDim,
  };
  const aura = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        uniform float uBurstT;
        uniform float uDim;
        uniform vec3 uGold;
        uniform vec3 uAmber;
        uniform vec3 uWarm;
        varying vec2 vUv;

        void main(){
          float r = length(vUv);
          float glow = exp(-r * r * 4.2) * 0.26;
          float rings = 0.0;
          for (int i = 0; i < 3; i++) {
            float ph = fract(uTime * 0.6 + float(i) / 3.0);
            float R = 0.2 + ph * 0.8;
            rings += exp(-pow((r - R) * 15.0, 2.0)) * (1.0 - ph) * 0.5;
          }
          float rb = (uTime - uBurstT) * 0.95;
          if (rb > 0.0 && rb < 1.0) {
            rings += exp(-pow((r - rb) * 12.0, 2.0)) * (1.0 - rb) * 0.9;
          }
          vec3 c = mix(uAmber, uGold, smoothstep(0.0, 0.6, glow + rings * 0.5));
          c = mix(c, uWarm, clamp(rings * 0.35, 0.0, 1.0));
          float edge = smoothstep(1.0, 0.82, r);
          float a = (glow + rings * 0.55) * edge * uPower * uDim;
          gl_FragColor = vec4(c, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  aura.frustumCulled = false;
  aura.renderOrder = 0;
  aura.visible = false;
  scene.add(aura);

  /* ----------------------------------------------------------
     CARACTERES — InstancedMesh con atlas de glifos.
     Cada instancia recorre una espiral hacia un punto de la
     superficie del cerebro; el movimiento se calcula en GPU.
     ---------------------------------------------------------- */
  const atlas = buildGlyphAtlas();
  const charCount = lowPower ? CONFIG.chars.countLow : CONFIG.chars.count;
  const rndC = makeRng(424242);

  const pickGlyph = () => {
    const m = CONFIG.chars.mix;
    const r = rndC();
    const pick = (arr) => arr[Math.floor(rndC() * arr.length)];
    if (r < m.chars)
      return rndC() < 0.5
        ? rndC() < 0.5
          ? '0'
          : '1'
        : pick(CONFIG.chars.chars);
    if (r < m.chars + m.symbols) return pick(CONFIG.chars.symbols);
    return pick(CONFIG.chars.words);
  };

  const aStart = new Float32Array(charCount * 3);
  const aTarget = new Float32Array(charCount * 3);
  const aRand = new Float32Array(charCount * 4);
  const aInfo = new Float32Array(charCount * 4);
  const spawnCentre = new THREE.Vector3(3, 0, -3);
  const tmpDir = new THREE.Vector3();

  for (let i = 0; i < charCount; i++) {
    // Origen: cascarón esférico lejano alrededor de la escena
    const th = rndC() * Math.PI * 2;
    const ph = Math.acos(2 * rndC() - 1);
    tmpDir.set(
      Math.sin(ph) * Math.cos(th),
      Math.sin(ph) * Math.sin(th) * 0.8,
      Math.cos(ph),
    );
    const R =
      CONFIG.chars.spawnRadiusMin +
      Math.pow(rndC(), 0.8) *
        (CONFIG.chars.spawnRadiusMax - CONFIG.chars.spawnRadiusMin);
    const sx = spawnCentre.x + tmpDir.x * R;
    const sy = spawnCentre.y + tmpDir.y * R;
    const sz = clamp(spawnCentre.z + tmpDir.z * R, -48, 3.5);
    aStart.set([sx, sy, sz], i * 3);

    // Destino: punto aleatorio de la nube del cerebro (coordenadas locales)
    const pi = Math.floor(rndC() * brainData.total);
    aTarget.set(
      [
        brainData.pos[pi * 3],
        brainData.pos[pi * 3 + 1],
        brainData.pos[pi * 3 + 2],
      ],
      i * 3,
    );

    aRand.set(
      [
        rndC(), // fase
        0.55 + rndC() * 0.75, // ritmo
        (rndC() < 0.5 ? -1 : 1) * (0.45 + rndC() * 0.55), // giro de la espiral
        rndC(), // rango (densidad)
      ],
      i * 4,
    );

    aInfo.set(
      [
        atlas.index.get(pickGlyph()),
        CONFIG.chars.sizeMin +
          Math.pow(rndC(), 1.6) * (CONFIG.chars.sizeMax - CONFIG.chars.sizeMin),
        rndC(), // tinte
        rndC(), // semilla libre
      ],
      i * 4,
    );
  }

  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
      3,
    ),
  );
  quad.setIndex([0, 1, 2, 2, 1, 3]);
  quad.setAttribute('aStart', new THREE.InstancedBufferAttribute(aStart, 3));
  quad.setAttribute('aTarget', new THREE.InstancedBufferAttribute(aTarget, 3));
  quad.setAttribute('aRand', new THREE.InstancedBufferAttribute(aRand, 4));
  quad.setAttribute('aInfo', new THREE.InstancedBufferAttribute(aInfo, 4));
  quad.instanceCount = charCount;
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);

  const flowUniforms = {
    uFlow: { value: 0 },
    uSwirl: { value: CONFIG.chars.swirl },
    uBrainMat: { value: brain.matrixWorld },
    uDensity: { value: CONFIG.chars.densityCalm },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uRepel: { value: 1 },
  };

  const chars = new THREE.Mesh(
    quad,
    new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        ...flowUniforms,
        uAtlas: { value: atlas.tex },
        uRows: { value: atlas.rows },
        uOpacity: { value: CONFIG.chars.opacity },
        uLeftDim: { value: CONFIG.chars.leftDim },
      },
      vertexShader: /* glsl */ `
        ${GLSL_TRAJ}
        uniform float uFlow;
        uniform mat4 uBrainMat;
        uniform float uDensity;
        uniform float uPower;
        uniform float uDim;
        uniform float uRows;
        uniform float uOpacity;
        uniform float uLeftDim;
        uniform vec2 uMouse;
        uniform float uRepel;
        uniform vec3 uSteel;
        uniform vec3 uCyan;
        uniform vec3 uMist;
        uniform vec3 uGold;
        uniform vec3 uAmber;
        attribute vec3 aStart;
        attribute vec3 aTarget;
        attribute vec4 aRand;
        attribute vec4 aInfo;
        varying vec2 vRel;
        varying vec2 vCell;
        varying vec2 vAB;
        varying vec3 vCol;
        varying float vAlpha;
        varying float vTrailLen;
        varying float vTrailK;
        varying float vR;
        varying float vBlur;

        void main(){
          float k = uFlow * aRand.y + aRand.x;
          float p = fract(k);
          float vis = smoothstep(0.0, 0.08, uDensity - aRand.w);

          vec3 tW = (uBrainMat * vec4(aTarget * 0.985, 1.0)).xyz;
          vec3 pos = trajectory(p, aStart, tW, aRand.z);
          float dp = (0.02 + uPower * 0.08) * (0.35 + p * 1.25);
          vec3 prev = trajectory(max(p - dp, 0.0), aStart, tW, aRand.z);

          vec4 mv = viewMatrix * vec4(pos, 1.0);
          vec4 mvPrev = viewMatrix * vec4(prev, 1.0);
          float dist = -mv.z;

          // Tamaño: se encoge al entrar en el cerebro
          float size = aInfo.y * (1.0 - smoothstep(0.78, 1.0, p) * 0.88);
          vec2 dv = mvPrev.xy - mv.xy;
          // Estela corta en reposo; larga y fina en modo poder
          float L = size * (0.5 + 1.6 * p * p + uPower * (5.0 + 12.0 * p));
          vec2 T = dv / max(length(dv), 1e-5);
          vTrailK = 0.3 + 0.3 * uPower;
          vec2 N = vec2(-T.y, T.x);

          // Desvío suave de los caracteres cercanos al cursor
          vec4 c0 = projectionMatrix * mv;
          vec2 ndc0 = c0.xy / max(c0.w, 1e-4);
          vec2 away = ndc0 - uMouse;
          float infl = smoothstep(0.34, 0.0, length(away)) * uRepel;
          vec2 push = normalize(away + vec2(1e-4)) * infl * 0.07 * c0.w;
          mv.xy += push / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);

          float R = size * 1.15;
          float a = mix(-R, R + L, position.x);
          float b = mix(-R, R, position.y);
          vec2 off = T * a + N * b;
          vec4 vp = vec4(mv.xyz, 1.0);
          vp.xy += off;

          vRel = vec2(off.x / (2.0 * size) + 0.5, off.y / size + 0.5);
          float gi = aInfo.x;
          vCell = vec2(mod(gi, ${ATLAS_COLS}.0), uRows - 1.0 - floor(gi / ${ATLAS_COLS}.0));
          vAB = vec2(a, b);
          vTrailLen = L;
          vR = R;

          // Color: azul acero / cian / gris azulado → dorado al entrar en modo poder
          vec3 cool = mix(mix(uSteel, uMist, aInfo.z), uCyan, smoothstep(0.55, 1.0, aInfo.z));
          float goldAmt = clamp(uPower * (0.35 + 0.65 * smoothstep(0.25, 0.9, p)), 0.0, 1.0);
          vec3 gold = mix(uAmber, uGold, aInfo.z);
          vec3 c = mix(cool, gold, goldAmt);
          float entry = p * p * (0.6 + 0.7 * uPower);
          vCol = c * (1.0 + entry);

          // Profundidad: lejanos tenues y algo borrosos; cercanos nítidos
          float nearFade = smoothstep(1.5, 5.0, dist);
          float farFade = 1.0 - smoothstep(24.0, 62.0, dist) * 0.75;
          float life = smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.96, 1.0, p));
          float side = mix(uLeftDim, 1.0, smoothstep(-0.75, 0.2, ndc0.x));
          vAlpha = uOpacity * nearFade * farFade * life * vis * side * uDim;
          vBlur = smoothstep(14.0, 46.0, dist) * 3.0 + smoothstep(5.5, 2.0, dist) * 2.0;

          if (vis < 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          } else {
            gl_Position = projectionMatrix * vp;
          }
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        uniform float uRows;
        varying vec2 vRel;
        varying vec2 vCell;
        varying vec2 vAB;
        varying vec3 vCol;
        varying float vAlpha;
        varying float vTrailLen;
        varying float vTrailK;
        varying float vR;
        varying float vBlur;

        void main(){
          // Se muestrea siempre (derivadas válidas) y se enmascara fuera de la celda
          vec2 uv = (vCell + clamp(vRel, 0.002, 0.998)) / vec2(${ATLAS_COLS}.0, uRows);
          float inside = step(0.0, vRel.x) * step(vRel.x, 1.0) * step(0.0, vRel.y) * step(vRel.y, 1.0);
          float g = texture2D(uAtlas, uv, vBlur).a * inside;
          // Estela tipo cometa detrás del glifo
          float trail = 0.0;
          if (vAB.x > 0.0 && vTrailLen > 0.0001) {
            float u = clamp(vAB.x / (vR + vTrailLen), 0.0, 1.0);
            float w = vR * 0.09;
            trail = exp(-pow(vAB.y / w, 2.0)) * pow(1.0 - u, 1.6);
          }
          float a = max(g, trail * vTrailK) * vAlpha;
          gl_FragColor = vec4(vCol, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  chars.frustumCulled = false;
  chars.renderOrder = 4;
  scene.add(chars);

  /* ----------------------------------------------------------
     ESTELAS DE HIPERESPACIO — líneas largas, solo en modo poder
     ---------------------------------------------------------- */
  const streakCount = lowPower ? CONFIG.streaks.countLow : CONFIG.streaks.count;
  const sStart = new Float32Array(streakCount * 2 * 3);
  const sTarget = new Float32Array(streakCount * 2 * 3);
  const sRand = new Float32Array(streakCount * 2 * 4);
  const sTail = new Float32Array(streakCount * 2);
  const rndS = makeRng(99);
  for (let i = 0; i < streakCount; i++) {
    const th = rndS() * Math.PI * 2;
    const ph = Math.acos(2 * rndS() - 1);
    tmpDir.set(
      Math.sin(ph) * Math.cos(th),
      Math.sin(ph) * Math.sin(th) * 0.8,
      Math.cos(ph),
    );
    const R = 14 + rndS() * 24;
    const st = [
      spawnCentre.x + tmpDir.x * R,
      spawnCentre.y + tmpDir.y * R,
      clamp(spawnCentre.z + tmpDir.z * R, -48, 2),
    ];
    const pi = Math.floor(rndS() * brainData.total);
    const tg = [
      brainData.pos[pi * 3],
      brainData.pos[pi * 3 + 1],
      brainData.pos[pi * 3 + 2],
    ];
    const rr = [
      rndS(),
      0.6 + rndS() * 0.8,
      (rndS() < 0.5 ? -1 : 1) * (0.4 + rndS() * 0.6),
      rndS(),
    ];
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k;
      sStart.set(st, v * 3);
      sTarget.set(tg, v * 3);
      sRand.set(rr, v * 4);
      sTail[v] = k;
    }
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(sStart, 3));
  streakGeo.setAttribute('aTarget', new THREE.BufferAttribute(sTarget, 3));
  streakGeo.setAttribute('aRand', new THREE.BufferAttribute(sRand, 4));
  streakGeo.setAttribute('aTail', new THREE.BufferAttribute(sTail, 1));
  streakGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);

  const streaks = new THREE.LineSegments(
    streakGeo,
    new THREE.ShaderMaterial({
      uniforms: {
        uFlow: flowUniforms.uFlow,
        uSwirl: flowUniforms.uSwirl,
        uBrainMat: flowUniforms.uBrainMat,
        uPower: shared.uPower,
        uDim: shared.uDim,
        uLeftDim: { value: 0.2 },
        uGold: shared.uGold,
        uAmber: shared.uAmber,
        uWarm: shared.uWarm,
      },
      vertexShader: /* glsl */ `
        ${GLSL_TRAJ}
        uniform float uFlow;
        uniform mat4 uBrainMat;
        uniform float uPower;
        uniform float uDim;
        uniform float uLeftDim;
        uniform vec3 uGold;
        uniform vec3 uAmber;
        uniform vec3 uWarm;
        attribute vec3 aTarget;
        attribute vec4 aRand;
        attribute float aTail;
        varying vec3 vCol;
        varying float vAlpha;

        void main(){
          float p = fract(uFlow * aRand.y * 0.9 + aRand.x);
          vec3 tW = (uBrainMat * vec4(aTarget * 0.985, 1.0)).xyz;
          float pp = max(p - aTail * (0.07 + 0.16 * uPower), 0.0);
          vec3 pos = trajectory(pp, position, tW, aRand.z);
          vec4 mv = viewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;

          float dist = -mv.z;
          float life = smoothstep(0.02, 0.18, p) * (1.0 - smoothstep(0.93, 1.0, p));
          float head = 1.0 - aTail * 0.85;
          vCol = mix(uAmber, uWarm, aTail < 0.5 ? 0.45 : 0.0) * (0.8 + uPower);
          vec2 ndcS = gl_Position.xy / max(gl_Position.w, 1e-4);
          float side = mix(uLeftDim, 1.0, smoothstep(-0.7, 0.3, ndcS.x));
          vAlpha = uPower * uPower * 0.1 * life * head * side * smoothstep(1.5, 4.0, dist) * uDim;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vAlpha;
        void main(){ gl_FragColor = vec4(vCol, vAlpha); }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  streaks.frustumCulled = false;
  streaks.renderOrder = 3;
  streaks.visible = false;
  scene.add(streaks);

  /* ----------------------------------------------------------
     POSTPROCESADO — bloom (umbral alto), aberración cromática,
     desenfoque radial en modo poder, viñeta y grano
     ---------------------------------------------------------- */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    CONFIG.bloom.base * (lowPower ? 0.8 : 1),
    CONFIG.bloom.radius,
    CONFIG.bloom.threshold,
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const finalPass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uResolution: {
        value: new THREE.Vector2(
          window.innerWidth * dpr,
          window.innerHeight * dpr,
        ),
      },
      uTime: { value: 0 },
      uPower: { value: 0 },
      uCA: { value: CONFIG.post.ca },
      uGrain: { value: reduceMotion ? 0 : CONFIG.post.grain },
      uVignette: { value: CONFIG.post.vignette },
      uBlur: { value: lowPower ? 0 : CONFIG.post.blurPower },
      uCenter: { value: new THREE.Vector2(0.7, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform vec2 uCenter;
      uniform float uTime;
      uniform float uPower;
      uniform float uCA;
      uniform float uGrain;
      uniform float uVignette;
      uniform float uBlur;
      varying vec2 vUv;

      float rand(vec2 co){
        return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main(){
        vec2 fromC = vUv - uCenter;
        vec2 centered = vUv - 0.5;
        float blur = uBlur * uPower;
        vec3 color = vec3(0.0);

        if (blur > 0.001) {
          for (int i = 0; i < 6; i++) {
            float f = float(i) / 5.0;
            vec2 suv = uCenter + fromC * (1.0 - blur * f);
            color.r += texture2D(tDiffuse, suv + centered * uCA).r;
            color.g += texture2D(tDiffuse, suv).g;
            color.b += texture2D(tDiffuse, suv - centered * uCA).b;
          }
          color /= 6.0;
        } else {
          color.r = texture2D(tDiffuse, vUv + centered * uCA).r;
          color.g = texture2D(tDiffuse, vUv).g;
          color.b = texture2D(tDiffuse, vUv - centered * uCA).b;
        }

        float vig = smoothstep(1.05, 0.35, length(centered));
        color *= mix(1.0, vig, uVignette);

        float g = rand(vUv * uResolution + fract(uTime) * 97.0) - 0.5;
        color += g * uGrain;

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  composer.addPass(finalPass);

  /* ----------------------------------------------------------
     7. INTERACCIÓN
     ---------------------------------------------------------- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const scrollState = { current: 0, target: 0 };
  let holding = false;
  let holdUntil = 0;
  let gyroActive = false;
  let launched = false;
  let launchTime = 0;

  // Buffer circular de impactos (destellos de absorción)
  let impactHead = 0;
  function pushImpact(x, y, z, t) {
    shared.uImp.value[impactHead].set(x, y, z, t);
    impactHead = (impactHead + 1) % IMPACTS;
  }

  function setPointer(clientX, clientY) {
    pointer.tx = (clientX / window.innerWidth) * 2 - 1;
    pointer.ty = -(clientY / window.innerHeight) * 2 + 1;
  }

  function onPointerMove(e) {
    if (gyroActive) return;
    setPointer(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    if (
      e.target &&
      e.target.closest &&
      e.target.closest('a, button, input, textarea, select, .no-pulse')
    ) {
      return;
    }
    setPointer(e.clientX, e.clientY);
    holding = true;
    holdUntil = performance.now() / 1000 + CONFIG.power.minHold;
    // Onda inicial + destellos en la corteza
    auraUniforms.uBurstT.value = shared.uTime.value;
    for (let i = 0; i < 8; i++) {
      const pi = Math.floor(Math.random() * brainData.total);
      pushImpact(
        brainData.pos[pi * 3],
        brainData.pos[pi * 3 + 1],
        brainData.pos[pi * 3 + 2],
        shared.uTime.value,
      );
    }
  }

  function onPointerUp() {
    holding = false;
  }

  function onScroll() {
    scrollState.target = window.scrollY;
  }

  function onOrientation(e) {
    if (e.gamma == null || e.beta == null) return;
    gyroActive = true;
    pointer.tx = clamp(e.gamma / 35, -1, 1);
    pointer.ty = -clamp((e.beta - 45) / 35, -1, 1);
  }

  function requestGyro() {
    if (!isTouch || !window.DeviceOrientationEvent) return;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission()
        .then((s) => {
          if (s === 'granted')
            window.addEventListener('deviceorientation', onOrientation, true);
        })
        .catch(() => {});
    } else {
      window.addEventListener('deviceorientation', onOrientation, true);
    }
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });
  window.addEventListener('blur', onPointerUp);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', layout);
  window.addEventListener('pointerdown', requestGyro, {
    once: true,
    passive: true,
  });

  /* ----------------------------------------------------------
     8. LAYOUT / RESIZE
     ---------------------------------------------------------- */
  const basePos = new THREE.Vector3();
  let baseScale = 1;
  let layoutDim = 1;

  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / h;

    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    finalPass.uniforms.uResolution.value.set(w * dpr, h * dpr);
    brainUniforms.uHeightPx.value = h * dpr;

    if (w <= 760) {
      basePos.fromArray(CONFIG.brain.positionMobile);
      baseScale = CONFIG.brain.scaleMobile;
      layoutDim = CONFIG.brain.dimMobile;
      chars.material.uniforms.uLeftDim.value = 1;
    } else if (aspect < 1.25) {
      basePos.fromArray(CONFIG.brain.positionTablet);
      baseScale = CONFIG.brain.scaleTablet;
      layoutDim = 0.8;
      chars.material.uniforms.uLeftDim.value = 0.75;
    } else {
      basePos.fromArray(CONFIG.brain.position);
      baseScale = CONFIG.brain.scale;
      layoutDim = 1;
      chars.material.uniforms.uLeftDim.value = CONFIG.chars.leftDim;
    }
  }
  layout();

  /* ----------------------------------------------------------
     INTRO — el cerebro se ensambla a partir de partículas
     ---------------------------------------------------------- */
  function startLaunch() {
    if (launched) return;
    launched = true;
    launchTime = 0;
  }
  window.addEventListener('portfolio:ready', startLaunch);
  window.setTimeout(startLaunch, 6500);

  /* ----------------------------------------------------------
     9. BUCLE PRINCIPAL
     ---------------------------------------------------------- */
  let raf = 0;
  let running = true;
  let lastTime = performance.now() / 1000;
  let elapsed = 0;
  let power = 0;
  let flowSpeed = 0;
  let flow = 0;
  let synT = 0;
  let dimSmooth = 1;
  let currentFov = CONFIG.camera.fov;
  let yaw = 0;
  let pitch = 0;

  // Instancias "vigiladas" en CPU para disparar el destello al llegar
  const tracked = Math.min(48, charCount);
  const prevK = new Float64Array(tracked);

  const tmpV = new THREE.Vector3();
  const brainWorld = new THREE.Vector3();

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);

    const nowS = performance.now() / 1000;
    const dt = Math.min(nowS - lastTime, 0.05);
    lastTime = nowS;
    elapsed += dt;
    const t = elapsed;

    if (launched) launchTime += dt;
    const assemble = launched
      ? easeOutCubic(
          clamp(
            launchTime / (reduceMotion ? 0.6 : CONFIG.intro.assemble),
            0,
            1,
          ),
        )
      : 0;
    // El flujo de datos arranca cuando el cerebro está casi formado
    const flowGate = smooth(0.65, 1.0, assemble);

    // Suavizados (con inercia)
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-3.2 * dt));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-3.2 * dt));
    scrollState.current +=
      (scrollState.target - scrollState.current) * (1 - Math.exp(-4 * dt));

    const powerGoal = holding || nowS < holdUntil ? 1 : 0;
    const k = powerGoal > power ? CONFIG.power.rise : CONFIG.power.fall;
    power += (powerGoal - power) * (1 - Math.exp(-k * dt));
    if (power < 0.0005 && powerGoal === 0) power = 0;

    const scrollNorm = clamp(scrollState.current / window.innerHeight, 0, 4);
    const calm = reduceMotion ? 0.35 : 1;

    // Opacidad global: baja por debajo del hero para no competir con el contenido
    const dimTarget =
      layoutDim * (1 - (1 - CONFIG.scrollDim) * smooth(0.15, 1.0, scrollNorm));
    dimSmooth += (dimTarget - dimSmooth) * (1 - Math.exp(-3 * dt));

    // Flujo: velocidad base + scroll + modo poder
    const speedTarget =
      CONFIG.flow.normal *
      flowGate *
      calm *
      (1 + scrollNorm * CONFIG.flow.scroll) *
      (1 + power * (CONFIG.flow.power - 1));
    flowSpeed += (speedTarget - flowSpeed) * (1 - Math.exp(-5 * dt));
    flow += flowSpeed * dt;
    synT += dt * (1 + power * 2.2) * calm;

    // Cerebro: posición, respiración, rotación con inercia hacia el cursor
    const camY = -Math.min(scrollNorm, 3) * CONFIG.camera.scrollY;
    const beat = power * 0.04 * Math.pow(Math.max(0, Math.sin(t * 5.5)), 3);
    const breathe =
      1 +
      Math.sin(t * 1.1) * CONFIG.brain.breathe * calm +
      Math.sin(t * 2.9) * 0.008 +
      beat;
    brain.position.set(
      basePos.x,
      basePos.y + camY * 0.85 + Math.sin(t * 0.6) * 0.08,
      basePos.z,
    );
    brain.scale.setScalar(baseScale * breathe);
    yaw +=
      (t * CONFIG.brain.spin * calm + pointer.x * CONFIG.brain.mouseYaw - yaw) *
      (1 - Math.exp(-2.5 * dt));
    pitch +=
      (0.1 + pointer.y * CONFIG.brain.mousePitch - pitch) *
      (1 - Math.exp(-2.5 * dt));
    brain.rotation.set(pitch, yaw, 0.07, 'YXZ');
    brain.updateMatrixWorld(true);

    // Destellos al llegar los caracteres vigilados
    if (flowGate > 0.5) {
      for (let i = 0; i < tracked; i++) {
        const kk = flow * aRand[i * 4 + 1] + aRand[i * 4];
        if (
          Math.floor(kk) > Math.floor(prevK[i]) &&
          aRand[i * 4 + 3] < flowUniforms.uDensity.value
        ) {
          pushImpact(aTarget[i * 3], aTarget[i * 3 + 1], aTarget[i * 3 + 2], t);
        }
        prevK[i] = kk;
      }
    } else {
      for (let i = 0; i < tracked; i++)
        prevK[i] = flow * aRand[i * 4 + 1] + aRand[i * 4];
    }

    // Uniforms compartidos
    shared.uTime.value = t;
    shared.uSynT.value = synT;
    shared.uPower.value = power;
    shared.uAssemble.value = assemble;
    shared.uDim.value = dimSmooth;

    brainUniforms.uBrainScale.value = brain.scale.x;
    brainUniforms.uSizeW.value = CONFIG.brain.pointSize * brain.scale.x;
    brain.getWorldPosition(brainWorld);
    tmpV.copy(brainWorld).applyMatrix4(camera.matrixWorldInverse);
    brainUniforms.uCenterZ.value = tmpV.z;
    brainUniforms.uSynapse.value =
      CONFIG.power.synapseCalm +
      (CONFIG.power.synapsePower - CONFIG.power.synapseCalm) * power;

    flowUniforms.uFlow.value = flow;
    flowUniforms.uSwirl.value = CONFIG.chars.swirl * (1 - 0.8 * power);
    flowUniforms.uDensity.value +=
      (CONFIG.chars.densityCalm +
        (CONFIG.chars.densityPower - CONFIG.chars.densityCalm) * power -
        flowUniforms.uDensity.value) *
      (1 - Math.exp(-4 * dt));
    flowUniforms.uMouse.value.set(pointer.x, pointer.y);
    flowUniforms.uRepel.value = reduceMotion ? 0.3 : 1;

    // Aura y estelas solo existen mientras hay poder
    const powered = power > 0.01;
    aura.visible = powered;
    streaks.visible = powered;
    if (powered) {
      aura.position.copy(brainWorld);
      aura.quaternion.copy(camera.quaternion);
      aura.scale.setScalar(brain.scale.x * 2.7);
    }

    // Cámara: parallax + scroll + vibración + apertura de FOV
    const camX = pointer.x * CONFIG.camera.parallax;
    const camYp = camY + pointer.y * CONFIG.camera.parallax * 0.6;
    const shake = reduceMotion ? 0 : power * CONFIG.power.shake;
    camera.position.set(
      camX + Math.sin(t * 47.3) * shake,
      camYp + Math.sin(t * 38.7) * shake,
      CONFIG.camera.z - (1 - assemble) * 1.4,
    );
    camera.lookAt(camX, camYp, -30);
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    if (shake > 0) camera.rotateZ(Math.sin(t * 23.1) * 0.004 * power);

    const fovTarget = CONFIG.camera.fov + power * CONFIG.power.fovOpen;
    currentFov += (fovTarget - currentFov) * (1 - Math.exp(-6 * dt));
    if (Math.abs(currentFov - camera.fov) > 0.01) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    // Postproceso: bloom, aberración y desenfoque radial solo suben en modo poder
    tmpV.copy(brainWorld).project(camera);
    finalPass.uniforms.uCenter.value.set(
      tmpV.x * 0.5 + 0.5,
      tmpV.y * 0.5 + 0.5,
    );
    finalPass.uniforms.uTime.value = t;
    finalPass.uniforms.uPower.value = power;
    finalPass.uniforms.uCA.value =
      CONFIG.post.ca + power * (CONFIG.post.caPower - CONFIG.post.ca);
    bloomPass.strength =
      (CONFIG.bloom.base + power * (CONFIG.bloom.power - CONFIG.bloom.base)) *
      (lowPower ? 0.8 : 1);

    composer.render();
  }

  frame();

  // Pausa cuando la pestaña no está visible
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
    } else if (!running) {
      running = true;
      lastTime = performance.now() / 1000;
      frame();
    }
  });

  return { scene, camera, renderer, composer };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', createScene);
} else {
  createScene();
}
