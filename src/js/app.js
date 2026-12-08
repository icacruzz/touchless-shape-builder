import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

// =========================================================
// 1. STATE & CONSTANTS
// =========================================================
const EMA_ALPHA = 0.35;
const PINCH_THRESHOLD_PX = 35;
const HANDLE_HIT_RADIUS = 25;
const HANDLE_DRAW_RADIUS = 10;
const DWELL_DURATION_MS = 500;
const QUICK_SAVE_HOLD_MS = 2000;
const DWELL_CIRCUMFERENCE = 138.23; // 2 * PI * 22

const SNAP_TOLERANCE_PX = 9;

const state = {
  shapes: [],
  nextId: 1,
  nextZIndex: 1,
  selectedId: null,
  activeMode: "transform", // 'transform' | 'vertex' | 'fill'
  activeColor: "#E05A47",
  cameraOpacity: 0.25,

  // Cursor & Gesture
  cursorX: window.innerWidth / 2,
  cursorY: window.innerHeight / 2,
  cursorVisible: false,
  gesture: "NONE", // 'HOVER' | 'POINT' | 'PINCH' | 'FIVE_FINGERS' | 'NONE'
  hoveredHandle: null, // 'tl' | 'tr' | 'bl' | 'br' | null
  hoveredVertexIdx: null, // number | null
  snapGuides: [], // [{ type: 'v' | 'h', pos: number }]

  // Drag / Resize / Vertex Interaction
  interaction: null, // { type: 'drag' | 'resize' | 'vertex', shapeId, ... }

  // Dwell-Time
  dwellTarget: null,
  dwellStartTime: 0,
  dwellTriggered: false,

  // 5-Finger Quick Save
  fiveFingerStartTime: 0,
  quickSaveTriggered: false,

  // FPS Tracking
  frameCount: 0,
  lastFpsTime: performance.now(),
  fps: 0,
};

// =========================================================
// 2. DOM ELEMENTS
// =========================================================
const videoEl = document.getElementById("webcam-video");
const canvas = document.getElementById("shape-canvas");
const ctx = canvas.getContext("2d");
const stageContainer = document.getElementById("stage-container");
const emptyHint = document.getElementById("empty-stage-hint");

const fpsText = document.getElementById("fps-text");
const selectedDimsBadge = document.getElementById("selected-dims-badge");
const dynamicModePill = document.getElementById("dynamic-mode-pill");
const modePillIcon = document.getElementById("mode-pill-icon");
const modePillText = document.getElementById("mode-pill-text");

const cameraOpacitySlider = document.getElementById("camera-opacity-slider");
const cameraOpacityVal = document.getElementById("camera-opacity-val");

const virtualCursor = document.getElementById("virtual-cursor");
const cursorCore = document.getElementById("cursor-core");
const dwellProgressCircle = document.getElementById("dwell-progress-circle");

const quickSaveOverlay = document.getElementById("quick-save-overlay");
const quickSaveCount = document.getElementById("quick-save-count");
const toastContainer = document.getElementById("toast-container");

// =========================================================
// 3. INITIALIZATION & HIGH-DPI CANVAS
// =========================================================
function initIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function resizeCanvas() {
  const rect = stageContainer.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resizeCanvas);

