const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 700_000;
const MAX_DIMENSION = 1920;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Nao foi possivel ler a imagem."));
    image.src = src;
  });
}

/**
 * Converts any browser-readable image into a JPEG data URL that fits the
 * backend limit (500 KB decoded, ~700 KB as base64) before it ever leaves
 * the device. Large photos are progressively downscaled.
 */
export async function compressWallpaperFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem (JPG, PNG, WebP ou GIF).");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Imagem muito grande. O limite do arquivo e 20 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) {
      throw new Error("Imagem com dimensoes invalidas.");
    }

    const initialScale = Math.min(
      1,
      MAX_DIMENSION / Math.max(sourceWidth, sourceHeight)
    );
    let width = Math.max(1, Math.round(sourceWidth * initialScale));
    let height = Math.max(1, Math.round(sourceHeight * initialScale));

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Seu navegador nao conseguiu processar a imagem.");
    }

    for (let attempt = 0; attempt < 12; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      // Fill white first so transparent PNGs do not turn black in JPEG.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      let quality = 0.9;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.4) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
        return dataUrl;
      }

      width = Math.max(320, Math.round(width * 0.8));
      height = Math.max(180, Math.round(height * 0.8));
    }

    throw new Error(
      "Nao foi possivel comprimir a imagem para 500 KB. Tente outra imagem."
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
