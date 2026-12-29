import { CAST, POSES, albumLayout } from './cast.js';
import { motif, cameo, equipment, panelRibbon, waveBorder } from './market-art.js';
import { drawTitle } from './title-art.js';
import { createUiMotion } from './ui-motion.js';

/**
 * Giao diện HUD & Màn hình phong cách "Cozy Pastel Miền Tây" (đồng bộ Petit Planet / Animal Crossing):
 * - Thẻ giấy kem ấm (#fff9ee) + viền gỗ mật ong (#c98b4c) + nút bấm gốm xanh ngọc / vàng mật ong có gờ 3D nổi.
 * - Loại bỏ hoàn toàn thanh đen đặc che kín mép trên/dưới -> khoe trọn bầu trời pastel, mây 3D & mặt sông GLSL!
 * - Bong bóng thoại có mũi nhọn chỉ xuống từng bếp/bàn/khách, thẻ tên nhân vật nổi khi hội thoại.
 * - Vẫn hỗ trợ đầy đủ chế độ Tương Phản Cao (phím C) chuẩn trợ năng.
 */

export const BODY_FONT = '"Nunito", "Quicksand", "Segoe UI Rounded", "Segoe UI", system-ui, -apple-system, sans-serif';

export const KIND_COLOR = {
  ca_loc: "#6d9646", ca_linh: "#6fb3cf", ca_keo: "#d49454",
  bong_dien_dien: "#e8b423", bong_sung: "#e06c92", keo_neo: "#7ac259",
};

export const KIND_NAME = {
  ca_loc: "cá lóc", ca_linh: "cá linh", ca_keo: "cá kèo",
  bong_dien_dien: "điên điển", bong_sung: "bông súng", keo_neo: "kèo nèo",
};

export const DISH_NAME = {
  ca_loc_nuong_trui: "cá lóc nướng trui",
  goi_bong_sung: "gỏi bông súng",
  chao_trang: "cháo trắng",
  lau_ca_linh_dien_dien: "lẩu cá linh điên điển",
  canh_chua_ca_loc: "canh chua cá lóc",
  ca_keo_nuong: "cá kèo nướng",
  lau_mam: "lẩu mắm",
};

const THEME = {
  cream: "rgba(255, 249, 236, 0.95)",
  creamSoft: "rgba(255, 247, 232, 0.88)",
  creamSlot: "#f4e5c8",
  creamSlotHover: "#fcf2dd",
  woodBorder: "#c98b4c",
  woodDark: "#8f5a2b",
  woodSoft: "rgba(201, 139, 76, 0.55)",
  ink: "#3c2416",
  inkMuted: "#74543d",
  inkSoft: "#8f6f58",
  teal: "#2c8a7d",
  tealHover: "#36a192",
  tealLip: "#1c6158",
  honey: "#f2b64d",
  honeyHover: "#ffc662",
  honeyLip: "#c78522",
  oat: "#efe0c4",
  oatHover: "#f8ecd7",
  oatLip: "#c9ae84",
  coral: "#e55d52",
  coralHover: "#f26f64",
  coralLip: "#b33a30",
  plum: "#7c5060",
  mint: "#3eb086",
};

export const dn = (d) => DISH_NAME[d] || d;
export const kc = (k) => KIND_COLOR[k] || "#9eb2ba";
export const shortDish = (d) => { const n = dn(d); return n.length > 18 ? n.slice(0, 16) + "…" : n; };
export const dash = (v) => (v === undefined || v === null ? "—" : v);
export const fmtTime = (ticks) => {
  const s = Math.max(0, Math.ceil((ticks || 0) / 60));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};

const SPOILED_BELOW = 30;

export function isItemObj(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x) && (x.kind !== undefined || x.fresh !== undefined);
}
export function itemFresh(x) {
  return isItemObj(x) && typeof x.fresh === "number" && Number.isFinite(x.fresh) ? x.fresh : undefined;
}
export function isUsableItem(x) {
  const f = itemFresh(x);
  return f === undefined || f >= SPOILED_BELOW;
}
export function freshColor(f) {
  if (f === undefined || f === null) return "#8aa3ad";
  if (f >= 60) return "#3eb07a";
  if (f >= SPOILED_BELOW) return "#f0a92b";
  return "#e55449";
}
export function freshLabel(f) {
  return f === undefined || f === null ? "—" : (Math.round(f * 10) / 10).toFixed(1);
}
export function asItemList(src) {
  if (!src) return [];
  if (Array.isArray(src)) {
    return src.map((x, i) => (isItemObj(x) ? { id: x.id, kind: x.kind, fresh: itemFresh(x) } : { id: "k" + i, kind: x, fresh: undefined }));
  }
  if (typeof src === "object") {
    if (Array.isArray(src.items)) return asItemList(src.items);
    const out = [];
    Object.keys(src).forEach((k) => {
      const n = src[k];
      if (typeof n === "number" && n > 0) for (let i = 0; i < n; i++) out.push({ kind: k, fresh: undefined });
    });
    return out;
  }
  return [];
}
export function dishOf(obj) {
  if (!obj) return null;
  if (typeof obj === "string") return obj;
  return obj.dish_id || obj.dish || null;
}