// =========================================================
// 4. TOAST NOTIFICATIONS
// =========================================================
function showToast(message, type = "info") {
  const colors = {
    info: "border-sky-400/40 bg-slate-900/90 text-sky-200",
    success: "border-emerald-400/40 bg-slate-900/90 text-emerald-200",
    warning: "border-amber-400/40 bg-slate-900/90 text-amber-200",
    danger: "border-red-400/40 bg-slate-900/90 text-red-200",
  };
  const toast = document.createElement("div");
  toast.className = `toast-enter glass-panel px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium shadow-xl ${colors[type] || colors.info}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s ease";
    setTimeout(() => toast.remove(), 250);
  }, 2400);
}

// =========================================================
// 5. SHAPE MANAGEMENT & GEOMETRY
// =========================================================
function spawnShape(type) {
  const rect = stageContainer.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;

  const presets = {
    square: { w: 120, h: 120, label: "Persegi" },
    rectangle: { w: 180, h: 110, label: "Persegi Panjang" },
    triangle: { w: 140, h: 130, label: "Segitiga" },
    circle: { w: 130, h: 130, label: "Lingkaran" },
  };
  const p = presets[type] || presets.square;
  // Slight offset so multiple spawns don't stack invisibly
  const jitter = ((state.nextId - 1) % 5) * 14 - 28;

  const x = Math.round(cx - p.w / 2 + jitter);
  const y = Math.round(cy - p.h / 2 + jitter);

  let vertices = null;
  if (type === "square" || type === "rectangle") {
    vertices = [
      { x, y },
      { x: x + p.w, y },
      { x: x + p.w, y: y + p.h },
      { x, y: y + p.h },
    ];
  } else if (type === "triangle") {
    vertices = [
      { x: Math.round(x + p.w / 2), y },
      { x: x + p.w, y: y + p.h },
      { x, y: y + p.h },
    ];
  }

  const shape = {
    id: state.nextId++,
    type,
    x,
    y,
    width: p.w,
    height: p.h,
    vertices,
    fillColor: "transparent",
    strokeColor: "#F8FAFC",
    zIndex: state.nextZIndex++,
  };

  state.shapes.push(shape);
  state.selectedId = shape.id;
  updateEmptyHint();
  updateSelectedDims();
  showToast(`${p.label} ditambahkan`, "info");
}

function getSelectedShape() {
  return state.shapes.find((s) => s.id === state.selectedId) || null;
}

function bringSelectedToFront() {
  const shape = getSelectedShape();
  if (!shape) {
    showToast("Pilih objek terlebih dahulu", "warning");
    return;
  }
  shape.zIndex = state.nextZIndex++;
  showToast("Objek dibawa ke depan", "info");
}

function deleteSelectedShape() {
  if (!state.selectedId) {
    showToast("Tidak ada objek terpilih", "warning");
    return;
  }
  state.shapes = state.shapes.filter((s) => s.id !== state.selectedId);
  state.selectedId = null;
  updateEmptyHint();
  updateSelectedDims();
  showToast("Objek dihapus", "danger");
}

function resetCanvas() {
  state.shapes = [];
  state.selectedId = null;
  state.interaction = null;
  updateEmptyHint();
  updateSelectedDims();
  showToast("Kanvas direset", "warning");
}

function updateEmptyHint() {
  emptyHint.style.opacity = state.shapes.length === 0 ? "1" : "0";
}

function updateSelectedDims() {
  const s = getSelectedShape();
  if (!s) {
    selectedDimsBadge.textContent = "W: — × H: —";
  } else {
    selectedDimsBadge.textContent = `W: ${Math.round(s.width)} × H: ${Math.round(s.height)}`;
  }
}

function syncBoundingBox(shape) {
  if (!shape.vertices || shape.vertices.length === 0) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of shape.vertices) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
  }
  shape.x = minX;
  shape.y = minY;
  shape.width = Math.max(1, maxX - minX);
  shape.height = Math.max(1, maxY - minY);
}

// Hit-testing: Ray Casting Point-in-Polygon for vertices, Ellipse for Circle
function pointInPolygon(px, py, vertices) {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hitTestShape(shape, x, y) {
  if (shape.vertices && shape.vertices.length >= 3) {
    return pointInPolygon(x, y, shape.vertices);
  }
  if (shape.type === "circle") {
    const rx = shape.width / 2;
    const ry = shape.height / 2;
    if (rx <= 0 || ry <= 0) return false;
    const cx = shape.x + rx;
    const cy = shape.y + ry;
    const norm = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    return norm <= 1;
  }
  return (
    x >= shape.x &&
    x <= shape.x + shape.width &&
    y >= shape.y &&
    y <= shape.y + shape.height
  );
}

function findHitVertex(shape, x, y) {
  if (!shape || !shape.vertices) return null;
  for (let i = 0; i < shape.vertices.length; i++) {
    const v = shape.vertices[i];
    if (Math.hypot(x - v.x, y - v.y) <= HANDLE_HIT_RADIUS) {
      return i;
    }
  }
  return null;
}

function applyMagneticSnap(shapeId, vertexIdx, rawX, rawY) {
  let snappedX = rawX;
  let snappedY = rawY;
  const guides = [];
  let bestDx = SNAP_TOLERANCE_PX + 1;
  let bestDy = SNAP_TOLERANCE_PX + 1;

  for (const s of state.shapes) {
    if (!s.vertices) continue;
    for (let i = 0; i < s.vertices.length; i++) {
      if (s.id === shapeId && i === vertexIdx) continue;
      const v = s.vertices[i];
      const dx = Math.abs(rawX - v.x);
      const dy = Math.abs(rawY - v.y);
      if (dx < bestDx) {
        bestDx = dx;
        snappedX = v.x;
      }
      if (dy < bestDy) {
        bestDy = dy;
        snappedY = v.y;
      }
    }
  }

  if (bestDx <= SNAP_TOLERANCE_PX) guides.push({ type: "v", pos: snappedX });
  if (bestDy <= SNAP_TOLERANCE_PX) guides.push({ type: "h", pos: snappedY });
  state.snapGuides = guides;

  return { x: Math.round(snappedX), y: Math.round(snappedY) };
}

function findTopShapeAt(x, y) {
  const sorted = [...state.shapes].sort((a, b) => b.zIndex - a.zIndex);
  return sorted.find((s) => hitTestShape(s, x, y)) || null;
}

function getCornerHandles(shape) {
  return [
    { key: "tl", x: shape.x, y: shape.y },
    { key: "tr", x: shape.x + shape.width, y: shape.y },
    { key: "bl", x: shape.x, y: shape.y + shape.height },
    { key: "br", x: shape.x + shape.width, y: shape.y + shape.height },
  ];
}

function findHitHandle(shape, x, y) {
  if (!shape) return null;
  const handles = getCornerHandles(shape);
  for (const h of handles) {
    const dist = Math.hypot(x - h.x, y - h.y);
    if (dist <= HANDLE_HIT_RADIUS) {
      return h.key;
    }
  }
  return null;
}

// =========================================================
// 6. CANVAS RENDERING & PURE WHITE EXPORT
// =========================================================
function drawShapeOnContext(targetCtx, shape, isExport = false) {
  targetCtx.save();
  targetCtx.lineWidth = 3;
  targetCtx.strokeStyle = isExport ? "#0F172A" : shape.strokeColor;
  targetCtx.fillStyle = shape.fillColor === "transparent" ? "rgba(0,0,0,0)" : shape.fillColor;

  targetCtx.beginPath();
  if (shape.vertices && shape.vertices.length >= 3) {
    targetCtx.moveTo(shape.vertices[0].x, shape.vertices[0].y);
    for (let i = 1; i < shape.vertices.length; i++) {
      targetCtx.lineTo(shape.vertices[i].x, shape.vertices[i].y);
    }
    targetCtx.closePath();
  } else if (shape.type === "circle") {
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    targetCtx.ellipse(
      cx,
      cy,
      Math.max(1, shape.width / 2),
      Math.max(1, shape.height / 2),
      0,
      0,
      Math.PI * 2
    );
  } else {
    targetCtx.rect(shape.x, shape.y, shape.width, shape.height);
  }

  if (shape.fillColor !== "transparent") {
    targetCtx.fill();
  }
  targetCtx.stroke();
  targetCtx.restore();
}

function renderCanvas() {
  const rect = stageContainer.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);

  const sorted = [...state.shapes].sort((a, b) => a.zIndex - b.zIndex);
  for (const shape of sorted) {
    drawShapeOnContext(ctx, shape, false);
  }

  // Draw Magnetic Snap Guides
  if (state.snapGuides.length > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    for (const g of state.snapGuides) {
      ctx.beginPath();
      if (g.type === "v") {
        ctx.moveTo(g.pos, 0);
        ctx.lineTo(g.pos, rect.height);
      } else {
        ctx.moveTo(0, g.pos);
        ctx.lineTo(rect.width, g.pos);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw Selection Handles (Vertex Mode vs Transform Mode)
  const selected = getSelectedShape();
  if (selected) {
    ctx.save();
    if (state.activeMode === "vertex" && selected.vertices && selected.vertices.length >= 3) {
      // Amber Gold (#F59E0B) Diamond Vertex Handles
      for (let i = 0; i < selected.vertices.length; i++) {
        const v = selected.vertices[i];
        const isHovered = state.hoveredVertexIdx === i;
        const r = isHovered ? 12 : 9;
        ctx.beginPath();
        ctx.moveTo(v.x, v.y - r);
        ctx.lineTo(v.x + r, v.y);
        ctx.lineTo(v.x, v.y + r);
        ctx.lineTo(v.x - r, v.y);
        ctx.closePath();
        ctx.fillStyle = isHovered ? "#F59E0B" : "#FEF3C7";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#F59E0B";
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.strokeRect(selected.x - 2, selected.y - 2, selected.width + 4, selected.height + 4);
      ctx.setLineDash([]);

      const handles = getCornerHandles(selected);
      for (const h of handles) {
        const isHovered = state.hoveredHandle === h.key;
        const radius = isHovered ? HANDLE_DRAW_RADIUS + 4 : HANDLE_DRAW_RADIUS;
        ctx.beginPath();
        ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? "#38BDF8" : "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#38BDF8";
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function exportPureWhitePNG() {
  const rect = stageContainer.getBoundingClientRect();
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = Math.round(rect.width);
  exportCanvas.height = Math.round(rect.height);
  const eCtx = exportCanvas.getContext("2d");

  // Solid Pure White Background (#FFFFFF) — no webcam, no grid, no selection box
  eCtx.fillStyle = "#FFFFFF";
  eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

  const sorted = [...state.shapes].sort((a, b) => a.zIndex - b.zIndex);
  for (const shape of sorted) {
    drawShapeOnContext(eCtx, shape, true);
  }

  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const filename = `Karya_BangunDatar_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;

  const link = document.createElement("a");
  link.download = filename;
  link.href = exportCanvas.toDataURL("image/png");
  link.click();

  showToast(`Tersimpan: ${filename}`, "success");
}

