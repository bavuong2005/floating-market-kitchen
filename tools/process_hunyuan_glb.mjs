#!/usr/bin/env node
/**
 * Bộ xử lý model Hunyuan3D trắng (1.5M tam giác) -> Model game-ready .glb CÓ MÀU + CÓ BỘ XƯƠNG SKINNEDMESH (9 XƯƠNG)!
 * Quy trình (chạy < 0.5 giây nhờ V8 TypedArrays):
 *   1. Đọc file .glb trắng (POSITION + INDICES).
 *   2. Giảm lưới phân vùng thích ứng: mật độ mịn vùng đầu/mặt để xóa khấc mí tóc, gọn nhẹ phần thân (~30k tris).
 *   3. Làm mượt bảo toàn thể tích (Taubin 2 nhịp) + tính pháp tuyến đỉnh mịn.
 *   4. Chiếu UV 2 mặt chống đứt mí tóc (toàn bộ vùng mặt trước avgZ > 0.02 luôn nhận mặt trước -> 0 sọc trắng trên trán!).
 *   5. Tự động gắn bộ xương glTF 2.0 SkinnedMesh 9 xương (Hips, Body, Head, ArmL, ArmR, LegL, LegR, ForearmL, ForearmR)
 *      kèm trọng số da mượt (anatomic capsule + 5 vòng Laplacian diffusion) để hạ tay khỏi A-pose, đi bộ, bưng món, bơi lặn, gật đầu!
 *
 * Cách dùng:
 *   node tools/process_hunyuan_glb.mjs <raw.glb> <atlas.png> <out.glb> [--no-rig]
 */

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const noRig = args.includes("--no-rig");
const positional = args.filter((a) => !a.startsWith("--"));
const [rawPath, atlasPath, outPath] = positional;
if (!rawPath || !atlasPath || !outPath) {
  console.error("Usage: node tools/process_hunyuan_glb.mjs <raw.glb> <atlas.png> <out.glb> [--no-rig]");
  process.exit(2);
}

const t0 = Date.now();
const buf = fs.readFileSync(rawPath);
if (buf.toString("ascii", 0, 4) !== "glTF") throw new Error("Not a valid GLB file");
const c0Len = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + c0Len).toString("utf8"));
const binStart = 20 + c0Len + 8;

const prim = gltf.meshes[0].primitives[0];
const posAcc = gltf.accessors[prim.attributes.POSITION];
const posBv = gltf.bufferViews[posAcc.bufferView];
const posOff = binStart + (posBv.byteOffset || 0) + (posAcc.byteOffset || 0);
const rawPos = new Float32Array(buf.buffer, buf.byteOffset + posOff, posAcc.count * 3);

const idxAcc = gltf.accessors[prim.indices];
const idxBv = gltf.bufferViews[idxAcc.bufferView];
const idxOff = binStart + (idxBv.byteOffset || 0) + (idxAcc.byteOffset || 0);
const rawIdx = idxAcc.componentType === 5125
  ? new Uint32Array(buf.buffer, buf.byteOffset + idxOff, idxAcc.count)
  : new Uint16Array(buf.buffer, buf.byteOffset + idxOff, idxAcc.count);

const vertCount = posAcc.count;
const triCount = Math.floor(idxAcc.count / 3);

// 1. Hộp bao lưới gốc
let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
for (let i = 0; i < vertCount; i++) {
  const x = rawPos[i * 3], y = rawPos[i * 3 + 1], z = rawPos[i * 3 + 2];
  if (x < minX) minX = x; if (x > maxX) maxX = x;
  if (y < minY) minY = y; if (y > maxY) maxY = y;
  if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
}
const spanY = Math.max(1e-5, maxY - minY);
const cx = (minX + maxX) * 0.5;
const cz = (minZ + maxZ) * 0.5;
const headYCut = minY + spanY * 0.54;

