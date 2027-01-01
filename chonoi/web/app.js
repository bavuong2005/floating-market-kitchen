import { createStick } from "./ui-stick.js";
import { createCanvasControls } from "./ui-canvas-controls.js";
import { createCommitmentUi } from "./commitments.js?v=1";
import { CAST, POSES } from "./cast.js";
import { createWorld3D } from "./render3d/index.js?v=2";
import {
  createHudRenderer,
  DISH_NAME,
  KIND_NAME,
  dn,
  asItemList,
  isUsableItem,
} from "./hud.js";

/**
 * Quán Ăn Chợ Nổi — Full-3D Client Controller (app.js)
 * Kết nối Python Live Server (/state, /input, /cook, /menu, ...) với Three.js 3D Engine,
 * HUD hiện đại đồng bộ 3D và hệ thống âm thanh mộc mạc miền Tây (Web Audio offline).
 */

const worldCanvas = document.getElementById("world3d");
const hudCanvas = document.getElementById("hud2d");
const webglFallback = document.getElementById("webgl-fallback");
const ctx = hudCanvas.getContext("2d");

const params = new URLSearchParams(location.search);
const DEMO = params.get("demo");
const clientId = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
const nativeFetch = window.fetch.bind(window);
window.fetch = function (url, options = {}) {
  if (typeof url === "string" && url.startsWith("/") && options.method === "POST") {
    const actionId = crypto.randomUUID ? crypto.randomUUID() : (Date.now() + "-" + Math.random());
    options = {
      ...options,
      headers: {
        "X-Chonoi-Action": actionId,
        ...options.headers,
        "X-Chonoi-Client": clientId,
      },
    };
  }
  return nativeFetch(url, options);
};

// --- Dữ liệu Demo cho nút Xem nhanh ---
const DEMO_DATA = {
  day: 1,
  day_plan: {
    dishes: [{ id: "ca_loc_nuong_trui", count: 3 }, { id: "goi_bong_sung", count: 3 }],
    need: { ca_loc: 3, bong_sung: 6 },
  },
  inventory_in: { ca_loc: 3, bong_sung: 6, ca_linh: 0 },
  cookable: ["ca_loc_nuong_trui", "goi_bong_sung"],
  day_result: { served: 5, left: 1, money: 420, tip: 40, bonus: 15, rep_delta: 0.2, reputation: 3.2 },
  shop: { money: 420 },
  summary: { money: 1800, score: 2100, reputation: 4.2, top_dish: "lau_ca_linh_dien_dien", days: 5 },
  fresh_snap: {
    mode: "gather", day: 1, tick: 120, time_left_ticks: 9000, hold_capacity: 12,
    player: { pos: [20, 4], oxygen_ticks: 1200, oxygen_max_ticks: 1800, hp: 3, hp_max: 3, at_surface: false, catch_cd_ticks: 0 },
    hold: [
      { id: "I1", kind: "ca_linh", fresh: 92.4 },
      { id: "I2", kind: "ca_loc", fresh: 55.0 },
      { id: "I3", kind: "bong_sung", fresh: 28.1 },
      { id: "I4", kind: "ca_keo", fresh: 12.0 },
    ],
    nodes: [
      { id: "N1", pos: [15, 0], kind: "bong_sung", ready: true },
      { id: "N2", pos: [35, 0], kind: "bong_dien_dien", ready: false, regrow_ticks: 180 },
      { id: "N3", pos: [60, 0], kind: "keo_neo", ready: true },
    ],
    fish: [
      { id: "F1", pos: [18, 5], kind: "ca_linh", heading_deg: 30 },
      { id: "F2", pos: [25, 12], kind: "ca_loc", heading_deg: 180, alert_state: "warning" },
      { id: "F3", pos: [40, 20], kind: "ca_keo", heading_deg: 90 },
    ],
    monsters: [{ id: "M1", pos: [28, 15], warn_radius: 10, state: "patrol" }],
    events: [
      { day: 1, tick: 90, name: "spoiled", data: { item_id: "I3", kind: "bong_sung", location: "hold" } },
      { day: 1, tick: 100, name: "fish_caught", data: { fish_id: "F2", kind: "ca_loc" } },
    ],
    day_plan: { need: { ca_loc: 3, bong_sung: 6, ca_linh: 3 } },
    meta: { bounds: { x: [0, 100], d: [0, 30] }, dock_pos: [2, 0], dock_radius: 3, catch_radius: 2.5, duration_s: 180 },
  },
  fresh_quan: {
    mode: "quan", day: 5, tick: 200, time_left_ticks: 4200, money: 460, shift_earned: 180, reputation: 4.2,
    player: { pos: [7, 5] }, hand: "ca_loc_nuong_trui",
    active_upgrades: { cooler: 1, stove: 1, seat: 1 },
    stock: [
      { id: "I10", kind: "ca_loc", fresh: 80 },
      { id: "I11", kind: "bong_sung", fresh: 45 },
      { id: "I12", kind: "ca_linh", fresh: 22 },
      { id: "I13", kind: "keo_neo", fresh: 18 },
    ],
    counter: { id: "QUAY", pos: [4, 5], slots: [{ dish_id: "lau_mam", warm: true }, null] },
    stoves: [
      { id: "B1", pos: [2, 8], state: "cooking", dish: "ca_loc_nuong_trui", cook_ticks_left: 180 },
      { id: "B2", pos: [5, 8], state: "ready", dish: "goi_bong_sung", cook_ticks_left: 0 },
    ],
    tables: [
      { id: "T1", pos: [9, 2] }, { id: "T2", pos: [13, 2], dirty: true },
      { id: "T3", pos: [9, 6] }, { id: "T4", pos: [13, 6] },
    ],
    customers: [
      { id: "C1", table_id: "T1", state: "waiting", dish_id: "ca_loc_nuong_trui", guest_name: "Chú Bảy", guest_sprite: "guest_man", patience_ticks_left: 1200, patience_max_ticks: 3600 },
      { id: "C2", table_id: "T3", state: "eating", dish_id: "goi_bong_sung", guest_name: "Dì Sáu", guest_sprite: "guest_woman" },
    ],
    events: [],
    meta: { bounds: { x: [0, 16], z: [0, 10] }, patience_s: 60, duration_s: 180 },
  },
};

const presentation = {
  particles: { limit: 96, catch_count: 8, catch_life: 12 },
  shake: { catch: 1, damage: 3, catch_ms: 65, damage_ms: 110 },
  service_pose_ms: 220,
  bell: { b1_hz: 659, b2_hz: 830.3, spacing_ms: 70 },
  floaters: { life: 27, velocity: -0.444 },
  quality3d: { default: "high" },
};
fetch("presentation.json").then((r) => r.json()).then((c) => Object.assign(presentation, c)).catch(() => {});

// --- Khởi tạo tùy chọn người dùng từ localStorage ---
const prefs = {
  soundOn: true,
  captionsOn: true,
  volumeMix: { music: 0.45, ambience: 0.65, effects: 0.8 },
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  highContrast: false,
  largeType: false,
  dialogueSpeed: 22,
  quality3d: "high",
};
try {
  const s = localStorage.getItem("chonoi_sfx_sound");
  const c = localStorage.getItem("chonoi_sfx_captions");
  const m = localStorage.getItem("chonoi_audio_mix");
  const rm = localStorage.getItem("chonoi_reduced_motion");
  const ds = localStorage.getItem("chonoi_dialogue_speed");
  const q3 = localStorage.getItem("chonoi_quality_3d");
  if (s === "0") prefs.soundOn = false;
  if (c === "0") prefs.captionsOn = false;
  if (m) Object.assign(prefs.volumeMix, JSON.parse(m));
  if (rm !== null) prefs.reducedMotion = rm === "1";
  prefs.largeType = localStorage.getItem("chonoi_large_type") === "1";
  prefs.highContrast = localStorage.getItem("chonoi_contrast") === "1";
  if (ds && [0, 12, 22, 38].includes(Number(ds))) prefs.dialogueSpeed = Number(ds);
  if (q3 === "low" || q3 === "high") prefs.quality3d = q3;
} catch (_) { /* ignore */ }
if (params.get("quality") === "low") prefs.quality3d = "low";

// --- Khởi tạo Engine Full 3D ---
const opening = document.getElementById("opening");
const loading = opening.querySelector("progress");
const message = opening.querySelector("span");
if (prefs.reducedMotion) opening.classList.add("still");
const world3d = await createWorld3D(worldCanvas, {
  quality: prefs.quality3d,
  onProgress(done, total) {
    loading.max = total + 1;
    loading.value = done;
    if (done === total) message.textContent = "Đang thắp đèn bên bến…";
  },
}).catch(() => null);
if (!world3d?.supported) {
  opening.remove();
  if (!world3d) {
    webglFallback.querySelector("h1").textContent = "Chưa mở được quán";
    webglFallback.querySelector("p").textContent = "Kiểm tra dữ liệu game và kết nối với cửa sổ chạy game rồi thử lại.";
  }
  webglFallback.hidden = false;
  webglFallback.querySelector("a").focus();
} else {
  openKitchen();
}