// =========================================================
// 7. GESTURE CLASSIFICATION & INTERACTION
// =========================================================
function isFingerExtended(landmarks, tipIdx, pipIdx) {
  return landmarks[tipIdx].y < landmarks[pipIdx].y;
}

function classifyGesture(landmarks) {
  const w = window.innerWidth;
  const h = window.innerHeight;

  // Mirrored X coordinate
  const thumbX = (1 - landmarks[4].x) * w;
  const thumbY = landmarks[4].y * h;
  const indexX = (1 - landmarks[8].x) * w;
  const indexY = landmarks[8].y * h;

  const pinchDist = Math.hypot(thumbX - indexX, thumbY - indexY);

  const indexUp = isFingerExtended(landmarks, 8, 6);
  const middleUp = isFingerExtended(landmarks, 12, 10);
  const ringUp = isFingerExtended(landmarks, 16, 14);
  const pinkyUp = isFingerExtended(landmarks, 20, 18);
  const thumbOut = Math.abs(landmarks[4].x - landmarks[2].x) > 0.04;

  if (pinchDist < PINCH_THRESHOLD_PX) {
    return "PINCH";
  }
  if (indexUp && middleUp && ringUp && pinkyUp && thumbOut) {
    return "FIVE_FINGERS";
  }
  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return "HOVER";
  }
  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return "POINT";
  }
  return "HOVER";
}

