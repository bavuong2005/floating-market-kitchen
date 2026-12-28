(function () {
  "use strict";

  /**
   * Hệ thống âm thanh mộc mạc ấm áp miền Tây (Web Audio API 100% offline):
   * - Nhạc nền ban ngày (sông) & buổi tối (quán) mô phỏng tiếng đàn dây gảy / gỗ ấm ngũ cung.
   * - Bộ lọc thông thấp mượt (120 ms) khi lặn sâu dưới nước + tiếng nước chảy / lửa nướng môi trường.
   * - Chuông đồng báo món chín phân biệt cao độ B1 / B2 kèm giảm nhẹ nhạc nền (ducking -4 dB).
   * - Giọng thoại trầm ấm cho Bà Tư và trong nhẹ cho Út Vy.
   */

  const TRACKS = {
    gather: {
      bpm: 96,
      // Ngũ cung trưởng sáng ấm (C - D - E - G - A)
      bass: [48, 43, 45, 43, 48, 43, 41, 43],
      chords: [[60, 64, 67], [55, 62, 67], [57, 60, 64], [55, 59, 62]],
      melody: [
        72, -1, 74, 76, 79, -1, 76, 74, 72, -1, 69, 67, 69, -1, 72, -1,
        74, -1, 76, 79, 81, -1, 79, 76, 74, -1, 72, 69, 67, -1, -1, -1,
        72, 74, 76, -1, 79, -1, 84, 81, 79, -1, 76, 74, 72, -1, 69, -1,
        74, -1, 76, 74, 72, -1, 69, 67, 72, -1, 74, -1, 72, -1, -1, -1,
      ],
    },
    quan: {
      bpm: 108,
      // Ngũ cung ấm cúng chợ đêm (D thứ / F trưởng ấm)
      bass: [50, 45, 48, 43, 50, 45, 43, 45],
      chords: [[57, 62, 65], [57, 60, 64], [55, 60, 64], [55, 59, 62]],
      melody: [
        -1, 69, 72, 74, -1, 77, 74, 72, -1, 69, 67, 72, -1, 69, -1, -1,
        67, 69, 72, -1, 74, 77, 79, -1, 77, 74, 72, -1, 69, -1, -1, -1,
        74, -1, 77, 81, -1, 79, 77, 74, 72, -1, 74, 72, 69, -1, 67, -1,
        69, 72, 74, -1, 77, 74, 72, -1, 69, -1, 72, 69, 74, -1, -1, -1,
      ],
    },
  };

  for (const track of Object.values(TRACKS)) {
    const theme = track.melody;
    const gentle = theme.map((n, i) => (i % 4 === 3 ? -1 : n));
    const lower = theme.map((n, i) => (n < 0 || i % 16 < 8 ? n : n - 12));
    track.melody = theme.concat(gentle, lower, theme);
  }

  function midiToHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  window.createAcousticMusic = function (ctx, output) {
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 2400;
    tone.Q.value = 0.7;
    tone.connect(output);

    const active = new Set();
    let current = null;
    let step = 0;
    let next = 0;

    // Âm đàn dây gảy mộc (triangle + harmonic sine nhẹ, tắt tự nhiên theo đường cong mũ)
    function pluck(midi, time, length, volume, warm = true) {
      const freq = midiToHz(midi);
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const overGain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, time);
      overtone.type = "sine";
      overtone.frequency.setValueAtTime(freq * 2, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.28), time + length * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + length);

      overGain.gain.setValueAtTime(warm ? volume * 0.22 : volume * 0.14, time);
      overGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.18, length * 0.5));

      osc.connect(gain);
      overtone.connect(overGain);
      overGain.connect(gain);
      gain.connect(tone);

      active.add(osc);
      active.add(overtone);
      osc.onended = () => {
        active.delete(osc);
        active.delete(overtone);
        osc.disconnect();
        overtone.disconnect();
        overGain.disconnect();
        gain.disconnect();
      };
      osc.start(time);
      overtone.start(time);
      osc.stop(time + length + 0.02);
      overtone.stop(time + length + 0.02);
    }

    // Âm gõ phách gỗ nhẹ mộc mạc (adaptive vertical layer khi quán đông khách)
    function woodTap(time, volume, pitchHz = 620) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitchHz, time);
      osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.62, time + 0.045);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
      osc.connect(gain);
      gain.connect(tone);
      active.add(osc);
      osc.onended = () => {
        active.delete(osc);
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(time);
      osc.stop(time + 0.065);
    }

    return function update(scene, underwater, crowd = 0) {
      const track = TRACKS[scene] || null;
      const now = ctx.currentTime;
      if (track !== current) {
        active.forEach((osc) => { try { osc.stop(now); } catch (_) { /* ignore */ } });
        active.clear();
        current = track;
        step = 0;
        next = now + 0.04;
      }
      if (!track || ctx.state !== "running") return;
      tone.frequency.setTargetAtTime(underwater ? 520 : 2600, now, 0.12);
      const duration = 30 / track.bpm;
      if (next < now) {
        step = (step + Math.ceil((now - next) / duration)) % track.melody.length;
        next = now + 0.02;
      }
      while (next < now + 0.14) {
        const bar = Math.floor(step / 8);
        const pulse = step % 8;
        const pitch = track.melody[step];
        if (pitch >= 0) {
          pluck(pitch, next, duration * 1.45, 0.036, true);
          // Lớp hòa âm lấp lánh nhẹ trên mặt sông nắng sáng (tắt dần khi lặn sâu)
          if (scene === "gather" && !underwater && pulse === 0 && bar % 2 === 0) {
            pluck(pitch + 12, next + 0.01, duration * 1.2, 0.011, true);
          }
        }
        if (pulse === 0 || pulse === 4) {
          pluck(track.bass[bar % track.bass.length] + (pulse ? 7 : 0), next, duration * 2.1, 0.042, false);
        }
        if (pulse === 2 || pulse === 6) {
          const ch = track.chords[bar % 4];
          pluck(ch[pulse === 2 ? 1 : 2], next, duration * 1.1, 0.015 + Math.min(4, crowd) * 0.002, true);
        }
        // Nhịp phách gỗ rộn ràng nhẹ khi quán đông từ 2 bàn trở lên
        if (scene === "quan" && crowd >= 2 && (pulse === 2 || pulse === 6 || (crowd >= 3 && pulse === 7))) {
          const tapVol = 0.009 + Math.min(3, crowd - 1) * 0.004;
          woodTap(next, tapVol, pulse === 7 ? 760 : 580);
        }
        step = (step + 1) % track.melody.length;
        next += duration;
      }
    };
  };

  // Hiệu ứng chuông đồng ấm cho bếp B1/B2
  window.playWarmBell = function (ctx, output, freq, delay, duckMusic) {
    const t0 = ctx.currentTime + (delay || 0);
    if (duckMusic) duckMusic(t0);
    const ratios = [1, 2.0, 2.756];
    const vols = [0.06, 0.024, 0.012];
    ratios.forEach((ratio, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * ratio, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vols[i], t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (i === 0 ? 0.55 : 0.28));
      osc.connect(gain);
      gain.connect(output);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  };
}());