function openKitchen() {
function savePrefs() {
  try {
    localStorage.setItem("chonoi_large_type", state.largeType ? "1" : "0");
    localStorage.setItem("chonoi_contrast", state.highContrast ? "1" : "0");
    localStorage.setItem("chonoi_sfx_sound", state.soundOn ? "1" : "0");
    localStorage.setItem("chonoi_sfx_captions", state.captionsOn ? "1" : "0");
    localStorage.setItem("chonoi_audio_mix", JSON.stringify(state.volumeMix));
    localStorage.setItem("chonoi_reduced_motion", state.reducedMotion ? "1" : "0");
    localStorage.setItem("chonoi_dialogue_speed", String(state.dialogueSpeed));
    localStorage.setItem("chonoi_quality_3d", state.quality3d);
  } catch (_) { /* ignore */ }
}

// --- Trạng thái chia sẻ giữa App Core & HUD ---
const state = {
  DEMO,
  DEMO_DATA,
  debugMode: params.get("debug") === "1",
  snap: null,
  offline: false,
  uiScreen: DEMO === "dayIntro" ? "dayDialogue" : DEMO || "menu",
  album: { index: 0, pose: 1, yaw: 0, since: 0 },
  closeUp: false,
  servingPreview: null,
  dialogueLine: 0,
  dialogueRevealed: false,
  dialogueVoiceStep: 0,
  chosenMenu: [],
  menuSending: false,
  pinnedDish: null,
  pinnedDay: null,
  stockOpen: false,
  expandedOrders: {},
  endingShown: false,
  paused: DEMO === "pause",
  highContrast: params.has("contrast") ? params.get("contrast") === "1" : prefs.highContrast,
  largeType: prefs.largeType,
  introSince: performance.now(),
  pauseRequest: null,
  buttons: [],
  hoverButtonId: null,
  floaters: [],
  captionLines: [],
  fpsEMA: 60,
  gameTime: 0,
  soundOn: prefs.soundOn,
  captionsOn: prefs.captionsOn,
  volumeMix: { ...prefs.volumeMix },
  reducedMotion: prefs.reducedMotion,
  dialogueSpeed: prefs.dialogueSpeed,
  quality3d: prefs.quality3d,
  audioSettings: false,
  selectedRoute: "shore",
  selectedServiceStyle: "quick",
  shopFlash: "",
  cookPicker: null,
  counterPicker: false,
  serviceMessage: "",
  boatReply: null,
  tutorialHidden: false,
  tutorialProgress: new Set(),

  isDayMode() { return state.snap && state.snap.mode === "day"; },
  simPhase() { return (state.snap && (state.snap.phase || state.snap.meta?.phase)) || null; },
  gameplayPhase() {
    if (!state.snap) return "gather";
    return state.snap.mode === "day" ? state.snap.phase : state.snap.mode;
  },
  isGatherUnderwater(player, meta = state.snap?.meta) {
    if (!player) return false;
    if (typeof player.at_surface === "boolean") return !player.at_surface;
    return (player.pos?.[1] || 0) > (meta?.surface_depth ?? 1.5);
  },
  holdItems() { return asItemList(state.snap?.hold); },
  stockItems() {
    if (state.snap?.stock) return asItemList(state.snap.stock);
    if (state.DEMO && DEMO_DATA.fresh_quan) return asItemList(DEMO_DATA.fresh_quan.stock);
    return [];
  },
  holdCounts(usableOnly) {
    const o = {};
    state.holdItems().forEach((it) => {
      if (usableOnly && !isUsableItem(it)) return;
      if (it.kind) o[it.kind] = (o[it.kind] || 0) + 1;
    });
    return o;
  },
  stockCounts(usableOnly) {
    const o = {};
    state.stockItems().forEach((it) => {
      if (usableOnly && !isUsableItem(it)) return;
      if (it.kind) o[it.kind] = (o[it.kind] || 0) + 1;
    });
    return o;
  },
  dayPlan() {
    const raw = (state.snap && (state.snap.day_plan || state.snap.meta?.day_plan)) || (state.DEMO ? DEMO_DATA.day_plan : null);
    if (!raw) return null;
    let dishes = raw.dishes;
    if (dishes && !Array.isArray(dishes) && typeof dishes === "object") {
      dishes = Object.keys(dishes).map((id) => ({ id, count: dishes[id] }));
    }
    return { dishes, need: raw.need || raw.ingredients || null };
  },
  dayNum() {
    const d = state.snap && (state.snap.day ?? state.snap.meta?.day ?? state.snap.day_number);
    if (d !== undefined && d !== null && typeof d !== "object") return d;
    return state.DEMO ? DEMO_DATA.day : "—";
  },
  dayDialogue() {
    if (state.uiScreen === "endingDialogue" && state.snap?.ending) return state.snap.ending;
    if (!state.DEMO && state.snap?.dialogue?.length) return state.snap.dialogue;
    const plan = state.dayPlan();
    const dishes = (plan?.dishes || []).map(({ id, count }) => count + " phần " + dn(id));
    const ingredients = Object.entries(plan?.need || {}).map(([id, count]) => (KIND_NAME[id] || id) + " ×" + count);
    return [
      { elder: true, words: dishes.length ? "Út ơi, tối nay quán mình tính bán " + dishes.join(", ") + "." : "Út ơi, mình coi lại chỉ tiêu trước khi xuống sông nghen." },
      { elder: false, words: ingredients.length ? "Dạ, con ghi vô sổ rồi. Mình cần đem về " + ingredients.join(", ") + "." : "Dạ, con coi giỏ rồi tính đường đi." },
      { elder: true, expression: "happy", words: "Đi gần bến thì dễ quay về. Lặn sâu nhớ chừa oxy ngoi lên nghen con." },
      { elder: false, words: "Dạ, để con coi lại sổ rồi chọn tuyến nghen bà." },
    ];
  },
  dialogueVisibleCount() {
    return state.dialogueRevealed || state.reducedMotion || state.dialogueSpeed === 0
      ? Infinity
      : Math.max(0, Math.floor((performance.now() - state.introSince) / state.dialogueSpeed));
  },
  shopCatalog() {
    const snap = state.snap;
    if (snap?.shop && typeof snap.shop === "object" && !Array.isArray(snap.shop)) {
      const keys = Object.keys(snap.shop);
      if (keys.length && snap.shop[keys[0]]?.level !== undefined) return snap.shop;
    }
    const metaShop = snap?.meta?.shop;
    if (metaShop?.upgrades) {
      const ups = snap.upgrades || {};
      const out = {};
      Object.keys(metaShop.upgrades).forEach((uid) => {
        const lv = ups[uid] || 0;
        const arr = metaShop.upgrades[uid] || [];
        out[uid] = { level: lv, max_level: arr.length, next: arr.find((e) => e.level === lv + 1) || null };
      });
      return out;
    }
    return state.DEMO ? {
      oxygen: { level: 0, max_level: 2, next: { level: 1, price: 200, oxygen_max_s: 45 } },
      hp: { level: 0, max_level: 2, next: { level: 1, price: 250, hp_max: 4 } },
    } : {};
  },
  upgradeTitle(uid) {
    return {
      oxygen: "Bình oxy", hp: "Áo phao", seat: "Đệm ghế T1",
      basket: "Giỏ rộng", cooler: "Thùng giữ lạnh", stove: "Bếp cải tiến",
    }[uid] || uid;
  },
  upgradeNextDesc(nxt) {
    if (!nxt) return "";
    if (nxt.oxygen_max_s) return nxt.oxygen_max_s + "s oxy";
    if (nxt.hp_max) return nxt.hp_max + " Máu";
    return nxt.desc || ("cấp " + nxt.level);
  },
  playDialogueVoice(line, visible) {
    playDialogueVoice(line, visible);
  },
  sfxEdgeWarn(nearMonster, angry) {
    sfxEdgeWarn(nearMonster, angry);
  },
};

// --- Hệ thống Âm thanh Mộc Mạc Miền Tây (Web Audio offline) ---
let audioCtx = null;
let audioBus = null;
let updateAcousticMusic = null;
let ambient = null;
let ambientKey = "";
let nextBellAt = 0;
let nearMonsterLatch = false;
let angryCustLatch = false;
const sfxSeen = new Set();

function sliderToGain(slider01) {
  const s = Math.max(0, Math.min(1, Number(slider01) || 0));
  return s <= 0 ? 0 : s * s; // perceptual curve (audio-design): tránh trượt tuyến tính bị dồn ở đáy
}

function ensureAudio() {
  if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      audioBus = {
        master: audioCtx.createGain(),
        music: audioCtx.createGain(),
        musicDuck: audioCtx.createGain(),
        ambience: audioCtx.createGain(),
        effects: audioCtx.createGain(),
        voice: audioCtx.createGain(),
        limiter,
      };
      audioBus.musicDuck.gain.value = 1;
      audioBus.music.connect(audioBus.musicDuck);
      audioBus.musicDuck.connect(audioBus.master);
      audioBus.ambience.connect(audioBus.master);
      audioBus.effects.connect(audioBus.master);
      audioBus.voice.connect(audioBus.master);
      audioBus.master.connect(limiter);
      limiter.connect(audioCtx.destination);
      if (window.createAcousticMusic) updateAcousticMusic = window.createAcousticMusic(audioCtx, audioBus.music);
      applyAudioMix();
    } catch (_) { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === "suspended" && !document.hidden) audioCtx.resume().catch(() => {});
  return audioCtx;
}

function applyAudioMix() {
  if (!audioCtx || !audioBus) return;
  const now = audioCtx.currentTime;
  audioBus.master.gain.setTargetAtTime(state.soundOn ? 1 : 0, now, 0.02);
  audioBus.music.gain.setTargetAtTime(sliderToGain(state.volumeMix.music), now, 0.04);
  audioBus.ambience.gain.setTargetAtTime(sliderToGain(state.volumeMix.ambience), now, 0.04);
  const sfxGain = sliderToGain(state.volumeMix.effects);
  audioBus.effects.gain.setTargetAtTime(sfxGain, now, 0.04);
  audioBus.voice.gain.setTargetAtTime(sfxGain, now, 0.04);
}

let bellDuckUntil = 0;
function duckMusicAt(t0) {
  if (!audioBus) return;
  bellDuckUntil = Math.max(bellDuckUntil, t0 + 0.45);
  const g = audioBus.musicDuck.gain;
  g.cancelScheduledValues(t0);
  g.setValueAtTime(g.value, t0);
  g.linearRampToValueAtTime(0.58, t0 + 0.03);
  g.linearRampToValueAtTime(1.0, t0 + 0.43);
}