function updateModePill(gesture) {
  if (state.activeMode === "vertex" && (gesture === "PINCH" || gesture === "POINT" || gesture === "HOVER")) {
    modePillIcon.textContent = gesture === "PINCH" ? "🤏" : "📐";
    modePillText.textContent = "MODE: EDIT SUDUT (CUBIT TITIK)";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-amber-400/50 bg-amber-500/20 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.3)]";
    return;
  }

  if (gesture === "PINCH") {
    modePillIcon.textContent = "🤏";
    modePillText.textContent =
      state.interaction?.type === "resize" ? "MENGUBAH UKURAN" : "MENGGESER OBJEK";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-amber-400/50 bg-amber-500/20 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.3)]";
  } else if (gesture === "POINT") {
    modePillIcon.textContent = "☝️";
    modePillText.textContent =
      state.activeMode === "fill" ? "MODE ISI WARNA" : "PILIH / TUNJUK MENU";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-sky-400/50 bg-sky-500/20 text-sky-300 shadow-[0_0_20px_rgba(56,189,248,0.3)]";
  } else if (gesture === "FIVE_FINGERS") {
    modePillIcon.textContent = "🖐️";
    modePillText.textContent = "TAHAN UNTUK SIMPAN PNG";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-emerald-400/50 bg-emerald-500/20 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.3)]";
  } else if (gesture === "HOVER") {
    modePillIcon.textContent = "✌️";
    modePillText.textContent = "HOVER AMAN";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-white/15 bg-slate-800/80 text-slate-200 shadow-lg";
  } else {
    modePillIcon.textContent = "✋";
    modePillText.textContent = "ARAHKAN TANGAN KE KAMERA";
    dynamicModePill.className =
      "mode-pill px-4 py-2 rounded-full flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-wide transition-all duration-200 border border-white/10 bg-slate-800/60 text-slate-400 shadow-lg";
  }
}

