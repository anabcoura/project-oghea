export type PixelMode = "pixelate" | "dither";

export interface PixelAvatarOptions {
  mode: PixelMode;
  /** Resolucao final (lado do quadrado) em pixels. */
  size: number;
  /** Numero de tons por canal na paleta reduzida (2 a 8). */
  levels: number;
  /** Em modo dither: usar tons de cinza (estilo Game Boy / 1-bit) ou colorido. */
  grayscale: boolean;
}

export const DEFAULT_PIXEL_OPTIONS: PixelAvatarOptions = {
  mode: "dither",
  size: 48,
  levels: 4,
  grayscale: false,
};

export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Nao foi possivel ler esta imagem."));
    };
    img.src = url;
  });
}

function quantize(value: number, levels: number): number {
  const step = 255 / (levels - 1);
  return Math.max(0, Math.min(255, Math.round(value / step) * step));
}

/**
 * Recorta a imagem no centro (quadrado), reduz para `size` x `size` e aplica
 * pixelizacao (paleta reduzida) ou dither (Floyd-Steinberg com paleta reduzida).
 * O resultado e um PNG data URL pequeno (re-encodado no navegador, sem EXIF).
 */
export async function buildPixelAvatar(
  file: File,
  options: PixelAvatarOptions
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem (PNG, JPG, GIF ou WEBP).");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Imagem muito grande. O limite e de 6 MB.");
  }

  const img = await loadImageFromFile(file);
  const size = Math.max(16, Math.min(96, Math.round(options.size)));
  const levels = Math.max(2, Math.min(8, Math.round(options.levels)));

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Seu navegador nao suporta processamento de imagem.");

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;

  if (options.mode === "pixelate") {
    for (let i = 0; i < data.length; i += 4) {
      if (options.grayscale) {
        const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const q = quantize(g, levels);
        data[i] = data[i + 1] = data[i + 2] = q;
      } else {
        data[i] = quantize(data[i], levels);
        data[i + 1] = quantize(data[i + 1], levels);
        data[i + 2] = quantize(data[i + 2], levels);
      }
      data[i + 3] = 255;
    }
  } else {
    // Floyd-Steinberg com propagacao de erro
    const channels = options.grayscale ? 1 : 3;
    const buf = new Float32Array(size * size * 3);
    for (let p = 0; p < size * size; p++) {
      const r = data[p * 4];
      const g = data[p * 4 + 1];
      const b = data[p * 4 + 2];
      if (options.grayscale) {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        buf[p * 3] = buf[p * 3 + 1] = buf[p * 3 + 2] = gray;
      } else {
        buf[p * 3] = r;
        buf[p * 3 + 1] = g;
        buf[p * 3 + 2] = b;
      }
    }

    const spread = (x: number, y: number, c: number, err: number, f: number) => {
      if (x < 0 || x >= size || y < 0 || y >= size) return;
      buf[(y * size + x) * 3 + c] += err * f;
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const base = (y * size + x) * 3;
        // leve ruido ordenado (Bayer) para quebrar padroes de erro uniformes
        const bayer = (BAYER_4X4[y % 4][x % 4] / 16 - 0.5) * (255 / (levels - 1)) * 0.35;
        for (let c = 0; c < channels; c++) {
          const old = buf[base + c] + bayer;
          const q = quantize(old, levels);
          const err = buf[base + c] - q;
          buf[base + c] = q;
          spread(x + 1, y, c, err, 7 / 16);
          spread(x - 1, y + 1, c, err, 3 / 16);
          spread(x, y + 1, c, err, 5 / 16);
          spread(x + 1, y + 1, c, err, 1 / 16);
        }
        if (channels === 1) {
          buf[base + 1] = buf[base + 2] = buf[base];
        }
      }
    }

    for (let p = 0; p < size * size; p++) {
      data[p * 4] = Math.max(0, Math.min(255, buf[p * 3]));
      data[p * 4 + 1] = Math.max(0, Math.min(255, buf[p * 3 + 1]));
      data[p * 4 + 2] = Math.max(0, Math.min(255, buf[p * 3 + 2]));
      data[p * 4 + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}