document.addEventListener("visibilitychange", () => {
  if (!audioCtx) return;
  if (document.hidden) {
    if (audioCtx.state === "running") audioCtx.suspend().catch(() => {});
  } else if (state.soundOn && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
});

function startAmbience(ctxAudio) {
  const len = ctxAudio.sampleRate * 2;
  const buf = ctxAudio.createBuffer(1, len, ctxAudio.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 2.8;
  }
  const src = ctxAudio.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctxAudio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 600;
  const gain = ctxAudio.createGain();
  gain.gain.value = 0.0001;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioBus.ambience);
  src.start();
  return { src, filter, gain };
}

function updateAmbience() {
  if (!audioCtx || !audioBus) return;
  const activePlay = state.uiScreen === "play" && !state.paused && !state.snap?.finished;
  const inDialogue = state.uiScreen === "dayDialogue" || state.uiScreen === "endingDialogue";
  const phase = activePlay ? state.gameplayPhase() : (inDialogue ? "gather" : null);
  const underwater = activePlay && phase === "gather" && state.isGatherUnderwater(state.snap?.player);
  const crowd = activePlay && phase === "quan" ? (state.snap?.customers?.length || 0) : 0;

  // Giảm nhẹ nhạc nền (-6 dB) khi Bà Tư / Út Vy hội thoại qua bus musicDuck riêng (không đè slider của người chơi)
  const now = audioCtx.currentTime;
  if (now >= bellDuckUntil) {
    audioBus.musicDuck.gain.setTargetAtTime(inDialogue ? 0.50 : 1.0, now, inDialogue ? 0.08 : 0.28);
  }

  if (updateAcousticMusic) {
    updateAcousticMusic(state.soundOn ? phase : null, underwater, crowd);
  }
  if (!state.soundOn || !phase) {
    if (ambient) {
      ambient.gain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
    }
    return;
  }
  if (!ambient) ambient = startAmbience(audioCtx);
  const key = phase + (underwater ? ":deep" : inDialogue ? ":dlg" : ":surf");
  if (key !== ambientKey) {
    ambientKey = key;
    ambient.filter.frequency.setTargetAtTime(phase === "quan" ? 420 : (underwater ? 260 : 780), now, 0.12);
    ambient.gain.gain.setTargetAtTime(inDialogue ? 0.018 : (phase === "quan" ? 0.032 : (underwater ? 0.048 : 0.035)), now, 0.12);
  }
}

function playTone(freq, dur, type = "triangle", vol = 0.05, delay = 0, { vary = 0, glideTo = 0, bus = "effects" } = {}) {
  if (!state.soundOn) return;
  const c = ensureAudio();
  if (!c || !audioBus) return;
  const pitchMul = vary > 0 ? (1 + (Math.random() * 2 - 1) * vary) : 1;
  const volMul = vary > 0 ? (1 + (Math.random() * 2 - 1) * (vary * 1.4)) : 1;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq * pitchMul, t0);
  if (glideTo > 0) osc.frequency.exponentialRampToValueAtTime(glideTo * pitchMul, t0 + dur);
  const peak = Math.max(0.0002, vol * volMul);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(audioBus[bus] || audioBus.effects);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function playUiClick() {
  playTone(540, 0.042, "triangle", 0.028, 0, { vary: 0.04, glideTo: 420 });
}

function playDialogueVoice(line, visible) {
  if (!Number.isFinite(visible) || visible >= line.words.length) return;
  const step = Math.floor(visible / 4);
  if (step <= state.dialogueVoiceStep) return;
  state.dialogueVoiceStep = step;
  const letter = line.words[visible - 1];
  if (document.hidden || !state.soundOn || !letter || !/\p{L}/u.test(letter)) return;
  const base = line.elder ? 185 : 320;
  const pitch = base * (1 + ((letter.codePointAt(0) % 5) - 2) * 0.045);
  playTone(pitch, line.elder ? 0.075 : 0.055, "sine", line.elder ? 0.036 : 0.026, 0, { vary: 0.02, bus: "voice" });
}

function pushCaption(text) {
  if (!text) return;
  state.captionLines.push({ text, until: performance.now() + 2600 });
  if (state.captionLines.length > 3) state.captionLines.shift();
}

const SFX_SPECS = {
  fish_caught: { caption: "[♪] Bắt được cá!", play() { playTone(523, 0.09, "triangle", 0.06, 0, { vary: 0.05 }); playTone(659, 0.13, "triangle", 0.055, 0.06, { vary: 0.05 }); } },
  catch_missed: { caption: null, play() { playTone(260, 0.08, "sine", 0.03, 0, { vary: 0.06, glideTo: 195 }); } },
  gather: { caption: "[♪] Hái rau tươi", play() { playTone(440, 0.08, "triangle", 0.05, 0, { vary: 0.05 }); playTone(587, 0.11, "triangle", 0.045, 0.05, { vary: 0.05 }); } },
  dive: { caption: null, play() { playTone(380, 0.13, "sine", 0.036, 0, { vary: 0.05, glideTo: 165 }); } },
  surface: { caption: null, play() { playTone(210, 0.12, "sine", 0.036, 0, { vary: 0.05, glideTo: 480 }); } },
  monster_hit: { caption: "[!] Bị cá sấu cắn!", play() { playTone(130, 0.22, "sawtooth", 0.06, 0, { vary: 0.04, glideTo: 82 }); playTone(98, 0.24, "triangle", 0.06, 0.08, { vary: 0.04 }); } },
  choke: { caption: "[!] Ngạt nước (−1 Máu)", play() { playTone(145, 0.2, "triangle", 0.055, 0, { vary: 0.04, glideTo: 105 }); } },
  oxygen_empty: { caption: "[!] Hết oxy!", play() { playTone(320, 0.12, "sine", 0.05); playTone(240, 0.18, "sine", 0.05, 0.12); } },
  faint: { caption: "[!] Ngất xỉu!", play() { playTone(220, 0.2, "triangle", 0.06); playTone(140, 0.35, "triangle", 0.06, 0.15); } },
  spoiled: { caption: "[!] Có nguyên liệu bị ươn", play() { playTone(210, 0.16, "triangle", 0.04, 0, { glideTo: 160 }); } },
  cook_started: { caption: "[♪] Bắt bếp nấu món", play() { playTone(392, 0.08, "triangle", 0.045, 0, { vary: 0.05, glideTo: 466 }); } },
  fish_turned: { caption: "[♪] Lật cá đúng nhịp!", play() { playTone(587, 0.09, "triangle", 0.055, 0, { vary: 0.04 }); playTone(784, 0.15, "sine", 0.055, 0.06, { vary: 0.04 }); } },
  dish_picked: { caption: "[♪] Lấy món lên tay", play() { playTone(494, 0.08, "sine", 0.04, 0, { vary: 0.05, glideTo: 587 }); } },
  served: { caption: "[♪] Giao món cho khách", play() { playTone(523, 0.09, "triangle", 0.05, 0, { vary: 0.05 }); playTone(659, 0.12, "triangle", 0.05, 0.06, { vary: 0.05 }); } },
  table_cleaned: { caption: "[♪] Dọn sạch bàn", play() { playTone(622, 0.09, "sine", 0.04, 0, { vary: 0.06, glideTo: 784 }); } },
  paid: { caption: "[♪] Khách trả tiền + boa!", play() { playTone(659, 0.1, "sine", 0.055, 0, { vary: 0.04 }); playTone(880, 0.18, "sine", 0.055, 0.07, { vary: 0.04 }); } },
  boat_paid: { caption: "[♪] Dì Sáu nhận cá kèo & trả tiền!", play() { playTone(587, 0.1, "sine", 0.06, 0, { vary: 0.03 }); playTone(880, 0.2, "sine", 0.06, 0.08, { vary: 0.03 }); } },
  bought: { caption: "[♪] Đã mua nâng cấp", play() { playTone(523, 0.09, "triangle", 0.055); playTone(784, 0.16, "triangle", 0.055, 0.07); } },
  buy_failed: { caption: "[!] Chưa đủ tiền mua", play() { playTone(190, 0.15, "triangle", 0.045); } },
  customer_left: { caption: "[!] Khách bỏ đi do chờ lâu", play() { playTone(310, 0.12, "triangle", 0.045); playTone(220, 0.2, "triangle", 0.045, 0.1); } },
  monster_warn: { caption: "[!] Cá sấu đang tới gần", play() { playTone(165, 0.14, "triangle", 0.05); } },
  angry_warn: { caption: "[!] Khách sắp mất kiên nhẫn", play() { playTone(440, 0.1, "sine", 0.045); playTone(392, 0.14, "sine", 0.045, 0.1); } },
};

function sfxEdgeWarn(nearMonster, angry) {
  if (state.paused) {
    nearMonsterLatch = !!nearMonster;
    angryCustLatch = !!angry;
    return;
  }
  if (nearMonster && !nearMonsterLatch) {
    nearMonsterLatch = true;
    const k = "warn|m|" + (state.snap?.tick || 0);
    if (!sfxSeen.has(k)) { sfxSeen.add(k); SFX_SPECS.monster_warn.play(); pushCaption(SFX_SPECS.monster_warn.caption); }
  } else if (!nearMonster) nearMonsterLatch = false;
  if (angry && !angryCustLatch) {
    angryCustLatch = true;
    const k = "warn|a|" + (state.snap?.tick || 0);
    if (!sfxSeen.has(k)) { sfxSeen.add(k); SFX_SPECS.angry_warn.play(); pushCaption(SFX_SPECS.angry_warn.caption); }
  } else if (!angry) angryCustLatch = false;
}

const fxCursor = window.createEventCursor();
const audioCursor = window.createEventCursor();

function addFloater(text, x, y, color = "#ffe082", reward = null) {
  const life = reward ? .82 : .65;
  state.floaters.push({ text, x, y, color, reward, phase: state.gameplayPhase(), alpha: 1, life, maxLife: life });
}