function getStageCoords(screenX, screenY) {
  const rect = stageContainer.getBoundingClientRect();
  return {
    x: screenX - rect.left,
    y: screenY - rect.top,
    inside:
      screenX >= rect.left &&
      screenX <= rect.right &&
      screenY >= rect.top &&
      screenY <= rect.bottom,
  };
}

function applyShapeDrag(shape, dx, dy, orig) {
  if (orig.origVertices && shape.vertices) {
    for (let i = 0; i < shape.vertices.length; i++) {
      shape.vertices[i].x = Math.round(orig.origVertices[i].x + dx);
      shape.vertices[i].y = Math.round(orig.origVertices[i].y + dy);
    }
    syncBoundingBox(shape);
  } else {
    shape.x = Math.round(orig.origX + dx);
    shape.y = Math.round(orig.origY + dy);
  }
}

function applyShapeResize(shape, dx, dy, orig) {
  const minSize = 30;
  const { handle, origX, origY, origW, origH, origVertices } = orig;
  let newX = origX;
  let newY = origY;
  let newW = origW;
  let newH = origH;

  if (handle.includes("r")) newW = Math.max(minSize, Math.round(origW + dx));
  if (handle.includes("l")) {
    newW = Math.max(minSize, Math.round(origW - dx));
    newX = Math.round(origX + (origW - newW));
  }
  if (handle.includes("b")) newH = Math.max(minSize, Math.round(origH + dy));
  if (handle.includes("t")) {
    newH = Math.max(minSize, Math.round(origH - dy));
    newY = Math.round(origY + (origH - newH));
  }

  if (origVertices && shape.vertices) {
    const scaleX = newW / Math.max(1, origW);
    const scaleY = newH / Math.max(1, origH);
    for (let i = 0; i < shape.vertices.length; i++) {
      shape.vertices[i].x = Math.round(newX + (origVertices[i].x - origX) * scaleX);
      shape.vertices[i].y = Math.round(newY + (origVertices[i].y - origY) * scaleY);
    }
  }
  shape.x = newX;
  shape.y = newY;
  shape.width = newW;
  shape.height = newH;
}

function startInteractionForShape(shape, x, y) {
  const origVertices = shape.vertices
    ? shape.vertices.map((v) => ({ x: v.x, y: v.y }))
    : null;
  state.interaction = {
    type: "drag",
    shapeId: shape.id,
    startX: x,
    startY: y,
    origX: shape.x,
    origY: shape.y,
    origVertices,
  };
}

function handleCanvasGesture(prevGesture) {
  const { x, y, inside } = getStageCoords(state.cursorX, state.cursorY);
  const selected = getSelectedShape();

  state.hoveredHandle =
    inside && selected && state.activeMode !== "vertex"
      ? findHitHandle(selected, x, y)
      : null;
  state.hoveredVertexIdx =
    inside && selected && state.activeMode === "vertex"
      ? findHitVertex(selected, x, y)
      : null;

  // 1. Pinch Start -> Vertex Edit, Resize, or Drag
  if (state.gesture === "PINCH" && prevGesture !== "PINCH" && inside) {
    if (selected && state.activeMode === "vertex" && selected.vertices) {
      const vIdx = findHitVertex(selected, x, y);
      if (vIdx !== null) {
        state.interaction = {
          type: "vertex",
          shapeId: selected.id,
          vertexIdx: vIdx,
        };
        return;
      }
    }

    if (selected && state.activeMode === "transform") {
      const handle = findHitHandle(selected, x, y);
      if (handle) {
        state.interaction = {
          type: "resize",
          shapeId: selected.id,
          handle,
          startX: x,
          startY: y,
          origX: selected.x,
          origY: selected.y,
          origW: selected.width,
          origH: selected.height,
          origVertices: selected.vertices
            ? selected.vertices.map((v) => ({ x: v.x, y: v.y }))
            : null,
        };
        return;
      }
    }

    const hit = findTopShapeAt(x, y);
    if (hit) {
      state.selectedId = hit.id;
      updateSelectedDims();
      startInteractionForShape(hit, x, y);
    }
  }

  // 2. Pinch Continue -> Update Vertex, Drag, or Resize
  if (state.gesture === "PINCH" && state.interaction) {
    const shape = state.shapes.find((s) => s.id === state.interaction.shapeId);
    if (shape) {
      if (state.interaction.type === "vertex" && shape.vertices) {
        const snapped = applyMagneticSnap(shape.id, state.interaction.vertexIdx, x, y);
        shape.vertices[state.interaction.vertexIdx].x = snapped.x;
        shape.vertices[state.interaction.vertexIdx].y = snapped.y;
        syncBoundingBox(shape);
        updateSelectedDims();
      } else {
        const dx = x - state.interaction.startX;
        const dy = y - state.interaction.startY;
        if (state.interaction.type === "drag") {
          applyShapeDrag(shape, dx, dy, state.interaction);
        } else if (state.interaction.type === "resize") {
          applyShapeResize(shape, dx, dy, state.interaction);
          updateSelectedDims();
        }
      }
    }
  }

  // 3. Pinch End
  if (state.gesture !== "PINCH" && state.interaction) {
    state.interaction = null;
    state.snapGuides = [];
  }

  // 4. Point Mode (1 Finger) -> Select or One-Tap Bucket Fill
  if (state.gesture === "POINT" && inside && !state.dwellTarget) {
    const hit = findTopShapeAt(x, y);
    if (hit) {
      state.selectedId = hit.id;
      updateSelectedDims();
      if (state.activeMode === "fill" && hit.fillColor !== state.activeColor) {
        hit.fillColor = state.activeColor;
      }
    }
  }
}

