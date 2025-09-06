import { useEffect, useRef, useState } from "react";

/** ===============================
 *   Soil Food Web Pro – MVP Didáctico
 *   Jonathan | Microversos
 *   Tecnologías: React + Canvas
 *   Conceptos: NPK, OM, CEC/Biochar, EM, Trichoderma, Micorriza, Brix didáctico, Plagas
 *  =============================== */

const W = 920, H = 560;
const GRID = 46; // resolución de celdas
const CW = W / GRID, CH = H / GRID;

const MICROBES_BASE = 110;
const ROOT_SPEED = 0.35;
const DIFFUSE_BASE = 0.020;

// Helpers
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

function makeField(init = [0.3, 0.8]) {
  const f = [];
  for (let y = 0; y < GRID; y++) {
    f[y] = [];
    for (let x = 0; x < GRID; x++) {
      f[y][x] = clamp(rand(init[0], init[1]));
    }
  }
  return f;
}

function spawnMicrobes(n) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    arr.push({
      x: rand(0, W),
      y: rand(H * 0.25, H - 1), // bajo “suelo”
      vx: rand(-1, 1),
      vy: rand(-1, 1),
      type: Math.random() < 0.5 ? "T" : "B", // Trichoderma / Bacillus
    });
  }
  return arr;
}

// Mini gráfico simple
function MiniChart({ series, colors, labels, maxPoints = 300, height = 140 }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    const width = canvasRef.current.width;
    ctx.clearRect(0, 0, width, height);
    // Fondo
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, width, height);
    // Rejilla
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (i / 4) * height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // Series (normalizadas 0..1)
    series.forEach((arr, idx) => {
      const c = colors[idx] || "#fff";
      ctx.strokeStyle = c;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const n = Math.min(arr.length, maxPoints);
      for (let i = 0; i < n; i++) {
        const x = (i / (maxPoints - 1)) * (width - 4) + 2;
        const y = height - clamp(arr[arr.length - n + i], 0, 1) * (height - 4) - 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
    // Leyenda
    ctx.font = "12px Inter, system-ui, sans-serif";
    labels.forEach((lb, i) => {
      ctx.fillStyle = colors[i] || "#fff";
      ctx.fillText(lb, 8 + i * 110, 16);
    });
  }, [series, colors, labels, maxPoints, height]);

  return <canvas ref={canvasRef} width={W} height={height} style={{ width: "100%", maxWidth: W }} />;
}