function processNewEvents(events, forceUnprimed = false) {
  const freshFx = fxCursor.take(events, !forceUnprimed);
  const freshAudio = audioCursor.take(events, !forceUnprimed);
  const phase = state.gameplayPhase();

  if (freshFx.length) {
    world3d.handleEvents(phase, freshFx, state.snap, state.reducedMotion);
    for (const e of freshFx) {
      const d = e.data || {};
      const px = state.snap?.player?.pos?.[0] ?? 2;
      const py = state.snap?.player?.pos?.[1] ?? 0;
      if (e.name === "fish_caught") addFloater("+" + (KIND_NAME[d.kind] || "Cá").toUpperCase(), px, py, "#9ef0ff", d.kind);
      else if (e.name === "gather") addFloater("+" + (KIND_NAME[d.kind] || "Rau").toUpperCase(), px, py, "#a5f0c8", d.kind);
      else if (e.name === "monster_hit" || e.name === "choke") addFloater("−1 MÁU!", px, py, "#ff7066");
      else if (e.name === "dish_ready") {
        const st = state.snap?.stoves?.find((s) => s.id === d.stove_id);
        if (st) addFloater("✓ " + st.id + " CHÍN!", st.pos[0], st.pos[1], "#ffe082");
      } else if (e.name === "fish_turned") {
        const st = state.snap?.stoves?.find((s) => s.id === d.stove_id);
        if (st) addFloater("LẬT CHUẨN +" + (d.bonus || 6) + "k", st.pos[0], st.pos[1], "#ffd54f");
      } else if (e.name === "paid") {
        const tb = state.snap?.tables?.find((t) => t.id === d.table_id);
        const total = (d.price || d.base_price || 0) + (d.tip || 0) + (d.special_bonus || 0);
        if (tb) addFloater("+" + total + "k", tb.pos[0], tb.pos[1], "#ffe082", "coin");
      } else if (e.name === "boat_paid") {
        const pos = state.snap?.boat?.boat_pos || [15, 5];
        addFloater("+" + (d.amount || 180) + "k", pos[0], pos[1], "#ffe082", "coin");
      } else if (e.name === "spoiled") {
        addFloater("ƯƠN!", px, py, "#ff8a65");
      }
    }
  }

  for (const e of freshAudio) {
    const d = e.data || {};
    if (e.name === "dish_ready") {
      const stoveId = d.stove_id || "B1";
      pushCaption("[♪] Bếp " + stoveId + " chín món!");
      if (state.soundOn) {
        const c = ensureAudio();
        if (c && audioBus && window.playWarmBell) {
          const now = c.currentTime;
          const spacing = (presentation.bell?.spacing_ms || 70) / 1000;
          const delay = Math.max(0, nextBellAt - now);
          nextBellAt = Math.max(now, nextBellAt) + spacing;
          const freq = stoveId === "B2" ? (presentation.bell?.b2_hz || 830.3) : (presentation.bell?.b1_hz || 659);
          window.playWarmBell(c, audioBus.effects, freq, delay, duckMusicAt);
        }
      }
      continue;
    }
    const spec = SFX_SPECS[e.name];
    if (spec) {
      if (spec.caption) pushCaption(spec.caption);
      spec.play();
    }
  }
}

// --- Mạng & Điều khiển ---
const down = new Set();
state.touchUi = matchMedia("(pointer: coarse)").matches;
const stick = createStick(hudCanvas, state, pushInput);
function clearMovement() {
  stick.clear();
  down.clear();
  clearTap();
}
const MOVE_KEYS = { w: "u", arrowup: "u", s: "d", arrowdown: "d", a: "l", arrowleft: "l", d: "r", arrowright: "r" };
let queue = [], inflight = false, lastSent = "";
let pendingShopDone = false, pendingBuy = null;
let routeRequest = Promise.resolve(), routeChoiceSynced = false;
let serviceStyleRequest = Promise.resolve();
let lastSimPhase = null, userStarted = false;
let serviceRequestPending = false;
let openingEvening = false;

function currentInput() {
  const phase = state.simPhase() || state.snap?.mode;
  const dx = state.stickX || Number(down.has("r")) - Number(down.has("l"));
  let dy = state.stickY || Number(down.has("d")) - Number(down.has("u"));
  if (phase === "quan") dy = -dy;
  const body = { move: [dx, dy], interact: !!tapRelease || down.has("interact"), catch: !!catchRelease || down.has("catch"), shop_done: pendingShopDone, pause: false };
  if (pendingBuy) body.buy = pendingBuy;
  return body;
}

function pushInput() {
  if (state.DEMO && state.DEMO !== "pause") return;
  if (!userStarted && !pendingShopDone && !pendingBuy) return;
  if (["menu", "album", "dayDialogue", "endingDialogue", "dayIntro", "eveningIntro", "dayResult", "summary"].includes(state.uiScreen)) {
    if (!pendingShopDone && !pendingBuy) return;
  }
  const s = JSON.stringify(currentInput());
  if (s === lastSent) return;
  lastSent = s;
  queue.push(s);
  flush();
}

async function flush() {
  if (inflight) return;
  inflight = true;
  while (queue.length) {
    const body = queue.shift();
    try {
      const response = await fetch("/input", { method: "POST", body, headers: { "Content-Type": "application/json" } });
      if (!response.ok && body.includes('"pause":true')) state.pauseRequest = null;
    } catch (_) {
      if (body.includes('"pause":true')) state.pauseRequest = null;
    }
  }
  inflight = false;
}

function setScreen(s) {
  state.previewOpen = false;
  state.uiScreen = s;
  if (s === "dayDialogue" || s === "endingDialogue") {
    state.dialogueLine = 0;
    state.dialogueRevealed = false;
    state.dialogueVoiceStep = 0;
  }
  state.cookPicker = null;
  state.counterPicker = false;
  state.serviceMessage = "";
  state.introSince = performance.now();
  state.buttons = [];
  if (s === "eveningIntro") state.chosenMenu = [...(state.snap?.selected_menu || [])];
}

function pulseThenRelease() {
  lastSent = "";
  pushInput();
  setTimeout(() => {
    pendingShopDone = false;
    pendingBuy = null;
    lastSent = "";
    pushInput();
  }, 40);
}

// If V was pressed during play, return to play only after the server has
// acknowledged the pause. Opening settings from a paused game keeps it paused.
function finishSettings() {
  if (!state.resumeAfterSettings || state.audioSettings || state.pauseRequest) return;
  state.resumeAfterSettings = false;
  if (state.paused && document.hasFocus()) togglePause();
}

function togglePause() {
  if (state.DEMO === "pause") { state.paused = !state.paused; return; }
  if (state.DEMO || !state.snap || state.snap.started === false || state.snap.finished || typeof state.snap.paused !== "boolean") return;
  if (!(state.uiScreen === "play" || state.uiScreen === "shop")) return;
  if (state.pauseRequest) return;
  state.pauseRequest = { target: !state.snap.paused, until: performance.now() + 4000 };
  clearMovement();
  const neutral = { move: [0, 0], interact: false, catch: false, shop_done: false };
  lastSent = JSON.stringify({ ...neutral, pause: false });
  queue.push(JSON.stringify({ ...neutral, pause: true }), lastSent);
  flush();
}

function goPlay() {
  if (serviceRequestPending && state.uiScreen === "dayIntro") return;
  userStarted = true;
  const ph = state.simPhase();
  if (ph === "shop") setScreen("shop");
  else setScreen("play");
  lastSent = "";
  clearMovement();
  if (!state.DEMO && state.snap && state.snap.started === false) {
    routeRequest.then(() => fetch("/start", { method: "POST" })).then(() => {
      state.snap.started = true;
      pushInput();
    }).catch(() => { state.offline = true; });
  } else pushInput();
}

async function startFromMenu(resume = false) {
  if (state.starting || (!state.DEMO && (!state.snap || state.offline))) return;
  if (!resume && !state.DEMO && state.snap?.saved_campaign && !confirm("Chơi lại từ đầu và ghi đè lần lưu hiện tại?")) return;
  state.starting = true;
  try {
    if (resume || (!state.DEMO && state.snap.tick > 0)) {
      const result = await fetch(resume ? "/resume" : "/restart", {method:"POST"});
      if (!result.ok) throw new Error((await result.json()).error || "Chưa mở được lượt chơi.");
      const response = await fetch("/state", {cache:"no-store"});
      if (!response.ok) throw new Error("Chưa đọc được lượt chơi.");
      acceptSnapshot(await response.json());
    }
    userStarted = true;
    lastSimPhase = state.snap.phase;
    if (resume && state.snap.finished) setScreen("summary");
    else if (resume && state.snap.phase === "quan") setScreen("eveningIntro");
    else if (resume ? state.snap.phase === "gather" : state.isDayMode() && state.dayPlan()) setScreen("dayDialogue");
    else goPlay();
  } catch (err) { state.serviceMessage = err.message; }
  finally { state.starting = false; }
}

function chooseRoute(route) {
  state.selectedRoute = route;
  routeRequest = routeRequest.then(() => fetch("/route", {
    method: "POST", body: JSON.stringify({ route }), headers: { "Content-Type": "application/json" },
  })).catch(() => { state.offline = true; });
}

function chooseServiceStyle(style) {
  state.selectedServiceStyle = style;
  serviceStyleRequest = serviceStyleRequest.then(() => fetch("/service-style", {
    method: "POST", body: JSON.stringify({ style }), headers: { "Content-Type": "application/json" },
  })).catch(() => { state.offline = true; });
}

async function submitMenu() {
  if (state.menuSending) return;
  if (!state.chosenMenu.length) { state.serviceMessage = "Chọn món trước khi mở quán."; return; }
  state.menuSending = true;
  try {
    const response = await fetch("/menu", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dishes: state.chosenMenu }),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    state.snap.selected_menu = [...state.chosenMenu];
    skipIntroOrAdvance();
  } catch (err) { state.serviceMessage = err.message; }
  finally { state.menuSending = false; }
}