// =========================================================
// 8. DWELL-TIME UI SYSTEM (0.5s Anti-Misclick)
// =========================================================
function updateDwellSystem(now) {
  if (!state.cursorVisible || state.gesture !== "POINT") {
    clearDwell();
    return;
  }

  const el = document.elementFromPoint(state.cursorX, state.cursorY);
  const target = el ? el.closest('[data-dwell="true"]') : null;

  if (!target) {
    clearDwell();
    return;
  }

  if (target !== state.dwellTarget) {
    clearDwell();
    state.dwellTarget = target;
    state.dwellStartTime = now;
    state.dwellTriggered = false;
    target.classList.add("dwell-hover");
  }

  const elapsed = now - state.dwellStartTime;
  const progress = Math.min(1, elapsed / DWELL_DURATION_MS);
  dwellProgressCircle.style.strokeDashoffset = String(DWELL_CIRCUMFERENCE * (1 - progress));

  if (progress >= 1 && !state.dwellTriggered) {
    state.dwellTriggered = true;
    target.click();
    dwellProgressCircle.style.strokeDashoffset = String(DWELL_CIRCUMFERENCE);
  }
}

function clearDwell() {
  if (state.dwellTarget) {
    state.dwellTarget.classList.remove("dwell-hover");
  }
  state.dwellTarget = null;
  state.dwellStartTime = 0;
  state.dwellTriggered = false;
  dwellProgressCircle.style.strokeDashoffset = String(DWELL_CIRCUMFERENCE);
}

// =========================================================
// 9. 5-FINGER QUICK SAVE (Hold 2 Seconds)
// =========================================================
function updateQuickSave(now) {
  if (state.gesture === "FIVE_FINGERS") {
    if (state.fiveFingerStartTime === 0) {
      state.fiveFingerStartTime = now;
      state.quickSaveTriggered = false;
    }
    const elapsed = now - state.fiveFingerStartTime;
    const remaining = Math.max(0, Math.ceil((QUICK_SAVE_HOLD_MS - elapsed) / 1000));
    quickSaveCount.textContent = String(remaining);
    quickSaveOverlay.classList.remove("hidden");
    quickSaveOverlay.classList.add("flex");

    if (elapsed >= QUICK_SAVE_HOLD_MS && !state.quickSaveTriggered) {
      state.quickSaveTriggered = true;
      quickSaveOverlay.classList.add("hidden");
      quickSaveOverlay.classList.remove("flex");
      exportPureWhitePNG();
    }
  } else {
    state.fiveFingerStartTime = 0;
    state.quickSaveTriggered = false;
    quickSaveOverlay.classList.add("hidden");
    quickSaveOverlay.classList.remove("flex");
  }
}

