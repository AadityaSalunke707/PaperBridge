/**
 * Shrinks camera photos before upload so OCR gets a smaller payload.
 *
 * Phone photos are typically 3000-4000px and 2-5 MB. Smaller files mean a faster upload,
 * less base64 work on the server, and less for the OCR model to process.
 *
 * PDFs and already-small images are returned untouched. Any failure
 * falls back to the original file, so this never blocks extraction.
 */

// Conservative on purpose: 3000px is ~255 DPI on an A4 page, so small
// print (doses, strengths) stays readable. Don't lower without testing
// against real, poor-quality scans.
const MAX_LONG_EDGE_PX = 3000;
const JPEG_QUALITY = 0.92;
/** Don't bother re-encoding files already below this size. */
const SKIP_BELOW_BYTES = 400 * 1024;

export async function prepareFileForUpload(file: File): Promise<File> {
  const isImage = file.type === "image/jpeg" || file.type === "image/png";
  if (!isImage || file.size < SKIP_BELOW_BYTES) return file;

  try {
    // imageOrientation applies EXIF rotation so text isn't sideways.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(
      1,
      MAX_LONG_EDGE_PX / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    // White background: PNG transparency would otherwise turn black in JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: JPEG_QUALITY,
    });
    if (blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Prepare several files concurrently. */
export function prepareFilesForUpload(files: File[]): Promise<File[]> {
  return Promise.all(files.map(prepareFileForUpload));
}