function skipIntroOrAdvance(emptyChoice) {
  if (state.uiScreen === "dayIntro") goPlay();
  else if (state.uiScreen === "eveningIntro") {
    if (state.snap?.menu_options && !state.snap.can_skip_empty_shift && !state.snap.selected_menu) {
      submitMenu();
      return;
    }
    if (openingEvening || (state.snap?.can_skip_empty_shift && !emptyChoice)) return;
    openingEvening = true;
    const startSnap = state.snap;
    serviceStyleRequest.then(() => fetch("/continue", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(emptyChoice ? { empty_choice: emptyChoice } : {}),
    })).then((res) => {
      if (!res.ok) throw new Error("Không mở được ca");
      if (state.uiScreen === "eveningIntro" && state.snap.run_id === startSnap.run_id) {
        state.snap.started = true;
        setScreen("play");
      }
    }).catch(() => { state.offline = true; }).finally(() => { openingEvening = false; });
  } else if (state.uiScreen === "dayResult") {
    if (state.DEMO) setScreen("shop");
    else goPlay();
  } else if (state.uiScreen === "summary") setScreen("menu");
}

function nextDialogueLine() {
  const lines = state.dayDialogue();
  if (state.dialogueVisibleCount() < lines[state.dialogueLine].words.length) {
    state.dialogueRevealed = true;
  } else if (state.dialogueLine + 1 < lines.length) {
    state.dialogueLine++;
    state.dialogueRevealed = false;
    state.dialogueVoiceStep = 0;
    state.introSince = performance.now();
  } else {
    setScreen(state.uiScreen === "endingDialogue" ? "summary" : "dayIntro");
  }
}

async function sendServiceChoice(path, body) {
  if (serviceRequestPending) return;
  serviceRequestPending = true;
  state.serviceMessage = "";
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json()).error);
    if (path === "/counter") state.counterPicker = false;
  } catch (err) { state.serviceMessage = err.message; }
  finally { serviceRequestPending = false; }
}

async function chooseCookDish(dish) {
  const picker = state.cookPicker;
  if (!picker || picker.sending) return;
  picker.sending = true;
  picker.error = "";
  try {
    const res = await fetch("/cook", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stove: picker.stove, dish }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Không thể nấu món này.");
    if (state.cookPicker === picker) state.cookPicker = null;
  } catch (err) { picker.error = err.message; }
  finally { picker.sending = false; }
}

function toggleSound() {
  ensureAudio();
  state.soundOn = !state.soundOn;
  applyAudioMix();
  savePrefs();
  if (state.soundOn) playTone(660, 0.08, "sine", 0.04);
  updateAmbience();
}

function toggleCaptions() {
  state.captionsOn = !state.captionsOn;
  savePrefs();
  if (state.captionsOn) pushCaption("[♪] Phụ đề bật");
}

function selectMember(index) {
  stopServingPreview();
  state.album.index = (index + CAST.length) % CAST.length;
  state.album.yaw = 0;
  state.album.since = state.gameTime;
}

// Switching between the album and the night market must not reload Three,
// recompile shaders, or send input to an active play session.
let beforeGallery;
function showGallery(mode, focus = null) {
  if (!state.DEMO) beforeGallery = { snap: state.snap, paused: state.paused, stockOpen: state.stockOpen };
  state.DEMO = mode;
  state.paused = false;
  state.stockOpen = false;
  state.floaters.length = state.captionLines.length = 0;
  const index = CAST.findIndex(person => person.id === focus);
  state.closeUp = mode === "cast" && index >= 0;
  selectMember(index >= 0 ? index : state.album.index);
  world3d.resetCamera();
  if (mode === "cast") world3d.clearDynamic();
  setScreen(mode === "cast" ? "play" : "album");
  const url = new URL(location.href);
  url.searchParams.set("demo", mode);
  if (index >= 0) url.searchParams.set("focus", focus);
  else url.searchParams.delete("focus");
  history.replaceState(null, "", url);
  if (mode === "cast") setupCast();
  else state.snap = null;
}

function leaveGallery() {
  const url = new URL(location.href);
  url.searchParams.delete("demo");
  url.searchParams.delete("focus");
  history.replaceState(null, "", url);
  state.DEMO = null;
  Object.assign(state, beforeGallery || { snap: null, paused: false, stockOpen: false });
  beforeGallery = null;
  world3d.clearDynamic();
  world3d.resetCamera();
  setScreen("menu");
}

function setupCast() {
  const snap = state.snap = structuredClone(DEMO_DATA.fresh_quan);
  snap.tables[1].dirty = false;
  snap.customers = [
    { id: "C1", table_id: "T1", state: "waiting", dish_id: "goi_bong_sung", patience_ticks_left: 2800 },
    { id: "C2", table_id: "T2", state: "eating", dish_id: "chao_trang" },
    { id: "C3", table_id: "T3", state: "eating", dish_id: "canh_chua_ca_loc" },
    { ...snap.customers[0], id: "C4", table_id: "T4" },
  ];
  snap.phase_tick = 1200;
  snap.boat = { boat_pos: [16, 5], arrival: 0, departure: 4800, dish: "ca_keo_nuong", portions: 2, delivered: 1 };
}

// Animate a single order on the isolated preview snapshot. The very same
// service event drives the handoff in a live shift, with no server write here.
function stopServingPreview() {
  if (!state.servingPreview) return;
  state.snap = state.servingPreview.before;
  state.servingPreview = null;
  world3d.clearDynamic();
}

function startServingPreview() {
  stopServingPreview();
  const before = state.snap;
  const snap = state.snap = structuredClone(before);
  const guest = snap.customers.find(c => c.table_id === "T1");
  guest.state = "waiting";
  guest.dish_id = snap.hand;
  state.servingPreview = { before, guest, start: state.gameTime, served: false, framing: 0 };
  state.album.yaw = 0;
  world3d.clearDynamic();
}

function updateServingPreview() {
  const scene = state.servingPreview;
  if (!scene || scene.served) return;
  const snap = state.snap;
  const t = state.reducedMotion ? 3 : state.gameTime-scene.start;
  const u = Math.min(1, t/2.25);
  const walk = u*u*(3-2*u);
  // Take the aisle between the counter and Lan's table. Turn towards her
  // before the last step, allowing a moment to settle the plate.
  // Finish beside the spare stool, leaving room for both feet to plant.
  snap.player.pos = [7-.45*Math.sin(walk*Math.PI)+.81*walk**3, 5-3.49*(1-(1-walk)**1.3)];
  scene.framing = walk;
  if (t < 2.28) return;
  scene.served = true;
  scene.guest.state = "eating";
  snap.hand = null;
  world3d.handleEvents("quan", [{ name: "served", data: scene.guest }], snap, state.reducedMotion);
}

// Keyboard holds and a pointer tap use the same stove / counter decisions.
let tapRelease, catchRelease;
function clearTap() {
  clearTimeout(tapRelease);
  clearTimeout(catchRelease);
  catchRelease = undefined;
  tapRelease = undefined;
}
function interact(tap) {
  if (state.paused || state.pauseRequest || state.cookPicker || state.counterPicker || state.audioSettings || state.snap?.finished) return;
  const snap = state.snap;
  if (snap?.service_action?.kind === "boat_serve" && (!snap.hand || snap.hand.order_id || snap.hand.dish_id !== snap.boat?.dish)) {
    const boat = snap.boat;
    const words = snap.hand?.order_id
      ? "Đĩa đó khách bàn đặt rồi, con bưng cho người ta trước đi."
      : snap.hand
        ? "Dì đợi cá kèo nướng nghen Út. Món này con để lại trên quầy cho nóng."
        : boat.delivered
          ? "Dì gói phần đầu rồi. Còn phần nữa là dì kịp chuyến về."
          : "Dì ghé lấy hai phần cá kèo nướng. Chín phần nào con bưng ra phần đó, dì gói lá chuối cho.";
    state.boatReply = { words, until: performance.now() + 5500, run: snap.run_id };
    return;
  }
  if (snap?.service_action?.kind === "counter_pick" && snap.counter?.slots.filter(Boolean).length > 1) {
    clearMovement(); pushInput(); state.counterPicker = true; return;
  }
  if (snap && snap.started !== false && !snap.finished && snap.nearby_idle_stove) {
    clearMovement(); pushInput();
    state.cookPicker = { stove: snap.nearby_idle_stove, menu: snap.cooking_menu, sending: false, error: "" };
    return;
  }
  if (tap) {
    if (tapRelease) return;
    tapRelease = setTimeout(() => { tapRelease = undefined; pushInput(); }, 85);
  } else down.add("interact");
  pushInput();
}

async function restartPlay() {
  if (state.starting || state.DEMO) return;
  clearMovement(); pushInput();
  if (!confirm("Chơi lại từ đầu? Bạn sẽ mất tiến độ của lượt này.")) return;
  state.starting = true;
  try {
    const response = await fetch("/restart", {method:"POST"});
    if (!response.ok) throw new Error("Chưa thể chơi lại. Vui lòng thử lại.");
    // /restart creates a waiting session. The day needs its route choice,
    // and standalone modes still need the usual /start handshake.
    const result = await fetch("/state", {cache:"no-store"});
    if (!result.ok) throw new Error("Chưa đọc được lượt chơi.");
    acceptSnapshot(await result.json());
    if (state.isDayMode()) setScreen("dayDialogue");
    else goPlay();
  } catch (error) { state.serviceMessage = error.message; }
  finally { state.starting = false; }
}

