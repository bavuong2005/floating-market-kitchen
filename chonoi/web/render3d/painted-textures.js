import * as THREE from "../vendor/three.module.min.js";
import { applyPetitMaterial } from "./petit-shaders.js";

/**
 * Hệ thống sinh Hand-Painted Textures độ phân giải 512x512 (và 1024x512 cho bầu trời)
 * hoàn toàn offline bằng HTML5 Canvas2D:
 * - Khuôn mặt vẽ tay chi tiết cho Út Vy, Bà Tư (3 biểu cảm), Dì Sáu, Chú Bảy, khách lớn tuổi.
 * - Khăn rằn ca-rô tím trắng, vải áo bà ba, vân gỗ lát sàn miền Tây, ngói âm dương xanh ngọc,
 *   mành tre đan, gốm sứ xanh trắng Lái Thiêu, vảy cá lóc/linh/kèo, da cá sấu, bầu trời bình minh & caustics.
 */

const cache = new Map();

function makeCanvasTexture(key, w, h, drawFn, opts = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  drawFn(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (opts.repeatX || opts.repeatY) tex.repeat.set(opts.repeatX || 1, opts.repeatY || 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/**
 * Vẽ khuôn mặt nhân vật chibi độ phân giải 512x512 khớp UV của geo_sculpted_head:
 * u = 0.5 nằm chính giữa khuôn mặt (+Z), v = 0 đỉnh đầu -> v = 1 đáy cằm.
 * Mắt nằm quanh v = 0.50..0.56, má hồng v = 0.62, miệng v = 0.68.
 */
export function getFaceTexture(character, expression = "neutral") {
  const key = `face:${character}:${expression}`;
  const skinMap = {
    vy: "#ffe1c4",
    batu: "#f7d4b6",
    disau: "#ffdfc2",
    chubay: "#f0c29a",
    elder: "#f5d2b4",
  };
  const browMap = {
    vy: "#2f201b",
    batu: "#9aa2ab",
    disau: "#2a1e1a",
    chubay: "#261c18",
    elder: "#9ca4ad",
  };
  const skin = skinMap[character] || "#f4c8a6";
  const brow = browMap[character] || "#2a1f1c";
  const isElder = character === "batu" || character === "elder";
  const isMan = character === "chubay";

  return makeCanvasTexture(key, 1024, 1024, (g, w, h) => {
    // Nền da pastel sáng ấm mịn (HoYoverse cozy skin gradient)
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, skin);
    bg.addColorStop(0.75, skin);
    bg.addColorStop(1, "#e8b48e");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    // Tâm mặt tại x = 512 (u = 0.5). Hai mắt to tròn long lanh anime HoYoverse / Petit Planet
    const cx = w * 0.5;
    const eyeY = h * 0.522;
    const eyeSpan = w * 0.061;

    // Má hồng đào mềm trong suốt 2 bên
    for (const side of [-1, 1]) {
      const bx = cx + side * (eyeSpan * 1.44);
      const by = h * 0.623;
      const rad = g.createRadialGradient(bx, by, 6, bx, by, 54);
      rad.addColorStop(0, expression === "happy" ? "rgba(248, 122, 118, 0.64)" : "rgba(248, 134, 128, 0.52)");
      rad.addColorStop(1, "rgba(248, 134, 128, 0)");
      g.fillStyle = rad;
      g.beginPath();
      g.ellipse(bx, by, 54, 64, 0, 0, Math.PI * 2);
      g.fill();
    }

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeSpan;
      // The face spans a 360° longitude but only 180° latitude. Compensate
      // for that ratio around each pupil so eyes stay round on the mesh.
      g.save();
      g.translate(ex, eyeY);
      g.scale(isElder ? 0.83 : 0.87, isElder ? 1.38 : 1.65);
      g.translate(-ex, -eyeY);
      if (expression === "happy" && isElder) {
        g.strokeStyle = "#33211a";
        g.lineWidth = 12;
        g.lineCap = "round";
        g.beginPath();
        g.arc(ex, eyeY + 14, 36, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
        g.lineWidth = 5;
        g.strokeStyle = "rgba(145, 92, 70, 0.55)";
        g.beginPath();
        g.moveTo(ex + side * 40, eyeY + 12);
        g.lineTo(ex + side * 56, eyeY + 20);
        g.stroke();
      } else if (expression === "happy") {
        g.strokeStyle = "#2b1b16";
        g.lineWidth = 13;
        g.lineCap = "round";
        g.beginPath();
        g.arc(ex, eyeY + 14, 36, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
      } else {
        // Mắt anime Petit Planet 1024px to tròn long lanh: lòng trắng -> tròng nâu hổ phách -> lưỡi liềm sáng -> 2 ngôi sao sáng
        g.fillStyle = "#fffefa";
        g.beginPath();
        g.ellipse(ex, eyeY, isMan ? 29 : 34, isMan ? 33 : 42, 0, 0, Math.PI * 2);
        g.fill();

        const iris = g.createLinearGradient(ex, eyeY - 34, ex, eyeY + 34);
        iris.addColorStop(0.0, "#24140e");
        iris.addColorStop(0.45, "#543220");
        iris.addColorStop(0.78, "#9c623a");
        iris.addColorStop(1.0, "#deb072");
        g.fillStyle = iris;
        g.beginPath();
        g.ellipse(ex, eyeY + 2, isMan ? 24 : 28, isMan ? 28 : 35, 0, 0, Math.PI * 2);
        g.fill();

        // Lưỡi liềm ánh sáng mật ong ở đáy tròng mắt
        g.fillStyle = "rgba(255, 228, 162, 0.65)";
        g.beginPath();
        g.ellipse(ex, eyeY + 19, 16, 9, 0, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = "#180d0a";
        g.beginPath();
        g.ellipse(ex, eyeY - 1, 12.5, 16, 0, 0, Math.PI * 2);
        g.fill();

        // 2 đốm sáng trắng to long lanh
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(ex - 9, eyeY - 12, 11, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(ex + 10, eyeY + 12, 5.4, 0, Math.PI * 2);
        g.fill();

        // Viền mi trên đậm cong duyên dáng
        g.strokeStyle = "#261712";
        g.lineWidth = isMan ? 9 : 11;
        g.lineCap = "round";
        g.beginPath();
        g.arc(ex, eyeY + 2, isMan ? 30 : 36, Math.PI * 1.05, Math.PI * 1.95);
        g.stroke();

        if (isElder) {
          g.strokeStyle = "rgba(140, 88, 66, 0.45)";
          g.lineWidth = 4.6;
          g.beginPath();
          g.moveTo(ex + side * 38, eyeY + 6);
          g.lineTo(ex + side * 54, eyeY + 14);
          g.stroke();
        }
      }

      g.restore();
      g.save();
      g.translate(0, isElder ? -30 : -42);
      // Lông mày mềm
      g.strokeStyle = brow;
      g.lineWidth = isMan ? 13 : 9.5;
      g.lineCap = "round";
      g.beginPath();
      if (expression === "worried") {
        g.moveTo(ex - side * 30, eyeY - 64);
        g.quadraticCurveTo(ex, eyeY - 60, ex + side * 32, eyeY - 46);
      } else if (expression === "happy") {
        g.moveTo(ex - side * 30, eyeY - 60);
        g.quadraticCurveTo(ex, eyeY - 72, ex + side * 30, eyeY - 58);
      } else {
        g.moveTo(ex - side * 30, eyeY - 58);
        g.quadraticCurveTo(ex, eyeY - 66, ex + side * 30, eyeY - 56);
      }
      g.stroke();
      g.restore();
    }

    g.fillStyle = "#dc8f6b";
    g.beginPath();
    g.ellipse(cx, h * 0.609, 5.4, 6.8, 0, 0, Math.PI * 2);
    g.fill();
    // Miệng cười tươi tắn rõ nét
    const my = h * 0.66;
    g.translate(cx, my);
    g.scale(0.84, 1.46);
    g.translate(-cx, -my);
    g.strokeStyle = "#94463d";
    g.lineWidth = 8;
    g.lineCap = "round";
    g.beginPath();
    if (expression === "worried") {
      g.arc(cx, my + 24, 22, Math.PI * 1.2, Math.PI * 1.8);
      g.stroke();
    } else if (expression === "happy") {
      g.fillStyle = "#e06d64";
      g.beginPath();
      g.arc(cx, my - 4, 26, 0.08 * Math.PI, 0.92 * Math.PI);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.arc(cx, my - 14, 26, 0.16 * Math.PI, 0.84 * Math.PI);
      g.stroke();
    }

    if (isMan) {
      g.strokeStyle = "rgba(60, 42, 34, 0.32)";
      g.lineWidth = 4;
      for (let i = -3; i <= 3; i++) {
        g.beginPath();
        g.moveTo(cx + i * 14, my + 26);
        g.lineTo(cx + i * 14, my + 36);
        g.stroke();
      }
    }
  });
}

/** Khăn rằn ca-rô tím trắng của Bà Tư (khớp vision-ending.png) */
export function getKhanRanTexture() {
  return makeCanvasTexture("khan_ran_batu", 256, 256, (g, w, h) => {
    g.fillStyle = "#e6dfea";
    g.fillRect(0, 0, w, h);
    const step = 32;
    for (let i = 0; i < w; i += step) {
      g.fillStyle = "rgba(108, 86, 115, 0.55)";
      g.fillRect(i, 0, step * 0.48, h);
      g.fillStyle = "rgba(108, 86, 115, 0.55)";
      g.fillRect(0, i, w, step * 0.48);
    }
    // Sợi vải dệt mịn
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1;
    for (let i = 0; i < w; i += 4) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i, h);
      g.stroke();
    }
  }, { repeat: true, repeatX: 3, repeatY: 3 });
}

/** Vải áo bà ba dệt mịn có hàng nút áo phía trước */
export function getAoBaBaTexture(baseHex, accentHex) {
  return makeCanvasTexture("aobaba:" + baseHex, 256, 256, (g, w, h) => {
    g.fillStyle = baseHex;
    g.fillRect(0, 0, w, h);
    // Sợi vải linen nhẹ
    g.fillStyle = "rgba(255,255,255,0.06)";
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
    g.fillStyle = "rgba(0,0,0,0.06)";
    for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h);
    // Hàng nút áo dọc thân trước (u = 0 hoặc u = 1 theo lathe phi_start=0 tại +Z!)
    for (const nx of [4, w - 4]) {
      g.fillStyle = accentHex;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(nx, 60 + i * 38, 5, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

/** Vân gỗ lát sàn nhà nổi ấm áp kiểu quan.png */
export function getWoodPlankTexture(base = "#b87a44", dark = "#6d4023") {
  return makeCanvasTexture("wood:" + base, 512, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      g.fillStyle = r % 2 ? "rgba(0,0,0,0.06)" : "rgba(255,220,165,0.06)";
      g.fillRect(0, y, w, rh);
      // Thớ gỗ lượn sóng mềm
      g.strokeStyle = "rgba(72, 38, 18, 0.22)";
      g.lineWidth = 2;
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        const gy = y + 8 + k * (rh / 5.2);
        g.moveTo(0, gy);
        g.bezierCurveTo(w * 0.33, gy + ((r + k) % 2 ? 5 : -5), w * 0.66, gy - 4, w, gy);
        g.stroke();
      }
      // Đường rãnh ghép ván & khớp nối dọc
      g.fillStyle = dark;
      g.fillRect(0, y, w, 3);
      const jointX = ((r * 173 + 90) % (w - 80)) + 40;
      g.fillRect(jointX, y, 3, rh);
      // 2 đầu đinh gỗ
      g.fillStyle = "#3c2112";
      g.beginPath();
      g.arc(jointX - 10, y + 14, 3, 0, Math.PI * 2);
      g.arc(jointX + 12, y + rh - 14, 3, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: true, repeatX: 2, repeatY: 2 });
}

/** Mái ngói ống âm dương màu xanh ngọc (khớp 100% quan.png) */
export function getRoofTileTexture() {
  return makeCanvasTexture("roof_teal_tiles", 512, 256, (g, w, h) => {
    g.fillStyle = "#1b4e54";
    g.fillRect(0, 0, w, h);
    const cols = 16;
    const cw = w / cols;
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw, y = r * rh;
        const grad = g.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, "#19484d");
        grad.addColorStop(0.35, "#3a9290");
        grad.addColorStop(0.65, "#2b7375");
        grad.addColorStop(1, "#14383d");
        g.fillStyle = grad;
        g.fillRect(x + 1, y + 2, cw - 2, rh - 3);
        // Viền sáng đầu ống ngói
        g.fillStyle = "rgba(145, 224, 212, 0.35)";
        g.fillRect(x + 3, y + rh - 6, cw - 6, 3);
      }
    }
  }, { repeat: true, repeatX: 3, repeatY: 1 });
}

/** Vách mành tre đan phía sau nhà nổi */
export function getBambooWallTexture() {
  return makeCanvasTexture("bamboo_wall", 256, 256, (g, w, h) => {
    g.fillStyle = "#b57e46";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) {
      g.fillStyle = y % 24 ? "#c99457" : "#9c6835";
      g.fillRect(0, y, w, 10);
      g.fillStyle = "#52331b";
      g.fillRect(0, y + 10, w, 2);
    }
    // Dây buộc dọc mành tre
    g.fillStyle = "#4d2f18";
    for (let x = 28; x < w; x += 64) g.fillRect(x, 0, 4, h);
  }, { repeat: true, repeatX: 4, repeatY: 1 });
}

/** Bình gốm sứ hoa văn xanh trắng Lái Thiêu (2 góc trước quán trong quan.png) */
export function getCeramicBlueTexture() {
  return makeCanvasTexture("ceramic_blue_white", 256, 256, (g, w, h) => {
    g.fillStyle = "#eef2f6";
    g.fillRect(0, 0, w, h);
    // Viền xanh cổ điển trên & dưới
    g.fillStyle = "#2b5d99";
    g.fillRect(0, 18, w, 10);
    g.fillRect(0, h - 28, w, 10);
    // Hoa văn mây sóng & hoa sen xanh lam quanh thân bình
    g.strokeStyle = "#2d64a6";
    g.lineWidth = 4;
    for (let y = 76; y <= 176; y += 50) {
      g.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const sy = y + Math.sin((x / w) * Math.PI * 8) * 14;
        if (x === 0) g.moveTo(x, sy); else g.lineTo(x, sy);
      }
      g.stroke();
    }
    g.fillStyle = "#3b75ba";
    for (let x = 24; x < w; x += 48) {
      g.beginPath();
      g.arc(x, 126, 12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#eef2f6";
      g.beginPath();
      g.arc(x, 126, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#3b75ba";
    }
  });
}

/** Đan mây / cói cho giỏ mây, nón lá, mẹt tre */
export function getStrawWeaveTexture() {
  return makeCanvasTexture("straw_weave", 256, 256, (g, w, h) => {
    g.fillStyle = "#d9b76c";
    g.fillRect(0, 0, w, h);
    const s = 16;
    for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
        g.fillStyle = ((x + y) / s) % 2 === 0 ? "#e5c882" : "#b89046";
        g.fillRect(x + 1, y + 1, s - 2, s - 2);
      }
    }
  }, { repeat: true, repeatX: 2, repeatY: 2 });
}

/** Vảy cá & hoa văn vẽ tay cho cá lóc, cá linh, cá kèo, cá sấu */
export function getCreatureTexture(kind) {
  return makeCanvasTexture("creature:" + kind, 512, 256, (g, w, h) => {
    if (kind === "ca_loc") {
      // Lưng xanh rêu đậm -> bụng kem sáng + sọc vằn rằn cá lóc đặc trưng
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#3b4f26");
      bg.addColorStop(0.55, "#6b8747");
      bg.addColorStop(0.82, "#c8cfa2");
      bg.addColorStop(1, "#e8e6c8");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      // Sọc vằn ngang đậm
      g.fillStyle = "rgba(36, 50, 22, 0.62)";
      for (let x = 40; x < w - 30; x += 52) {
        g.beginPath();
        g.ellipse(x, h * 0.36, 16, 62, 0.25, 0, Math.PI * 2);
        g.fill();
      }
      // Vảy hình cung
      g.strokeStyle = "rgba(255,255,220,0.16)";
      g.lineWidth = 2;
      for (let y = 20; y < h - 20; y += 22) {
        for (let x = 0; x < w; x += 26) {
          g.beginPath();
          g.arc(x + ((y / 22) % 2) * 13, y, 11, -0.4, Math.PI + 0.4);
          g.stroke();
        }
      }
    } else if (kind === "ca_linh") {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#6390a8");
      bg.addColorStop(0.35, "#b7d7e8");
      bg.addColorStop(0.7, "#e6f3fa");
      bg.addColorStop(1, "#ffffff");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(110, 155, 180, 0.28)";
      g.lineWidth = 2;
      for (let y = 18; y < h - 18; y += 18) {
        for (let x = 0; x < w; x += 20) {
          g.beginPath();
          g.arc(x, y, 9, 0, Math.PI);
          g.stroke();
        }
      }
    } else if (kind === "ca_keo") {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#7c5228");
      bg.addColorStop(0.5, "#c98e4e");
      bg.addColorStop(1, "#ebd09c");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(85, 48, 20, 0.35)";
      for (let i = 0; i < 65; i++) {
        g.beginPath();
        g.arc((i * 73) % w, 24 + ((i * 37) % (h * 0.55)), 5 + (i % 4), 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // Da vảy cá sấu xanh rêu đậm + ô vảy sần
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#344e2b");
      bg.addColorStop(0.65, "#557544");
      bg.addColorStop(1, "#b8bd82");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(24, 38, 18, 0.45)";
      g.lineWidth = 3;
      for (let y = 0; y < h; y += 26) {
        for (let x = 0; x < w; x += 32) {
          g.strokeRect(x + 2, y + 2, 28, 22);
        }
      }
    }
  });
}

/** Lá chuối xanh có gân lá rõ */
export function getBananaLeafTexture() {
  return makeCanvasTexture("banana_leaf", 256, 256, (g, w, h) => {
    g.fillStyle = "#48883e";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(165, 224, 128, 0.32)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, h / 2); g.lineTo(w, h / 2);
    g.stroke();
    g.lineWidth = 2;
    for (let x = 16; x < w; x += 18) {
      g.beginPath();
      g.moveTo(x, h / 2); g.lineTo(x + 14, 0);
      g.moveTo(x, h / 2); g.lineTo(x + 14, h);
      g.stroke();
    }
  });
}

/** Bầu trời bình minh miền Tây Ghibli (mặt trời tròn vàng + mây hồng cam rực rỡ giống river.png!) */
export function getRiverSkyTexture() {
  return makeCanvasTexture("river_dawn_sky", 1024, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0.0, "#7c84b2");
    sky.addColorStop(0.28, "#d48d9a");
    sky.addColorStop(0.58, "#f5b887");
    sky.addColorStop(0.84, "#fce09c");
    sky.addColorStop(1.0, "#fff2c2");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Mặt trời tròn vàng cam rực rỡ ở chân trời + quầng hào quang ấm
    const sunX = w * 0.5, sunY = h * 0.72;
    const halo = g.createRadialGradient(sunX, sunY, 12, sunX, sunY, 130);
    halo.addColorStop(0, "rgba(255, 248, 200, 0.96)");
    halo.addColorStop(0.35, "rgba(255, 210, 125, 0.52)");
    halo.addColorStop(1, "rgba(255, 185, 115, 0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff4bd";
    g.beginPath();
    g.arc(sunX, sunY, 24, 0, Math.PI * 2);
    g.fill();

    // Đám mây hồng viền vàng bồng bềnh
    const clouds = [
      [170, 220, 72], [235, 210, 56], [125, 232, 48],
      [810, 205, 76], [875, 220, 54], [748, 225, 48],
      [420, 155, 44], [615, 162, 42],
    ];
    for (const [cx, cy, r] of clouds) {
      const cg = g.createLinearGradient(cx, cy - r, cx, cy + r * 0.6);
      cg.addColorStop(0, "#ffd8c4");
      cg.addColorStop(0.55, "#f0a4a8");
      cg.addColorStop(1, "#ffdfa2");
      g.fillStyle = cg;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Lưới sáng Caustics dạng sóng giao thoa mềm mại (mờ dần theo chiều sâu như river.png) */
export function getCausticsTexture() {
  return makeCanvasTexture("water_caustics_soft", 512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // Vẽ các dải sóng sáng uốn lượn đan chéo tự nhiên
    for (let layer = 0; layer < 4; layer++) {
      g.strokeStyle = layer % 2 === 0 ? "rgba(225, 255, 198, 0.42)" : "rgba(150, 245, 232, 0.34)";
      g.lineWidth = 6 - layer;
      g.lineCap = "round";
      for (let row = 0; row < 5; row++) {
        const baseY = 18 + row * 44 + layer * 10;
        g.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const t = (x / w) * Math.PI * 2;
          const y = baseY + Math.sin(t * 2 + row * 1.3 + layer * 1.7) * 14 + Math.cos(t * 3 - layer) * 8;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    // Làm mờ dần về phía đáy để hòa tan tự nhiên xuống nước sâu
    g.globalCompositeOperation = "destination-in";
    const fade = g.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0.0, "rgba(255,255,255,0.95)");
    fade.addColorStop(0.45, "rgba(255,255,255,0.55)");
    fade.addColorStop(1.0, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
  }, { repeat: true, repeatX: 6, repeatY: 1 });
}

/** Bạt sọc xanh trắng & mái lá rơm dày cho nhà chòi ven sông */
export function getStripedAwningTexture() {
  return makeCanvasTexture("striped_awning", 256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = (x / 32) % 2 === 0 ? "#4d89c2" : "#faf7ef";
      g.fillRect(x, 0, 32, h);
    }
    g.fillStyle = "rgba(0,0,0,0.06)";
    for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 3);
  }, { repeat: true, repeatX: 2, repeatY: 1 });
}

export function getThatchRoofTexture() {
  return makeCanvasTexture("thatch_roof", 256, 256, (g, w, h) => {
    g.fillStyle = "#dfa252";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 22) {
      g.fillStyle = y % 44 === 0 ? "#ebb468" : "#cf8e42";
      g.fillRect(0, y, w, 18);
      g.fillStyle = "#9e6628";
      g.fillRect(0, y + 18, w, 4);
      g.strokeStyle = "rgba(255, 238, 195, 0.25)";
      g.lineWidth = 2;
      for (let x = 0; x < w; x += 12) {
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + 4, y + 18);
        g.stroke();
      }
    }
  }, { repeat: true, repeatX: 2, repeatY: 2 });
}

export function getPastelGrassTexture() {
  const tex = makeCanvasTexture("pastel_grass_bank", 512, 512, (g, w, h) => {
    // Đỉnh ảnh (y = 0 -> v = 1): đồi cỏ xanh cốm tươi tắn; đáy ảnh (y = h -> v = 0): bãi cát vàng kem & cát ướt dưới nước!
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, "#68b847");
    grad.addColorStop(0.50, "#84cf58");
    grad.addColorStop(0.68, "#a6dd6c");
    grad.addColorStop(0.76, "#e8d69a");
    grad.addColorStop(0.87, "#f7e6b8");
    grad.addColorStop(0.95, "#74b6a6");
    grad.addColorStop(1.0, "#3a8f96");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    // Đốm nắng mềm & cụm cỏ vẽ tay trên đồi (chỉ trên vùng cỏ y < 0.70*h)
    for (let i = 0; i < 95; i++) {
      const x = (i * 97) % w;
      const y = (i * 53) % Math.round(h * 0.68);
      g.fillStyle = i % 3 === 0 ? "rgba(225, 252, 142, 0.28)" : "rgba(68, 136, 48, 0.18)";
      g.beginPath();
      g.ellipse(x, y, 24 + (i % 4) * 8, 11 + (i % 3) * 4, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Bông hoa pastel nhỏ li ti trên đồi cỏ
    for (let i = 0; i < 42; i++) {
      const x = (i * 131 + 29) % w;
      const y = 26 + ((i * 67) % Math.round(h * 0.62));
      g.fillStyle = i % 2 === 0 ? "#fff6c2" : "#ffbad4";
      g.beginPath();
      g.arc(x, y, 4.5, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: true, repeatX: 1, repeatY: 1 });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function getFoliageClusterTexture() {
  return makeCanvasTexture("foliage_cluster_alpha", 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // Vẽ cụm lá cọ/cây sơn dầu vẽ tay kiểu Petit Planet / Animal Crossing (rìa lá sắc nét, tâm ấm sáng)
    const leaves = [
      [128, 128, 62, 46, 0.1, "#5cb844"],
      [82, 114, 52, 36, -0.5, "#6ec94d"],
      [174, 116, 52, 36, 0.55, "#64c248"],
      [128, 76, 50, 38, 0.0, "#88de5c"],
      [96, 166, 48, 34, 0.4, "#4fa63d"],
      [164, 164, 48, 34, -0.4, "#54ad40"],
      [62, 146, 38, 26, -0.7, "#76d152"],
      [194, 144, 38, 26, 0.7, "#72cc4e"],
      [128, 112, 42, 30, 0.15, "#a6eb6e"],
    ];
    for (const [x, y, rx, ry, rot, col] of leaves) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-rx, 0);
      g.quadraticCurveTo(0, -ry * 1.18, rx, 0);
      g.quadraticCurveTo(0, ry * 1.18, -rx, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(255, 252, 210, 0.25)";
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(-rx * 0.65, 0);
      g.lineTo(rx * 0.65, 0);
      g.stroke();
      g.restore();
    }
  });
}

export function getContactShadowTexture() {
  return makeCanvasTexture("contact_ao_disc", 128, 128, (g, w, h) => {
    const rad = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    rad.addColorStop(0.0, "rgba(28, 18, 24, 0.46)");
    rad.addColorStop(0.55, "rgba(32, 22, 30, 0.22)");
    rad.addColorStop(1.0, "rgba(32, 22, 30, 0.0)");
    g.fillStyle = rad;
    g.fillRect(0, 0, w, h);
  });
}

export function getSoftGlowSpriteTexture() {
  return makeCanvasTexture("soft_glow_mote", 64, 64, (g, w, h) => {
    const rad = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    rad.addColorStop(0.0, "rgba(255, 255, 240, 1.0)");
    rad.addColorStop(0.38, "rgba(220, 255, 235, 0.55)");
    rad.addColorStop(1.0, "rgba(180, 250, 230, 0.0)");
    g.fillStyle = rad;
    g.fillRect(0, 0, w, h);
  });
}

/**
 * Gắn toàn bộ texture vẽ tay & hiệu chỉnh PBR ấm áp chuẩn Petit Planet cho model .glb.
 * Lưu ý quan trọng (Hướng 1): Nếu model .glb nhập từ Tripo3D / Meshy / Hunyuan3D / Blender
 * ĐÃ có sẵn texture PBR (mat.map) -> giữ nguyên vật liệu đã được tác giả cân chỉnh.
 * Không cộng rim/SSS hay nâng bóng màu lên atlas của model nhập vào.
 */
export function enhanceGlbMaterials(root, opts = {}) {
  const isExternal = !!opts.isExternal;
  const assetId = opts.assetId || "";
  // GLTFLoader đã thiết lập color space và các thông số PBR từ glTF.
  // Shader màu nội bộ làm sai sắc trên model có texture và cả các normal đã bake.
  if (isExternal && (assetId === "ut_vy_quan" || assetId === "ut_vy_river")) {
    root.traverse(node => {
      const m = node.material;
      if (m?.name !== "mat_ut_vy_hunyuan" || !m.map) return;
      // Only the front face of the two-sided atlas has baked portrait lighting.
      // Blend it in before tone mapping, leaving the clothes and back lit by the scene.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
          vec2 faceUV = (vMapUv - vec2(0.25, 0.295)) / vec2(0.155, 0.145);
          float faceMask = 1.0 - smoothstep(0.70, 1.08, length(faceUV));
          outgoingLight = mix(outgoingLight, diffuseColor.rgb, 0.60 * faceMask);
          #include <opaque_fragment>
        `);
      };
      m.map.anisotropy = 4;
    });
    return;
  }
  const isFishAsset = assetId === "ca_linh" || assetId === "ca_loc" || assetId === "ca_keo" || assetId === "ca_sau";
  const isPalmAsset = assetId === "palm_tree";

  root.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    const mat = node.material;
    const name = mat.name || "";

    mat.flatShading = false;

    // Chỉ gán texture vẽ tay nội bộ khi KHÔNG phải model ngoại lai đã có sẵn texture PBR!
    const hasEmbeddedMap = !!mat.map && !mat.userData._chonoiTex;
    if (!hasEmbeddedMap && !isExternal) {
      if (isPalmAsset && (name === 'mat_leaf_lotus' || name === 'mat_keo_neo')) {
        mat.color.setHex(name === 'mat_leaf_lotus' ? 0x2f9553 : 0x82bb37);
      } else if (name === 'mat_lantern_glow' && assetId === 'dock') {
        node.visible = false;
      } else if (name === 'mat_wood_dark' && assetId === 'dock') {
        // The new garland uses both rear posts in place of the stock lamp arm.
        const position = node.geometry.getAttribute('position');
        for (let i=0; i<position.count; i++) {
          if (position.getY(i)>1) position.setXYZ(i,-1.75,1.06,-0.95);
        }
      } else if (name === "mat_vy_face") {
        mat.map = getFaceTexture("vy", "neutral");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_batu_face") {
        mat.map = getFaceTexture("batu", "neutral");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_disau_face") {
        mat.map = getFaceTexture("disau", "neutral");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_chubay_face") {
        mat.map = getFaceTexture("chubay", "neutral");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_elder_face") {
        mat.map = getFaceTexture("elder", "neutral");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_batu_scarf") {
        mat.map = getKhanRanTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_vy_shirt") {
        mat.map = getAoBaBaTexture("#e8a243", "#fff0be");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_batu_shirt") {
        mat.map = getAoBaBaTexture("#6e4f58", "#b8a0a8");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_disau_shirt") {
        mat.map = getAoBaBaTexture("#e6827a", "#ffe0d6");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_chubay_shirt") {
        mat.map = getAoBaBaTexture("#4d788c", "#a3c9db");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_ca_loc") {
        mat.map = getCreatureTexture("ca_loc");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_ca_linh") {
        mat.map = getCreatureTexture("ca_linh");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_ca_keo") {
        mat.map = getCreatureTexture("ca_keo");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_ca_sau") {
        mat.map = getCreatureTexture("ca_sau");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_wood_plank") {
        mat.map = getWoodPlankTexture("#c78a52", "#7a4a28");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_wood_mid") {
        mat.map = getWoodPlankTexture("#99643d", "#5c361c");
        mat.color.setHex(0xffffff);
      } else if (name === "mat_ceramic_blue") {
        mat.map = getCeramicBlueTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_straw" || name === "mat_cushion_gold") {
        mat.map = getStrawWeaveTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_banana_leaf") {
        mat.map = getBananaLeafTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_roof_stripe") {
        mat.map = getStripedAwningTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_roof_thatch") {
        mat.map = getThatchRoofTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_bamboo_wall") {
        mat.map = getBambooWallTexture();
        mat.color.setHex(0xffffff);
      } else if (name === "mat_cloud_white") {
        mat.emissive.setHex(0xffe8d6);
        mat.emissiveIntensity = 0.28;
      } else if (name === "mat_window_glow") {
        mat.color.setHex(0xe98336);
        mat.emissive.setHex(0xff9f38);
        mat.emissiveIntensity = 0.48;
      } else if (name === "mat_lantern_glow") {
        mat.emissive.setHex(0xffb84d);
        mat.emissiveIntensity = 1.5;
      } else if (name === "mat_ice_cube") {
        mat.transparent = true;
        mat.opacity = 0.85;
      }
      if (mat.map) mat.userData._chonoiTex = true;
    }

    // Áp dụng Petit Planet Toon-SSS, ánh xà cừ vảy cá, gió thổi tán dừa & uốn thân cá hình chữ S!
    const isSkin = name.includes("face") || name.includes("skin");
    const isChar = isSkin || name.includes("shirt") || name.includes("scarf") || name.includes("hair");
    const isPlant = name.includes("leaf") || name.includes("keo_neo") || name.includes("petal") || name.includes("dien_dien");
    const isFishBody = isFishAsset && !name.includes("alert") && !name.includes("eye");
    if (name !== "mat_cloud_white" && name !== "mat_window_glow" && name !== "mat_lantern_glow") {
      applyPetitMaterial(mat, {
        rimColor: isFishBody ? 0x9ef6ff : isChar ? 0xfff0c8 : 0xe8f8d8,
        rimStrength: isChar ? 0.38 : isPlant ? 0.18 : isFishBody ? 0.42 : 0.22,
        shadowLift: isPlant ? 0x38694a : isFishBody ? 0x245d6e : 0x52486b,
        liftAmount: isChar ? 0.30 : 0.22,
        sssColor: isSkin ? 0xffa68a : isPlant ? 0xd2f562 : 0xffe4b5,
        sssStrength: isSkin ? 0.36 : isPlant ? 0.21 : 0.0,
        iridescence: isFishBody && assetId !== "ca_sau" ? 0.48 : 0.0,
        fishSwim: isFishBody
          ? {
              freq: assetId === "ca_sau" ? 2.6 : 4.6,
              speed: assetId === "ca_sau" ? 5.2 : 8.6,
              amp: assetId === "ca_sau" ? 0.08 : 0.11,
              headX: assetId === "ca_sau" ? 0.95 : 0.55,
            }
          : null,
        windSway: isPalmAsset ? { amp: 0.16, heightStart: 2.0 } : null,
      });
    }

    mat.needsUpdate = true;
  });
}

/**
 * Thêm viền mềm kiểu anime/Ghibli (Inverted-Hull BackSide outline nâu sẫm mỏng)
 * giúp nhân vật, cá, rau, món ăn cực kỳ sắc nét và có hồn trên mọi nền sáng/tối!
 */
const outlineMat = new THREE.MeshBasicMaterial({
  color: 0x241610,
  side: THREE.BackSide,
});

export function addStylizedOutline(root, thickness = 1.032) {
  const targets = [];
  root.traverse((node) => {
    if (!node.isMesh || node.userData.isOutline) return;
    const mName = node.material?.name || "";
    if (mName.includes("fire") || mName.includes("lantern") || mName.includes("ice") || mName.includes("alert")) return;
    targets.push(node);
  });
  for (const mesh of targets) {
    const hull = new THREE.Mesh(mesh.geometry, outlineMat);
    hull.scale.setScalar(thickness);
    hull.userData.isOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    mesh.add(hull);
  }
}
