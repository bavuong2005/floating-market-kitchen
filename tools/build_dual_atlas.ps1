param(
  [Parameter(Mandatory=$true)][string]$InputImage,
  [Parameter(Mandatory=$true)][string]$OutputAtlas,
  [string]$Preset = "ut_vy"
)

Add-Type -AssemblyName System.Drawing
$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class DualAtlasBuilder {
  public static string Build(string inPath, string outPath, string preset) {
    using (Bitmap src = new Bitmap(inPath)) {
      int W = src.Width, H = src.Height;
      Color bg = src.GetPixel(4, 4);
      int bgR = bg.R, bgG = bg.G, bgB = bg.B;

      Rectangle rect = new Rectangle(0, 0, W, H);
      BitmapData bd = src.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      byte[] bytes = new byte[W * H * 4];
      Marshal.Copy(bd.Scan0, bytes, 0, bytes.Length);
      src.UnlockBits(bd);

      byte[] mask = new byte[W * H];
      int minX = W, maxX = 0, minY = H, maxY = 0;
      for (int y = 0; y < H; y++) {
        int row = y * W;
        for (int x = 0; x < W; x++) {
          int idx = (row + x) * 4;
          int diff = Math.Abs(bytes[idx + 2] - bgR) + Math.Abs(bytes[idx + 1] - bgG) + Math.Abs(bytes[idx] - bgB);
          if (diff > 22) {
            mask[row + x] = 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      int cw = Math.Max(1, maxX - minX + 1);
      int ch = Math.Max(1, maxY - minY + 1);

      int AW = 512, AH = 1024;
      byte[] front = new byte[AW * AH * 4];
      byte[] fmask = new byte[AW * AH];

      for (int y = 0; y < AH; y++) {
        int sy = Math.Min(H - 1, minY + (int)((long)y * ch / AH));
        int srow = sy * W, drow = y * AW;
        for (int x = 0; x < AW; x++) {
          int sx = Math.Min(W - 1, minX + (int)((long)x * cw / AW));
          int sidx = (srow + sx) * 4, didx = (drow + x) * 4;
          front[didx]     = bytes[sidx];
          front[didx + 1] = bytes[sidx + 1];
          front[didx + 2] = bytes[sidx + 2];
          // Remove the white reference-card background so it cannot bleed onto the
          // mesh's silhouette after filtering or during oblique views.
          front[didx + 3] = mask[srow + sx] == 1 ? (byte)255 : (byte)0;
          fmask[drow + x] = mask[srow + sx];
        }
      }

      // Erode 2px anti-aliased gray halo before dilating
      for (int e = 0; e < 2; e++) {
        byte[] eroded = new byte[AW * AH];
        for (int y = 1; y < AH - 1; y++) {
          int row = y * AW;
          for (int x = 1; x < AW - 1; x++) {
            int i = row + x;
            if (fmask[i] == 1 && fmask[i - 1] == 1 && fmask[i + 1] == 1 && fmask[i - AW] == 1 && fmask[i + AW] == 1)
              eroded[i] = 1;
          }
        }
        fmask = eroded;
      }

      // Dilate solid colors outward 28 iterations -> ZERO gray rim halo!
      byte[] nextMask = new byte[AW * AH];
      for (int iter = 0; iter < 28; iter++) {
        Array.Copy(fmask, nextMask, fmask.Length);
        for (int y = 1; y < AH - 1; y++) {
          int row = y * AW;
          for (int x = 1; x < AW - 1; x++) {
            int i = row + x;
            if (fmask[i] == 0) {
              int sb = 0, sg = 0, sr = 0, cnt = 0;
              int[] nb = { i - 1, i + 1, i - AW, i + AW };
              for (int k = 0; k < 4; k++) {
                int ni = nb[k];
                if (fmask[ni] == 1) {
                  int p = ni * 4;
                  sb += front[p]; sg += front[p + 1]; sr += front[p + 2];
                  cnt++;
                }
              }
              if (cnt > 0) {
                int d = i * 4;
                front[d] = (byte)(sb / cnt);
                front[d + 1] = (byte)(sg / cnt);
                front[d + 2] = (byte)(sr / cnt);
                front[d + 3] = 255;
                nextMask[i] = 1;
              }
            }
          }
        }
        byte[] tmp = fmask; fmask = nextMask; nextMask = tmp;
      }

      byte[] back = (byte[])front.Clone();
      // The old Ut Vy preset painted the back half with large rectangular color blocks.
      // That atlas is visibly wrong once the character turns or the camera sees the side.
      // Keep the front-painted source on the back half for a continuous, soft result;
      // a dedicated rear texture can replace this later without changing the GLB pipeline.
      if (preset == "ut_vy") {
        for (int y = 0; y < AH; y++) {
          double vy = (double)y / AH;
          int row = y * AW;
          for (int x = 0; x < AW; x++) {
            double ux = (double)x / AW;
            double dx = Math.Abs(ux - 0.5);
            int d = (row + x) * 4;

            if (vy < 0.455) {
              double scarfEdge = 0.25 + dx * 0.14;
              if (vy < scarfEdge) {
                double fold = Math.Sin(ux * 22.0 + vy * 14.0) * 7.0;
                back[d]     = Clamp(114 + fold);
                back[d + 1] = Clamp(118 + fold);
                back[d + 2] = Clamp(60 + fold * 0.6);
              } else if (dx < 0.30 && vy < 0.445) {
                double strand = Math.Sin(ux * 72.0) * 5.0 + Math.Cos(vy * 30.0) * 4.0;
                double bun = (vy > 0.33 && dx < 0.15) ? -10.0 : 0.0;
                back[d]     = Clamp(48 + strand + bun);
                back[d + 1] = Clamp(62 + strand + bun);
                back[d + 2] = Clamp(88 + strand + bun);
              }
            } else if (vy >= 0.445 && vy < 0.745 && dx < 0.22) {
              if (vy >= 0.598 && vy <= 0.638) {
                double fold = Math.Sin(ux * 24.0) * 6.0;
                back[d]     = Clamp(112 + fold);
                back[d + 1] = Clamp(116 + fold);
                back[d + 2] = Clamp(58 + fold * 0.5);
              } else {
                double shade = Math.Cos(dx * 5.5) * 8.0 - (vy - 0.55) * 16.0;
                back[d]     = Clamp(72 + shade * 0.6);
                back[d + 1] = Clamp(162 + shade);
                back[d + 2] = Clamp(222 + shade);
              }
            } else if (vy >= 0.745 && vy < 0.845 && dx < 0.21) {
              // Xóa viền đáy tạp dề xanh bị lọt xuống ống quần sau lưng -> màu quần đen xám mịn!
              double shade = Math.Cos(dx * 7.0) * 5.0;
              back[d]     = Clamp(52 + shade);
              back[d + 1] = Clamp(56 + shade);
              back[d + 2] = Clamp(60 + shade);
            }
          }
        }
      }

      int atlasW = AW * 2, atlasH = AH;
      byte[] outBytes = new byte[atlasW * atlasH * 4];
      for (int y = 0; y < AH; y++) {
        Buffer.BlockCopy(front, y * AW * 4, outBytes, y * atlasW * 4, AW * 4);
        Buffer.BlockCopy(back,  y * AW * 4, outBytes, y * atlasW * 4 + AW * 4, AW * 4);
      }
      using (Bitmap outBmp = new Bitmap(atlasW, atlasH, PixelFormat.Format32bppArgb)) {
        BitmapData obd = outBmp.LockBits(new Rectangle(0, 0, atlasW, atlasH), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        Marshal.Copy(outBytes, 0, obd.Scan0, outBytes.Length);
        outBmp.UnlockBits(obd);
        outBmp.Save(outPath, ImageFormat.Png);
      }
      return string.Format("SILHOUETTE x={0}..{1} ({2}px) y={3}..{4} ({5}px) -> {6} ({7}x{8})", minX, maxX, cw, minY, maxY, ch, outPath, atlasW, atlasH);
    }
  }
  private static byte Clamp(double v) {
    if (v < 0) return 0;
    if (v > 255) return 255;
    return (byte)(int)v;
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$inFull = (Resolve-Path $InputImage).Path
$outDir = Split-Path -Parent $OutputAtlas
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
[DualAtlasBuilder]::Build($inFull, $OutputAtlas, $Preset)