function onButton(id) {
  if (id !== "toggleSound") playUiClick();
  if (id === "album" || id === "castAlbum") { showGallery("album"); return; }
  if (id === "closeAlbum") { leaveGallery(); return; }
  if (id === "demoCast") { showGallery("cast"); return; }
  if (id === "previewServe" && state.DEMO === "cast" && state.closeUp) { startServingPreview(); return; }
  if (id === "castAction" && state.DEMO === "cast" && state.closeUp) {
    stopServingPreview();
    const person = CAST[state.album.index];
    const guest = state.snap.customers.find(c => c.table_id === person.table);
    if (guest) guest.state = guest.state === "eating" ? "waiting" : "eating";
    else if (person.id === 'ut_vy_quan') {
      const dishes = Object.keys(DISH_NAME);
      state.snap.hand = dishes[(dishes.indexOf(state.snap.hand)+1) % dishes.length];
    }
    return;
  }
  if (id === "watchCast" || id === "allTables") {
    state.closeUp = id === "watchCast";
    state.stockOpen = false;
    selectMember(state.closeUp ? CAST.findIndex(m => m.id === "guest_girl_mai") : state.album.index);
    world3d.resetCamera();
    return;
  }
  if (id.startsWith("member:")) { selectMember(Number(id.slice(7))); return; }
  if (id.startsWith("pose:")) {
    state.album.pose = Number(id.slice(5));
    state.album.since = state.gameTime;
    return;
  }
  if (id === "togglePreview") { state.previewOpen = !state.previewOpen; return; }
  if (id === "quality3d") {
    state.quality3d = state.quality3d === "high" ? "low" : "high";
    world3d.setQuality(state.quality3d);
    savePrefs();
    return;
  }
  if (id === "dialogueSpeed") {
    const speeds = [38, 22, 12, 0];
    state.dialogueSpeed = speeds[(speeds.indexOf(state.dialogueSpeed) + 1) % speeds.length];
    savePrefs();
    return;
  }
  if (id === "stockInspect") { state.stockOpen = !state.stockOpen; return; }
  if (id.startsWith("order:")) {
    const rest = id.slice(6);
    const sep = rest.indexOf(":");
    const tableId = sep >= 0 ? rest.slice(0, sep) : rest;
    const custKey = sep >= 0 ? rest.slice(sep + 1) : "1";
    if (!state.expandedOrders) state.expandedOrders = {};
    if (state.expandedOrders[tableId] === custKey) delete state.expandedOrders[tableId];
    else state.expandedOrders[tableId] = custKey;
    return;
  }
  if (id === "pinDish") {
    const ids = Object.keys(state.snap?.meta?.menu || {}).filter((k) => Object.keys(state.snap.meta.menu[k].recipe || {}).length);
    state.pinnedDish = ids[(ids.indexOf(state.pinnedDish) + 1) % (ids.length + 1)] || null;
    state.pinnedDay = state.snap?.day;
    return;
  }
  if (id.startsWith("menu:")) {
    const dish = id.slice(5);
    if (!state.snap?.menu_options?.[dish]?.portions || state.menuSending) return;
    state.serviceMessage = "";
    if (state.chosenMenu.includes(dish)) state.chosenMenu = state.chosenMenu.filter((d) => d !== dish);
    else if (state.chosenMenu.length < state.snap.menu_slots) state.chosenMenu.push(dish);
    return;
  }
  if (id === "confirmMenu") { submitMenu(); return; }
  if (id.startsWith("release:")) {
    const itemId = id.slice(8);
    if (confirm("Thả nguyên liệu này khỏi giỏ?")) sendServiceChoice("/discard", { item_id: itemId });
    return;
  }
  if (id === "resumeCampaign") { startFromMenu(true); return; }
  if (id === "interact") { interact(true); return; }
  if (id === "catchFish") {
    if (catchRelease || state.pauseRequest || state.paused || state.snap?.finished) return;
    catchRelease = setTimeout(() => { catchRelease = undefined; pushInput(); }, 85);
    pushInput();
    return;
  }
  if (id === "basket") {
    clearMovement();pushInput();
    state.basketExpanded = !state.basketExpanded;
    return;
  }
  if (id === "restart") { restartPlay(); return; }
  if (id === "largeType") { state.largeType = !state.largeType; savePrefs(); return; }
  if (id === "dialogueNext") { nextDialogueLine(); return; }
  if (id === "dialogueSkip") { setScreen(state.uiScreen === "endingDialogue" ? "summary" : "dayIntro"); return; }
  if (id === "reduceMotion") { state.reducedMotion = !state.reducedMotion; savePrefs(); return; }
  if (id === "audioSettings") {
    clearMovement();
    pushInput();
    state.audioSettings = !state.audioSettings;
    if (state.audioSettings && !state.paused && !state.pauseRequest && !state.DEMO &&
        ["play", "shop"].includes(state.uiScreen) && state.snap?.started && !state.snap.finished) {
      state.resumeAfterSettings = true;
      togglePause();
    } else if (!state.audioSettings) finishSettings();
    return;
  }
  if (id.startsWith("volume:")) {
    const [, track, change] = id.split(":");
    setVolume(track, state.volumeMix[track] + Number(change));
    savePrefs();
    return;
  }
  if (id.startsWith("counter:")) {
    if (state.counterPicker) sendServiceChoice("/counter", { slot: Number(id.slice(8)) });
    return;
  }
  if (id.startsWith("special:")) { sendServiceChoice("/special-order", { choice: id.slice(8) }); return; }
  if (id === "counterClose") { state.counterPicker = false; return; }
  if (id === "emptyPorridge" || id === "emptyClose") { skipIntroOrAdvance(id === "emptyClose" ? "close" : "porridge"); return; }
  if (id === "cancelCook") { if (state.cookPicker && !state.cookPicker.sending) state.cookPicker = null; return; }
  if (id.startsWith("cook:")) { chooseCookDish(id.slice(5)); return; }
  if (id === "play") startFromMenu();
  else if (id === "pause") togglePause();
  else if (id === "resume") { if (state.paused) togglePause(); }
  else if (id === "toMenu") { userStarted = false; setScreen("menu"); clearMovement(); }
  else if (id === "skipIntro") skipIntroOrAdvance();
  else if (id === "shopDone") {
    if (state.DEMO) setScreen("summary");
    else if (!pendingShopDone) { pendingShopDone = true; pulseThenRelease(); }
  } else if (id === "closeShop" && !pendingShopDone) { pendingShopDone = true; pulseThenRelease(); }
  else if (id === "route_shore") chooseRoute("shore");
  else if (id === "route_deep") chooseRoute("deep");
  else if (id === "style_quick") chooseServiceStyle("quick");
  else if (id === "style_profit") chooseServiceStyle("profit");
  else if (id === "summaryOk") setScreen("menu");
  else if (id.startsWith("buy_") && Object.hasOwn(state.shopCatalog(), id.slice(4))) {
    if (state.DEMO) { state.shopFlash = "Mua demo · không gửi server"; return; }
    if (pendingBuy || pendingShopDone) return;
    pendingBuy = id.slice(4);
    pulseThenRelease();
  } else if (id === "demoDay") setScreen("dayDialogue");
  else if (id === "demoEve") setScreen("eveningIntro");
  else if (id === "demoRes") setScreen("dayResult");
  else if (id === "demoShop") setScreen("shop");
  else if (id === "demoSum") setScreen("summary");
  else if (id === "demoFresh") { location.search = "?demo=fresh"; }
  else if (id === "demoSfx") { location.search = "?demo=sfx"; }
  else if (id === "contrast") { state.highContrast = !state.highContrast; savePrefs(); }
  else if (id === "toggleSound") toggleSound();
  else if (id === "toggleCaptions") toggleCaptions();
}

