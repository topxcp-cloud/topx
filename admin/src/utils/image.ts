// Client-side image compression so uploads stay under the backend limits.
export async function compressImage(
  file: File,
  { maxDimension, maxBytes, mime }: { maxDimension: number; maxBytes: number; mime: 'image/jpeg' | 'image/webp' }
): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose an image smaller than 15 MB.');
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  try {
    for (let round = 0; round < 5; round++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare this image.');
      if (mime === 'image/jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (let quality = 0.85; quality >= 0.45; quality -= 0.1) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
        if (blob && blob.size <= maxBytes) {
          return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the compressed image.'));
            reader.onerror = () => reject(new Error('Could not read the compressed image.'));
            reader.readAsDataURL(blob);
          });
        }
      }
      scale *= 0.8;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('This image could not be compressed small enough. Choose a simpler or smaller image.');
}
