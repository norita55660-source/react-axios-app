export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

/** True in the build published as a Claude artifact (claude.ai link): no server, data lives in the artifact's db. */
export const IS_ARTIFACT = import.meta.env.VITE_TARGET === "artifact";

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  if (IS_ARTIFACT) { const { artifactApi } = await import("./artifactBackend"); return artifactApi<T>(path, opts); }
  const isForm = opts.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    credentials: "same-origin",
    headers: opts.body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? (isForm ? (opts.body as FormData) : JSON.stringify(opts.body)) : undefined,
    signal: opts.signal,
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error ?? msg; } catch { /* not json */ }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

/**
 * Phone photos are often several MB: shrink to at most `max` px on the long side as JPEG before sending, so uploads
 * stay fast and under the server's 4 MB limit. GIFs and small files are sent as they are.
 */
export async function shrinkImage(file: File, max = 1600, quality = 0.85): Promise<Blob> {
  if (file.type === "image/gif" || (file.size < 400_000 && file.type !== "image/heic")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}
export async function uploadImage(file: File): Promise<{ id: string; url: string }> {
  const fd = new FormData();
  const small = await shrinkImage(file);
  fd.append("file", small, small === file ? file.name : file.name.replace(/\.\w+$/, "") + ".jpg");
  return api("/files", { body: fd });
}