// --- Bàn phím, Chuột & Camera Peek-Orbit ---
addEventListener("keydown", (e) => {
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  if (commitmentUi.keydown?.(e)) return;
  const k = e.key.toLowerCase();
  ensureAudio();
  updateAmbience();
  if (controls.keydown(e)) return;
  if (e.repeat && !MOVE_KEYS[k]) { if (k === " ") e.preventDefault(); return; }
  if (k === "m") { e.preventDefault(); toggleSound(); return; }
  if (k === "n") { e.preventDefault(); toggleCaptions(); return; }
  if (k === "v") { e.preventDefault(); onButton("audioSettings"); return; }
  if (k === "c") { e.preventDefault(); onButton("contrast"); return; }
  if (state.audioSettings) { if (k === "escape") { e.preventDefault(); onButton("audioSettings"); } return; }
  if (["menu", "summary"].includes(state.uiScreen)) {
    if (k === "enter") {
      e.preventDefault();
      const main = state.buttons.find(b => b.key === "ENTER" && !b.disabled);
      if (main) onButton(main.id);
    } else if (k === "escape") state.previewOpen = false;
    return;
  }
  if (state.uiScreen === "play" && (state.snap?.finished || state.snap?.error) && !state.paused) {
    if (k === "escape") onButton("toMenu");
    else if (k === "r" && e.shiftKey) restartPlay();
    return;
  }
  if (state.uiScreen === "album") {
    if (["arrowleft", "arrowright", " ", "enter", "escape", "0"].includes(k)) e.preventDefault();
    if (e.repeat) return;
    if (k === "arrowleft" || k === "arrowright") selectMember(state.album.index + (k === "arrowleft" ? -1 : 1));
    if (k === " " || k === "enter") onButton("pose:" + (state.album.pose+1)%POSES.length);
    if (k === "escape") onButton("closeAlbum");
    if (k === "0") state.album.yaw = 0;
    return;
  }
  if (state.DEMO === "cast" && state.uiScreen === "play") {
    if (e.repeat) return;
    if (["escape","arrowleft","arrowright"," ","enter","0"].includes(k)) e.preventDefault();
    if (k === "escape") onButton(state.closeUp ? "allTables" : "castAlbum");
    if (k === " " || k === "enter") onButton(state.closeUp ? "allTables" : "watchCast");
    if (k === "arrowleft" || k === "arrowright") {
      state.closeUp = true;
      selectMember(state.album.index+(k === "arrowleft" ? -1 : 1));
    }
    if (k === "0") { state.album.yaw = 0; world3d.resetCamera(); }
    return;
  }
  if (k === "h" && state.uiScreen === "play" && !e.repeat) { state.tutorialHidden = !state.tutorialHidden; return; }
  if (k === "0" && state.uiScreen === "play") { world3d.resetCamera(); return; }

  if (state.counterPicker) {
    e.preventDefault();
    if (k === "escape") state.counterPicker = false;
    else if (!e.repeat && /^[1-9]$/.test(k)) onButton("counter:" + (Number(k) - 1));
    return;
  }
  if (state.cookPicker) {
    if (k === "escape" && !state.cookPicker.sending) state.cookPicker = null;
    if (k === " " || k.startsWith("arrow") || k === "escape") e.preventDefault();
    return;
  }
  if (k === "escape" || k === "p") {
    if (state.uiScreen === "play" || state.uiScreen === "shop" || state.DEMO === "pause") {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
  }
  if (state.paused) {
    if (k === "enter" || k === " ") { e.preventDefault(); if (!e.repeat) togglePause(); }
    return;
  }
  if (state.pauseRequest) return;
  if (state.uiScreen === "dayDialogue" || state.uiScreen === "endingDialogue") {
    if (["enter", " ", "escape"].includes(k)) {
      e.preventDefault();
      if (!e.repeat) {
        if (k === "escape") setScreen(state.uiScreen === "endingDialogue" ? "summary" : "dayIntro");
        else nextDialogueLine();
      }
    }
    return;
  }
  if (state.uiScreen === "dayIntro" || state.uiScreen === "eveningIntro" || state.uiScreen === "dayResult") {
    if (k === "enter" || k === " " || k === "e") { e.preventDefault(); skipIntroOrAdvance(); return; }
  }
  if (state.uiScreen === "shop" && (k === "enter" || k === "e")) {
    e.preventDefault(); onButton("shopDone"); return;
  }
  if (state.uiScreen !== "play") return;
  if (e.repeat) { if (k === " " || k.startsWith("arrow")) e.preventDefault(); return; }

  if (MOVE_KEYS[k]) {
    down.add(MOVE_KEYS[k]);
    world3d.snapCameraBack(); // Khi di chuyển WASD lập tức đàn hồi camera về góc chuẩn
    e.preventDefault();
  } else if (k === "e") {
    e.preventDefault();
    interact(false);
    return;
  } else if (k === " ") {
    down.add("catch");
    e.preventDefault();
  } else if (k === "r" && e.shiftKey) {
    restartPlay();
    return;
  }
  pushInput();
});

addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (MOVE_KEYS[k]) down.delete(MOVE_KEYS[k]);
  else if (k === "e") down.delete("interact");
  else if (k === " ") down.delete("catch");
  if (state.uiScreen !== "play" || state.paused) return;
  pushInput();
});

addEventListener("blur", () => {
  state.resumeAfterSettings = false;
  clearMovement();
  pushInput();
  world3d.snapCameraBack();
  if (!state.DEMO) fetch("/focus", { method: "POST", keepalive: true });
});

setInterval(() => {
  if (!state.DEMO && userStarted && !document.hidden && !state.offline && document.hasFocus()) {
    fetch("/heartbeat", { method: "POST" }).then(async (res) => {
      if (!res.ok) state.serviceMessage = (await res.json()).error;
    }).catch(() => {});
  }
}, 1000);

// Tương tác chuột: Click nút HUD + Hover + Cuộn Zoom + Giữ chuột phải Peek-Orbit
let rightDragging = false, lastDragX = 0, lastDragY = 0;

const mayRotate = () => state.uiScreen === "album" || (state.uiScreen === "play" && state.closeUp);
function setVolume(track, value) {
  if (!Object.hasOwn(state.volumeMix, track)) return;
  state.volumeMix[track] = Math.round(100 * Math.min(1, Math.max(0, value))) / 100;
  applyAudioMix();
}

function trackAt(x, y) {
  return state.volumeTracks?.find(t => Math.abs(y-t.cy) <= 13 && x >= t.left-9 && x <= t.left+t.span+9);
}

let albumDrag = null, volumeDrag = null, suppressClick = false;
hudCanvas.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !e.isPrimary) return;
  suppressClick = false;
  const track = state.audioSettings && trackAt(e.clientX,e.clientY);
  if (track) {
    volumeDrag = { pointer: e.pointerId, ...track };
    hudCanvas.setPointerCapture(e.pointerId);
    ensureAudio();
    setVolume(track.key, (e.clientX-track.left)/track.span);
    suppressClick = true;
    return;
  }
  const button = state.buttons.find(b => e.clientX >= b.x && e.clientX <= b.x+b.w && e.clientY >= b.y && e.clientY <= b.y+b.h);
  if (button) {
    if (button.disabled) { suppressClick = true; return; }
    state.pressedButtonId = state.hoverButtonId = button.id;
    state.tap = { id: button.id, at: state.gameTime };
    return;
  }
  if (!mayRotate() || state.audioSettings || albumDrag) return;
  albumDrag = { pointer: e.pointerId, x: e.clientX, yaw: state.album.yaw };
  hudCanvas.setPointerCapture(e.pointerId);
});
hudCanvas.addEventListener("pointermove", e => {
  if (volumeDrag?.pointer === e.pointerId && state.audioSettings) {
    setVolume(volumeDrag.key, (e.clientX-volumeDrag.left)/volumeDrag.span);
  }
  if (albumDrag?.pointer === e.pointerId && mayRotate()) {
    if (Math.abs(e.clientX-albumDrag.x) > 4) suppressClick = true;
    const delta = (e.clientX-albumDrag.x)*(state.closeUp ? .005 : .014);
    state.album.yaw = state.closeUp ? Math.max(-.68,Math.min(.68,albumDrag.yaw+delta)) : albumDrag.yaw+delta;
  }
});
function releasePointer(e) {
  if (e.isPrimary) state.pressedButtonId = null;
  if (e.pointerType === 'touch') state.hoverButtonId = null;
  if (albumDrag?.pointer === e.pointerId) albumDrag = null;
  if (volumeDrag?.pointer === e.pointerId) { volumeDrag = null; savePrefs(); }
}
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) addEventListener(type, releasePointer);

hudCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
hudCanvas.addEventListener("mousedown", (e) => {
  if (e.button === 2 && state.uiScreen === "play" && !state.audioSettings && !state.paused && !state.cookPicker && !state.counterPicker) {
    rightDragging = true;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    world3d.setPeekDrag(true, 0, 0);
  }
});
addEventListener("mousemove", (e) => {
  const r = hudCanvas.getBoundingClientRect();
  const cx = e.clientX - r.left, cy = e.clientY - r.top;
  let found = null;
  for (let i = state.buttons.length - 1; i >= 0; i--) {
    const b = state.buttons[i];
    if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) { found = b.disabled ? null : b.id; break; }
  }
  state.hoverButtonId = found;
  hudCanvas.style.cursor = volumeDrag || trackAt(cx,cy) ? "ew-resize" : rightDragging || albumDrag ? "grabbing" :
    found ? "pointer" : mayRotate() && !state.audioSettings ? "grab" : "default";
  if (rightDragging) {
    world3d.setPeekDrag(true, e.clientX - lastDragX, e.clientY - lastDragY);
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  }
});
addEventListener("mouseup", (e) => {
  if (e.button === 2 && rightDragging) {
    rightDragging = false;
    world3d.setPeekDrag(false, 0, 0); // Tự đàn hồi êm về góc chuẩn
  }
});
hudCanvas.addEventListener("wheel", (e) => {
  if (state.uiScreen === "play" && !state.paused && !state.cookPicker && !state.counterPicker && !state.audioSettings) {
    e.preventDefault();
    world3d.adjustZoom(Math.sign(e.deltaY));
  }
}, { passive: false });

hudCanvas.addEventListener("click", (e) => {
  if (suppressClick) { suppressClick = false; return; }
  ensureAudio();
  updateAmbience();
  const r = hudCanvas.getBoundingClientRect();
  const cx = e.clientX - r.left, cy = e.clientY - r.top;
  for (let i = state.buttons.length - 1; i >= 0; i--) {
    const b = state.buttons[i];
    if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) {
      if (!b.disabled) onButton(b.id);
      return;
    }
  }
});