export default function App() {
  const canvasRef = useRef(null);

  // Controles
  const [playing, setPlaying] = useState(true);
  const [sun, setSun] = useState(0.85);       // luz → demanda/azúcares
  const [water, setWater] = useState(0.60);   // riego → difusión
  const [em, setEM] = useState(0.10);         // EM → booster bacteriano
  const [tDose, setTDose] = useState(0);      // pulsos de Trichoderma
  const [myco, setMyco] = useState(false);    // activar micorriza
  const [mulchTick, setMulchTick] = useState(0);
  const [biocharAdded, setBiocharAdded] = useState(false);

  // Estado del mundo
  const microbesRef = useRef(spawnMicrobes(MICROBES_BASE));
  const NRef = useRef(makeField([0.35, 0.75]));
  const PRef = useRef(makeField([0.25, 0.65]));
  const KRef = useRef(makeField([0.35, 0.8]));
  const OMRef = useRef(makeField([0.2, 0.5]));    // Materia orgánica
  const CECRef = useRef(makeField([0.18, 0.28])); // Capacidad de intercambio (biochar ↑)
  const rootRef = useRef({
    x: 80,
    y: H * 0.55,
    dir: 0,
    len: 0,
    path: [{ x: 80, y: H * 0.55 }],
  });
  const brixRef = useRef(0.6);
  const pestsRef = useRef(0); // presión de plaga (0..1)

  // Micorriza “hifas” (trail sobre el path)
  const hyphaeRef = useRef([]); // cada item: {x,y,radius}

  // Historial para gráficas (normalizados 0..1)
  const histRef = useRef({
    brix: [],
    n: [],
    p: [],
    k: [],
    moist: [],
  });

  // Botón: inocular Trichoderma (pulso local)
  useEffect(() => {
    if (tDose > 0) {
      for (let i = 0; i < 28; i++) {
        microbesRef.current.push({
          x: rand(100, 210),
          y: rand(H * 0.45, H * 0.70),
          vx: rand(-1, 1),
          vy: rand(-1, 1),
          type: "T",
        });
      }
      setTDose(0);
    }
  }, [tDose]);

  // Botón: añadir mulch (aumenta OM arriba)
  useEffect(() => {
    if (mulchTick > 0) {
      for (let y = 0; y < Math.floor(GRID * 0.25); y++) {
        for (let x = 0; x < GRID; x++) {
          OMRef.current[y][x] = clamp(OMRef.current[y][x] + 0.15);
        }
      }
      setMulchTick(0);
    }
  }, [mulchTick]);

  // Botón: añadir biochar (mejora CEC en una franja central)
  useEffect(() => {
    if (biocharAdded) return;
    // no-op aquí; se aplica al hacer clic
  }, [biocharAdded]);

  // Bucle
  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    let raf;
    function step() {
      if (playing) update();
      draw(ctx);
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  function cellAt(x, y) {
    const cx = clamp(Math.floor(x / CW), 0, GRID - 1);
    const cy = clamp(Math.floor(y / CH), 0, GRID - 1);
    return { cx, cy };
  }

  function copyField(F) {
    return F.map((row) => row.slice());
  }

  function diffuseField(F, rate, CEC) {
    // difusión con “retención”: mayor CEC => menos difusión (más retención)
    const next = copyField(F);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        let sum = 0, count = 0;
        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const nx = x + i, ny = y + j;
            if (nx >= 0 && nx < GRID && ny >= 0 && ny < GRID) {
              sum += F[ny][nx]; count++;
            }
          }
        }
        const avg = sum / count;
        const localCEC = CEC[y][x]; // 0.18..0.8
        const hold = clamp(1 - localCEC); // más CEC → menos movimiento
        next[y][x] = clamp(F[y][x] + rate * hold * (avg - F[y][x]));
      }
    }
    return next;
  }

  function update() {
    const microbes = microbesRef.current;
    let N = NRef.current, P = PRef.current, K = KRef.current;
    let OM = OMRef.current, CEC = CECRef.current;
    const root = rootRef.current;

    // 0) si añadimos biochar: sube CEC en una banda central
    if (biocharAdded) {
      const y0 = Math.floor(GRID * 0.40), y1 = Math.floor(GRID * 0.80);
      const x0 = Math.floor(GRID * 0.18), x1 = Math.floor(GRID * 0.82);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          CEC[y][x] = clamp(CEC[y][x] + 0.35); // boost fuerte
        }
      }
      // aplicar solo una vez
      setBiocharAdded(true); // mantiene true
    }

    // 1) Difusión (agua ↑ => difusión ↑; CEC ↑ => difusión ↓)
    const diff = DIFFUSE_BASE * (0.5 + water);
    N = diffuseField(N, diff, CEC);
    P = diffuseField(P, diff * 0.9, CEC);
    K = diffuseField(K, diff * 0.85, CEC);

    // 2) Crecimiento de raíz (buscando mix NPK/OM)
    const probe = (x, y) => {
      const { cx, cy } = cellAt(x, y);
      const mix = (N[cy][cx] + P[cy][cx] + K[cy][cx]) / 3;
      const om = OM[cy][cx] * 0.2; // atrae un poco por exudado/vida
      return 0.85 * mix + 0.15 * om;
    };
    const ahead = probe(root.x + Math.cos(root.dir) * 12, root.y + Math.sin(root.dir) * 12);
    const left = probe(root.x + Math.cos(root.dir - 0.6) * 12, root.y + Math.sin(root.dir - 0.6) * 12);
    const right = probe(root.x + Math.cos(root.dir + 0.6) * 12, root.y + Math.sin(root.dir + 0.6) * 12);
    if (left > ahead && left > right) root.dir -= 0.11;
    if (right > ahead && right > left) root.dir += 0.11;

    root.x = clamp(root.x + Math.cos(root.dir) * ROOT_SPEED, 0, W - 1);
    root.y = clamp(root.y + Math.sin(root.dir) * ROOT_SPEED, H * 0.25, H - 1);
    root.len += ROOT_SPEED;
    if (root.path.length === 0 || Math.hypot(root.x - root.path.at(-1).x, root.y - root.path.at(-1).y) > 4) {
      root.path.push({ x: root.x, y: root.y });
      // si micorriza activa, depositar “hifa” alrededor
      if (myco && root.path.length % 4 === 0) {
        const angle = rand(0, Math.PI * 2);
        hyphaeRef.current.push({
          x: root.x + Math.cos(angle) * rand(12, 24),
          y: root.y + Math.sin(angle) * rand(12, 24),
          radius: rand(14, 22),
        });
        // limitar memoria
        if (hyphaeRef.current.length > 200) hyphaeRef.current.shift();
      }
    }

    // 3) Absorción por raíz (luz↑ => demanda↑). AMF aumenta radio y prioriza P.
    const { cx, cy } = cellAt(root.x, root.y);
    const uptakeBase = 0.0025 * (0.5 + sun);
    const mycoBoost = myco ? 1.35 : 1.0;

    // zona de absorción ampliada por micorriza (si está ON)
    const absorbCells = [];
    const R = myco ? 2 : 1; // radio en celdas
    for (let j = -R; j <= R; j++) {
      for (let i = -R; i <= R; i++) {
        const nx = clamp(cx + i, 0, GRID - 1);
        const ny = clamp(cy + j, 0, GRID - 1);
        absorbCells.push([nx, ny]);
      }
    }
    absorbCells.forEach(([ax, ay]) => {
      // absorción diferenciada
      N[ay][ax] = clamp(N[ay][ax] - uptakeBase * 0.9, 0, 1);
      P[ay][ax] = clamp(P[ay][ax] - uptakeBase * 0.7 * mycoBoost, 0, 1);
      K[ay][ax] = clamp(K[ay][ax] - uptakeBase * 0.75, 0, 1);
    });

    // 4) Microbios: movimiento + transformación local (OM → NPK)
    for (const m of microbes) {
      // atracción a raíz (exudados) + ruido
      const aR = Math.atan2(root.y - m.y, root.x - m.x);
      m.vx += 0.02 * Math.cos(aR) + rand(-0.25, 0.25);
      m.vy += 0.02 * Math.sin(aR) + rand(-0.25, 0.25);
      const speed = 1.3;
      const mag = Math.hypot(m.vx, m.vy) || 1;
      m.vx = (m.vx / mag) * speed;
      m.vy = (m.vy / mag) * speed;
      m.x = clamp(m.x + m.vx, 0, W - 1);
      m.y = clamp(m.y + m.vy, H * 0.25, H - 1);

      const { cx: mx, cy: my } = cellAt(m.x, m.y);

      // tasa de conversión influida por OM y EM
      const omHere = OM[my][mx];
      const emBoost = 1 + em * 2.0;
      const conv = 0.0015 * (0.5 + omHere) * emBoost;

      if (m.type === "T") {
        // Trichoderma: solubiliza P y algo de K, consume OM un poco
        P[my][mx] = clamp(P[my][mx] + conv * 1.2, 0, 1);
        K[my][mx] = clamp(K[my][mx] + conv * 0.6, 0, 1);
        OM[my][mx] = clamp(OM[my][mx] - conv * 0.4, 0, 1);
      } else {
        // Bacillus + EM: libera K y algo de N, consume más OM
        K[my][mx] = clamp(K[my][mx] + conv * 1.1, 0, 1);
        N[my][mx] = clamp(N[my][mx] + conv * 0.7, 0, 1);
        OM[my][mx] = clamp(OM[my][mx] - conv * 0.6, 0, 1);
      }
    }

    // 5) Mineralización base de OM (sin microbios específicos)
    //    OM desciende lento y gotea NPK
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const leak = 0.0003 * OM[y][x];
        OM[y][x] = clamp(OM[y][x] - leak, 0, 1);
        N[y][x] = clamp(N[y][x] + leak * 0.6, 0, 1);
        P[y][x] = clamp(P[y][x] + leak * 0.2, 0, 1);
        K[y][x] = clamp(K[y][x] + leak * 0.4, 0, 1);
      }
    }

    // 6) Micorriza: “hifas” aumentan P local
    if (myco && hyphaeRef.current.length) {
      for (const h of hyphaeRef.current) {
        const { cx: hx, cy: hy } = cellAt(h.x, h.y);
        P[hy][hx] = clamp(P[hy][hx] + 0.0018, 0, 1);
        K[hy][hx] = clamp(K[hy][hx] + 0.0006, 0, 1);
      }
    }

    // 7) Brix didáctico: NPK local (promedio alrededor raíz) + sol
    const avgLocal = (N[cy][cx] + P[cy][cx] + K[cy][cx]) / 3;
    const targetBrix = clamp(0.35 + 0.65 * (0.55 * avgLocal + 0.45 * sun)); // mezcla luz/nutrientes
    // plagas penalizan si brix bajo
    const pest = pestsRef.current;
    brixRef.current = clamp(brixRef.current * 0.96 + targetBrix * 0.04 - pest * 0.01);

    // 8) Plagas: si Brix < 0.48 sube presión; si > 0.58 baja
    let pests = pest;
    if (brixRef.current < 0.48) pests = clamp(pests + 0.004);
    else if (brixRef.current > 0.58) pests = clamp(pests - 0.005);
    pestsRef.current = pests;

    // 9) Guardar históricos (normalizados)
    const avgN = fieldMean(N), avgP = fieldMean(P), avgK = fieldMean(K);
    const moist = clamp(water, 0, 1);
    pushHistory(histRef.current.brix, clamp(brixRef.current, 0, 1));
    pushHistory(histRef.current.n, clamp(avgN, 0, 1));
    pushHistory(histRef.current.p, clamp(avgP, 0, 1));
    pushHistory(histRef.current.k, clamp(avgK, 0, 1));
    pushHistory(histRef.current.moist, moist);

    // set refs
    NRef.current = N; PRef.current = P; KRef.current = K;
    OMRef.current = OM; CECRef.current = CEC;
  }

  function pushHistory(arr, v, maxLen = 300) {
    arr.push(v);
    if (arr.length > maxLen) arr.shift();
  }

  function fieldMean(F) {
    let s = 0;
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) s += F[y][x];
    return s / (GRID * GRID);
  }

  function draw(ctx) {
    ctx.clearRect(0, 0, W, H);
    // Cielo/copa superior
    ctx.fillStyle = "#0b1320";
    ctx.fillRect(0, 0, W, H * 0.25);

    // Nutrientes (composición RGB: P=rojo, K=verde, N=azul)
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const n = NRef.current[y][x];
        const p = PRef.current[y][x];
        const k = KRef.current[y][x];
        const r = Math.floor(255 * p);
        const g = Math.floor(255 * k);
        const b = Math.floor(255 * n);
        ctx.fillStyle = `rgba(${r},${g},${b},0.23)`;
        ctx.fillRect(x * CW, y * CH, CW + 1, CH + 1);
      }
    }

    // Materia orgánica (sombreado marrón sutil)
    ctx.fillStyle = "rgba(120, 78, 45, 0.08)";
    ctx.fillRect(0, H * 0.25, W, H * 0.75);

    // Raíz (línea blanca)
    const root = rootRef.current;
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < root.path.length; i++) {
      const p = root.path[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Hifas micorrízicas (violeta suave)
    if (myco) {
      ctx.strokeStyle = "rgba(180, 140, 255, 0.8)";
      ctx.lineWidth = 1.2;
      hyphaeRef.current.forEach((h) => {
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    // Microbios
    for (const m of microbesRef.current) {
      ctx.beginPath();
      ctx.fillStyle = m.type === "T" ? "#00ff88" : "#ffd166";
      ctx.arc(m.x, m.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // HUD texto
    ctx.fillStyle = "#eaeaea";
    ctx.font = "12px Inter, system-ui, sans-serif";
    const brixBx = (brixRef.current * 20).toFixed(1);
    ctx.fillText(`Brix (didáctico): ${brixBx} °Bx`, 10, 18);
    ctx.fillText(`Plagas: ${(pestsRef.current * 100).toFixed(0)}%`, 180, 18);
    ctx.fillText(`Leyenda → N: Azul | P: Rojo | K: Verde | T: verde | Bacillus: amarillo | Micorriza: aros violeta`, 10, 36);

    // Línea de suelo
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.25);
    ctx.lineTo(W, H * 0.25);
    ctx.stroke();

    // Indicador de estrés por plagas en copa (si hay)
    if (pestsRef.current > 0.05) {
      const alpha = clamp(lerp(0.0, 0.3, pestsRef.current));
      ctx.fillStyle = `rgba(255, 80, 80, ${alpha})`;
      ctx.fillRect(0, 0, W, H * 0.25);
    }
  }

  return (
    <div className="app">
      <header className="app__header">
        <h1>Soil Food Web • NPK en tiempo real</h1>
        <div className="app__actions">
          <button className="btn" onClick={() => setPlaying(p => !p)}>{playing ? "⏸ Pausa" : "▶️ Play"}</button>
          <button className="btn btn--ghost" onClick={() => location.reload()}>🔄 Reset</button>
        </div>
      </header>

      <section className="panel">
        <div className="panel__group">
          <label>☀️ Luz (fotosíntesis)
            <input type="range" min={0} max={1} step={0.01} value={sun} onChange={e => setSun(+e.target.value)} />
          </label>
          <label>💧 Agua (difusión)
            <input type="range" min={0} max={1} step={0.01} value={water} onChange={e => setWater(+e.target.value)} />
          </label>
          <label>🧪 EM (microbios)
            <input type="range" min={0} max={1} step={0.01} value={em} onChange={e => setEM(+e.target.value)} />
          </label>
        </div>

        <div className="panel__group">
          <button className="btn" onClick={() => setTDose(v => v + 1)}>💚 Inocular Trichoderma</button>
          <button className={`btn ${myco ? "btn--active" : ""}`} onClick={() => setMyco(v => !v)}>{myco ? "🟣 Micorriza ON" : "Micorriza OFF"}</button>
          <button className="btn" onClick={() => setMulchTick(v => v + 1)}>🌾 Añadir mulch</button>
          <button className={`btn ${biocharAdded ? "btn--active" : ""}`} onClick={() => !biocharAdded && setBiocharAdded(true)}>🧱 Añadir biochar</button>
        </div>

        <div className="panel__tips">
          <span>💡 Sube la luz y observa ↑Brix; añade EM → microbios liberan N/K; Trichoderma → ↑P/K local; Micorriza → más absorción de P. Mulch → ↑OM → mineralización continua. Biochar/CEC → mejor retención.</span>
        </div>
      </section>

      <canvas ref={canvasRef} width={W} height={H} className="canvas" />

      <section className="charts">
        <MiniChart
          series={[
            histRef.current.brix,
            histRef.current.n,
            histRef.current.p,
            histRef.current.k,
            histRef.current.moist,
          ]}
          colors={["#00e5ff", "#4aa3ff", "#ff6b6b", "#7cd992", "#9e86ff"]}
          labels={["Brix", "N prom.", "P prom.", "K prom.", "Humedad"]}
        />
      </section>

      <footer className="footer">
        <div className="legend">
          <span className="badge" style={{ background: "#4aa3ff" }}>N</span>
          <span className="badge" style={{ background: "#ff6b6b" }}>P</span>
          <span className="badge" style={{ background: "#7cd992" }}>K</span>
          <span className="badge" style={{ background: "#00ff88" }}>Trichoderma</span>
          <span className="badge" style={{ background: "#ffd166", color: "#222" }}>Bacillus</span>
          <span className="badge" style={{ background: "#b08cff" }}>Micorriza</span>
          <span className="badge" style={{ background: "#8b5a3c" }}>OM</span>
          <span className="badge" style={{ background: "#444" }}>CEC</span>
        </div>
        <small>Simulación didáctica (no cuantitativa). Usa los controles para “contar la historia” de cómo el suelo vivo alimenta a la planta.</small>
      </footer>
    </div>
  );
}