// =========================================================
// 10. VIRTUAL CURSOR RENDERING
// =========================================================
function updateVirtualCursor() {
  if (!state.cursorVisible) {
    virtualCursor.classList.add("hidden");
    return;
  }

  virtualCursor.classList.remove("hidden");
  virtualCursor.style.left = `${state.cursorX}px`;
  virtualCursor.style.top = `${state.cursorY}px`;

  cursorCore.className =
    "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-100";

  if (state.gesture === "PINCH") {
    cursorCore.classList.add("cursor-pinch");
    cursorCore.style.backgroundColor = "#F59E0B";
  } else if (state.gesture === "POINT") {
    cursorCore.classList.add("cursor-point");
    cursorCore.style.backgroundColor =
      state.activeMode === "fill" ? state.activeColor : "#38BDF8";
  } else {
    cursorCore.classList.add("cursor-hover");
    cursorCore.style.backgroundColor = "transparent";
  }
}

// =========================================================
// 11. MEDIAPIPE HAND LANDMARKER & MAIN LOOP
// =========================================================
let handLandmarker = null;
let lastVideoTime = -1;

async function initMediaPipe() {
  try {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "./assets/models/hand_landmarker.task",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 1,
    });

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720, facingMode: "user" },
      audio: false,
    });
    videoEl.srcObject = stream;
    videoEl.addEventListener("loadeddata", () => {
      updateModePill("NONE");
      requestAnimationFrame(mainLoop);
    });
  } catch (err) {
    console.error("MediaPipe / Webcam init error:", err);
    modePillIcon.textContent = "🖱️";
    modePillText.textContent = "MODE MOUSE (KAMERA TIDAK TERSEDIA)";
    showToast("Kamera tidak ditemukan — gunakan mouse untuk mencoba", "warning");
    requestAnimationFrame(mainLoop);
  }
}

function mainLoop(now) {
  // FPS Calculation
  state.frameCount++;
  if (now - state.lastFpsTime >= 1000) {
    state.fps = state.frameCount;
    state.frameCount = 0;
    state.lastFpsTime = now;
    fpsText.textContent = `LIVE • ${state.fps} FPS`;
  }

  // Hand Detection
  if (handLandmarker && videoEl.readyState >= 2 && videoEl.currentTime !== lastVideoTime) {
    lastVideoTime = videoEl.currentTime;
    const results = handLandmarker.detectForVideo(videoEl, now);

    if (results.landmarks && results.landmarks.length > 0) {
      const lm = results.landmarks[0];
      const rawX = (1 - lm[8].x) * window.innerWidth;
      const rawY = lm[8].y * window.innerHeight;

      // EMA Smoothing (alpha = 0.35)
      state.cursorX = state.cursorX + EMA_ALPHA * (rawX - state.cursorX);
      state.cursorY = state.cursorY + EMA_ALPHA * (rawY - state.cursorY);
      state.cursorVisible = true;

      const prevGesture = state.gesture;
      state.gesture = classifyGesture(lm);
      if (state.gesture !== prevGesture) {
        updateModePill(state.gesture);
      }

      handleCanvasGesture(prevGesture);
      updateDwellSystem(now);
      updateQuickSave(now);
    } else {
      state.cursorVisible = false;
      if (state.gesture !== "NONE") {
        state.gesture = "NONE";
        updateModePill("NONE");
      }
      state.interaction = null;
      clearDwell();
      updateQuickSave(now);
    }
  }

  updateVirtualCursor();
  renderCanvas();
  requestAnimationFrame(mainLoop);
}