// --- Polling /state ---
function syncPhaseFromSnap() {
  const snap = state.snap;
  if (!snap || state.DEMO) return;
  if (!routeChoiceSynced && typeof snap.route === "string") {
    state.selectedRoute = snap.route;
    routeChoiceSynced = true;
  }
  if (snap.paused !== undefined) {
    if (snap.paused && !state.paused) clearMovement();
    state.paused = !!snap.paused;
    if (state.pauseRequest && state.paused === state.pauseRequest.target) state.pauseRequest = null;
    finishSettings();
  }
  updateAmbience();

  const ev = snap.events || [];
  for (let i = ev.length - 1; i >= 0; i--) {
    if (ev[i].name === "buy_failed") {
      const d = ev[i].data || {};
      state.shopFlash = "Mua thất bại: " + (d.reason || "—") + (d.action ? " (" + d.action + ")" : "");
      break;
    }
    if (ev[i].name === "bought") {
      const d = ev[i].data || {};
      state.shopFlash = "Đã mua " + state.upgradeTitle(d.upgrade || "") + " cấp " + (d.level || "") + " · còn " + (d.money !== undefined ? d.money + "k" : "—");
      break;
    }
  }

  if (!userStarted || state.uiScreen === "menu" || state.uiScreen === "album") { lastSimPhase = state.simPhase(); return; }
  const ph = state.simPhase();
  if (snap.error) { if (state.uiScreen !== "play") setScreen("play"); return; }
  if (snap.finished && state.isDayMode() && snap.summary && snap.reason === "days_complete") {
    try {
      const prior = Number(localStorage.getItem("chonoi_best_score")) || 0;
      if (snap.score > prior) localStorage.setItem("chonoi_best_score", String(snap.score));
    } catch (_) { /* ignore */ }
    if (!state.endingShown && snap.ending) {
      state.endingShown = true;
      setScreen("endingDialogue");
    } else if (!["summary", "endingDialogue"].includes(state.uiScreen)) setScreen("summary");
    lastSimPhase = ph;
    return;
  }
  if (ph === "shop") {
    if (state.uiScreen !== "shop" && state.uiScreen !== "dayResult") {
      if (lastSimPhase === "quan" && snap.day_result) setScreen("dayResult");
      else goPlay();
    }
  } else if (ph === "quan") {
    if (lastSimPhase === "gather" && state.uiScreen === "play") {
      const styles = snap.meta?.service_styles;
      state.selectedServiceStyle = (styles && snap.meta.default_service_style in styles)
        ? snap.meta.default_service_style : (styles ? Object.keys(styles)[0] : "quick");
      serviceStyleRequest = styles ? fetch("/service-style", {
        method: "POST", body: JSON.stringify({ style: state.selectedServiceStyle }),
        headers: { "Content-Type": "application/json" },
      }).catch(() => { state.offline = true; }) : Promise.resolve();
      setScreen("eveningIntro");
    } else if (state.uiScreen === "shop" || state.uiScreen === "dayIntro") setScreen("play");
  } else if (ph === "gather") {
    if (lastSimPhase === "shop") {
      const daysDone = snap.days_completed, daysMax = snap.meta?.days || snap.days;
      if (snap.finished || (daysMax && daysDone >= daysMax)) setScreen("summary");
      else setScreen("dayDialogue");
    } else if (state.uiScreen === "shop") setScreen("play");
  }
  if (snap.finished && state.isDayMode() && state.uiScreen === "play") {
    const daysDone = snap.days_completed, daysMax = snap.meta?.days || snap.days;
    if (daysMax && daysDone >= daysMax) setScreen("summary");
  }
  lastSimPhase = ph;
}

let freshDemoPrimed = false;
function applyFreshDemo() {
  const q = params.get("mode") === "quan";
  state.snap = JSON.parse(JSON.stringify(q ? DEMO_DATA.fresh_quan : DEMO_DATA.fresh_snap));
  state.uiScreen = "play";
  state.offline = false;
  if (!freshDemoPrimed && state.snap.events) {
    freshDemoPrimed = true;
    processNewEvents(state.snap.events, true);
  }
}

async function poll() {
  if (state.DEMO === "fresh") { applyFreshDemo(); setTimeout(poll, 200); return; }
  if (state.DEMO && state.DEMO !== "pause") { setTimeout(poll, 200); return; }
  try {
    const r = await fetch("/state", { cache: "no-store" });
    if (!r.ok) throw new Error("Không đọc được lượt chơi.");
    acceptSnapshot(await r.json());
  } catch (_) {
    state.offline = true;
  }
  setTimeout(poll, 24);
}
function acceptSnapshot(next) {
    // A pending poll may finish after opening the read-only gallery.
    if (state.DEMO && state.DEMO !== "pause") return;
    const prev = state.snap;
    if (prev && (next.run_id < prev.run_id || (next.run_id === prev.run_id && next.tick < prev.tick))) return;
    state.snap = next;
    if (prev && (prev.run_id !== state.snap.run_id || prev.phase !== state.snap.phase)) {
      state.resumeAfterSettings = state.basketExpanded = false;
      clearMovement();
      lastSent = "";
      state.floaters.length = 0;
      state.captionLines.length = 0;
      world3d.clearDynamic();
      if (prev.run_id !== state.snap.run_id) {
        state.pinnedDish = null;
        state.pinnedDay = null;
        state.endingShown = false;
        state.tutorialProgress.clear();
        state.tutorialHidden = false;
        state.pauseRequest = null;
        sfxSeen.clear();
        fxCursor.reset();
        audioCursor.reset();
      }
    }
    if (state.cookPicker && (state.snap.paused || state.snap.finished || state.snap.phase !== "quan")) state.cookPicker = null;
    if (state.counterPicker && (state.snap.paused || state.snap.finished || state.snap.phase !== "quan" || state.snap.service_action?.kind !== "counter_pick")) state.counterPicker = false;
    state.offline = false;
    syncPhaseFromSnap();
    if (state.snap?.events) {
      if (state.snap.practice || (state.snap.mode === "day" && state.snap.day === 1)) {
        state.snap.events.filter((ev) => state.snap.practice || ev.day === 1).forEach((ev) => state.tutorialProgress.add(ev.name));
      }
      processNewEvents(state.snap.events);
    }
}
poll();

// --- Vòng lặp chính 60-120 FPS ---
const hud = createHudRenderer(ctx, state, world3d);
const controls = createCanvasControls(state, onButton);
const commitmentUi = createCommitmentUi(state, world3d, () => { clearMovement(); pushInput(); });
let lastFrame = performance.now();
let lastW = 0, lastH = 0, lastDpr = 0;

function fit() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (w !== lastW || h !== lastH || dpr !== lastDpr) {
    lastW = w; lastH = h; lastDpr = dpr;
    hudCanvas.width = Math.round(w * dpr);
    hudCanvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    world3d.resize(w, h);
  }
  return [w, h];
}

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  if (state.pauseRequest && now >= state.pauseRequest.until) state.pauseRequest = null;
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  state.gameTime += dt;
  state.fpsEMA = state.fpsEMA * 0.92 + (1 / dt) * 0.08;

  // Cập nhật chữ nổi theo dt
  for (let i = state.floaters.length - 1; i >= 0; i--) {
    const fl = state.floaters[i];
    if (!state.paused) fl.life -= dt;
    fl.alpha = Math.max(0, fl.life / fl.maxLife);
    if (fl.life <= 0) state.floaters.splice(i, 1);
  }

  const [w, h] = fit();
  updateAmbience();

  // 1. Vẽ thế giới Full 3D phía dưới
  const sc = state.uiScreen;
  if (sc === "album") {
    world3d.renderShowcase("album", dt, state.reducedMotion, { time: state.gameTime, album: state.album });
  } else if (sc === "menu" || sc === "dayDialogue" || sc === "endingDialogue" || sc === "dayIntro" || sc === "summary") {
    const line = sc === "dayDialogue" || sc === "endingDialogue" ? state.dayDialogue()[state.dialogueLine] : null;
    world3d.renderShowcase(sc === "menu" ? "menu" : "dialogue", dt, state.reducedMotion, {
      time: state.gameTime, elder: line?.elder, speaking: !!line && state.dialogueVisibleCount() < line.words.length,
      expression: line?.expression,
    });
  } else if (sc === "eveningIntro" || sc === "dayResult" || sc === "shop") {
    world3d.renderGameplay("quan", state.snap || DEMO_DATA.fresh_quan, dt, { reducedMotion: state.reducedMotion, paused: true });
  } else if (state.snap) {
    const ph = state.simPhase() || state.snap.mode;
    if (state.DEMO === "cast") updateServingPreview();
    world3d.renderGameplay(ph, state.snap, dt, {
      reducedMotion: state.reducedMotion, paused: state.paused,
      showcase: state.DEMO === "cast",
      closeUp: state.DEMO === "cast" && state.closeUp ? CAST[state.album.index].id : null,
      orbit: state.album.yaw,
      serving: state.servingPreview?.framing,
    });
  } else {
    world3d.renderShowcase("menu", dt, state.reducedMotion);
  }

  // 2. Vẽ HUD 2D hiện đại đè sắc nét lên trên
  hud.render(w, h);
  controls.sync();
  commitmentUi.render();
  if (opening.isConnected && !opening.classList.contains("ready")) {
    loading.value = loading.max;
    opening.classList.add("ready");
    setTimeout(() => opening.remove(), 320);
  }
}

// Chế độ Demo đặc biệt
if (state.DEMO === "pause") { state.uiScreen = "play"; state.paused = true; }
else if (state.DEMO === "fresh") applyFreshDemo();
else if (state.DEMO === "cast" || state.DEMO === "album") showGallery(state.DEMO, params.get("focus"));
else if (state.DEMO === "surface") {
  state.uiScreen = "play";
  const snap = JSON.parse(JSON.stringify(DEMO_DATA.fresh_snap));
  snap.player.pos = [2, 0];
  snap.player.at_surface = true;
  snap.player.oxygen_ticks = 1800;
  snap.time_left_ticks = 10400;
  snap.hold = [];
  snap.nodes = [
    { id: "N1", pos: [10.5, 0], kind: "bong_dien_dien", ready: true },
    { id: "N2", pos: [17.5, 0], kind: "bong_sung", ready: true },
    { id: "N3", pos: [24.0, 0], kind: "keo_neo", ready: true },
  ];
  state.snap = snap;
} else if (state.DEMO === "warn") {
  state.uiScreen = "play";
  state.highContrast = true;
  state.snap = JSON.parse(JSON.stringify(DEMO_DATA.fresh_snap));
  state.snap.player.oxygen_ticks = 200;
  state.snap.monsters = [{ id: "M1", pos: [22, 4], warn_radius: 10, state: "chase" }];
} else if (state.DEMO === "warnq") {
  state.uiScreen = "play";
  state.highContrast = true;
  state.snap = JSON.parse(JSON.stringify(DEMO_DATA.fresh_quan));
  state.snap.customers[0].patience_ticks_left = 400;
} else if (state.DEMO === "sfx") {
  state.soundOn = false;
  state.captionsOn = true;
  state.snap = JSON.parse(JSON.stringify(DEMO_DATA.fresh_snap));
  state.uiScreen = "play";
  pushCaption("[♪ demo] Âm thanh & phụ đề 3D — M bật âm, N tắt phụ đề");
} else if (state.DEMO) {
  setScreen(state.DEMO);
}

// Cho phép kiểm tra nhanh từ console / harness test
window.__CHONOI_3D__ = { world3d, state };

requestAnimationFrame(frame);
}
