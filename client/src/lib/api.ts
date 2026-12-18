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

export async function uploadImage(file: File): Promise<{ id: string; url: string }> {
  const fd = new FormData();
  fd.append("file", file);
  return api("/files", { body: fd });
}