// =========================================================
// 12. UI EVENT LISTENERS & MOUSE FALLBACK
// =========================================================
function bindUIEvents() {
  // Shape Dock
  document.getElementById("btn-add-square").addEventListener("click", () => spawnShape("square"));
  document.getElementById("btn-add-rectangle").addEventListener("click", () => spawnShape("rectangle"));
  document.getElementById("btn-add-triangle").addEventListener("click", () => spawnShape("triangle"));
  document.getElementById("btn-add-circle").addEventListener("click", () => spawnShape("circle"));
  document.getElementById("btn-bring-front").addEventListener("click", bringSelectedToFront);
  document.getElementById("btn-delete-shape").addEventListener("click", deleteSelectedShape);

  // Header Actions
  document.getElementById("btn-reset").addEventListener("click", resetCanvas);
  document.getElementById("btn-save-png").addEventListener("click", exportPureWhitePNG);

  cameraOpacitySlider.addEventListener("input", (e) => {
    const val = Number(e.target.value);
    state.cameraOpacity = val / 100;
    videoEl.style.opacity = String(state.cameraOpacity);
    cameraOpacityVal.textContent = `${val}%`;
  });

  // Mode Switcher
  const btnTransform = document.getElementById("mode-btn-transform");
  const btnVertex = document.getElementById("mode-btn-vertex");
  const btnFill = document.getElementById("mode-btn-fill");

  function setActiveMode(mode, activeBtn, label) {
    state.activeMode = mode;
    [btnTransform, btnVertex, btnFill].forEach((b) => b.classList.remove("active"));
    activeBtn.classList.add("active");
    updateModePill(state.gesture);
    showToast(label, "info");
  }

  btnTransform.addEventListener("click", () =>
    setActiveMode("transform", btnTransform, "Mode Transformasi aktif")
  );
  btnVertex.addEventListener("click", () =>
    setActiveMode("vertex", btnVertex, "Mode Edit Sudut aktif")
  );
  btnFill.addEventListener("click", () =>
    setActiveMode("fill", btnFill, "Mode Drop Warna aktif")
  );

  // Color Swatches
  const swatches = document.querySelectorAll(".color-swatch");
  swatches.forEach((btn) => {
    btn.addEventListener("click", () => {
      swatches.forEach((s) => s.classList.remove("active"));
      btn.classList.add("active");
      state.activeColor = btn.dataset.color;
    });
  });

  // Collapsible Cheat-Sheet
  const cheatBody = document.getElementById("cheatsheet-body");
  const cheatChevron = document.getElementById("cheatsheet-chevron");
  document.getElementById("btn-toggle-cheatsheet").addEventListener("click", () => {
    const hidden = cheatBody.classList.toggle("hidden");
    cheatChevron.style.transform = hidden ? "rotate(180deg)" : "rotate(0deg)";
  });

  // Mouse Fallback on Canvas (for testing without webcam)
  let mouseDown = false;
  canvas.addEventListener("mousedown", (e) => {
    mouseDown = true;
    const { x, y } = getStageCoords(e.clientX, e.clientY);
    const selected = getSelectedShape();

    if (state.activeMode === "fill") {
      const hit = findTopShapeAt(x, y);
      if (hit) {
        state.selectedId = hit.id;
        hit.fillColor = state.activeColor;
        updateSelectedDims();
      }
      return;
    }

    if (selected && state.activeMode === "vertex" && selected.vertices) {
      const vIdx = findHitVertex(selected, x, y);
      if (vIdx !== null) {
        state.interaction = {
          type: "vertex",
          shapeId: selected.id,
          vertexIdx: vIdx,
        };
        return;
      }
    }

    if (selected && state.activeMode === "transform") {
      const handle = findHitHandle(selected, x, y);
      if (handle) {
        state.interaction = {
          type: "resize",
          shapeId: selected.id,
          handle,
          startX: x,
          startY: y,
          origX: selected.x,
          origY: selected.y,
          origW: selected.width,
          origH: selected.height,
          origVertices: selected.vertices
            ? selected.vertices.map((v) => ({ x: v.x, y: v.y }))
            : null,
        };
        return;
      }
    }

    const hit = findTopShapeAt(x, y);
    if (hit) {
      state.selectedId = hit.id;
      updateSelectedDims();
      startInteractionForShape(hit, x, y);
    } else {
      state.selectedId = null;
      updateSelectedDims();
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (!mouseDown || !state.interaction) return;
    const { x, y } = getStageCoords(e.clientX, e.clientY);
    const shape = state.shapes.find((s) => s.id === state.interaction.shapeId);
    if (!shape) return;

    if (state.interaction.type === "vertex" && shape.vertices) {
      const snapped = applyMagneticSnap(shape.id, state.interaction.vertexIdx, x, y);
      shape.vertices[state.interaction.vertexIdx].x = snapped.x;
      shape.vertices[state.interaction.vertexIdx].y = snapped.y;
      syncBoundingBox(shape);
      updateSelectedDims();
      return;
    }

    const dx = x - state.interaction.startX;
    const dy = y - state.interaction.startY;
    if (state.interaction.type === "drag") {
      applyShapeDrag(shape, dx, dy, state.interaction);
    } else if (state.interaction.type === "resize") {
      applyShapeResize(shape, dx, dy, state.interaction);
      updateSelectedDims();
    }
  });

  window.addEventListener("mouseup", () => {
    mouseDown = false;
    state.interaction = null;
    state.snapGuides = [];
  });
}

// =========================================================
// BOOTSTRAP
// =========================================================
initIcons();
resizeCanvas();
bindUIEvents();
initMediaPipe();