// 2. Giảm lưới phân vùng: đầu/mặt siêu mịn (126 lưới/chiều cao) để giữ nét tóc mái & mắt, thân gọn nhẹ (64)
const cellHead = spanY / 126.0;
const cellBody = spanY / 66.0;

const mapKey = new Map();
const remap = new Uint32Array(vertCount);
const sumX = [], sumY = [], sumZ = [], counts = [];

for (let i = 0; i < vertCount; i++) {
  const x = rawPos[i * 3], y = rawPos[i * 3 + 1], z = rawPos[i * 3 + 2];
  const isHead = y >= headYCut;
  const cell = isHead ? cellHead : cellBody;
  const gx = Math.floor((x - minX) / cell);
  const gy = Math.floor((y - minY) / cell);
  const gz = Math.floor((z - minZ) / cell);
  const key = (isHead ? 1 : 0) + ":" + gx + ":" + gy + ":" + gz;
  let id = mapKey.get(key);
  if (id === undefined) {
    id = sumX.length;
    mapKey.set(key, id);
    sumX.push(x); sumY.push(y); sumZ.push(z); counts.push(1);
  } else {
    sumX[id] += x; sumY[id] += y; sumZ[id] += z; counts[id]++;
  }
  remap[i] = id;
}

const nV = sumX.length;
const vPos = new Float32Array(nV * 3);
for (let i = 0; i < nV; i++) {
  const inv = 1.0 / counts[i];
  vPos[i * 3]     = sumX[i] * inv - cx;
  vPos[i * 3 + 1] = sumY[i] * inv - minY;
  vPos[i * 3 + 2] = sumZ[i] * inv - cz;
}