export function createHudRenderer(ctx, state, world3d) {
  const motion = createUiMotion(ctx, state);
  function roundPath(x, y, w, h, r = 14) {
    const cr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, cr);
    else ctx.rect(x, y, w, h);
  }

  function text(s, x, y, o = {}) {
    ctx.save();
    const size = Math.max(13, o.size || 18);
    ctx.font = (o.bold ? "850 " : "680 ") + size + "px " + BODY_FONT;
    ctx.textAlign = o.align || "left";
    ctx.textBaseline = o.base || "alphabetic";
    ctx.fillStyle = state.highContrast ? (o.hcColor || "#ffe600") : (o.color || THEME.ink);
    if (o.shadow) {
      ctx.shadowColor = typeof o.shadow === "string" ? o.shadow : "rgba(44, 26, 14, 0.35)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
    }
    if (o.maxWidth) ctx.fillText(String(s), x, y, o.maxWidth);
    else ctx.fillText(String(s), x, y);
    ctx.restore();
  }

  function measure(s, size, bold = false) {
    ctx.save();
    ctx.font = (bold ? "850 " : "680 ") + size + "px " + BODY_FONT;
    const width = ctx.measureText(s).width;
    ctx.restore();
    return width;
  }

  function wrap(s, width, size, bold = false) {
    const rows = [];
    let start = 0, cursor = 0;
    for (const match of s.matchAll(/\S+/g)) {
      const end = match.index + match[0].length;
      if (cursor > start && measure(s.slice(start, end), size, bold) > width) {
        rows.push({ text: s.slice(start, cursor), start });
        start = match.index;
      }
      cursor = end;
    }
    if (cursor > start) rows.push({ text: s.slice(start, cursor), start });
    return rows;
  }

  /** Thẻ giấy kem ấm bo tròn kiểu Petit Planet / Animal Crossing */
  function card(x, y, w, h, opts = {}) {
    const r = opts.r ?? 18;
    const bg = opts.bg || THEME.cream;
    const stroke = opts.stroke || THEME.woodBorder;
    ctx.save();
    if (!state.highContrast && opts.shadow !== false) {
      ctx.shadowColor = "rgba(56, 36, 18, 0.22)";
      ctx.shadowBlur = opts.shadowBlur ?? 16;
      ctx.shadowOffsetY = opts.shadowY ?? 5;
    }
    ctx.fillStyle = state.highContrast ? "rgba(0,0,0,0.95)" : bg;
    roundPath(x, y, w, h, r);
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = state.highContrast ? "#ffe600" : stroke;
    ctx.lineWidth = state.highContrast ? 2.6 : (opts.lineWidth ?? 2.2);
    roundPath(x, y, w, h, r);
    ctx.stroke();

    // Viền sáng kem tinh tế bên trong tạo cảm giác thẻ thủ công nổi khối
    if (!state.highContrast && opts.innerRim !== false && w > 40 && h > 30) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
      ctx.lineWidth = 1.2;
      roundPath(x + 2.5, y + 2.5, w - 5, h - 5, Math.max(4, r - 2.5));
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Bong bóng lời thoại / nhãn thế giới có mũi nhọn nhỏ chỉ xuống vật thể 3D */
  function speechBubble(x, y, w, h, tailX, opts = {}) {
    const r = opts.r ?? 13;
    const bg = state.highContrast ? "rgba(0,0,0,0.95)" : (opts.bg || THEME.cream);
    const stroke = state.highContrast ? "#ffe600" : (opts.stroke || THEME.woodBorder);
    const tx = Math.max(x + r + 6, Math.min(x + w - r - 6, tailX));
    ctx.save();
    if (!state.highContrast) {
      ctx.shadowColor = "rgba(48, 30, 16, 0.22)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    ctx.fillStyle = bg;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = state.highContrast ? 2.4 : 2.0;
    roundPath(x, y, w, h, r);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.stroke();

    // Mũi nhọn tam giác nhỏ ở đáy bong bóng
    ctx.beginPath();
    ctx.moveTo(tx - 6, y + h - 1);
    ctx.lineTo(tx, y + h + 7);
    ctx.lineTo(tx + 6, y + h - 1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tx - 6, y + h);
    ctx.lineTo(tx, y + h + 7);
    ctx.lineTo(tx + 6, y + h);
    ctx.stroke();
    ctx.restore();
  }

  function drawThumb(assetId, cx, cy, size) {
    const thumb = world3d?.getThumbnail?.(assetId);
    if (thumb) {
      ctx.drawImage(thumb, cx - size / 2, cy - size / 2, size, size);
      return true;
    }
    ctx.save();
    ctx.fillStyle = kc(assetId);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return false;
  }

  /** Nút bấm chunky có gờ 3D (lip) ấm áp theo phong cách Petit Planet / Animal Crossing */
  function btn(id, label, x, y, w, h, opt = {}) {
    const rect = window.GameLayout
      ? window.GameLayout.button(x, y, w, h)
      : { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.max(36, Math.round(h)) };
    const bx = rect.x, by = rect.y, bw = rect.w, bh = rect.h;
    const hovered = state.hoverButtonId === id;
    const variant = opt.variant || "oat";
    const styles = {
      honey: { fill: THEME.honey, hover: THEME.honeyHover, lip: THEME.honeyLip, stroke: "#b3731b", text: THEME.ink },
      teal: { fill: THEME.teal, hover: THEME.tealHover, lip: THEME.tealLip, stroke: "#18524a", text: "#fffbf0" },
      oat: { fill: THEME.oat, hover: THEME.oatHover, lip: THEME.oatLip, stroke: THEME.woodBorder, text: THEME.ink },
      coral: { fill: THEME.coral, hover: THEME.coralHover, lip: THEME.coralLip, stroke: "#992f26", text: "#fffaf6" },
      wood: { fill: "#7a4c2a", hover: "#915c34", lip: "#4f2e17", stroke: "#d9a259", text: "#fff7e4" },
    }[variant] || { fill: THEME.oat, hover: THEME.oatHover, lip: THEME.oatLip, stroke: THEME.woodBorder, text: THEME.ink };

    const fill = opt.fill || (hovered ? styles.hover : styles.fill);
    const lip = opt.lip || styles.lip;
    const stroke = opt.stroke || styles.stroke;
    const textColor = opt.color || styles.text;
    const r = opt.radius ?? Math.min(16, Math.round(bh / 2));
    const liftY = motion.lift(id);

    ctx.save();
    if (state.highContrast) {
      ctx.fillStyle = "#080808";
      ctx.strokeStyle = "#ffe600";
      ctx.lineWidth = 2.6;
      roundPath(bx, by, bw, bh, r);
      ctx.fill();
      ctx.stroke();
    } else {
      // Đáy gờ 3D tạo cảm giác bấm nẩy
      ctx.fillStyle = lip;
      roundPath(bx, by + 3, bw, bh, r);
      ctx.fill();

      // Mặt nút chính
      ctx.fillStyle = fill;
      roundPath(bx, by + liftY, bw, bh, r);
      ctx.fill();

      const glint = ctx.createLinearGradient(0, by+liftY, 0, by+bh+liftY);
      glint.addColorStop(0, variant === 'teal' ? 'rgba(227,255,235,.17)' : 'rgba(255,253,210,.62)');
      glint.addColorStop(.69, 'rgba(255,255,235,0)');
      glint.addColorStop(1, 'rgba(138,69,17,.08)');
      ctx.fillStyle = glint;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(255,255,231,.47)';
      roundPath(bx+2.5, by+2.5+liftY, bw-5, bh-5, r-2.5);
      ctx.stroke();

      ctx.strokeStyle = hovered ? "#ffe49e" : stroke;
      ctx.lineWidth = hovered ? 2.2 : 1.5;
      roundPath(bx, by + liftY, bw, bh, r);
      ctx.stroke();
    }

    const iconId = opt.dish || opt.icon;
    const iconSize = iconId ? Math.min(bh - 6, 30) : 0;
    if (iconId) {
      drawThumb(iconId, bx + 12 + iconSize / 2, by + bh / 2 + liftY, iconSize);
    }
    const hotkey = !iconId && bw >= 236 && label.endsWith(' · Enter');
    const textX = iconId ? bx + 18 + iconSize : bx + bw / 2 - (hotkey ? 24 : 0);
    const maxW = iconId ? bw - iconSize - 28 : bw - (hotkey ? 88 : 18);
    if (hotkey) {
      const cy = by + bh/2 + liftY;
      const dark = variant === 'teal' || variant === 'coral';
      card(bx+bw-62,cy-11,50,22,{r:8,stroke:dark ? '#a8d5b7' : '#bc7927',lineWidth:1,
        bg:dark ? 'rgba(4,46,50,.4)' : '#fff2bf',shadow:false});
      text('Enter',bx+bw-37,cy+1,{size:13,align:'center',base:'middle',color:textColor,bold:true});
    }
    text(hotkey ? label.slice(0,-8) : label, textX, by + bh / 2 + (opt.sub || opt.iconRow ? -7 : 1) + liftY, {
      size: opt.size || 17,
      align: iconId ? "left" : "center",
      base: "middle",
      bold: opt.bold !== false,
      color: textColor,
      hcColor: "#ffe600",
      maxWidth: maxW,
    });
    if (opt.sub) text(opt.sub, textX, by + bh / 2 + 8 + liftY, {
      size: 13, base: "middle", align: iconId ? "left" : "center", color: textColor, maxWidth: maxW,
    });
    ctx.restore();
    state.buttons.push({ id, label, x: bx, y: by, w: bw, h: bh });
  }

  function alertBanner(w, y, label) {
    ctx.save();
    const bw = Math.min(460, w - 32);
    card((w - bw) / 2, y - 24, bw, 46, { bg: "rgba(232, 84, 72, 0.94)", stroke: "#ffd4cc", r: 23 });
    text(label, w / 2, y - 1, { size: 20, align: "center", base: "middle", bold: true, color: "#ffffff" });
    ctx.restore();
  }

  /** Ô nguyên liệu trong giỏ mây đan */
  function drawFreshSlot(x0, y0, sz, it, highlight) {
    ctx.save();
    ctx.fillStyle = state.highContrast ? "#0b0b0b" : (highlight ? "#fff4d4" : THEME.creamSlot);
    ctx.strokeStyle = highlight ? "#e39526" : (state.highContrast ? "#ffe600" : "rgba(181, 129, 72, 0.55)");
    ctx.lineWidth = highlight ? 2.5 : 1.4;
    roundPath(x0, y0, sz, sz, 11);
    ctx.fill();
    ctx.stroke();

    if (!it && !state.highContrast) {
      ctx.strokeStyle = "rgba(176,117,62,.38)";ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(x0+sz/2,y0+sz/2,2,0,Math.PI*2);ctx.stroke();
    }
    if (it) {
      const f = it.fresh;
      const iconSize = f === undefined ? sz - 6 : sz - 12;
      const iconY = y0 + (f === undefined ? sz / 2 : sz * 0.56);
      drawThumb(it.kind, x0 + sz / 2, iconY, iconSize);
      if (f !== undefined) {
        const bh = 5, by = y0 + sz - bh - 3;
        ctx.fillStyle = "rgba(60, 36, 22, 0.22)";
        roundPath(x0 + 4, by, sz - 8, bh, 3);
        ctx.fill();
        ctx.fillStyle = freshColor(f);
        roundPath(x0 + 4, by, Math.max(0, (sz - 8) * Math.max(0, Math.min(1, f / 100))), bh, 3);
        ctx.fill();
        const spoiled = f < SPOILED_BELOW;
        text(spoiled ? "ƯƠN" : freshLabel(f), x0 + sz / 2, y0 + 13, {
          size: 13, align: "center", color: spoiled ? "#c92a22" : THEME.ink, bold: true,
        });
      }
    }
    ctx.restore();
  }

  function drawFloaters(phase, w, h) {
    for (const fl of state.floaters) {
      if (fl.phase && fl.phase !== phase) continue;
      const proj = world3d?.projectSim?.(phase, fl.x, fl.y, phase === "quan" ? 1.85 : 0.7);
      if (!proj || !proj.visible) continue;
      const t = Math.max(0, Math.min(1, 1 - fl.life / fl.maxLife));
      // Capture the departure point once. A camera pan or swim stroke
      // shouldn't drag a reward back after it has left the world.
      if (fl.reward && !fl.origin) fl.origin = { x: proj.x/w, y: proj.y/h };
      const easeOut = 1 - Math.pow(1 - t, 3);
      const rise = state.reducedMotion ? 23 : 9 + easeOut * 44;
      let popScale = 1;
      if (!state.reducedMotion && t < 0.28) {
        const u = t / 0.28 - 1;
        popScale = Math.max(0.5, 1 + 2.7 * u * u * u + 1.7 * u * u);
      }
      ctx.save();
      ctx.globalAlpha *= Math.max(0, Math.min(1, fl.alpha*1.7));
      ctx.font = "900 " + (w < 550 ? 16 : 20) + "px " + BODY_FONT;
      const edge = Math.min(w/2, ctx.measureText(fl.text).width/2 + 6);
      ctx.translate(Math.max(edge, Math.min(w-edge, proj.x)), Math.max(17, proj.y-rise));
      ctx.scale(popScale, popScale);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(42, 24, 10, 0.78)";
      ctx.strokeText(fl.text, 0, 0);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, 0, 0);
      ctx.restore();
    }
  }

  // A short arc into the real slot or wallet, then a glint on the rim.
  // Only the icon travels. The actual quantity is visible immediately.
  function flyReward(fl, w, h, x, y) {
    if (state.reducedMotion || state.highContrast) return;
    const coin = fl.reward === "coin";
    const t = 1 - fl.life/fl.maxLife;
    const u = Math.max(0, Math.min(1, (t-.07)/.71));
    const ease = u*u*(3-2*u), arc = 4*u*(1-u);
    const sx = fl.origin.x*w, sy = fl.origin.y*h + 12;
    const px = sx + (x-sx)*ease + arc*Math.min(48,w*.07)*(sx > w/2 ? -1 : 1);
    const py = sy + (y-sy)*ease - arc*Math.min(coin ? 42 : 64,h*.1);
    ctx.save();
    if (u < 1) {
      const size = (w < 550 ? 25 : 31)*(1.1-.47*ease+.16*arc);
      ctx.globalAlpha *= Math.min(1, u*6, (1-u)*7);
      ctx.translate(px, py);
      ctx.rotate(arc*(coin ? -.6 : .27));
      if (coin) motif(ctx, "coin", 0, 0, size);
      else {
        ctx.fillStyle = "#fffae8";
        ctx.strokeStyle = "#df9e36";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0,0,size*.55,0,Math.PI*2); ctx.fill(); ctx.stroke();
        drawThumb(fl.reward, 0, 0, size);
      }
      motif(ctx,"spark",size*.43,-size*.43,size*.52);
    } else {
      const glow = Math.sin(Math.PI*(t-.78)/.22);
      motif(ctx,"spark",x-11,y-7,21*glow);
      motif(ctx,"spark",x+11,y+5,15*glow);
    }
    ctx.restore();
  }

  // ===========================================================================
  // 1. HUD SÔNG NƯỚC (GATHER) — NỔI NHẸ TRONG TRẺO, KHOE TRỌN MÂY & SÔNG 3D
  // ===========================================================================
  let bottomClearance;
  function chip(label, x, y, w, h, opts = {}) {
    card(x, y, w, h, { r: h / 2, bg: opts.bg, stroke: opts.stroke || THEME.woodSoft,
      lineWidth: 1.5, shadowBlur: 9, shadowY: 3, innerRim: false });
    text(label, x + w / 2, y + h / 2, { size: opts.size || 14, align: "center", base: "middle",
      bold: true, color: opts.color || THEME.ink, maxWidth: w - 15 });
  }

  function statusStrip(x, y, width, height) {
    const wash = ctx.createLinearGradient(0, y, 0, y+height);
    wash.addColorStop(0,"#fffeef"); wash.addColorStop(1,"#ffedce");
    card(x,y,width,height,{r:Math.min(25,height/2),bg:wash,stroke:"#bd8449",lineWidth:1.8,shadowBlur:10,shadowY:3});
  }

  function timerReadout(label, x, y, tiny = false) {
    motif(ctx,"clock",x+(tiny ? 8 : 12),y,tiny ? 18 : 25);
    text(label,x+(tiny ? 19 : 29),y+.5,{size:tiny ? 14 : 17,base:"middle",bold:true,color:"#5f341d"});
  }

  function drawGatherHud(w, h) {
    const snap = state.snap, meta = snap.meta || {};
    const p = snap.player || { pos: [2, 0], oxygen_ticks: 1800, oxygen_max_ticks: 1800, hp: 3 };
    const dp = meta.dock_pos || [2, 0], dr = meta.dock_radius || 3, ir = meta.interact_radius || 2.2;
    const nearDock = Math.hypot(p.pos[0] - dp[0], p.pos[1] - dp[1]) <= dr + 0.05;
    const nearNode = (snap.nodes || []).some(n => n.ready !== false && Math.hypot(p.pos[0] - n.pos[0], p.pos[1] - n.pos[1]) <= ir);
    const nearMonster = (snap.monsters || []).some(m => m.pos && Math.hypot(p.pos[0] - m.pos[0], p.pos[1] - m.pos[1]) <= (m.warn_radius || 10));
    const short = h < 470;
    const compact = w < 760 && (!short || w < 490);
    const top = compact ? 8 : 14, left = compact ? 10 : 16;
    const air = Math.max(0, Math.min(1, (p.oxygen_ticks || 0) / Math.max(1, p.oxygen_max_ticks || 1800)));
    const critical = air < 0.25;
    const oxText = "O₂ " + Math.ceil((p.oxygen_ticks || 0) / 60) + "s";
    const depth = (p.pos?.[1] ?? 0).toFixed(1) + " m";
    const timer = fmtTime(snap.time_left_ticks);
    const statusW = compact ? Math.min(310, w - 155) : Math.min(369, w - 159);
    const statusH = compact ? 59 : 42;
    statusStrip(left,top,statusW,statusH);
    if (compact) {
      timerReadout(timer,left+9,top+17,true);
      const heartX = left+statusW*.48;
      motif(ctx,"heart",heartX,top+17,17);
      text(p.hp ?? 3,heartX+11,top+17,{size:14,base:"middle",bold:true,color:"#ac3f3b"});
      text(depth,left+statusW-9,top+17,{size:14,align:"right",base:"middle",bold:true,color:"#23685e",maxWidth:statusW*.28});
    } else {
      timerReadout(timer,left+11,top+21);
      motif(ctx,"heart",left+statusW-101,top+21,22);
      text(p.hp ?? 3,left+statusW-86,top+21,{size:17,base:"middle",bold:true,color:"#ac3f3b"});
      text(depth,left+statusW-14,top+21,{size:16,align:"right",base:"middle",bold:true,color:"#23685e"});
    }
    const ox = left + (compact ? 9 : 88), ow = compact ? statusW-18 : statusW-212;
    const oy = top + (compact ? 31 : 8), oh = compact ? 21 : 26;
    ctx.save();
    roundPath(ox,oy,ow,oh,oh/2);
    ctx.fillStyle = state.highContrast ? "#000" : critical ? "#7a3430" : "#164957";ctx.fill();
    ctx.strokeStyle = state.highContrast ? "#ffe600" : "#ffe6b7";ctx.lineWidth=1.5;ctx.stroke();
    ctx.clip();
    const fillW = ow*air;
    if (!state.highContrast) {
      const tint = ctx.createLinearGradient(ox,oy,ox,oy+oh);
      tint.addColorStop(0,critical?"#e9864e":"#32a99f");tint.addColorStop(1,critical?"#a52e39":"#176e80");
      ctx.fillStyle = tint;ctx.fillRect(ox,oy,fillW,oh);
      ctx.strokeStyle="rgba(221,255,244,.44)";ctx.lineWidth=1.25;
      for (const [dx,dy,r] of [[10,11,3],[16,6,1.4],[18,15,2.1]]) {
        ctx.beginPath();ctx.arc(ox+dx,oy+dy,r,0,Math.PI*2);ctx.stroke();
      }
    }
    if (fillW > 0) {
      ctx.fillStyle = state.highContrast ? "#ffe600" : critical ? "#ffa94e" : "#98edd6";
      ctx.fillRect(ox,oy+oh-4,fillW,4);
    }
    ctx.restore();
    text(oxText,ox+ow/2,oy+oh/2-1,{size:14,bold:true,align:"center",base:"middle",color:"#fffdef",shadow:"#164b50"});

    drawFloaters("gather", w, h);
    const dockPt = world3d?.projectSim?.("gather", dp[0], dp[1], 2.7);
    if (!nearDock && dockPt?.visible && dockPt.x > 54 && dockPt.x < w - 54 && dockPt.y > 125 && dockPt.y < h - 180) {
      chip("Bến ghe", dockPt.x - 44, dockPt.y - 26, 88, 24, { bg: "#fff8e2", color: "#225b53" });
    }

    const counts = state.holdCounts(true), targets = Object.entries(state.dayPlan()?.need || {});
    const statusEnd = left+statusW;
    let topEdge = top+statusH;
    const pin = state.pinnedDish && meta.menu?.[state.pinnedDish];
    if (targets.length && !(short && pin)) {
      const room = w-statusEnd-184;
      const wideGoal = room > targets.length*93 && !short;
      const widths = targets.map(([k,n])=>measure((KIND_NAME[k]||k)+"  "+(counts[k]||0)+"/"+n,14,true)+51);
      const ideal = widths.reduce((total, v)=>total+v,0);
      const full = ideal < (wideGoal ? room : w-left*2) && !compact;
      const gw = full ? ideal : Math.min(targets.length*91,wideGoal ? room : w-2*left);
      const gx = wideGoal ? Math.max(statusEnd+12,Math.min((w-gw)/2,w-174-gw)) : left;
      const gy = wideGoal ? top : topEdge+7, gh = wideGoal ? statusH : 32;
      statusStrip(gx,gy,gw,gh);
      let start = gx;
      targets.forEach(([k,n],i)=>{
        const slot = full ? widths[i] : gw/targets.length;
        const done = (counts[k]||0)>=n;
        const label = (full ? (KIND_NAME[k]||k)+"  " : "")+(counts[k]||0)+"/"+n;
        const icon = Math.min(gh-5,slot*.44);
        if (i && !state.highContrast) {ctx.fillStyle="#deb879";ctx.fillRect(start,gy+8,1,gh-16);}
        drawThumb(k,start+7+icon/2,gy+gh/2,icon);
        text(label,start+icon+9,gy+gh/2,{size:14,base:"middle",bold:true,
          maxWidth:Math.max(12,slot-icon-14),color:done ? "#12745d" : "#254948"});
        if (done) motif(ctx,"spark",start+icon+3,gy+6,15);
        start += slot;
      });
      topEdge = Math.max(topEdge,gy+gh);
    }
    state.sfxEdgeWarn(nearMonster, false);
    if (nearMonster) {
      ctx.save();
      ctx.strokeStyle = state.highContrast ? "#ffe600" : "rgba(232, 84, 72, 0.64)";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.restore();
    }
    const warning = critical ? "Oxy sắp hết · Ngoi lên ngay!" : nearMonster ? "Cá sấu ở gần!" : "";
    if (warning) {
      const ww = Math.min(w - 20, critical ? 269 : 183);
      chip(warning, (w - ww) / 2, Math.max(62, topEdge + 8), ww, 32,
        { bg: "#a33f36", stroke: "#edb69c", color: "#fffaf2", size: 15 });
    }

    const items = state.holdItems(), cap = snap.hold_capacity || 12;
    const gap = compact ? 4 : 5, side = compact ? 8 : 11;
    // On short screens leave the lane open by folding away unused slots.
    const available = Math.max(1, Math.floor((w - 2 * left - 2 * side + gap) / (36 + gap)));
    const shown = short ? Math.min(cap, Math.max(items.length, Math.min(available, 8))) : cap;
    const columns = Math.min(shown, available);
    const rows = Math.ceil(shown / columns), labelH = short ? 19 : 25;
    const cell = Math.min(short ? 36 : 43, Math.floor((w - 2 * left - 2 * side - (columns - 1) * gap) / columns));
    const trayW = columns * cell + (columns - 1) * gap + 2 * side;
    const trayH = rows * cell + (rows - 1) * gap + labelH + side;
    const trayX = Math.round((w - trayW) / 2), trayY = h - trayH - (short ? 5 : 10);
    const basket = ctx.createLinearGradient(0, trayY, 0, trayY + trayH);
    basket.addColorStop(0, "#fff8e5"); basket.addColorStop(1, "#ead1a5");
    card(trayX, trayY, trayW, trayH, { r: 17, bg: basket, stroke: "#bf915d", lineWidth: 1.7 });
    motif(ctx,"basket",trayX+side+9,trayY+labelH*.5,short ? 17 : 22);
    if (!short && !state.highContrast && trayW > 345) waveBorder(ctx,trayX+trayW*.5-36,trayY+10,72,"#dfb574");
    text("Giỏ hái lượm", trayX + side + 25, trayY + labelH / 2, { size: 13, base: "middle", bold: true, color: "#674226" });
    text(items.length >= cap ? "Giỏ đầy · " + cap + "/" + cap : items.length + "/" + cap, trayX + trayW - side - 3, trayY + labelH / 2,
      { size: 13, align: "right", base: "middle", bold: true, color: items.length >= cap ? "#a1382f" : "#73543a" });
    for (let i = 0; i < shown; i++) {
      const x0 = trayX + side + (i % columns) * (cell + gap);
      const y0 = trayY + labelH + Math.floor(i / columns) * (cell + gap);
      const item = items[i];
      drawFreshSlot(x0, y0, cell, item, i === items.length - 1);
      if (item?.id) state.buttons.push({ id: "release:" + item.id, x: x0, y: y0, w: cell, h: cell, label: "Thả " + (KIND_NAME[item.kind] || item.kind) });
    }

    for (const fl of state.floaters) {
      if (!fl.origin || fl.phase !== "gather") continue;
      const i = items.findLastIndex(item => item.kind === fl.reward);
      if (i >= 0 && i < shown) flyReward(fl,w,h, trayX+side+(i%columns)*(cell+gap)+cell/2,
        trayY+labelH+Math.floor(i/columns)*(cell+gap)+cell*.56);
    }
    bottomClearance = h - trayY;
    const action = nearDock ? "E · Cập bến giao hàng" : nearNode && !state.isGatherUnderwater(p, meta) ? "E · Hái rau mặt nước" : "";
    if (action) {
      const aw = Math.min(w - 20, 240);
      chip(action, (w - aw) / 2, h - bottomClearance - 37, aw, 30,
        { bg: nearDock ? "#ffdc87" : "#286e64", stroke: nearDock ? "#b78439" : "#bce5ce", color: nearDock ? THEME.ink : "#fffdf0" });
      bottomClearance += 37;
    }
    if (pin) {
      const recipe = pin.recipe || {};
      const needs = Object.entries(recipe).map(([k, n]) => (KIND_NAME[k] || k) + " " + (counts[k] || 0) + "/" + n).join(" · ");
      const label = dn(state.pinnedDish), pw = Math.min(480, w - 20);
      if (short && !warning) {
        chip(label + " · " + needs, (w - pw) / 2, topEdge + 6, pw, 25, { size: 13, stroke: THEME.honey });
      } else if (!short) {
        const at = h - bottomClearance - 48;
        card((w - pw) / 2, at, pw, 41, { r: 13, stroke: THEME.honey, lineWidth: 1.6, shadowBlur: 7, shadowY: 3 });
        text("Ghim · " + label, w / 2, at + 12, { size: 14, align: "center", base: "middle", bold: true, maxWidth: pw - 18 });
        text(needs, w / 2, at + 30, { size: 13, align: "center", base: "middle", color: THEME.inkMuted, maxWidth: pw - 18 });
        bottomClearance += 48;
      }
    }
    if ((!state.captionsOn || !state.captionLines.length) && !state.debugMode && (w - trayW) / 2 > 340) {
      text("WASD bơi · Space bắt cá · E tương tác · Cuộn zoom · Esc dừng", w - 16, h - 13,
        { size: 13, align: "right", color: "#fff9ec", shadow: "rgba(24, 38, 42, 0.72)", maxWidth: trayX - 24 });
    }
  }

  // ===========================================================================
  // 2. HUD QUÁN NHÀ NỔI (QUAN) — BONG BÓNG KEM ẤM + KHÔNG ĐÈ CHÂN BÀ TƯ
  // ===========================================================================
  function drawQuanHud(w, h) {
    const snap = state.snap, meta = snap.meta || {};
    const compact = w < 760, narrow = w < 530, edge = compact ? 10 : 16;
    const y = compact ? 8 : 14, statusH = narrow ? 64 : 42;
    const statusW = narrow ? w - 148 : Math.min(364, w - 178);
    const stoves = snap.stoves || [], tables = snap.tables || [], customers = snap.customers || [];
    const byTable = Object.fromEntries(customers.map(c => [c.table_id, c]));
    const patience = c => {
      const left = c.patience_ticks_left ?? c.patience_ticks;
      const max = c.patience_max_ticks || (meta.patience_s || 60) * 60;
      return left === undefined ? 1 : Math.max(0, Math.min(1, left / Math.max(1, max)));
    };
    const angry = customers.some(c => c.state !== "eating" && patience(c) < 0.25);
    state.sfxEdgeWarn(false, angry);
    drawFloaters("quan", w, h);

    const actions = {
      boat_serve: "Giao cá kèo nướng cho ", cook: "Chọn món nấu tại ", pick: "Lấy món ở ",
      serve: "Phục vụ ", clean: "Dọn bàn ", turn_fish: "Lật cá ở ", wrong_table: "Mang món đến bàn ",
      counter_put: "Đặt món ở quầy", counter_pick: "Lấy món ở quầy", counter_full: "Quầy đã đầy",
    };
    const info = snap.service_action;
    const talkToBoat = info?.kind === "boat_serve" && (!snap.hand || snap.hand.order_id || snap.hand.dish_id !== snap.boat?.dish);
    const action = talkToBoat ? "Hỏi chuyện Dì Sáu" : info && actions[info.kind]
      ? actions[info.kind] + (info.target === "QUAY" ? "" : (info.target || "")) : "";
    const keys = "WASD đi · E tương tác · Chuột phải nhìn quanh · Cuộn zoom · Esc dừng";
    if (!compact && state.DEMO !== "cast" && (!state.captionsOn || !state.captionLines.length) && !state.debugMode) {
      text(keys, w - edge, h - 10, { size: 13, align: "right", color: "#fff7e4", shadow: "#121b2b" });
      bottomClearance = 22;
    }
    if (snap.can_close_early) {
      const bw = Math.min(226, w - 28);
      btn("closeShop", "Đóng quán sớm", (w - bw) / 2, h - bottomClearance - 42, bw, 40, { size: 17, variant: "honey" });
      bottomClearance += 49;
    } else if (action && !snap.finished) {
      const warn = ["wrong_table", "counter_full"].includes(info.kind);
      const label = (warn ? "" : "Nhấn E · ") + action;
      const bw = Math.min(w - 24, measure(label, 16, true) + 37);
      chip(label, (w - bw) / 2, h - bottomClearance - 36, bw, 36, {
        size: 16, bg: warn ? "#ffe0dc" : THEME.honey, stroke: warn ? THEME.coral : THEME.woodBorder,
      });
      bottomClearance += 43;
    }
    if (snap.boat) {
      const b = snap.boat, arrived = snap.phase_tick >= b.arrival && snap.phase_tick < b.departure;
      const status = b.delivered === b.portions ? "Đã giao · +" + b.reward + "k"
        : arrived ? "Rời bến sau " + fmtTime(b.departure - snap.phase_tick)
        : snap.phase_tick < b.arrival ? "Sắp cập bến" : "Ghe đã rời bến";
      const talking = state.boatReply?.run === snap.run_id && state.boatReply?.until > performance.now() && info?.kind === "boat_serve";
      const message = talking ? "Dì Sáu: “" + state.boatReply.words + "”"
        : "Ghe Dì Sáu · " + dn(b.dish) + " " + b.delivered + "/" + b.portions + " · " + status;
      const bw = Math.min(w - 24, Math.max(210, measure(message, 14, true) + 28), 630);
      const rows = wrap(message, bw - 22, 14, true);
      if (state.DEMO === "cast" && w < bw+275) bottomClearance = Math.max(56,bottomClearance);
      const bh = 13 + rows.length * 18, by = h - bottomClearance - bh;
      card((w - bw) / 2, by, bw, bh, { r: 15, stroke: THEME.honey });
      rows.forEach(({text: line}, i) => text(line, w / 2, by + 16 + i * 18, { size: 14, bold: true, align: "center" }));
      bottomClearance += bh + 7;
    }

    const faces = world3d?.projectQuanFaces?.() || {};
    const occupied = Object.values(faces);
    const handDish = dishOf(snap.hand), handY = y + statusH + 7, handSize = 33;
    const urgent = angry && w < 568;
    const handW = Math.min(238, w - 2 * edge - (urgent ? 100 : 0));
    const shelfY = handDish || angry ? handY + handSize + 7 : handY;
    const rows = state.stockOpen ? Object.entries(state.stockCounts(true)) : [];
    const shelfW = Math.min(224, w - 2 * edge);
    const shelfCols = h - shelfY - bottomClearance - 54 < 18 * rows.length ? 2 : 1;
    const shelfRows = Math.max(1, Math.ceil(rows.length / shelfCols));
    const rowH = Math.max(17, Math.min(25, (h - shelfY - bottomClearance - 54) / shelfRows));
    const shelfH = 42 + rowH * shelfRows;
    if (handDish) occupied.push({ x: edge, y: handY, w: handW, h: handSize });
    if (state.stockOpen) occupied.push({ x: edge, y: shelfY, w: shelfW, h: shelfH });
    const sceneY = Math.max(66, y + statusH + 7);
    if (angry) {
      const bw = urgent && handDish ? 92 : Math.min(w - 28, 281);
      const bx = handDish ? Math.max(edge + handW + 8, (w - bw) / 2) : (w - bw) / 2;
      chip(urgent && handDish ? "Sắp rời bàn!" : "Khách sắp hết kiên nhẫn!", bx, handY, bw, 30, {
        bg: "#9e3632", stroke: "#ffceb6", color: "#ffffff",
      });
      occupied.push({ x: bx, y: handY, w: bw, h: 30 });
    }
    const bounds = { x: edge, y: sceneY, w: w - 2 * edge, h: Math.max(0, h - sceneY - bottomClearance - 7) };
    const place = (item) => {
      if (!item.pt?.visible || item.pt.x < -35 || item.pt.x > w + 35 || item.pt.y < -50 || item.pt.y > h + 40) return;
      const fs = compact ? 13 : 14, dish = item.dish, showBar = item.ratio !== undefined;
      const bh = showBar ? 36 : item.quiet ? 24 : 30;
      const bw = Math.min(compact ? 152 : 228, Math.max(34, measure(item.label, fs, true) + (dish ? 37 : 18)));
      const rect = window.GameLayout.bubble(item.pt.x, item.pt.y - (item.lift || 0), bw, bounds, occupied, { height: bh });
      if (!rect) return;
      const style = { bg: item.bg, stroke: item.stroke || THEME.woodSoft };
      if (!item.quiet && item.pt.y >= rect.y + rect.h && Math.abs(item.pt.x - rect.x - rect.w / 2) < rect.w / 2 + 18) {
        speechBubble(rect.x, rect.y, rect.w, rect.h, item.pt.x, { ...style, r: 10 });
      } else {
        card(rect.x, rect.y, rect.w, rect.h, { ...style, r: 11, lineWidth: 1.4, shadowBlur: 8, shadowY: 2, innerRim: false });
      }
      const mid = rect.y + (showBar ? 14 : rect.h / 2);
      if (dish) drawThumb(dish, rect.x + 15, mid, 22);
      text(item.label, rect.x + (dish ? 28 : rect.w / 2), mid, {
        size: fs, base: "middle", align: dish ? "left" : "center", bold: true,
        color: item.color || THEME.ink, maxWidth: rect.w - (dish ? 35 : 12),
      });
      if (showBar) {
        const bw = rect.w - 16;
        roundPath(rect.x + 8, rect.y + bh - 8, bw, 4, 2);
        ctx.fillStyle = "#ded1b9"; ctx.fill();
        if (item.ratio > 0) {
          roundPath(rect.x + 8, rect.y + bh - 8, bw * item.ratio, 4, 2);
          ctx.fillStyle = item.ratio < 0.25 ? "#c6423d" : item.ratio < 0.5 ? "#c68420" : "#328f79";
          ctx.fill();
        }
      }
    };
    const pos = (obj, elevation) => world3d?.projectSim?.("quan", obj.pos[0], obj.pos[1], elevation);
    const labels = [];
    for (const st of stoves) {
      const dish = dishOf(st.dish);
      const turn = st.turn_window_open || st.can_turn || (info?.kind === "turn_fish" && info.target === st.id);
      const pt = pos(st, 1.78);
      if (turn) labels.push({ pt, dish, priority: 0, label: st.id + " · Lật cá", lift: 17, bg: "#a83732", stroke: "#ffc2a2", color: "#fffaf3" });
      else if (st.state === "ready") labels.push({ pt, dish, priority: 0, label: st.id + " · Món chín", lift: 17, bg: "#fff1c4", stroke: "#cc8b2a" });
      else if (st.state === "cooking") labels.push({ pt, dish, priority: 2, label: st.id + " · " + Math.max(0, Math.ceil((st.cook_ticks_left || 0) / 60)) + "s", lift: 17, bg: "#fff5df" });
      else labels.push({ pt, priority: 4, label: st.id, lift: 4, quiet: true, bg: "rgba(255,244,222,.85)" });
    }
    for (const table of tables) {
      const c = byTable[table.id], face = faces[table.id];
      const guest = c?.guest_name || face?.guestName;
      const tableLabel = guest && !compact ? table.id + " · " + guest : table.id;
      const pt = face ? { x: face.x + face.w / 2, y: face.y - 2, visible: true } : pos(table, c ? 2.38 : 1.12);
      if (!c || c.state === "eating") {
        const dirty = !c && table.dirty;
        labels.push({ pt, priority: dirty ? 2 : 4, label: tableLabel + (dirty ? " · Dọn" : c ? " · Ăn" : ""),
          lift: c ? 16 : 4, quiet: !dirty, bg: dirty ? "#ffe2b9" : c ? "#e3f4e5" : "rgba(255,244,222,.85)" });
      } else {
        const dish = dishOf(c), ratio = patience(c);
        const order = " · " + shortDish(dish || "Gọi món");
        const label = measure(tableLabel + order, 14, true) > 191 ? table.id + order : tableLabel + order;
        labels.push({ pt, priority: 1, dish, ratio, lift: 22, label,
          bg: ratio < 0.25 ? "#ffe3da" : "#fff9e8", stroke: ratio < 0.25 ? THEME.coral : c.special_order ? "#dd9c28" : THEME.woodBorder });
      }
    }
    labels.sort((a, b) => a.priority - b.priority).forEach(place);

    statusStrip(edge,y,statusW,statusH);
    const font = narrow ? 14 : 16, stockW = narrow ? 49 : 59;
    const metric = (label, x, cy, width, color) => text(label, x, cy, { size: font, base: "middle", bold: true, color, maxWidth: width });
    const timer = fmtTime(snap.time_left_ticks), shift = "Ca " + (snap.shift_earned || 0) + "k", wallet = "Ví " + (snap.money || 0) + "k";
    const kx = edge + statusW - stockW - 5;
    const cy = y + statusH / 2, track = kx - edge - 18;
    if (narrow) {
      timerReadout(timer,edge+10,y+17,true);
      metric(shift, edge + 10, y + 45, track / 2 - 3, "#196d61");
      metric(wallet, edge + 10 + track / 2, y + 45, track / 2 - 3, "#8b561b");
    } else {
      timerReadout(timer,edge+10,cy);
      metric(shift, edge + track * .36, cy, track * .29, "#196d61");
      motif(ctx,"coin",edge+track*.675,cy,21);
      metric(wallet,edge+track*.72,cy,track*.29,"#8b561b");
    }
    btn("stockInspect", "Kho", kx, cy - 18, stockW, 36, { size: 15, variant: state.stockOpen ? "teal" : "oat", radius: 17 });
    for (const fl of state.floaters) {
      if (fl.origin && fl.phase === "quan" && fl.reward === "coin") {
        flyReward(fl, w, h, narrow ? edge+10+track/2 : edge+track*.675, narrow ? y+45 : cy);
      }
    }
    if (handDish) {
      card(edge, handY, handW, handSize, { r: 17, bg: "#fff2c9", stroke: "#d99229", lineWidth: 1.4 });
      drawThumb(handDish, edge + 19, handY + handSize / 2, 24);
      text("Đang bưng: " + shortDish(handDish), edge + 36, handY + handSize / 2, { size: 14, base: "middle", bold: true, maxWidth: handW - 43 });
    }
    if (state.stockOpen) {
      card(edge, shelfY, shelfW, shelfH, { r: 16, stroke: THEME.woodBorder });
      text("Kho nguyên liệu tươi", edge + 13, shelfY + 24, { size: 16, bold: true, color: THEME.teal, maxWidth: shelfW - 20 });
      if (!rows.length) text("Trống", edge + 13, shelfY + 49, { size: 15, color: THEME.inkMuted });
      rows.forEach(([k, n], i) => {
        const cy = shelfY + 37 + (Math.floor(i / shelfCols) + .5) * rowH;
        const x = edge + 12 + i % shelfCols * (shelfW - 16) / shelfCols;
        const icon = shelfCols === 1 && rowH >= 18;
        if (icon) drawThumb(k, x + 12, cy, Math.min(23, rowH));
        text((KIND_NAME[k] || k) + " × " + n, x + (icon ? 27 : 0), cy, { size: shelfCols === 1 ? 15 : 13, base: "middle", bold: true, maxWidth: (shelfW - 24) / shelfCols - (icon ? 29 : 3) });
      });
    }
    if (w >= 948 && tables.length) {
      const sw = Math.min(w-statusW-203, tables.length*114);
      const sx = Math.max(edge+statusW+10,(w-sw)/2);
      statusStrip(sx,y,sw,statusH);
      tables.forEach((table,i)=>{
        const c = byTable[table.id];
        const label = c ? (c.state === "eating" ? "Ăn" : "Chờ") : table.dirty ? "Dọn" : "Trống";
        const cw = sw/tables.length, left = sx+i*cw;
        const id = faces[table.id]?.actorId || c?.guest_sprite;
        const member = id && CAST.find(person=>person.id===id);
        const color = c?.state === "eating" ? "#19795e" : c ? (patience(c)<.25 ? "#b12d35" : "#a65e1c") : table.dirty ? "#ac3930" : "#68574a";
        if (member && cw>77) {
          cameo(ctx,world3d.getHeadshot(id),left+22,cy,30,member,false,state.highContrast);
        } else {
          ctx.fillStyle = state.highContrast ? "#ff0" : color;
          ctx.beginPath();ctx.arc(left+19,cy,4.5,0,Math.PI*2);ctx.fill();
        }
        const tx = left+(member && cw>77 ? 42 : 30);
        text(table.id+" "+label,tx,cy,{size:14,base:"middle",bold:true,color,maxWidth:left+cw-tx-8});
        if (i && !state.highContrast) {ctx.fillStyle="#dcba87";ctx.fillRect(left,y+11,1,statusH-22);}
      });
    }
  }

  // ===========================================================================
  // 3. MENU CHÍNH — THẺ GỖ & GIẤY KEM TRONG TRẺO TRÊN NỀN SÔNG 3D NẮNG SỚM
  // ===========================================================================
  // Shared, drawn controls keep their shape across operating systems.
  function roundTool(id, label, x, y, size, active, glyph) {
    const hover = state.hoverButtonId === id, hc = state.highContrast;
    const R = size / 2;
    ctx.save();
    const lift = motion.lift(id,2.6,2);
    ctx.translate(x+R,y+R+lift);
    ctx.shadowColor = "rgba(18,44,58,0.28)";
    ctx.shadowOffsetY = 3;
    ctx.shadowBlur = 5;
    ctx.fillStyle = hc ? "#081220" : hover ? "#ffda69" : active ? "#13736d" : "rgba(255,249,226,.97)";
    ctx.strokeStyle = hc ? "#fff300" : active ? "#ffefb4" : "#fffef3";
    ctx.lineWidth = 2;
    ctx.beginPath();ctx.arc(0,0,R-1,0,Math.PI*2);ctx.fill();ctx.shadowColor="transparent";ctx.stroke();
    ctx.scale(size/42,size/42);
    ctx.strokeStyle = ctx.fillStyle = hc ? "#fff300" : active && !hover ? "#fffbe1" : "#144353";
    ctx.lineCap=ctx.lineJoin="round"; ctx.lineWidth=2.5;
    const stroke = d => ctx.stroke(new Path2D(d));
    if (glyph === 'sound') {
      ctx.fill(new Path2D('M-11 -4 H-6 L0 -10 V10 L-6 4 H-11Z'));
      stroke(active ? 'M4 -5 Q9 0 4 5 M8 -8 Q16 0 8 8' : 'M4 -4 L11 4 M4 4 L11 -4');
    } else if (glyph === 'gear') {
      ctx.rotate(-.13*lift);
      for(let j=0;j<8;j++){ctx.rotate(Math.PI/4);ctx.fillRect(-2,-12,4,5);}
      ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,3,0,Math.PI*2);ctx.fill();
    } else if (glyph === 'contrast') {
      ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,10,Math.PI/2,Math.PI*1.5);ctx.fill();
    } else if (glyph === 'pause') {
      ctx.fillRect(-7,-8,5,16);ctx.fillRect(2,-8,5,16);
    } else {
      ctx.font = '900 15px '+BODY_FONT;
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('CC',0,0);
      if (active) stroke('M-8 9 H8');
    }
    ctx.restore();
    state.buttons.push({id,label,x,y,w:size,h:size});
    if (hover) {
      const tw = Math.min(198, label.length*8+25), tx = Math.min(state.width || x+size, x+size)-tw;
      card(Math.max(6,tx),y+size+5,tw,32,{r:16,bg:'#163f4c',stroke:'#ffeab9'});
      text(label,Math.max(6,tx)+tw/2,y+size+21,{size:14,align:'center',base:'middle',color:'#ffffff',maxWidth:tw-12});
    }
  }

  function utilityTools(w, menu, pause = false) {
    const size = w < 760 ? 36 : menu ? 46 : 40;
    const gap = w < 760 ? 6 : 10;
    let x = w - size - (w < 760 ? 9 : 16);
    const tool = (id, label, active, glyph) => {
      roundTool(id,label,x,w < 760 ? 8 : 14,size,active,glyph);
      x -= size + gap;
    };
    if (menu) tool('audioSettings','Cài đặt · V',false,'gear');
    tool('toggleSound',state.soundOn ? 'Âm thanh đang bật' : 'Âm thanh đang tắt',state.soundOn,'sound');
    tool('toggleCaptions',state.captionsOn ? 'Phụ đề đang bật' : 'Phụ đề đang tắt',state.captionsOn,'cc');
    if (menu) tool('contrast','Tương phản cao · C',state.highContrast,'contrast');
    if (pause) tool('pause',state.pauseRequest ? 'Đang dừng…' : 'Tạm dừng · Esc',false,'pause');
  }

  function playButton(id, label, center, y, width, height) {
    const x = center-width/2, hc = state.highContrast, hover = state.hoverButtonId === id;
    const lift = motion.lift(id,3,3.5);
    ctx.save();ctx.translate(0,lift);
    const bg = ctx.createLinearGradient(0,y,0,y+height);
    bg.addColorStop(0,hover ? '#fffbc1' : '#ffef99');
    bg.addColorStop(0.47,hover ? '#ffdf70' : '#ffd361');
    bg.addColorStop(1,hover ? '#ffb936' : '#ffae36');
    card(x,y+5,width,height,{r:height/2,bg:'#a45325',stroke:'#fff0c9',lineWidth:3.5,shadowBlur:15,shadowY:6,innerRim:false});
    card(x,y,width,height,{r:height/2,bg,stroke:'#fffadc',lineWidth:3.5,shadow:false,innerRim:false});
    const glimmer = (state.gameTime % 5.9) - .7;
    if (!hc && !state.reducedMotion && glimmer > 0 && glimmer < 1) {
      const streak = x-75+glimmer*(width+150);
      ctx.save();
      roundPath(x+3,y+3,width-6,height-6,height/2);ctx.clip();
      const sheen = ctx.createLinearGradient(streak-38,y,streak+38,y+height*.44);
      sheen.addColorStop(0,'rgba(255,255,220,0)');sheen.addColorStop(.54,'rgba(255,255,224,.43)');
      sheen.addColorStop(1,'rgba(255,255,220,0)');
      ctx.fillStyle=sheen;ctx.fillRect(x,y,width,height);ctx.restore();
    }
    ctx.strokeStyle = hc ? '#ffef22' : '#e38a2a';ctx.lineWidth=1.5;
    roundPath(x+5,y+5,width-10,height-10,(height-10)/2);ctx.stroke();
    ctx.fillStyle = hc ? '#ffef22' : '#763917';
    ctx.save();ctx.translate(x+height*0.64,y+height*0.5);ctx.scale(height/67,height/67);
    ctx.fill(new Path2D('M-7 -9 Q-7 -14 -2 -11 L11 -3 Q16 0 11 3 L-2 11 Q-7 14 -7 9Z'));ctx.restore();
    ctx.save();ctx.translate(x+width-height*0.54,y+height/2);ctx.scale(0.7,0.7);
    ctx.fill(new Path2D('M0 -12 Q1 -1 9 0 Q1 1 0 12 Q-1 1 -9 0 Q-1 -1 0 -12'));ctx.restore();
    text(label,center+3,y+height/2+1,{align:'center',base:'middle',bold:true,size:height*0.395,color:'#5a2e17',maxWidth:width-1.8*height});
    ctx.restore();
    state.buttons.push({id,label,x,y,w:width,h:height});
  }

  function drawMenu(w,h) {
    const wide = w/h >= 1.22;
    const compact = h < 500;
    const save = !state.DEMO && state.snap?.saved_campaign;
    const logoW = wide ? Math.min(w*0.425,h*0.94,760) : Math.min(w*0.89,h*0.53);
    const center = wide ? w*0.242 : w/2;
    const logoTop = wide ? Math.max(12, (h - logoW*0.592)*0.31) : Math.max(48,h*0.068);
    const bh = Math.max(42,Math.min(70,h*0.093,logoW*0.18));
    const bw = Math.min(w-30,Math.max(184,Math.min(365,logoW*0.62)));
    let y = wide ? logoTop + logoW*0.592 + Math.max(9,h*0.025) : h*0.73;
    const err = state.snap?.save_error || state.serviceMessage;
    const mw = Math.min(w-26,780), fs = w<720 ? 13 : 15;
    const warning = err ? wrap(err,mw-24,fs) : [];
    const warningH = warning.length*(fs+3)+14;
    const bottom = h-(err ? warningH+19 : 13);
    y = Math.min(y, bottom-bh-(save ? 54 : 0)-(wide ? 12 : 52));
    drawTitle(ctx,center-logoW/2,logoTop,logoW);
    const drawerCoversPlay = state.previewOpen && !state.DEMO && (!wide || w < 805);
    if (!drawerCoversPlay) {
      playButton(save ? 'resumeCampaign' : 'play', save ? (save.finished ? 'Xem tổng kết' : 'Tiếp ngày '+save.day) : 'Vào chơi', center,y,bw,bh);
      if (save) btn('play','Lượt mới',center-bw*0.33,y+bh+15,bw*0.66,compact ? 36 : 40,{size:17,variant:'teal',radius:24});
    }
    if (!state.DEMO) {
      const dw = Math.min(w-24,compact ? 356 : 455);
      const dx = wide ? w-dw-18 : (w-dw)/2;
      const toolsY = bottom-40;
      if (state.previewOpen) {
        const cols = w < 490 ? 2 : 4;
        const gap = 6;
        const bw = (dw-(cols-1)*gap)/cols;
        [['demoDay','Ngày mới'],['demoShop','Tiệm'],['demoFresh','Độ tươi'],['demoSfx','Âm thanh']].forEach(([id,lbl],i)=>{
          btn(id,lbl,dx+(i%cols)*(bw+gap),toolsY-47*Math.ceil((4-i)/cols),bw,37,{size:15,variant:'oat',radius:20});
        });
      }
      const tw = Math.min(150, (w-38)/2, wide ? (w-(center+bw/2)-40)/2 : w);
      const start = wide ? w-tw*2-29 : (w-tw*2-11)/2;
      btn('album', 'Nhân vật', start, toolsY, tw, 37, {size:16,variant:'oat',radius:20});
      if (tw >= 126) motif(ctx, 'lotus', start+19, toolsY+18, 25);
      btn('togglePreview',state.previewOpen ? 'Đóng xem nhanh' : 'Xem nhanh  ▴',start+tw+11,toolsY,tw,37,{size:15,variant:'teal',radius:20});
    }
    utilityTools(w,true);
    if (err) {
      const top = h-warningH-9;
      card((w-mw)/2,top,mw,warningH,{r:16,bg:THEME.cream,stroke:THEME.woodSoft});
      warning.forEach(({text:line},i)=>text(line,w/2,top+8+(i+.5)*(fs+3),
        {align:'center',base:'middle',size:fs,color:THEME.ink,maxWidth:mw-24}));
    }
  }

  function drawAlbum(w, h) {
    const a = state.album, member = CAST[a.index];
    const layout = albumLayout(w,h);
    const { tight, pad, base, cardX: x, cardY: y, cardW: cw, cardH: ch } = layout;
    const hc = state.highContrast;
    const shade = ctx.createLinearGradient(0,base-64,0,h);
    shade.addColorStop(0,'rgba(11,48,57,0)'); shade.addColorStop(1,'rgba(10,55,62,.74)');
    ctx.fillStyle=shade;ctx.fillRect(0,base-64,w,h-base+64);
    const navH = tight ? 36 : 42;
    btn('closeAlbum', '‹  Về bến', pad, pad, 108, navH, {variant:'oat', radius:23, size:16});
    const navW = Math.min(160, w-142-pad*2);
    btn('demoCast','Xem cả quán  ›', w-pad-navW,pad,navW,navH,{variant:'teal',radius:23,size:16});
    const mid = x+cw/2;
    const wash = ctx.createLinearGradient(x,y,x,y+ch);
    wash.addColorStop(0,'#fffef0'); wash.addColorStop(1,'#ffe8ba');
    card(x,y,cw,ch,{r:28,bg:wash,stroke:'#bf7940',lineWidth:2.5,shadowBlur:22});
    const nameY = y+(tight ? 24 : 34);
    const font = tight ? 25 : 31;
    const half = measure(member.name,font,true)/2+24;
    if (!hc) {
      motif(ctx,'flower',mid-half,nameY,20);
      motif(ctx,'flower',mid+half,nameY,20);
    }
    text(member.name,mid,nameY,{size:font,align:'center',base:'middle',bold:true,color:member.color,maxWidth:cw-56});
    if (layout.quote) {
      const fs = cw < 313 ? 16 : 18;
      const lines = wrap('“'+member.line+'”',cw-38,fs);
      lines.forEach((r,i)=>text(r.text,mid,y+ch*.494+(i-(lines.length-1)/2)*23,
        {size:fs,align:'center',base:'middle',maxWidth:cw-30}));
    }
    const segW = (cw-26-4*(POSES.length-1))/POSES.length, sy = y+ch-52;
    POSES.forEach((label,i)=>{
      const selected = i === a.pose;
      const sx = x+13+i*(segW+4);
      btn('pose:'+i,label,sx,sy,segW,36,{size:cw<292 ? 13 : 15,radius:18,variant:selected?'teal':'oat',
        fill:selected ? member.color : undefined, stroke:selected ? member.color : '#d3ac72', lip:selected?'#62472a':'#d7b57e'});
      if (selected && hc) { ctx.fillStyle='#ff0'; ctx.fillRect(sx+segW*.25,sy+29,segW*.5,2); }
    });
    if (layout.wide && !tight && base-y-ch>54) {
      const label = 'Kéo để xoay  ·  ←  →  Đổi nhân vật';
      card(mid-133,y+ch+16,266,31,{bg:'rgba(15,57,59,.83)',stroke:'rgba(255,246,211,.62)',r:16,lineWidth:1.3,innerRim:false});
      text(label,mid,y+ch+32,{align:'center',base:'middle',size:14,color:'#fff9d9',maxWidth:247,bold:true});
    }
    memberRow(w,layout);
  }

  function drawCloseUp(w,h) {
    const layout = albumLayout(w,h);
    const { pad,base } = layout;
    const member = CAST[state.album.index];
    btn('allTables','‹  Cả quán',pad,pad,111,38,{variant:'teal',radius:23,size:16});
    if (member.table || member.id === 'ut_vy_quan') {
      const guest = state.snap.customers.find(c => c.table_id === member.table);
      const label = guest ? (guest.state === 'eating' ? 'Chờ món' : 'Mời ăn') : 'Đổi món';
      const end = w - (w<760 ? 99 : 118);
      btn('castAction',label,pad+119,pad,Math.min(118,end-pad-119),38,{variant:'honey',radius:23,size:15});
      if (member.id === 'ut_vy_quan') {
        const fits = end >= pad+361;
        btn('previewServe',state.servingPreview ? 'Xem lại' : 'Bưng món',fits ? pad+245 : pad,
          fits ? pad : pad+48,111,38,{variant:'teal',radius:23,size:15});
      }
    }
    const amount = h > 390 ? 1 : .82;
    const width = Math.min(184,w-2*pad)*amount;
    const cx = w*.5, cy = base - 39*amount;
    card(cx-width/2,cy-20*amount,width,40*amount,{r:23,bg:member.color,stroke:'#fff2cb',shadowBlur:8});
    for (const dir of [-1,1]) motif(ctx,'flower',cx+dir*(width/2-21),cy,19*amount);
    text(member.name,cx,cy+1,{align:'center',base:'middle',size:21*amount,bold:true,color:'#fffde6',maxWidth:width-65});
    memberRow(w,layout);
  }

  function memberRow(w,{size,gap,row,base}) {
    const a = state.album, hc = state.highContrast;
    CAST.forEach((m,i)=>{
      const id='member:'+i, selected=i===a.index;
      const sx = (w-row)/2+i*(size+gap), cx=sx+size/2;
      const hover = id===state.hoverButtonId;
      const lift = -motion.lift(id,4,2,selected ? Math.min(9,size*.126) : 0);
      const cy=base+size/2-lift;
      const portrait = world3d.getHeadshot(m.id);
      cameo(ctx,portrait,cx,cy,size,m,selected || hover,hc);
      if (!portrait) text(m.name.split(' ').map(n => n[0]).join(''), cx, cy, {
        base: 'middle', align: 'center', bold: true, size: size*.36, color: '#fff9dd', shadow: true,
      });
      if (selected) motif(ctx,'flower',cx+size*.34,cy+size*.32,size*.38);
      state.buttons.push({id,label:m.name,x:sx,y:base-Math.max(0,lift),w:size,h:size+Math.max(0,lift)});
    });
  }

  // ===========================================================================
  // 4. HỘI THOẠI TRÊN BẾN — STORYBOOK CARD + THẺ TÊN NỔI + CHÂN DUNG 3D
  // ===========================================================================
  let dialogueLayout;
  function drawDayDialogue(w, h) {
    const lines = state.dayDialogue();
    const line = lines[state.dialogueLine] || lines[0];
    if (!line) return;
    const ending = state.uiScreen === "endingDialogue";
    const chapter = ending ? "Quán mình lại sáng đèn" : "Ngày " + state.dayNum() + "  ·  Bến chợ nổi";
    const utilW = w < 760 ? 99 : 120;
    const chapterSize = w < 520 ? 14 : 18;
    const chapterW = Math.min(w - utilW - 9, Math.ceil(measure(chapter, chapterSize, true) + 62));
    const chapterX = Math.max(9, Math.min((w - chapterW) / 2, w - chapterW - utilW));
    const chapterY = w < 760 ? 8 : 14, chapterH = w < 760 ? 36 : 40;
    card(chapterX, chapterY, chapterW, chapterH, { r: 20, bg: "#185e58", stroke: "#fff4cc", lineWidth: 2 });
    motif(ctx,"lotus",chapterX+23,chapterY+chapterH/2,31);
    text(chapter, chapterX+chapterW/2+12, chapterY+chapterH/2, {
      size: chapterSize, align: "center", base: "middle", bold: true, maxWidth: chapterW-52, color:"#fff9de",
    });

    const narrow = w < 510, short = h < 465, compact = narrow || short || w < 720;
    const width = Math.min(940,w-(compact ? 22 : 54));
    const x = (w-width)/2, pad = compact ? 14 : 26;
    const portraitSize = narrow ? 76 : short ? 92 : Math.min(148,width*.181);
    const cx = x+(narrow ? 55 : portraitSize*.56+6);
    const messageX = narrow ? x+pad : cx+portraitSize/2+(short ? 11 : 22);
    const messageW = x+width-pad-messageX;
    const fontSize = w < 380 ? 16 : short ? 16 : compact ? 18 : 21;
    const lineH = fontSize*1.33;
    const key = [width,fontSize,messageW,document.fonts.status,...lines.map(l=>l.words)].join("\u0000");
    if (dialogueLayout?.key !== key) {
      const all = lines.map(l=>wrap(l.words,messageW,fontSize));
      dialogueLayout = { key, all, maxRows:Math.max(1,...all.map(rows=>rows.length)) };
    }
    const rows = dialogueLayout.all[state.dialogueLine] || dialogueLayout.all[0];
    const topSpace = narrow ? 52 : short ? 21 : 30;
    const bottomSpace = compact ? 60 : 73;
    const height = Math.max(narrow ? 156 : portraitSize+14, topSpace+bottomSpace+dialogueLayout.maxRows*lineH);
    const y = h-height-(short ? 9 : narrow ? 14 : 25);
    const member = CAST[line.elder ? 1 : 0];
    const wash = ctx.createLinearGradient(0,y,0,y+height);
    wash.addColorStop(0,"#fffff5");wash.addColorStop(.62,"#fff7df");wash.addColorStop(1,"#f9e6c3");
    card(x,y,width,height,{r:compact ? 21 : 32,bg:wash,stroke:"#ac693b",lineWidth:2.3,shadowBlur:22,shadowY:7});
    if (!state.highContrast) {
      ctx.save();ctx.strokeStyle="#f0cd90";ctx.lineWidth=1.4;
      roundPath(x+5,y+5,width-10,height-10,compact ? 17 : 27);ctx.stroke();ctx.restore();
    }
    const visibleCount = state.dialogueVisibleCount();
    const speaking = Number.isFinite(visibleCount) && visibleCount < line.words.length;
    state.playDialogueVoice(line,visibleCount);
    const portrait = world3d?.getPortrait?.(!!line.elder,line.expression || "neutral",state.gameTime,speaking,state.reducedMotion);
    const cy = narrow ? y+2 : y+height/2;
    cameo(ctx,portrait,cx,cy,portraitSize,member,true,state.highContrast);
    motif(ctx,"lotus",cx+portraitSize*.32,cy+portraitSize*.356,portraitSize*.385);
    const tagH = compact ? 30 : 38, tagW = compact ? 97 : 134;
    const tagX = narrow ? x+103 : messageX-4, tagY = y-tagH*.46;
    card(tagX,tagY,tagW,tagH,{r:20,bg:member.color,stroke:"#fff8db",lineWidth:2.3,shadowBlur:7,shadowY:3,innerRim:false});
    text(member.name, tagX+tagW*.5, tagY+tagH*.5, {
      size:compact ? 17 : 21,align:"center",base:"middle",bold:true,color:"#fffdf3",
    });
    const rowCenter = y + topSpace + (height-topSpace-bottomSpace)/2;
    rows.forEach((row,i)=>text(row.text.slice(0,Math.max(0,visibleCount-row.start)),
      messageX,rowCenter+(i-(rows.length-1)/2)*lineH,
      {size:fontSize,base:"middle",color:THEME.ink,maxWidth:messageW}));
    const btnH = compact ? 36 : 41;
    const controlsY = y + height - btnH - (compact ? 14 : 19);
    const skipW = compact ? 85 : 137, btnW = compact ? Math.min(135,width*.47) : 185;
    const nextX = x+width-pad-btnW;
    btn("dialogueSkip", compact ? "Bỏ qua" : "Bỏ qua  ·  Esc",messageX,controlsY,skipW,btnH,
      {size:compact ? 14 : 15,variant:"oat",radius:21});
    const finalLine = state.dialogueLine === lines.length-1;
    const label = finalLine ? (ending ? "Tổng kết" : "Xem chỉ tiêu") : "Tiếp";
    btn("dialogueNext",label+(compact ? "  ›" : "  ·  Enter  ›"),nextX,controlsY,btnW,btnH,
      {size:compact ? 15 : 17,variant:"teal",radius:23});
    const room = nextX-messageX-skipW;
    const dotsW = 13*lines.length;
    if (lines.length > 1 && room > dotsW+10) {
      const mid = (nextX+messageX+skipW)*.5, py=controlsY+btnH*.5;
      ctx.save();
      if (!state.highContrast && room > dotsW+155) {
        waveBorder(ctx,mid-dotsW/2-66,py-1,54,"#e4bc72");
        waveBorder(ctx,mid+dotsW/2+12,py-1,54,"#e4bc72");
      }
      lines.forEach((_,i)=>{
        const active = state.dialogueLine===i;
        ctx.fillStyle = state.highContrast ? "#ff0" : active ? member.color : "#d9b581";
        ctx.beginPath();ctx.arc(mid+(i-(lines.length-1)*.5)*13,py,active ? 5 : 2.66,0,Math.PI*2);ctx.fill();
      });
      ctx.restore();
    } else if (lines.length > 1) {
      text((state.dialogueLine+1)+" / "+lines.length,x+width-pad-2,y+21,
        {size:14,align:"right",base:"middle",bold:true,color:THEME.inkMuted});
    }
  }

  // ===========================================================================
  // 5. CÁC MÀN HÌNH SỔ CHỢ NỔI (KẾ HOẠCH NGÀY, THỰC ĐƠN, TỔNG KẾT, TIỆM, CÀI ĐẶT)
  // ===========================================================================
  function modalBackdrop(w, h) {
    ctx.fillStyle = state.highContrast ? "rgba(0,0,0,0.85)" : "rgba(32, 46, 52, 0.46)";
    ctx.fillRect(0, -10, w, h+10);
  }

  function paperFrame(x, y, width, height) {
    const wash = ctx.createLinearGradient(x, y, x, y + height);
    wash.addColorStop(0, "#fffdf1"); wash.addColorStop(1, "#f8e7cc");
    card(x, y, width, height, { bg: wash, stroke: "#c18b51", r: 23, lineWidth: 2.2, shadowY: 8, shadowBlur: 25 });
  }

  function paperTitle(title, left, right, cy, fs) {
    const small = fs <= 20;
    const titleW = Math.min(measure(title, fs, true), right - left - 8);
    const cx = (left + right) / 2;
    const ornate = !state.highContrast && right-left > titleW + 104;
    if (ornate) {
      const span = titleW + 78;
      panelRibbon(ctx,cx,cy-2,span,small ? 36 : 47);
      const edge = (right-left-span)/2;
      if (edge>78) {
        const waves = Math.min(108,Math.floor((edge-39)/18)*18);
        for (const dir of [-1,1]) waveBorder(ctx,cx+dir*(span/2+30+waves/2)-waves/2,cy-4,waves,'#d8af68');
      }
    } else if (!state.highContrast && right-left>titleW+44) {
      for (const dir of [-1,1]) motif(ctx,'flower',cx+dir*(titleW/2+14),cy-1,19);
    }
    text(title,cx,cy-1,{size:fs,align:'center',base:'middle',bold:true,maxWidth:titleW,color:ornate?'#fffbde':'#185954'});
  }

  // The title bar reserves space for the corner controls on short screens.
  function panel(w, h, title, idealW, idealH, pause = false) {
    modalBackdrop(w, h);
    const small = h < 545 || w < 530, pad = small ? 12 : 23;
    const width = Math.min(idealW, w - (small ? 20 : 32));
    const top = h < 545 ? 8 : w < 760 ? 54 : 66;
    const height = Math.min(idealH, h - top - (small ? 10 : 20));
    const x = (w - width) / 2, y = Math.max(top, (h - height) / 2);
    paperFrame(x, y, width, height);
    const head = small ? 47 : 67;
    const inner = width - pad * 2, left = x + pad;
    const last = w - (w < 760 ? (pause ? 138 : 97) : (pause ? 166 : 116));
    const right = y < 52 ? Math.min(left + inner, last) : left + inner;
    paperTitle(title, left, right, y + head * .54, small ? 20 : 26);
    const by = y + head, base = y + height - pad;
    return { x: left, width: inner, y: by, bottom: base, height: base - by, small };
  }

  function panelAction(p, id, label, variant = "honey", maxW = 327) {
    const width = Math.min(maxW, p.width), height = p.small ? 37 : 44;
    const y = p.bottom - height - 3;
    btn(id, label, p.x + (p.width - width) / 2, y, width, height, { size: p.small ? 16 : 18, variant, radius: 20 });
    return y - (p.small ? 9 : 16);
  }

  function paragraph(label, x, cy, width, opts = {}) {
    const size = opts.size || 15, bold = !!opts.bold;
    const rows = wrap(label, width, size, bold), spacing = size + 4;
    rows.forEach(({ text: line }, i) => text(line, x, cy + (i - (rows.length - 1) / 2) * spacing,
      { size, align: "center", base: "middle", bold, color: opts.color || THEME.ink, maxWidth: width }));
  }

  function drawDayIntro(w, h) {
    const snap = state.snap, plan = state.dayPlan();
    const dishes = plan?.dishes || [], routes = !state.DEMO && snap?.meta?.route_choices;
    const order = snap?.special_order;
    const hasOrder = order && ["offered", "accepted", "declined"].includes(order.status);
    const split = w >= 620 || (w >= 475 && h < 500);
    const p = panel(w, h, "Ngày " + state.dayNum() + " · Kế hoạch ra sông", 825,
      split ? (hasOrder ? 480 : 400) + (snap?.tide ? 42 : 0) : (hasOrder ? 660 : 560) + (snap?.tide ? 52 : 0));
    let floor = panelAction(p, "skipIntro", "Xuống sông · Enter");
    const gap = p.small ? 10 : 22;
    const col = split ? (p.width - gap) / 2 : p.width;
    const right = split ? p.x + col + gap : p.x;
    const leftCx = p.x + col / 2, rightCx = right + col / 2;
    if (snap?.tide) {
      const th = split ? 29 : 42;
      paragraph("Lạch dừa đang lên nước. Tìm 4 cá kèo cho 2 phần nướng của ghe Dì Sáu · 180k.", w / 2,
        floor - th / 2, p.width, { size: 13, color: THEME.inkMuted });
      floor -= th;
    }
    const available = floor - p.y;
    const leftH = split ? available : Math.floor(available * (hasOrder ? 0.47 : 0.57));
    const rightY = split ? p.y : p.y + leftH + 5;
    const rightH = floor - rightY;
    const tiny = leftH < 214;
    if (state.pinnedDay !== snap?.day) state.pinnedDish = null;
    const pinned = state.pinnedDish && snap?.meta?.menu?.[state.pinnedDish];
    const needs = Object.entries(plan?.need || {}).map(([k, n]) => (KIND_NAME[k] || k) + " ×" + n).join(" · ");
    const pinH = tiny ? 36 : 40, pinnedH = pinned ? 27 : 0;
    const pinY = p.y + leftH - pinH - pinnedH - 6;
    const needsH = (measure(needs, tiny ? 13 : 15, true) > col - 22 ? 46 : 32);
    const needsY = pinY - needsH - 8;
    const dishH = Math.max(12, (needsY - p.y - 6) / Math.max(1, dishes.length));
    const dishFont = tiny ? 14 : 17;
    dishes.forEach((d, i) => {
      const id = d.id || d.dish || d;
      const center = p.y + dishH * (i + .5), icon = Math.min(72, dishH - 5);
      const roomy = dishH >= 62;
      if (roomy) {
        const tileH = Math.min(dishH-9,86);
        card(p.x,center-tileH/2,col,tileH,{r:18,bg:'#fff7df',stroke:'#e7c793',shadow:false,lineWidth:1.4});
        card(p.x+col-63,center-16,52,32,{r:16,bg:'#daedcf',stroke:'#c5deb8',shadow:false,lineWidth:1});
      }
      const tx = roomy ? icon+24 : 52;
      if (icon >= 14) drawThumb(id,p.x+(roomy ? icon/2+12 : 24),center,icon);
      text(dn(id),p.x+tx,center,{size:dishFont,base:'middle',bold:true,maxWidth:col-tx-(roomy ? 72 : 44)});
      if (d.count !== undefined) text('× '+d.count,p.x+col-(roomy ? 23 : 12),center,
        {align:'right',base:'middle',size:dishFont,color:'#13685b',bold:true});
    });
    if (needs) {
      card(p.x, needsY, col, needsH, { r: 13, bg: "#f7ecd4", stroke: THEME.woodSoft, lineWidth: 1.3, shadow: false });
      paragraph(needs, leftCx, needsY + needsH / 2, col - 19, { size: tiny ? 13 : 15, bold: true, color: "#76512f" });
    }
    btn("pinDish", pinned ? "Ghim · " + dn(state.pinnedDish) : "Ghim món định bán", p.x, pinY, col, pinH,
      { size: 15, dish: state.pinnedDish || undefined, variant: "oat", radius: 16 });
    if (pinned) {
      const counts = state.holdCounts(true);
      const missing = Object.entries(pinned.recipe || {}).map(([k, n]) => (KIND_NAME[k] || k) + " ×" + Math.max(0, n - (counts[k] || 0)));
      text(pinned.price + "k · Còn thiếu " + missing.join(", "), leftCx, pinY + pinH + 17,
        { size: 14, align: "center", base: "middle", color: "#754516", maxWidth: col - 6 });
    }
    const orderH = hasOrder ? (order.status === "offered" ? (rightH < 210 ? 79 : 98) : 69) : 0;
    const routeH = rightH - orderH;
    if (routes) {
      const stacked = routeH >= 155;
      const routeW = stacked ? col : (col - 8) / 2;
      for (const [i, id] of ["shore", "deep"].entries()) {
        const route = routes[id];
        const bx = right + (stacked ? 0 : i * (routeW + 8)), by = rightY + (stacked ? routeH * i / 2 : 0);
        const label = route.label + (route.oxygen_cost_s ? " · −" + route.oxygen_cost_s + "s oxy" : "");
        btn("route_" + id, label, bx, by, routeW, stacked ? 41 : 36, { size: stacked ? 16 : 14, radius: 16, variant: state.selectedRoute === id ? "teal" : "oat" });
        if (stacked || routeH >= 90) paragraph(route.description, bx + routeW / 2, by + (stacked ? 61 : 64), routeW - 5,
          { size: stacked ? 14 : 13, color: THEME.inkMuted });
      }
      if (!stacked && routeH < 90 && routeH > 52) text(routes[state.selectedRoute || "shore"].description, rightCx, rightY + 56,
        { size: 13, align: "center", color: THEME.inkMuted, maxWidth: col - 6 });
    } else if (routeH > 72) {
      const art = routeH > 166;
      if (art) {
        const cy = rightY+routeH/2-41;
        for (const dir of [-1,1]) motif(ctx,'spark',rightCx+dir*48,cy+dir*9,23);
        motif(ctx,'lotus',rightCx,cy,85);
        waveBorder(ctx,rightCx-45,cy+25,90,'#85b7a1');
      }
      paragraph("Hái rau ven bờ, lặn bắt cá rồi trở về bến trước khi hết giờ.", rightCx, rightY + routeH / 2+(art ? 33 : 0), col - 30, { size: 17, color: THEME.teal, bold: true });
    }
    if (hasOrder) {
      const recipe = Object.entries(order.recipe || {}).map(([k, n]) => (KIND_NAME[k] || k) + "×" + n).join(", ");
      text("★ " + dn(order.dish) + " · +" + order.bonus + "k", rightCx, floor - orderH + 13,
        { size: 15, align: "center", bold: true, color: "#994d13", maxWidth: col - 6 });
      text(recipe, rightCx, floor - orderH + 31, { size: 13, align: "center", color: THEME.inkMuted, maxWidth: col - 6 });
      if (order.status === "offered") {
        const half = (col - 10) / 2;
        btn("special:accept", "Nhận hẹn", right, floor - 42, half, 36, { size: 15, variant: "teal", radius: 16 });
        btn("special:decline", "Bỏ qua", right + half + 10, floor - 42, half, 36, { size: 15, variant: "oat", radius: 16 });
      } else text(order.status === "accepted" ? "Đã nhận món hẹn" : "Đã bỏ qua món hẹn", rightCx, floor - 12,
        { size: 15, align: "center", bold: true, color: THEME.teal });
    }
  }

  function choicePair(p, y, a, b, selected) {
    const half = (p.width - 10) / 2;
    [a, b].forEach(([id, label], i) => btn(id, label, p.x + i * (half + 10), y, half, 36,
      { size: p.small ? 14 : 16, variant: id === selected ? "teal" : "oat", radius: 16 }));
  }

  function drawMenuSelection(w, h) {
    const snap = state.snap, dishes = Object.entries(snap.menu_options);
    const hasStyles = snap.mode === "day" && snap.meta?.service_styles;
    const special = snap.special_order?.status === "waiting";
    const cols = w >= 447 && h < 382 ? 3 : w >= 490 || h < 486 ? 2 : 1;
    const rows = Math.ceil(dishes.length / cols);
    const p = panel(w, h, "Thực đơn tối nay", 860, 191 + rows * 73 + (hasStyles ? 50 : 0) + (special ? 24 : 0));
    let floor = panelAction(p, "confirmMenu", state.menuSending ? "Đang mở quán…" : "Mở quán đón khách · Enter");
    const forecast = window.planMeals(snap.menu_options, snap.menu_stock || {}, state.chosenMenu);
    const tight = (floor - p.y - (hasStyles ? 44 : 0) - 72) / rows < 62;
    const plan = state.chosenMenu.map(id => dn(id) + " ×" + (forecast.portions[id] || 0)).join(" · ");
    const summary = "Dự trù " + forecast.total + " suất" + (snap.menu_prepared?.length ? " · Sẵn " + snap.menu_prepared.length : "")
      + (plan && !tight ? " · " + plan : "");
    const warning = state.serviceMessage;
    const note = warning || summary;
    // The unused two cells on the last row fit the forecast on short screens.
    const sideNote = cols === 3 && dishes.length % 3 === 1;
    const noteH = sideNote ? 0 : tight ? 22 : wrap(note, p.width, 15, true).length * 19 + 9;
    floor -= noteH;
    if (sideNote) paragraph(note, p.x + p.width * 2/3, floor - (hasStyles ? 45 : 0) - 24, p.width * 2/3 - 18,
      { size: 14, bold: true, color: warning ? THEME.coral : THEME.teal });
    else if (tight) text(note, w / 2, floor + 12, { align: "center", base: "middle", bold: true, size: 14, color: warning ? THEME.coral : THEME.teal, maxWidth: p.width });
    else paragraph(note, w / 2, floor + noteH / 2, p.width, { size: 15, bold: true, color: warning ? THEME.coral : THEME.teal });
    if (hasStyles) {
      floor -= 45;
      choicePair(p, floor, ["style_quick", "Ưu tiên món nhanh"], ["style_profit", "Ưu tiên lời cao"], "style_" + state.selectedServiceStyle);
    }
    const sub = "Chọn tối đa " + snap.menu_slots + " món" + (special ? " · Hẹn " + dn(snap.special_order.dish) : " · Dùng chung nguyên liệu");
    text(sub, w / 2, p.y + 8, { size: 15, align: "center", base: "middle", color: special ? "#97531c" : THEME.inkMuted, maxWidth: p.width });
    const top = p.y + (tight ? 19 : 30);
    const cellW = (p.width + 10) / cols, cellH = (floor - top) / Math.max(1, rows);
    dishes.forEach(([id, info], i) => {
      const bx = p.x + (i % cols) * cellW, by = top + Math.floor(i / cols) * cellH;
      const selected = state.chosenMenu.includes(id);
      const meta = (info.portions || 0) + " suất · " + info.cook_s + "s · " + info.price + "k";
      const inline = cellH < 58;
      const stacked = inline && cellW < 255;
      btn("menu:" + id, (selected ? "✓ " : "") + dn(id) + (inline && !stacked ? " · " + meta : ""), bx, by, cellW - 10, cellH < 66 ? 36 : 41, {
        size: stacked ? 13 : p.small ? 15 : 17, dish: stacked ? undefined : id, sub: stacked ? meta : undefined, variant: selected ? "teal" : "oat", radius: 14,
        color: info.portions || selected ? undefined : "#8b755d",
      });
      if (!inline) text(meta, bx + (cellW - 10) / 2, by + Math.min(57, cellH - 10),
        { size: 14, align: "center", base: "middle", color: info.portions ? THEME.inkMuted : "#91664c", maxWidth: cellW - 18 });
    });
  }

  function drawEveningIntro(w, h) {
    const snap = state.snap;
    if (snap?.menu_options && !snap.can_skip_empty_shift) return drawMenuSelection(w, h);
    const p = panel(w, h, "Chuẩn bị mở quán", 647, 365);
    const inv = snap?.inventory || snap?.stock || snap?.gather_end?.inventory || (state.DEMO && state.DEMO_DATA.inventory_in);
    const counts = {};
    for (const it of asItemList(inv?.items || inv)) counts[it.kind] = (counts[it.kind] || 0) + 1;
    const ingredients = Object.entries(counts).map(([k, n]) => (KIND_NAME[k] || k) + " ×" + n).join(" · ");
    const cook = snap?.cookable || (state.DEMO && state.DEMO_DATA.cookable);
    let floor;
    if (snap?.can_skip_empty_shift && snap.has_fallback_meal) {
      floor = p.bottom - 42;
      choicePair(p, floor, ["emptyPorridge", "Mở quán bán cháo"], ["emptyClose", "Đóng ca tối"], "emptyPorridge");
    } else if (snap?.can_skip_empty_shift) floor = panelAction(p, "emptyClose", "Đóng ca tối", "oat");
    else {
      floor = panelAction(p, "skipIntro", "Bắt đầu ca tối · Enter");
      const styles = snap?.meta?.service_styles;
      if (!state.DEMO && styles) {
        floor -= 71;
        choicePair(p, floor, ["style_quick", styles.quick.label], ["style_profit", styles.profit.label], "style_" + state.selectedServiceStyle);
        text(styles[state.selectedServiceStyle].description, w / 2, floor + 58, { size: 14, align: "center", maxWidth: p.width, color: THEME.inkMuted });
      }
    }
    const message = snap?.can_skip_empty_shift ? (snap.has_fallback_meal ? "Bà còn một suất cháo trắng. Mình bán cháo hay đóng quán sớm?" : "Hôm nay quán đã hết món dự phòng.")
      : cook?.length ? "Nấu được " + cook.length + " món từ kho hiện có" : "Chưa đủ nguyên liệu nấu món chính";
    const body = floor - p.y;
    if (snap?.has_fallback_meal) drawThumb("chao_trang", w / 2, p.y + body * .25, Math.min(91, body * .46));
    else text("Nguyên liệu mang về", w / 2, p.y + body * .21, { size: 17, align: "center", base: "middle", color: THEME.teal, bold: true });
    paragraph(ingredients || "Chưa có nguyên liệu", w / 2, p.y + body * .49, p.width - 8, { size: p.small ? 15 : 18, bold: true });
    paragraph(message, w / 2, p.y + body * .79, p.width - 8, { size: p.small ? 14 : 16, color: THEME.inkMuted });
  }

  function reportRows(p, rows, floor) {
    const incr = (floor - p.y) / rows.length, size = p.small ? 14 : 17;
    rows.forEach(([label, value], i) => {
      const cy = p.y + (i + .5) * incr;
      if (i % 2 === 0) card(p.x, cy - incr * .48, p.width, incr * .96,
        { r: 11, bg: "#f5e8cc", stroke: "transparent", shadow: false, innerRim: false });
      text(label, p.x + 10, cy, { size, base: "middle", color: THEME.inkMuted, maxWidth: p.width * .61 - 12 });
      text(value, p.x + p.width - 10, cy, { size, align: "right", base: "middle", bold: true, maxWidth: p.width * .39 - 10 });
    });
  }

  function drawDayResult(w, h) {
    const r = state.snap?.day_result || state.snap?.result || (state.DEMO ? state.DEMO_DATA.day_result : {});
    const p = panel(w, h, "Tổng kết ngày " + state.dayNum(), 624, 532);
    const floor = panelAction(p, "skipIntro", "Vào cửa hàng · Enter", "teal");
    const counts = {};
    for (const it of asItemList(r.stock_in)) counts[it.kind] = (counts[it.kind] || 0) + 1;
    const ing = Object.entries(counts).map(([k, n]) => (KIND_NAME[k] || k) + " ×" + n);
    const served = Object.entries(r.dishes || {}).map(([dish, n]) => dn(dish) + " ×" + n);
    const lineH = p.small ? 21 : 29;
    reportRows(p, [
      ["Khách đã phục vụ", dash(r.served) + " khách"], ["Khách bỏ đi", dash(r.left) + " khách"],
      ["Tiền món", r.money !== undefined ? r.money + "k" : "—"], ["Tiền boa", r.tip !== undefined ? r.tip + "k" : "—"],
      ["Thưởng món hẹn", r.bonus !== undefined ? r.bonus + "k" : "—"], ["Thay đổi uy tín", dash(r.rep_delta)],
      ["Uy tín hiện tại", dash(r.reputation) + " ★"],
    ], floor - lineH * (served.length ? 2 : 1) - 4);
    text("Mang về · " + (ing.join(" · ") || "giỏ rỗng"), w / 2, floor - lineH * (served.length ? 1.5 : .5),
      { size: 15, align: "center", base: "middle", bold: true, maxWidth: p.width, color: THEME.teal });
    if (served.length) text("Đã bán · " + served.join(" · "), w / 2, floor - lineH / 2,
      { size: 15, align: "center", base: "middle", bold: true, maxWidth: p.width, color: "#98591f" });
  }

  function drawShop(w, h) {
    const snap = state.snap, cat = state.shopCatalog(), keys = Object.keys(cat);
    const cols = w >= 520 || (w >= 455 && h < 530) ? 2 : 1, rows = Math.max(1, Math.ceil(keys.length / cols));
    const shopStock = asItemList(snap?.stock);
    const p = panel(w, h, "Tiệm nâng cấp", 853, 203 + rows * 88 + (shopStock.length ? 63 : 0), true);
    const money = snap?.money ?? (state.DEMO ? state.DEMO_DATA.shop.money : undefined);
    const timer = snap?.phase === "shop" && snap.time_left_ticks !== undefined ? "   ·   " + fmtTime(snap.time_left_ticks) : "";
    const active = snap?.active_upgrades || {};
    const stat = p.width > 520 ? "   ·   Oxy cấp " + (active.oxygen || 0) + "   ·   Áo phao cấp " + (active.hp || 0) : "";
    text("Ví " + dash(money) + "k" + timer + "   ·   Dùng từ ngày sau" + stat, w / 2, p.y + 8,
      { size: p.small ? 14 : 16, align: "center", base: "middle", bold: true, maxWidth: p.width, color: THEME.teal });
    let floor = panelAction(p, "shopDone", "Hoàn tất nâng cấp · Enter", "teal");
    const top = p.y + (p.small ? 26 : 39);
    if (state.shopFlash) {
      text(state.shopFlash, w / 2, floor - 11, { align: "center", base: "middle", size: 14, bold: true, color: THEME.coral, maxWidth: p.width });
      floor -= 24;
    }
    if (shopStock.length && floor - top - rows * 60 >= 65) {
      const n = Math.min(shopStock.length, Math.floor((p.width - 109) / 45), 8);
      const start = w / 2 - (109 + n * 45) / 2;
      text("Kho còn lại", start, floor - 30, { size: 15, base: "middle", bold: true, color: THEME.inkMuted });
      for (let i = 0; i < n; i++) drawFreshSlot(start + 109 + i * 45, floor - 51, 41, shopStock[i], false);
      floor -= 63;
    }
    const rowH = (floor - top) / rows, gap = rowH < 63 ? 6 : 11, cw = (p.width + gap) / cols;
    const cellW = cw - gap, bh = rowH - gap, priceW = Math.min(97, cellW * .26);
    keys.forEach((id, i) => {
      const x = p.x + (i % cols) * cw, y = top + Math.floor(i / cols) * rowH;
      const u = cat[id], cy = y + bh / 2, level = " · " + u.level + "/" + u.max_level;
      const icon = cellW >= 265 && bh >= 45 ? Math.min(55,bh-7,cellW*.134) : 0;
      const left = x+11+(icon ? icon+8 : 0);
      const labelW = cellW - (u.next ? priceW + 21 : 9) - (left-x);
      card(x, y, cellW, bh, { r: 14, bg: "#f6ead1", stroke: THEME.woodSoft, shadow: false, lineWidth: 1.35 });
      if (icon) equipment(ctx,id,x+10+icon/2,cy,icon);
      const title = state.upgradeTitle(id) + level;
      let desc = u.next ? state.upgradeNextDesc(u.next) : "Đã nâng tối đa";
      if (measure(desc, bh < 60 ? 13 : 15) > labelW) {
        desc = desc.replace("Giữ lạnh ", "").replace("nguyên liệu, hao tươi giảm một nửa", "món · hao tươi −50%")
          .replace("nấu nhanh hơn ", "nhanh hơn ").replace(" từ ngày sau", "");
      }
      const two = bh >= 66 && measure(desc, 14) > labelW;
      text(title,left,cy-(two ? 17 : 10),{size:bh<60 ? 15 : 17,base:'middle',bold:true,maxWidth:labelW});
      if (two) paragraph(desc,left+labelW/2,cy+12,labelW,{size:14,color:THEME.inkMuted});
      else text(desc,left,cy+10,{size:bh<60 ? 13 : 15,base:'middle',color:u.next ? THEME.inkMuted : THEME.teal,maxWidth:labelW});
      if (u.next) btn("buy_" + id, u.next.price + "k", x + cellW - priceW - 9, cy - 19, priceW, 36, { size: 16, variant: "honey", radius: 15 });
    });
  }

  function drawSummary(w, h) {
    const p = panel(w, h, "Tổng kết chợ nổi", 596, 404);
    const s = state.snap?.summary || (state.DEMO ? state.DEMO_DATA.summary : {});
    const rows = [
      ["Tổng tiền tích lũy", (s.money ?? dash(state.snap?.money)) + "k"],
      ["Tổng điểm đánh giá", (s.score ?? dash(state.snap?.score)) + " điểm"],
      ["Uy tín quán", (s.reputation ?? dash(state.snap?.reputation)) + " ★"],
      ["Món bán chạy nhất", s.top_dish ? dn(s.top_dish) : "—"],
    ];
    if (!state.DEMO) {
      try { rows.push(["Kỷ lục cá nhân", (Number(localStorage.getItem("chonoi_best_score")) || 0) + " điểm"]); }
      catch (_) { /* Saving preferences may be unavailable. */ }
    }
    reportRows(p, rows, panelAction(p, "summaryOk", "Về menu chính · Enter"));
  }

  function drawCookPicker(w, h) {
    state.buttons = [];
    const picker = state.cookPicker;
    const snap = state.snap;
    const nearby = snap.nearby_idle_stove === picker.stove;
    const recipes = Object.entries((nearby ? snap.cooking_menu : picker.menu) || {});
    const width = Math.min(760, w - 28);
    const cols = width < 455 && h >= 442 ? 1 : 2;
    const rows = Math.ceil(recipes.length / cols);
    const compact = h < 420 || h - rows * 65 < 143;
    const frame = compact ? 110 : 136;
    const cellH = Math.min(82, (h - frame - 18) / Math.max(1, rows));
    const height = frame + rows * cellH;
    const x = (w - width) / 2, y = (h - height) / 2;

    modalBackdrop(w, h);
    paperFrame(x, y, width, height);
    paperTitle("Chọn món nấu · Bếp " + picker.stove, x + 15, x + width - 15, y + (compact ? 24 : 32), compact ? 19 : 23);

    const cellW = (width - 36) / cols;
    recipes.forEach(([id, recipe], i) => {
      const bx = x + 18 + (i % cols) * cellW;
      const by = y + (compact ? 46 : 61) + Math.floor(i / cols) * cellH;
      const enabled = nearby && recipe.can_cook && !picker.sending;
      const stacked = cellH < 60;
      const ing = Object.entries(recipe.recipe || {});
      const countText = (kind, n) => Math.max(0, recipe.available?.[kind] || 0) + "/" + n;
      const waiting = recipe.waiting ? " · " + recipe.waiting + " khách chờ" : "";
      const info = ing.map(([kind,n]) => (KIND_NAME[kind] || kind) + " " + countText(kind, n)).join(" · ") || "Không tốn nguyên liệu";
      const textW = cellW - (stacked ? 68 : 18);
      const icons = ing.length > 0 && measure(info + waiting, stacked ? 13 : 14) > textW;
      const label = dn(id) + " · " + recipe.cook_s + "s" + (icons && waiting ? " · " + recipe.waiting + " chờ" : "");
      const sub = icons ? "" : info + waiting;
      if (enabled) {
        btn("cook:" + id, label, bx, by, cellW - 10, stacked ? 38 : 40, {
          size: stacked ? 14 : 16, dish: id, sub: stacked ? sub : undefined, iconRow: stacked && icons, variant: "teal", radius: 14,
          stroke: picker.focus === "cook:" + id ? "#ffe600" : "#18524a",
        });
      } else {
        card(bx, by, cellW - 10, 40, { r: 14, bg: "#ece2d0", stroke: "#cbbca4", shadow: false });
        drawThumb(id, bx + 22, by + 20, 26);
        text(label, bx + 42, by + (stacked ? 12 : 20), { size: 16, base: "middle", color: "#765e47", maxWidth: cellW - 60 });
        if (stacked && !icons) text(sub, bx + 42, by + 28, { size: 13, base: "middle", color: "#9d453e", maxWidth: cellW - 60 });
      }
      if (icons) {
        const size = stacked ? 17 : 22, step = Math.min(68, textW / ing.length);
        const cy = by + (stacked ? 28 : 52);
        ing.forEach(([kind,n],j) => {
          const cx = bx + (stacked ? 48 : 8) + step * j;
          drawThumb(kind, cx + size / 2, cy, size);
          text(countText(kind,n), cx + size + 2, cy, { size: 13, base: "middle", color: stacked && enabled ? "#fffceb" : recipe.can_cook ? THEME.inkMuted : "#a9382f", maxWidth: step - size - 4 });
        });
      } else if (!stacked) text(sub, bx + 6, by + 52, { size: 14, base: "middle", color: recipe.can_cook ? THEME.inkMuted : "#a9382f", maxWidth: cellW - 18 });
    });

    const footer = y + (compact ? 46 : 61) + rows * cellH;
    const msg = picker.error || (!nearby ? "Hãy đứng sát bếp trống." : "");
    if (msg) text(msg, w / 2, footer + (compact ? 7 : 10), { size: 14, align: "center", bold: true, color: THEME.coral, maxWidth: width - 28 });
    btn("cancelCook", picker.sending ? "Đang gửi…" : "Đóng · Esc", w / 2 - 84, footer + (compact ? 14 : 22), 168, 38,
      { size: 17, variant: "oat", radius: 16 });
  }

  function drawCounterPicker(w, h) {
    state.buttons = [];
    modalBackdrop(w, h);
    const width = Math.min(w - 28, 440);
    const x = (w - width) / 2, y = h / 2 - 125;
    paperFrame(x, y, width, 250);
    paperTitle("Lấy món ở quầy", x + 16, x + width - 16, y + 32, 23);
    (state.snap?.counter?.slots || []).forEach((dish, slot) => {
      if (dish) {
        btn("counter:" + slot, (slot + 1) + " · " + dn(dishOf(dish)),
          x + 24, y + 65 + slot * 48, width - 48, 40, { size: 17, dish: dishOf(dish), variant: "teal", radius: 14 });
      }
    });
    if (state.serviceMessage) text(state.serviceMessage, w / 2, y + 174, { size: 16, align: "center", color: THEME.coral, maxWidth: width - 32 });
    btn("counterClose", "Đóng · Esc", w / 2 - 78, y + 194, 156, 38, { size: 17, variant: "oat", radius: 16 });
  }

  function drawAudioSettings(w, h) {
    state.buttons = [];
    modalBackdrop(w, h);
    const split = h < 450 && w >= 470;
    const width = Math.min(w - 22, split ? 686 : 448), height = Math.min(h - 18, split ? 281 : 438);
    const x = (w - width) / 2, y = (h - height) / 2;
    const pad = width < 350 || split ? 15 : 24, gap = 17;
    const col = split ? (width - pad * 2 - gap) / 2 : width - 2 * pad;
    const step = (height - 125) / (split ? 3 : 6);
    paperFrame(x, y, width, height);
    paperTitle("Âm thanh và hình ảnh", x + pad, x + width - pad, y + 32, split ? 20 : 22);
    Object.entries({ music: "Nhạc nền", ambience: "Môi trường", effects: "Hiệu ứng" }).forEach(([key, label], i) => {
      const row = y + 58 + i * step;
      const value = state.volumeMix[key];
      const left = x + pad + 6, span = col - 113, cy = row+30;
      const hue = state.highContrast ? '#ffe600' : THEME.teal;
      text(label, left-3, row+10, {size: 15, bold: true, base: 'middle', maxWidth: span-39});
      text(Math.round(value*100) + '%', left+span+3, row+10, {
        size: 14, bold: true, base: 'middle', color: '#185954', align: 'right', maxWidth: 37,
      });
      ctx.save();
      ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(left,cy); ctx.lineTo(left+span,cy);
      ctx.strokeStyle = state.highContrast ? '#626264' : '#dfc7a3'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(left,cy); ctx.lineTo(left+span*value,cy);
      ctx.strokeStyle = hue; ctx.stroke();
      ctx.beginPath(); ctx.arc(left+span*value,cy,6.6,0,Math.PI*2);
      ctx.fillStyle = state.highContrast ? '#000' : '#ffcd62'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = hue; ctx.stroke(); ctx.restore();
      state.volumeTracks.push({key, left, span, cy});
      btn("volume:" + key + ":-0.1", "−", x + pad + col - 88, row, 40, 36, { size: 20, variant: "oat", radius: 12 });
      btn("volume:" + key + ":0.1", "+", x + pad + col - 40, row, 40, 36, { size: 20, variant: "oat", radius: 12 });
    });
    const speed = { 0: "Tức thì", 12: "Nhanh", 22: "Vừa", 38: "Chậm" }[state.dialogueSpeed] || "Vừa";
    const choices = [
      ["quality3d", "Đồ họa 3D · " + (state.quality3d === "high" ? "Cao" : "Nhẹ")],
      ["reduceMotion", "Giảm chuyển động · " + (state.reducedMotion ? "Bật" : "Tắt")],
      ["dialogueSpeed", "Tốc độ chữ thoại · " + speed],
    ];
    choices.forEach(([id, label], i) => {
      const sx = x + pad + (split ? col + gap : 0), sy = y + 58 + step * (i + (split ? 0 : 3));
      btn(id, label, sx, sy, col, 36, { size: 16, variant: i === 0 ? "teal" : "oat", radius: 16 });
    });
    btn("audioSettings", "Đóng · Esc", w / 2 - 78, y + height - 57, 156, 38, { size: 17, variant: "honey", radius: 18 });
  }

  function drawPause(w, h) {
    state.buttons = [];
    modalBackdrop(w, h);
    const width = Math.min(392, w - 28);
    const cx = w/2, cy = h/2;
    paperFrame(cx-width/2, cy-140, width, 280);
    paperTitle("Tạm dừng", cx-width/2+14, cx+width/2-14, cy-98, 25);
    if (!state.highContrast) {
      motif(ctx, 'lotus', cx, cy-34, 43);
      for (const d of [-1,1]) waveBorder(ctx,cx+63*d-27,cy-30,54,'#d9a863');
    }
    if (state.highContrast) text("Nhấn P hoặc Esc để tiếp tục", cx, cy-36, {
      size:16, align:'center', base:'middle', maxWidth:width-18,
    });
    btn("resume", state.pauseRequest ? "Đang tiếp tục…" : "Tiếp tục  ·  P / Esc", w / 2 - 126, h / 2 + 4, 252, 48, { size: 19, variant: "honey", radius: 22 });
    btn("toMenu", "Về màn hình chính", w / 2 - 126, h / 2 + 68, 252, 46, { size: 18, variant: "oat", radius: 20 });
  }

  function drawDayOneHint(w, h) {
    const snap = state.snap;
    if (state.DEMO || state.tutorialHidden || !snap || (!snap.practice && (snap.mode !== "day" || state.dayNum() !== 1))
      || !snap.started || snap.finished || state.paused || state.cookPicker
      || (state.captionsOn && state.captionLines.some((l) => l.until > performance.now()))) return;
    const steps = state.gameplayPhase() === "gather" ? [
      ["gather", "Bơi đến bụi rau mặt nước, nhấn E để hái."],
      ["fish_caught", "Lặn gần đàn cá, nhấn Space để bắt."],
      ["surface", "Bơi lên mặt nước để hồi đầy oxy."],
      ["gather_end", "Bơi về Bến Ghe đầu sông, nhấn E để cập bến."],
    ] : [
      ["cook_started", "Đứng cạnh bếp trống B1/B2, nhấn E để chọn món."],
      ["dish_picked", "Khi bếp báo chín, đứng cạnh và nhấn E để lấy món."],
      ["served", "Bưng đĩa tới đúng bàn khách gọi, nhấn E để giao."],
      ["table_cleaned", "Khi khách rời đi, nhấn E cạnh bàn để dọn bát đũa."],
    ];
    const next = steps.find(([ev]) => !state.tutorialProgress.has(ev));
    if (!next) return;
    const width = Math.min(540, w - 28);
    drawBottomNote(w, h, next[1] + "  ·  H ẩn", width, THEME.teal);
  }

  function drawBottomNote(w, h, lines, maxWidth, stroke, color = THEME.ink) {
    const bw = Math.min(w - 24, maxWidth), fs = w < 420 ? 14 : 15, lh = 19;
    const rows = (Array.isArray(lines) ? lines : [lines]).flatMap(s => wrap(s, bw - 26, fs, true));
    const bh = 15 + rows.length * lh, y = h - bottomClearance - bh - 7;
    if (y < 52) return;
    card((w - bw) / 2, y, bw, bh, { r: 16, bg: THEME.creamSoft, stroke, lineWidth: 1.5 });
    rows.forEach(({text: line}, i) => text(line, w / 2, y + 8 + lh * (i + .5), { size: fs, bold: true, base: "middle", align: "center", color }));
    bottomClearance += bh + 7;
  }

  function drawSfxCaptions(w, h) {
    const now = performance.now();
    for (let i = state.captionLines.length - 1; i >= 0; i--) {
      if (state.captionLines[i].until <= now) state.captionLines.splice(i, 1);
    }
    if (!state.captionsOn || !state.captionLines.length || state.uiScreen !== "play" || state.paused || state.cookPicker || state.counterPicker || state.audioSettings) return;
    drawBottomNote(w, h, state.captionLines.map(line => line.text), 470, THEME.woodBorder);
  }

  function drawOverlayStatus(w, h) {
    const snap = state.snap;
    if (state.offline && !state.DEMO) {
      const bw = Math.min(w - 24, 380);
      chip("Mất kết nối tới máy chủ mô phỏng", (w - bw) / 2, 78, bw, 36, { size: 15, bg: "#b14039", stroke: "#fff", color: "#fff" });
    }
    if (snap?.error) {
      text("Luật báo lỗi · Shift+R để chơi lại", w / 2, 125, { align: "center", color: THEME.coral, size: 16, bold: true, maxWidth: w - 30 });
    }
    if (snap?.finished && state.uiScreen === "play" && !state.paused) {
      const bw = Math.min(w - 24, 420);
      card((w - bw) / 2, h / 2 - 64, bw, 134, { r: 22, bg: THEME.cream, stroke: THEME.woodBorder });
      text("Buổi " + (snap.mode === "gather" ? "sáng" : "tối") + " kết thúc!", w / 2, h / 2 - 18, { align: "center", size: 22, bold: true, color: THEME.ink });
      text("Lý do: " + (snap.reason || ""), w / 2, h / 2 + 14, { align: "center", size: 17, color: THEME.inkMuted, maxWidth: bw - 24 });
      text("Shift+R để chơi lại · Esc về menu", w / 2, h / 2 + 44, { align: "center", size: 16, bold: true, color: THEME.teal });
    }
  }

  function drawContrastFrame(w, h) {
    if (!state.highContrast) return;
    ctx.save();
    ctx.strokeStyle = "#ffe600";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.restore();
  }

  function drawDebugStats(w, h) {
    if (!state.debugMode) return;
    const m = world3d?.getMetrics?.() || {};
    const info = Math.round(state.fpsEMA) + " FPS · " + (m.calls || 0) + " draws · " + (m.triangles || 0) + " tris";
    card(w - 280, h - 34, 268, 24, { r: 12, bg: "rgba(38, 28, 22, 0.78)", stroke: "rgba(255,240,210,0.3)", shadow: false, innerRim: false });
    text(info, w - 146, h - 22, { size: 12, align: "center", base: "middle", color: "#c2f7df" });
  }

  function render(w, h) {
    ctx.clearRect(0, 0, w, h);
    state.buttons = [];
    state.volumeTracks = [];
    bottomClearance = 10;

    const screen = state.uiScreen;
    const layer = state.audioSettings ? 'settings' : state.paused ? 'pause' :
      state.cookPicker ? 'cook' : state.counterPicker ? 'counter' : '';
    motion.begin(screen,layer);
    if (screen === "menu") motion.layer(drawMenu, w, h);
    else if (screen === "album") motion.layer(drawAlbum, w, h);
    else if (screen === "dayDialogue" || screen === "endingDialogue") motion.layer(drawDayDialogue, w, h);
    else if (screen === "dayIntro") motion.layer(drawDayIntro, w, h);
    else if (screen === "eveningIntro") motion.layer(drawEveningIntro, w, h);
    else if (screen === "dayResult") motion.layer(drawDayResult, w, h);
    else if (screen === "shop") {
      motion.layer(drawShop, w, h);
      if (state.paused) motion.layer(drawPause, w, h, true);
    } else if (screen === "summary") motion.layer(drawSummary, w, h);
    else if (screen === "play" || state.DEMO === "pause") {
      if (state.DEMO === "pause" && !state.snap) {
        text("(demo pause — mở kèm live để thấy cảnh 3D)", w / 2, h / 2 - 160, { align: "center", size: 18, color: THEME.ink });
      } else if (!state.snap) {
        const bw = Math.min(w - 24, 340);
        card((w - bw) / 2, h / 2 - 36, bw, 72, { r: 20, bg: THEME.cream, stroke: THEME.woodBorder });
        text(state.offline ? "Không có kết nối…" : "Đang tải thế giới 3D…", w / 2, h / 2, { align: "center", base: "middle", size: 20, bold: true, color: THEME.ink });
      } else {
        if (state.closeUp) drawCloseUp(w,h);
        else if ((state.simPhase() || state.snap.mode) === "quan") drawQuanHud(w, h);
        else drawGatherHud(w, h);
        drawOverlayStatus(w, h);
        drawDayOneHint(w, h);
        if (state.cookPicker && !state.paused && !state.snap.finished && state.gameplayPhase() === "quan") motion.layer(drawCookPicker, w, h, true);
        if (state.counterPicker && !state.paused && !state.snap.finished && state.gameplayPhase() === "quan") motion.layer(drawCounterPicker, w, h, true);
      }
      if (state.paused) motion.layer(drawPause, w, h, true);
    }

    const modal = state.paused || state.cookPicker || state.counterPicker || state.audioSettings;
    const canPause = (screen === "play" || screen === "shop") && (state.DEMO === "pause"
      || (!state.DEMO && state.snap && state.snap.started !== false && !state.snap.finished));
    if (screen !== "menu" && screen !== "album" && !modal) utilityTools(w, false, canPause);
    if (screen === "play" && state.DEMO === "cast" && !state.closeUp && !modal) {
      btn("castAlbum", "‹  Nhân vật", 12, h-48, 115, 36, {size:15, variant:"teal", radius:20});
      btn("watchCast", "Cận cảnh  ›", w-127, h-48, 115, 36, {size:15,variant:"honey",radius:20});
    }
    drawSfxCaptions(w, h);
    if (state.audioSettings) motion.layer(drawAudioSettings, w, h, true);

    if (!modal && ["play", "shop"].includes(screen) && (state.snap?.save_error || state.serviceMessage)) {
      const msg = state.snap?.save_error || state.serviceMessage;
      drawBottomNote(w, h, msg, 440, THEME.coral, THEME.coral);
    }

    drawContrastFrame(w, h);
    drawDebugStats(w, h);
  }

  return { render };
}
