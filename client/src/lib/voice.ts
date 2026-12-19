/**
 * Voice for the assistant: record a short voice message (stops by itself after a pause), turn it into a small WAV
 * for the server to transcribe, and read replies aloud with the phone's own voices.
 */

export interface Recording { stop: () => void; cancel: () => void; done: Promise<Blob | null> }

/** Start recording. `onLevel` gets 0–1 loudness for a live indicator. Stops after ~1.6 s of silence once speech was heard, or 60 s. */
export async function startRecording(onLevel?: (v: number) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  let heard = false, quietSince = 0, raf = 0, cancelled = false;
  const started = performance.now();
  const tick = () => {
    an.getByteTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2;
    const level = Math.min(1, Math.sqrt(sum / buf.length) * 6);
    onLevel?.(level);
    const now = performance.now();
    if (level > 0.12) { heard = true; quietSince = 0; } else if (heard && !quietSince) quietSince = now;
    if ((heard && quietSince && now - quietSince > 1600) || now - started > 60_000) { stop(); return; }
    raf = requestAnimationFrame(tick);
  };
  const cleanup = () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); onLevel?.(0); };
  const done = new Promise<Blob | null>((resolve) => {
    rec.onstop = () => { cleanup(); resolve(cancelled || !chunks.length ? null : new Blob(chunks, { type: rec.mimeType || type || "audio/webm" })); };
  });
  const stop = () => { if (rec.state !== "inactive") rec.stop(); };
  rec.start(250); raf = requestAnimationFrame(tick);
  return { stop, cancel: () => { cancelled = true; stop(); }, done };
}

/** Any recording → 16 kHz mono 16-bit WAV (small, and a format the transcription service reads everywhere). */
export async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000, len = Math.ceil(audio.duration * rate);
    const off = new OfflineAudioContext(1, len, rate);
    const s = off.createBufferSource(); s.buffer = audio; s.connect(off.destination); s.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const w = (o: number, t: string) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); out.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
    out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new Blob([out.buffer], { type: "audio/wav" });
  } finally { ctx.close().catch(() => {}); }
}

export const canRecord = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** iOS only lets a page talk after a tap: call this from the tap that starts a voice message. */
export function unlockSpeech() {
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u);
}

const plain = (t: string) => t.replace(/[*_`#>]/g, "").replace(/\[(.*?)\]\(.*?\)/g, "$1").replace(/\p{Extended_Pictographic}/gu, "").replace(/\s+/g, " ").trim();

/** Read a reply aloud, in a voice that matches its script/language. */
export function speak(text: string, onEnd?: () => void) {
  if (!canSpeak()) { onEnd?.(); return; }
  speechSynthesis.cancel();
  const t = plain(text);
  if (!t) { onEnd?.(); return; }
  const arabic = /[\u0600-\u06FF]/.test(t);
  const french = !arabic && /\b(je|tu|vous|est|les|des|une|pour|avec|bonjour|c'est|demain)\b/i.test(t);
  const lang = arabic ? "ar" : french ? "fr" : /\b(the|you|your|and|is|added|tomorrow)\b/i.test(t) ? "en" : "fr";
  const voices = speechSynthesis.getVoices();
  const voice = (lang === "ar" ? ["ar-ma", "ar"] : [lang]).map((p) => voices.find((v) => v.lang.toLowerCase().startsWith(p))).find(Boolean);
  // Long replies: speak sentence by sentence (iOS cuts very long utterances).
  const parts = t.match(/[^.!?؟]+[.!?؟]?/g) ?? [t];
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p.trim());
    u.lang = voice?.lang ?? (lang === "ar" ? "ar-SA" : lang === "fr" ? "fr-FR" : "en-US");
    if (voice) u.voice = voice;
    u.rate = 1;
    if (i === parts.length - 1) { u.onend = () => onEnd?.(); u.onerror = () => onEnd?.(); }
    speechSynthesis.speak(u);
  });
}
export const stopSpeaking = () => canSpeak() && speechSynthesis.cancel();