const triList = [];
const seenTri = new Set();
for (let t = 0; t < triCount; t++) {
  const a = remap[rawIdx[t * 3]];
  const b = remap[rawIdx[t * 3 + 1]];
  const c = remap[rawIdx[t * 3 + 2]];
  if (a === b || b === c || c === a) continue;
  const k = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`;
  if (seenTri.has(k)) continue;
  seenTri.add(k);
  triList.push(a, b, c);
}
const nT = triList.length / 3;

// 3. Làm mượt Taubin 2 nhịp (bề mặt da & tóc mái mịn như sứ, không mất khối!)
function laplacianStep(positions, lambda) {
  const acc = new Float32Array(nV * 3);
  const deg = new Uint32Array(nV);
  for (let t = 0; t < nT; t++) {
    const a = triList[t * 3], b = triList[t * 3 + 1], c = triList[t * 3 + 2];
    const pairs = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      acc[u * 3] += positions[v * 3]; acc[u * 3 + 1] += positions[v * 3 + 1]; acc[u * 3 + 2] += positions[v * 3 + 2]; deg[u]++;
      acc[v * 3] += positions[u * 3]; acc[v * 3 + 1] += positions[u * 3 + 1]; acc[v * 3 + 2] += positions[u * 3 + 2]; deg[v]++;
    }
  }
  const out = new Float32Array(positions.length);
  for (let i = 0; i < nV; i++) {
    if (deg[i] > 0) {
      const inv = 1.0 / deg[i];
      out[i * 3]     = positions[i * 3]     + lambda * (acc[i * 3]     * inv - positions[i * 3]);
      out[i * 3 + 1] = positions[i * 3 + 1] + lambda * (acc[i * 3 + 1] * inv - positions[i * 3 + 1]);
      out[i * 3 + 2] = positions[i * 3 + 2] + lambda * (acc[i * 3 + 2] * inv - positions[i * 3 + 2]);
    } else {
      out[i * 3] = positions[i * 3]; out[i * 3 + 1] = positions[i * 3 + 1]; out[i * 3 + 2] = positions[i * 3 + 2];
    }
  }
  return out;
}
let finalBasePos = laplacianStep(vPos, 0.34);
finalBasePos = laplacianStep(finalBasePos, -0.30);
finalBasePos = laplacianStep(finalBasePos, 0.24);
finalBasePos = laplacianStep(finalBasePos, -0.20);

// 4. Pháp tuyến đỉnh mịn + phân loại Mặt Trước / Mặt Sau tuyệt đối sạch (KHÔNG cắt nhầm dưới mí tóc mái!)
const vNorm = new Float32Array(nV * 3);
const faceIsFront = new Uint8Array(nT);
for (let t = 0; t < nT; t++) {
  const a = triList[t * 3], b = triList[t * 3 + 1], c = triList[t * 3 + 2];
  const ax = finalBasePos[a * 3], ay = finalBasePos[a * 3 + 1], az = finalBasePos[a * 3 + 2];
  const bx = finalBasePos[b * 3], by = finalBasePos[b * 3 + 1], bz = finalBasePos[b * 3 + 2];
  const cx2 = finalBasePos[c * 3], cy2 = finalBasePos[c * 3 + 1], cz2 = finalBasePos[c * 3 + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx2 - ax, vy = cy2 - ay, vz = cz2 - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  vNorm[a * 3] += nx; vNorm[a * 3 + 1] += ny; vNorm[a * 3 + 2] += nz;
  vNorm[b * 3] += nx; vNorm[b * 3 + 1] += ny; vNorm[b * 3 + 2] += nz;
  vNorm[c * 3] += nx; vNorm[c * 3 + 1] += ny; vNorm[c * 3 + 2] += nz;

  const avgZ = (az + bz + cz2) / 3.0;
  // Toàn bộ mặt trước (avgZ > 0.025: tóc mái, trán, mắt, mũi, má, ngực, tạp dề) LUÔN chiếu ảnh mặt trước!
  // Chỉ phần lưng sau (avgZ < -0.02 hoặc avgZ <= 0.025 & nz < 0) mới dùng mặt sau!
  faceIsFront[t] = (avgZ > 0.025 || (avgZ >= -0.02 && nz >= 0)) ? 1 : 0;
}
for (let i = 0; i < nV; i++) {
  const nx = vNorm[i * 3], ny = vNorm[i * 3 + 1], nz = vNorm[i * 3 + 2];
  const len = Math.hypot(nx, ny, nz) || 1;
  vNorm[i * 3] = nx / len; vNorm[i * 3 + 1] = ny / len; vNorm[i * 3 + 2] = nz / len;
}

// Hộp bao sau làm mượt
let sMinX = 1e9, sMaxX = -1e9, sMinY = 1e9, sMaxY = -1e9, sMinZ = 1e9, sMaxZ = -1e9;
for (let i = 0; i < nV; i++) {
  const x = finalBasePos[i * 3], y = finalBasePos[i * 3 + 1], z = finalBasePos[i * 3 + 2];
  if (x < sMinX) sMinX = x; if (x > sMaxX) sMaxX = x;
  if (y < sMinY) sMinY = y; if (y > sMaxY) sMaxY = y;
  if (z < sMinZ) sMinZ = z; if (z > sMaxZ) sMaxZ = z;
}
const sSpanX = Math.max(1e-5, sMaxX - sMinX);
const sSpanY = Math.max(1e-5, sMaxY - sMinY);

// 5. TỰ ĐỘNG GẮN XƯƠNG SKINNEDMESH 9 XƯƠNG CHO NHÂN VẬT A-POSE CHIBI!
// Thứ tự 9 khớp xương (joint 0..8):
//   0: Hips, 1: Body (Spine/Chest), 2: Head, 3: ArmL, 4: ArmR, 5: LegL, 6: LegR, 7: ForearmL, 8: ForearmR
const H = sSpanY;
const BONES = [
  { name: "Hips",     parent: -1, pos: [0.0,    sMinY + H * 0.265, 0.010] },
  { name: "Body",     parent: 0,  pos: [0.0,    sMinY + H * 0.420, 0.010] },
  { name: "Head",     parent: 1,  pos: [0.0,    sMinY + H * 0.568, 0.010] },
  { name: "ArmL",     parent: 1,  pos: [-0.138, sMinY + H * 0.502, 0.012] },
  { name: "ArmR",     parent: 1,  pos: [ 0.138, sMinY + H * 0.502, 0.012] },
  { name: "LegL",     parent: 0,  pos: [-0.075, sMinY + H * 0.245, 0.012] },
  { name: "LegR",     parent: 0,  pos: [ 0.075, sMinY + H * 0.245, 0.012] },
  { name: "ForearmL", parent: 3,  pos: [-0.242, sMinY + H * 0.398, 0.016] },
  { name: "ForearmR", parent: 4,  pos: [ 0.242, sMinY + H * 0.398, 0.016] },
];

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Tính trọng số da ban đầu cho nV đỉnh gốc (9 xương)
const rawWeights = new Float32Array(nV * 9);
if (!noRig) {
  const neckY = sMinY + H * 0.565;
  const hipY = sMinY + H * 0.265;
  const shX = 0.138, shY = sMinY + H * 0.502;
  const tipX = 0.353, tipY = sMinY + H * 0.285;
  const armDx = tipX - shX, armDy = tipY - shY;
  const armLenSq = armDx * armDx + armDy * armDy;
  const armLen = Math.sqrt(armLenSq);

  for (let i = 0; i < nV; i++) {
    const x = finalBasePos[i * 3], y = finalBasePos[i * 3 + 1];
    const ax = Math.abs(x);
    const wOff = i * 9;

    if (y >= neckY + H * 0.02) {
      rawWeights[wOff + 2] = 1.0; // Head
      continue;
    }
    if (y > neckY - H * 0.025) {
      const tHead = smoothstep(neckY - H * 0.025, neckY + H * 0.02, y);
      rawWeights[wOff + 2] = tHead;
      rawWeights[wOff + 1] = 1.0 - tHead;
      continue;
    }

    // Kiểm tra thuộc cánh tay trái/phải theo khoảng cách vuông góc tới trục vai -> đầu ngón tay
    if (y >= sMinY + H * 0.24 && y <= neckY && ax > 0.115) {
      const px = ax - shX, py = y - shY;
      const tProj = (px * armDx + py * armDy) / armLenSq;
      const dPerp = Math.abs(px * (-armDy) + py * armDx) / armLen;
      if (tProj > -0.08 && dPerp < 0.095 && ax > 0.125 + Math.max(0, -py) * 0.12) {
        const jArm = x < 0 ? 3 : 4;
        const jFore = x < 0 ? 7 : 8;
        const wTotalArm = smoothstep(-0.04, 0.20, tProj);
        const wFore = smoothstep(0.44, 0.68, tProj) * wTotalArm;
        const wUpper = wTotalArm - wFore;
        rawWeights[wOff + 1] = 1.0 - wTotalArm;
        rawWeights[wOff + jArm] = wUpper;
        rawWeights[wOff + jFore] = wFore;
        continue;
      }
    }

    // Chân trái / chân phải (riêng vạt trước tạp dề z > 0.055 bám vào Hips để không bị kéo rách gấu tạp dề!)
    const z = finalBasePos[i * 3 + 2];
    if (y < hipY + H * 0.03 && !(y > sMinY + H * 0.19 && z > 0.055)) {
      const tHip = smoothstep(hipY - H * 0.04, hipY + H * 0.03, y);
      const jLeg = x < 0 ? 5 : 6;
      rawWeights[wOff + jLeg] = 1.0 - tHip;
      rawWeights[wOff + 0] = tHip;
      continue;
    }

    // Thân trên (pha mượt giữa Hips và Body)
    const tBody = smoothstep(hipY, sMinY + H * 0.44, y);
    rawWeights[wOff + 0] = 1.0 - tBody;
    rawWeights[wOff + 1] = tBody;
  }

  // 5 nhịp làm mượt trọng số dọc cạnh lưới (khớp vai, cổ, hông uốn cực mềm, không trộn 2 chân hoặc tay-hông!)
  for (let pass = 0; pass < 5; pass++) {
    const nextW = new Float32Array(rawWeights.length);
    const deg = new Uint32Array(nV);
    for (let t = 0; t < nT; t++) {
      const a = triList[t * 3], b = triList[t * 3 + 1], c = triList[t * 3 + 2];
      const pairs = [[a, b], [b, c], [c, a]];
      for (const [u, v] of pairs) {
        // Không trộn trọng số giữa chân trái và chân phải hoặc vượt qua kẽ hở lớn
        const du = Math.hypot(
          finalBasePos[u * 3] - finalBasePos[v * 3],
          finalBasePos[u * 3 + 1] - finalBasePos[v * 3 + 1],
          finalBasePos[u * 3 + 2] - finalBasePos[v * 3 + 2]
        );
        if (du > 0.04) continue;
        for (let bIdx = 0; bIdx < 9; bIdx++) {
          nextW[u * 9 + bIdx] += rawWeights[v * 9 + bIdx];
          nextW[v * 9 + bIdx] += rawWeights[u * 9 + bIdx];
        }
        deg[u]++; deg[v]++;
      }
    }
    for (let i = 0; i < nV; i++) {
      if (deg[i] === 0) continue;
      // Giữ cứng trọng số 2 chân riêng biệt ở vùng ống quần
      const y = finalBasePos[i * 3 + 1];
      const inv = 1.0 / deg[i];
      let sum = 0;
      for (let bIdx = 0; bIdx < 9; bIdx++) {
        let val = rawWeights[i * 9 + bIdx] * 0.55 + (nextW[i * 9 + bIdx] * inv) * 0.45;
        if (y < sMinY + H * 0.22 && ((finalBasePos[i * 3] < 0 && bIdx === 6) || (finalBasePos[i * 3] >= 0 && bIdx === 5))) {
          val = 0;
        }
        rawWeights[i * 9 + bIdx] = val;
        sum += val;
      }
      if (sum > 1e-6) {
        for (let bIdx = 0; bIdx < 9; bIdx++) rawWeights[i * 9 + bIdx] /= sum;
      }
    }
  }
}

// 6. Tách đỉnh sạch giữa mặt trước / mặt sau và lấy top-4 trọng số xương cho mỗi đỉnh
const splitMap = new Map();
const outPos = [];
const outNorm = [];
const outUv = [];
const outJoints = [];
const outWeights = [];
const outIdx = [];

function getSplitVert(vi, isFront) {
  const key = vi * 2 + isFront;
  let nid = splitMap.get(key);
  if (nid !== undefined) return nid;
  nid = outPos.length / 3;
  splitMap.set(key, nid);
  const x = finalBasePos[vi * 3], y = finalBasePos[vi * 3 + 1], z = finalBasePos[vi * 3 + 2];
  outPos.push(x, y, z);
  outNorm.push(vNorm[vi * 3], vNorm[vi * 3 + 1], vNorm[vi * 3 + 2]);
  const uNorm = Math.max(0.002, Math.min(0.998, (x - sMinX) / sSpanX));
  const vNormCoord = Math.max(0.002, Math.min(0.998, 1.0 - (y - sMinY) / sSpanY));
  const uAtlas = isFront ? uNorm * 0.496 + 0.002 : 0.502 + uNorm * 0.496;
  outUv.push(uAtlas, vNormCoord);

  if (!noRig) {
    const pairs = [];
    for (let bIdx = 0; bIdx < 9; bIdx++) {
      const w = rawWeights[vi * 9 + bIdx];
      if (w > 1e-4) pairs.push([bIdx, w]);
    }
    pairs.sort((a, b) => b[1] - a[1]);
    const top4 = pairs.slice(0, 4);
    while (top4.length < 4) top4.push([0, 0]);
    let wSum = top4[0][1] + top4[1][1] + top4[2][1] + top4[3][1];
    if (wSum < 1e-5) { top4[0] = [1, 1.0]; wSum = 1.0; }
    outJoints.push(top4[0][0], top4[1][0], top4[2][0], top4[3][0]);
    outWeights.push(top4[0][1] / wSum, top4[1][1] / wSum, top4[2][1] / wSum, top4[3][1] / wSum);
  }
  return nid;
}

for (let t = 0; t < nT; t++) {
  const f = faceIsFront[t];
  outIdx.push(
    getSplitVert(triList[t * 3], f),
    getSplitVert(triList[t * 3 + 1], f),
    getSplitVert(triList[t * 3 + 2], f),
  );
}

const outVCount = outPos.length / 3;
const posArr = new Float32Array(outPos);
const normArr = new Float32Array(outNorm);
const uvArr = new Float32Array(outUv);
const useU32 = outVCount > 65535;
const idxArr = useU32 ? new Uint32Array(outIdx) : new Uint16Array(outIdx);
const pngBuf = fs.readFileSync(atlasPath);

function pad4(b) {
  const rem = b.length % 4;
  return rem === 0 ? b : Buffer.concat([b, Buffer.alloc(4 - rem)]);
}

const chunks = [];
const bufferViews = [];
const accessors = [];
let cursor = 0;

function addBufferView(rawBuf, target) {
  const byteOffset = cursor;
  const padded = pad4(rawBuf);
  chunks.push(padded);
  cursor += padded.length;
  const bv = { buffer: 0, byteOffset, byteLength: rawBuf.length };
  if (target) bv.target = target;
  bufferViews.push(bv);
  return bufferViews.length - 1;
}

const bvPos = addBufferView(Buffer.from(posArr.buffer), 34962);
const bvNorm = addBufferView(Buffer.from(normArr.buffer), 34962);
const bvUv = addBufferView(Buffer.from(uvArr.buffer), 34962);
const bvIdx = addBufferView(Buffer.from(idxArr.buffer), 34963);
const bvImg = addBufferView(pngBuf, null);

accessors.push(
  { bufferView: bvPos, componentType: 5126, count: outVCount, type: "VEC3", min: [sMinX, sMinY, sMinZ], max: [sMaxX, sMaxY, sMaxZ] },
  { bufferView: bvNorm, componentType: 5126, count: outVCount, type: "VEC3" },
  { bufferView: bvUv, componentType: 5126, count: outVCount, type: "VEC2" },
  { bufferView: bvIdx, componentType: useU32 ? 5125 : 5123, count: outIdx.length, type: "SCALAR" },
);

const primAttributes = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 };
let nodes = [{ name: "Root", mesh: 0 }];
let skins = undefined;

if (!noRig) {
  const jointsArr = new Uint8Array(outJoints);
  const weightsArr = new Float32Array(outWeights);
  const ibmArr = new Float32Array(BONES.length * 16);
  for (let b = 0; b < BONES.length; b++) {
    const [bx, by, bz] = BONES[b].pos;
    const o = b * 16;
    ibmArr[o + 0] = 1; ibmArr[o + 5] = 1; ibmArr[o + 10] = 1; ibmArr[o + 15] = 1;
    ibmArr[o + 12] = -bx; ibmArr[o + 13] = -by; ibmArr[o + 14] = -bz;
  }
  const bvJoints = addBufferView(Buffer.from(jointsArr.buffer), 34962);
  const bvWeights = addBufferView(Buffer.from(weightsArr.buffer), 34962);
  const bvIbm = addBufferView(Buffer.from(ibmArr.buffer), null);

  const accJoints = accessors.length;
  accessors.push({ bufferView: bvJoints, componentType: 5121, count: outVCount, type: "VEC4" });
  const accWeights = accessors.length;
  accessors.push({ bufferView: bvWeights, componentType: 5126, count: outVCount, type: "VEC4" });
  const accIbm = accessors.length;
  accessors.push({ bufferView: bvIbm, componentType: 5126, count: BONES.length, type: "MAT4" });

  primAttributes.JOINTS_0 = accJoints;
  primAttributes.WEIGHTS_0 = accWeights;

  // Dựng cây Node chuẩn: 0=Root, 1=MeshNode, 2..10=9 Bones, 11=HandAnchor
  const boneNodeStart = 2;
  const boneNodes = BONES.map((b, idx) => {
    const pPos = b.parent >= 0 ? BONES[b.parent].pos : [0, 0, 0];
    return {
      name: b.name,
      translation: [b.pos[0] - pPos[0], b.pos[1] - pPos[1], b.pos[2] - pPos[2]],
      children: [],
    };
  });
  for (let idx = 0; idx < BONES.length; idx++) {
    const p = BONES[idx].parent;
    if (p >= 0) boneNodes[p].children.push(boneNodeStart + idx);
  }
  const handAnchorNodeIdx = boneNodeStart + BONES.length;
  boneNodes[1].children.push(handAnchorNodeIdx); // HandAnchor gắn vào Body (chest)
  for (const bn of boneNodes) {
    if (!bn.children.length) delete bn.children;
  }

  nodes = [
    { name: "Root", children: [1, boneNodeStart] },
    { name: "UtVy_SkinnedMesh", mesh: 0, skin: 0 },
    ...boneNodes,
    { name: "HandAnchor", translation: [0, 0.08, 0.30] },
  ];
  skins = [{
    name: "UtVy_Skeleton",
    inverseBindMatrices: accIbm,
    skeleton: boneNodeStart,
    joints: BONES.map((_, idx) => boneNodeStart + idx),
  }];
}

const binChunk = Buffer.concat(chunks);
const outGltf = {
  asset: { version: "2.0", generator: "ChoNoi-Hunyuan-AutoRigger" },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes,
  ...(skins ? { skins } : {}),
  buffers: [{ byteLength: binChunk.length }],
  bufferViews,
  accessors,
  images: [{ bufferView: bvImg, mimeType: "image/png" }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
  textures: [{ sampler: 0, source: 0 }],
  materials: [
    {
      name: "mat_ut_vy_hunyuan",
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0.0,
        roughnessFactor: 0.78,
      },
      // The concept image is a white-background reference render. Its background is
      // removed by the atlas builder; honor that alpha to avoid a pale silhouette halo.
      alphaMode: "MASK",
      alphaCutoff: 0.5,
    },
  ],
  meshes: [
    {
      name: "UtVy_Hunyuan",
      primitives: [{ attributes: primAttributes, indices: 3, material: 0 }],
    },
  ],
};

let jsonBuf = Buffer.from(JSON.stringify(outGltf), "utf8");
const jPad = (4 - (jsonBuf.length % 4)) % 4;
if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

const totalLen = 12 + 8 + jsonBuf.length + 8 + binChunk.length;
const header = Buffer.alloc(12);
header.write("glTF", 0, 4, "ascii");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);
const c0Hdr = Buffer.alloc(8);
c0Hdr.writeUInt32LE(jsonBuf.length, 0);
c0Hdr.writeUInt32LE(0x4e4f534a, 4);
const c1Hdr = Buffer.alloc(8);
c1Hdr.writeUInt32LE(binChunk.length, 0);
c1Hdr.writeUInt32LE(0x004e4942, 4);

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, Buffer.concat([header, c0Hdr, jsonBuf, c1Hdr, binChunk]));

console.log(
  `DONE in ${Date.now() - t0}ms | rigged=${!noRig ? BONES.length + " bones" : "no"} | raw=${triCount.toLocaleString()} -> game=${nT.toLocaleString()} tris (${outVCount.toLocaleString()} verts) | size=${(totalLen / 1024).toFixed(1)} KB`
);
