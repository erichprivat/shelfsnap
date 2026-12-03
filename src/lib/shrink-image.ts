/** The longest edge the spine reader uses; anything larger is shrunk on the server anyway. */
export const UPLOAD_EDGE = 2576;

/**
 * Shrinks a photo in the browser before upload, so a 10 MB phone photo goes up as about 1 MB.
 * Applies the photo's own rotation. Falls back to the original file when the browser can't
 * decode it (HEIC outside Safari); the server handles those.
 */
export async function shrinkForUpload(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, UPLOAD_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 3_000_000) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export type UploadResult = { ok: true; id: string } | { ok: false; error: string; status?: number };

/** POSTs a photo with upload progress (fetch can't report it). */
export function uploadWithProgress(url: string, form: FormData, onProgress: (fraction: number) => void): Promise<UploadResult> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as UploadResult;
        resolve(body.ok ? body : { ...body, status: xhr.status });
      } catch {
        resolve({ ok: false, error: xhr.status === 413 ? "That photo is too large (20 MB max)" : "The upload didn't go through. Try again." });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: "Couldn't reach Readmoth. Check your connection and try again." });
    xhr.send(form);
  });
}
