/**
 * Công cụ cảm giác chơi (Game Feel / Juice) chuẩn hóa cho 3D renderer:
 * - TraumaShake3D: Rung camera mượt bằng trauma² + tổng hàm sin (không nhiễu trắng giật mắt),
 *   tách biệt khỏi bước smooth follow và tự tắt sạch khi bật "Giảm chuyển động".
 * - SquashPop: Nhún đàn hồi (squash & stretch + easeOutBack) chỉ tác động lên mesh hiển thị,
 *   luôn trả về đúng tỷ lệ gốc (1.0) khi kết thúc để không bao giờ trôi scale.
 */

export function easeOutBack(t, overshoot = 1.70158) {
  const x = Math.max(0, Math.min(1, t));
  const u = x - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

export class TraumaShake3D {
  constructor({ decay = 2.0, maxOffset = 0.42, maxRoll = 0.026 } = {}) {
    this.decay = decay;
    this.maxOffset = maxOffset;
    this.maxRoll = maxRoll;
    this.trauma = 0;
    this._t = 0;
    this.x = 0;
    this.y = 0;
    this.roll = 0;
  }

  add(amount) {
    if (!(amount > 0)) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  reset() {
    this.trauma = 0;
    this.x = 0;
    this.y = 0;
    this.roll = 0;
  }

  step(dt, reducedMotion = false) {
    const stepDt = Math.max(0, Math.min(dt, 0.05));
    if (reducedMotion || this.trauma <= 0) {
      this.reset();
      return this;
    }
    this.trauma = Math.max(0, this.trauma - this.decay * stepDt);
    if (this.trauma <= 0.001) {
      this.reset();
      return this;
    }
    this._t += stepDt * 34;
    const mag = this.trauma * this.trauma;
    this.x = Math.sin(this._t * 1.7) * 0.65 + Math.sin(this._t * 2.9 + 1.1) * 0.35;
    this.y = Math.sin(this._t * 2.3 + 0.5) * 0.65 + Math.sin(this._t * 3.1 + 2.0) * 0.35;
    this.roll = Math.sin(this._t * 1.3 + 0.8);
    this.x *= this.maxOffset * mag;
    this.y *= this.maxOffset * 0.72 * mag;
    this.roll *= this.maxRoll * mag;
    return this;
  }
}

export class SquashPop {
  constructor() {
    this.elapsed = 0;
    this.duration = 0;
    this.ampX = 1;
    this.ampY = 1;
    this.active = false;
  }

  trigger(ampX = 1.18, ampY = 0.84, duration = 0.22) {
    this.ampX = ampX;
    this.ampY = ampY;
    this.duration = Math.max(0.05, duration);
    this.elapsed = 0;
    this.active = true;
  }

  reset() {
    this.active = false;
    this.elapsed = 0;
    this.duration = 0;
  }

  sample(dt, reducedMotion = false, out = { sx: 1, sy: 1, sz: 1 }) {
    if (reducedMotion || !this.active) {
      this.active = false;
      out.sx = 1;
      out.sy = 1;
      out.sz = 1;
      return out;
    }
    this.elapsed += Math.max(0, Math.min(dt, 0.05));
    const u = this.elapsed / this.duration;
    if (u >= 1) {
      this.active = false;
      out.sx = 1;
      out.sy = 1;
      out.sz = 1;
      return out;
    }
    const k = 1 - easeOutBack(u, 1.55);
    out.sx = 1 + (this.ampX - 1) * k;
    out.sy = 1 + (this.ampY - 1) * k;
    out.sz = 1 + (this.ampX - 1) * k;
    return out;
  }
}
