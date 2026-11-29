import { type Board, liteDevice } from '../board';
import { download } from '../io/files';
import { clearParts, forgetType, leftBlob, leftRecordings, noteType, RecParts } from '../io/recparts';
import { icon } from '../ui/icons';
import { fadeOut, toast } from '../ui/panel';

// Lesson recording: the board (everything written, live) plus the teacher's
// voice, saved as a video file. Runs only while recording, so it costs
// nothing the rest of the time.

interface Rec {
  rec: MediaRecorder;
  /** The video so far, written to the device piece by piece (a 2-hour lesson never fills the memory). */
  parts: RecParts;
  mic: MediaStream | null;
  timer: number;
  raf: number;
  pill: HTMLElement;
  start: number;
  type: string;
  board: Board;
  ui: UIShots | null;
  touches: Touches;
  /** The voice clean-up chain (closed when the recording stops). */
  voice: AudioContext | null;
}

let cur: Rec | null = null;
const listeners = new Set<() => void>();
/** True while a lesson is being recorded. */
export function isRecording(): boolean {
  return !!cur;
}
/** Called whenever recording starts or stops. */
export function onRecordingChange(fn: () => void): void {
  listeners.add(fn);
}
const changed = () => listeners.forEach((f) => f());
let hostEl: HTMLElement | null = null;
/**
 * Lesson recording is kept in the code but switched off (owner, 29 Nov 2026: hide the Record button for now, use it
 * later). To bring it back: set this to true, add RECORD_AUDIO (and for the Android app MODIFY_AUDIO_SETTINGS) to
 * android/AndroidManifest.xml, and restore the microphone part of the Privacy policy (src/ui/legal.ts and the two
 * physica.in pages) in the same change.
 */
export const RECORDING_ON = false;

function pickType(): string {
  // H.264 first: most devices encode it in hardware (fast, cool, no lag while writing); VP8/VP9 are done in software
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) ?? '';
}

/** Video sizes offered before recording (the board's shape is kept inside this box). */
const QUALITIES = [
  // Frames are made only when something on the board changes (writing, a new page, a menu); a still board costs almost
  // nothing. These are the most a busy second may use, so writing stays crisp: a 2-hour lesson is usually a small
  // part of the old size (4K mostly well under 1.5 GB, Full HD a few hundred MB).
  { id: '720', label: '720p', sub: 'HD · smallest file', w: 1280, h: 720, bps: 1_200_000 },
  { id: '1080', label: '1080p', sub: 'Full HD', w: 1920, h: 1080, bps: 2_500_000 },
  { id: '1440', label: '2K', sub: '1440p · sharper', w: 2560, h: 1440, bps: 4_500_000 },
  { id: '2160', label: '4K', sub: 'Ultra HD · sharpest', w: 3840, h: 2160, bps: 8_000_000 },
] as const;
type Quality = (typeof QUALITIES)[number];
const QKEY = 'teachly.recQuality';

/** Ask which quality to record in (remembers the last choice). */
const UIKEY = 'teachly.recToolbar';
const NOISEKEY = 'teachly.recNoise';

/**
 * The teacher's voice for the video, as clear as the device allows. Always: one channel at 48 kHz (a voice needs no
 * stereo; the space goes to quality). Noise cancellation on (the default): the browser's own noise suppression, echo
 * cancellation and level control, then a gentle clean-up chain in the app: a high-pass filter that removes fan hum and
 * desk thumps below 85 Hz, a soft compressor that evens out loud and quiet speech (moving away from the board stays
 * audible), and a little make-up gain. Off: the plain microphone (for a good external microphone in a quiet room).
 */
async function voiceFor(clean: boolean): Promise<{ track: MediaStreamTrack; mic: MediaStream; ctx: AudioContext | null }> {
  const mic = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, sampleRate: 48000, echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean },
  });
  const raw = mic.getAudioTracks()[0];
  if (!clean || typeof AudioContext === 'undefined') return { track: raw, mic, ctx: null };
  try {
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
    const src = ctx.createMediaStreamSource(mic);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 85;
    hp.Q.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.006;
    comp.release.value = 0.25;
    const gain = ctx.createGain();
    gain.gain.value = 1.4;
    const out = ctx.createMediaStreamDestination();
    out.channelCount = 1;
    src.connect(hp).connect(comp).connect(gain).connect(out);
    void ctx.resume().catch(() => undefined);
    return { track: out.stream.getAudioTracks()[0], mic, ctx };
  } catch {
    return { track: raw, mic, ctx: null };
  }
}

/** The quality that matches this screen (classroom boards: Full HD, so writing stays smooth). */
function bestQuality(board: Board): string {
  if (liteDevice()) return '1080';
  const dpr = window.devicePixelRatio || 1;
  for (const q of QUALITIES) if (Math.min(q.w / board.w, q.h / board.h) * board.w >= board.w * dpr * 0.95) return q.id;
  return '2160';
}

function chooseQuality(host: HTMLElement, board: Board): Promise<{ q: Quality; ui: boolean; clean: boolean } | null> {
  const best = bestQuality(board);
  let last = best;
  let showUI = false;
  let clean = true;
  try {
    last = localStorage.getItem(QKEY) || last;
    showUI = localStorage.getItem(UIKEY) === '1';
    clean = localStorage.getItem(NOISEKEY) !== '0';
  } catch {
    /* ignore */
  }
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'sv-back';
    back.innerHTML = `<div class="sv-box" role="dialog" aria-label="Record lesson">
      <h3>Record lesson</h3>
      <p class="sv-note">Your board and your voice are saved as a video on this device.</p>
      <div class="rq-grid">${QUALITIES.map((q) => `<button type="button" class="rq-opt ${q.id === last ? 'on' : ''}" data-q="${q.id}"><b>${q.label}</b><span>${q.sub}</span>${q.id === best ? '<i class="rq-best">Best for this screen</i>' : ''}</button>`).join('')}</div>
      <label class="rq-check"><input type="checkbox" data-clean ${clean ? 'checked' : ''}><span><b>Noise cancellation</b><small>Clear voice: removes fan and class noise, echo and hum, keeps your voice even. Turn off for a good microphone in a quiet room</small></span></label>
      <label class="rq-check"><input type="checkbox" data-ui ${showUI ? 'checked' : ''}><span><b>Show the toolbar in the video</b><small>Buttons, menus and what is selected are recorded too</small></span></label>
      <p class="sv-note small">Long lessons are fine (two hours and more): the video is written to this device while you teach. Higher quality is sharper but needs a faster device and more space.</p>
      <div class="sv-row"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary rq-start" data-go>${icon('record', 18)} Start recording</button></div>
    </div>`;
    host.appendChild(back);
    let pick = last;
    const done = (v: { q: Quality; ui: boolean; clean: boolean } | null) => {
      fadeOut(back);
      resolve(v);
    };
    back.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === back || t.closest('[data-x]')) return done(null);
      const b = t.closest('[data-q]') as HTMLElement | null;
      if (b) {
        pick = b.dataset.q!;
        back.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
      }
      if (t.closest('[data-go]')) {
        const ui = (back.querySelector('[data-ui]') as HTMLInputElement).checked;
        const cl = (back.querySelector('[data-clean]') as HTMLInputElement).checked;
        try {
          localStorage.setItem(QKEY, pick);
          localStorage.setItem(UIKEY, ui ? '1' : '0');
          localStorage.setItem(NOISEKEY, cl ? '1' : '0');
        } catch {
          /* ignore */
        }
        done({ q: QUALITIES.find((q) => q.id === pick) ?? QUALITIES[1], ui, clean: cl });
      }
    });
  });
}

export async function toggleRecording(board: Board, host: HTMLElement): Promise<void> {
  // Any failure says so on screen (in the Android app a tap on Record showed nothing at all, with no way to tell why).
  try {
    await startOrStop(board, host);
  } catch (e) {
    toast(`Recording could not start: ${(e as Error)?.message || e}`, 6000);
  }
}

async function startOrStop(board: Board, host: HTMLElement): Promise<void> {
  if (cur) return stop();
  hostEl = host;
  const missing = [typeof MediaRecorder === 'undefined' && 'video recorder', !HTMLCanvasElement.prototype.captureStream && 'screen capture'].filter(Boolean);
  if (missing.length) {
    toast(`Recording is not available on this device (no ${missing.join(', ')}). Updating "Android System WebView" from the Play Store may help.`, 7000);
    return;
  }
  const choice = await chooseQuality(host, board);
  if (!choice) return;
  const q = choice.q;
  // The board's shape, as large as fits the chosen quality.
  const k = Math.min(q.w / board.w, q.h / board.h);
  const out = document.createElement('canvas');
  out.width = Math.round((board.w * k) / 2) * 2;
  out.height = Math.round((board.h * k) / 2) * 2;
  // Draw the board itself at the video size while recording (sharp text and lines).
  board.recordPixels = out.width * out.height;
  board.resize();
  const ctx = out.getContext('2d', { alpha: false })!;
  ctx.imageSmoothingQuality = 'high';
  const ui = choice.ui ? new UIShots(host, board, out.width / board.w) : null;
  const touches = new Touches(host, board, out.width / board.w);
  // The background and the finished ink change only now and then (a line ends, a new page): they are merged once into
  // "base", so each frame while writing copies one big picture fewer.
  const base = document.createElement('canvas');
  base.width = out.width;
  base.height = out.height;
  const bctx = base.getContext('2d', { alpha: false })!;
  bctx.imageSmoothingQuality = 'high';
  let baseSeen = -1;
  const paint = () => {
    if (board.baseVersion !== baseSeen) {
      baseSeen = board.baseVersion;
      bctx.drawImage(board.bg, 0, 0, out.width, out.height);
      bctx.drawImage(board.ink, 0, 0, out.width, out.height);
    }
    ctx.drawImage(base, 0, 0);
    if (board.wetShown) ctx.drawImage(board.wet, 0, 0, out.width, out.height);
    // the last bit of the line being written (the small canvas at the pen tip)
    const tp = board.tipPlace, kx = out.width / board.w;
    if (tp) ctx.drawImage(board.tip, tp.x * kx, tp.y * kx, tp.s * kx, tp.s * kx);
    if (board.overlayShown) ctx.drawImage(board.overlay, 0, 0, out.width, out.height);
    ui?.draw(ctx);
    touches.draw(ctx);
  };
  paint();

  let mic: MediaStream | null = null;
  let voice: AudioContext | null = null;
  let voiceTrack: MediaStreamTrack | null = null;
  // never wait for ever: a microphone request that gets no answer (seen in an Android app) records without sound
  let gaveUp = false;
  try {
    const ask = voiceFor(choice.clean);
    // a late yes after giving up lets go of the microphone at once
    void ask
      .then((v) => {
        if (!gaveUp) return;
        v.mic.getTracks().forEach((t) => t.stop());
        void v.ctx?.close();
      })
      .catch(() => undefined);
    const v = await Promise.race([ask, new Promise<never>((_, no) => setTimeout(() => no(new Error('no answer')), 15000))]);
    mic = v.mic;
    voice = v.ctx;
    voiceTrack = v.track;
  } catch {
    gaveUp = true;
    toast('Microphone not allowed — recording without sound', 3500);
  }
  // Frames on demand: one is sent only when the board changed (see the loop below), so a still board is not encoded
  // 30 times a second (that made writing lag at 4K and the files huge).
  const onDemand = typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype;
  const stream = out.captureStream(onDemand ? 0 : 30);
  const vtrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  if (voiceTrack) stream.addTrack(voiceTrack);
  const type = pickType();
  let rec: MediaRecorder;
  try {
    // A key frame every 2 s: the recorder can hand over a piece every second (an MP4 piece ends only at a key frame, and
    // a still board would otherwise make none for a long time, keeping the whole video in memory).
    // a full picture every 5 s (each is the costly part of a calm board's video, and a piece of the file can only end at
    // one), the voice at 128 kb/s (clear speech; about 115 MB for 2 hours)
    rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: q.bps, audioBitsPerSecond: 128_000, videoKeyFrameIntervalDuration: 5_000 } as MediaRecorderOptions);
  } catch {
    mic?.getTracks().forEach((t) => t.stop());
    void voice?.close();
    ui?.stop();
    touches.stop();
    board.recordPixels = null;
    board.resize();
    toast('Recording is not available on this device', 4000);
    return;
  }
  const pill = document.createElement('div');
  pill.className = 'rec-pill';
  pill.innerHTML = `<i class="rec-dot"></i><b data-t>0:00</b><span class="rec-q">${q.label}</span><button class="rec-btn stop" title="Stop recording" aria-label="Stop recording"><i class="rec-square"></i>Stop</button>`;
  pill.querySelector('button')!.addEventListener('click', () => stop());
  host.appendChild(pill);

  const start = Date.now();
  const r: Rec = { rec, parts: new RecParts(start.toString(36)), mic, timer: 0, raf: 0, pill, start, type: rec.mimeType || type || 'video/webm', board, ui, touches, voice };
  void noteType(r.parts.id, r.type, start).catch(() => undefined);
  // Ask the browser to keep the stored pieces even when space runs low (no prompt in most browsers).
  void navigator.storage?.persist?.().catch(() => undefined);
  void warnIfLowSpace(q.bps);
  rec.ondataavailable = (e) => {
    if (e.data.size) r.parts.add(e.data);
  };
  rec.onstop = () => save(r);
  rec.start(1000);
  // Copy the board into the video only when something changed (at most 30 times a second); a still board sends an
  // unchanged frame twice a second, which costs almost nothing and keeps the video's clock and pieces going (the MP4
  // writer hands over a piece only every ~16 frames: at 2 a second a piece is safe on the device every ~8 s).
  let last = 0, seen = -1, seenUI = -1;
  const send = () => (vtrack.requestFrame ? vtrack.requestFrame() : undefined);
  const loop = (t: number) => {
    const moved = board.version !== seen || (ui && ui.ver !== seenUI) || touches.active;
    if (moved && t - last >= 33) {
      seen = board.version;
      if (ui) seenUI = ui.ver;
      paint();
      send();
      last = t;
    } else if (t - last >= 500) {
      // the browser sends a frame only from a canvas drawn on since the last one: copy one pixel onto itself (the
      // picture stays exactly the same, and an unchanged frame costs only a few bytes)
      ctx.drawImage(out, 0, 0, 1, 1, 0, 0, 1, 1);
      send();
      last = t;
    }
    r.raf = requestAnimationFrame(loop);
  };
  r.raf = requestAnimationFrame(loop);
  r.timer = window.setInterval(() => {
    const s = Math.floor((Date.now() - r.start) / 1000);
    (pill.querySelector('[data-t]') as HTMLElement).textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 500);
  cur = r;
  changed();
  toast(`Recording in ${q.label}…`);
}

function stop(): void {
  const r = cur;
  if (!r) return;
  cur = null;
  changed();
  cancelAnimationFrame(r.raf);
  clearInterval(r.timer);
  fadeOut(r.pill);
  if (r.rec.state !== 'inactive') r.rec.stop();
  r.mic?.getTracks().forEach((t) => t.stop());
  void r.voice?.close().catch(() => undefined);
  r.ui?.stop();
  r.touches.stop();
  // Back to the normal (lighter) drawing size.
  r.board.recordPixels = null;
  r.board.resize();
}

/** Less than about 45 minutes of video fits in the free space: say so at the start (the recording still runs). */
async function warnIfLowSpace(bps: number): Promise<void> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e?.quota) return;
    const free = e.quota - (e.usage ?? 0);
    const minutes = free / (bps / 8) / 60;
    if (minutes < 45) toast(`Little free space: about ${Math.max(1, Math.floor(minutes))} minutes of video fit. Free some space or pick a lower quality for a long lesson.`, 6000);
  } catch {
    /* unknown: just record */
  }
}

async function save(r: Rec): Promise<void> {
  let blob: Blob;
  try {
    blob = await r.parts.blob(r.type.split(';')[0]);
  } catch {
    toast('Could not put the video together', 4000);
    return;
  }
  // The video is handed over now; its pieces are removed a while later (the file is read from them while saving).
  void noteType(r.parts.id, r.type, r.start, true).catch(() => undefined);
  window.setTimeout(() => void r.parts.clear().then(() => forgetType(r.parts.id)).catch(() => undefined), 10 * 60_000);
  offerVideo(blob, r.type, new Date(r.start));
}

/** Save (or share) a finished lesson video. */
function offerVideo(blob: Blob, type: string, d: Date): void {
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  const name = `Physica Notes lesson ${d.toISOString().slice(0, 10)} ${d.getHours()}-${String(d.getMinutes()).padStart(2, '0')}.${ext}`;
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const mobile = /iPad|iPhone|Android|Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  if (!mobile || !nav.canShare?.({ files: [file] })) {
    download(blob, name);
    toast('Lesson video saved to Downloads', 3500);
    return;
  }
  // iPad / phones: sharing needs a fresh tap, so offer a Save button.
  const pill = document.createElement('div');
  pill.className = 'rec-pill ready';
  pill.innerHTML = `<b>Video ready</b><button class="rec-btn save">${icon('download', 18)}<span>Save video</span></button><button class="rec-btn round" aria-label="Close" title="Close">${icon('close', 18)}</button>`;
  const [saveBtn, closeBtn] = pill.querySelectorAll('button');
  saveBtn.addEventListener('click', () => {
    navigator.share({ files: [file], title: name }).catch(() => download(blob, name));
    pill.remove();
  });
  closeBtn.addEventListener('click', () => fadeOut(pill));
  hostEl?.appendChild(pill);
}

/**
 * A lesson recording whose pieces are still on the device because the app closed while it was recording (battery,
 * crash): offer to save it. Pieces of videos that were already saved are cleaned up quietly.
 */
export async function recoverRecordings(host: HTMLElement): Promise<void> {
  hostEl ??= host;
  let left: Awaited<ReturnType<typeof leftRecordings>>;
  try {
    left = await leftRecordings();
  } catch {
    return;
  }
  for (const l of left) {
    if (cur && cur.parts.id === l.id) continue;
    if (l.saved) {
      await clearParts(l.id).then(() => forgetType(l.id)).catch(() => undefined);
      continue;
    }
    const pill = document.createElement('div');
    pill.className = 'rec-pill ready';
    pill.innerHTML = `<b>A lesson recording was not finished</b><button class="rec-btn save">${icon('download', 18)}<span>Save video</span></button><button class="rec-btn round" aria-label="Delete it" title="Delete it">${icon('trash', 18)}</button>`;
    const [saveBtn, delBtn] = pill.querySelectorAll('button');
    saveBtn.addEventListener('click', async () => {
      fadeOut(pill);
      const blob = await leftBlob(l.id, l.type.split(';')[0]);
      await noteType(l.id, l.type, l.start, true);
      window.setTimeout(() => void clearParts(l.id).then(() => forgetType(l.id)).catch(() => undefined), 10 * 60_000);
      offerVideo(blob, l.type, new Date(l.start || Date.now()));
    });
    delBtn.addEventListener('click', () => {
      fadeOut(pill);
      void clearParts(l.id).then(() => forgetType(l.id));
    });
    host.appendChild(pill);
    return; // one at a time
  }
}

/**
 * "Show the toolbar in the video": pictures of the toolbar, menus, the
 * selection bar and panels, laid over the board in the video. A new picture
 * is taken only when they change (never while writing), so it costs nothing
 * during handwriting.
 */
class UIShots {
  /** Goes up when the pictures of the bars change (a new frame is needed). */
  ver = 0;
  private shots: { img: HTMLCanvasElement; x: number; y: number; w: number; h: number; bar: boolean }[] = [];
  private obs: MutationObserver;
  private timer = 0;
  private busy = false;
  private again = false;
  private stopped = false;

  constructor(
    private host: HTMLElement,
    private board: Board,
    private scale: number,
  ) {
    this.obs = new MutationObserver((list) => {
      // The recording bar's clock and the board canvases do not count.
      if (
        list.every(
          (m) =>
            m.attributeName === 'data-rec-shot' ||
            m.target === host ||
            (m.target as Element).closest?.('.rec-pill, #board') ||
            m.target.parentElement?.closest('.rec-pill'),
        )
      )
        return;
      this.soon();
    });
    this.obs.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    this.soon(0);
  }

  private soon(ms = 120): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.take(), ms);
  }

  private async take(): Promise<void> {
    if (this.stopped) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      const { default: html2canvas } = await import('html2canvas');
      const b = this.board.el.getBoundingClientRect();
      const els = [...this.host.querySelectorAll<HTMLElement>('.toolbar, .popover, .props, .panel, .pages-panel, .toasts .toast, .zoom-pill, .corner')].filter(
        (e) => !e.classList.contains('leaving') && !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
      );
      const next: typeof this.shots = [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || !el.offsetWidth) continue;
        // Bars are shown scaled on screen; picture them unscaled at the
        // video's sharpness, then place them exactly where they are seen.
        const onScreen = r.width / el.offsetWidth;
        el.dataset.recShot = '1';
        const img = await html2canvas(el, {
          backgroundColor: null,
          scale: this.scale * onScreen,
          logging: false,
          // Never copy the big board canvases (slow): the video has them already.
          ignoreElements: (n) => n.tagName === 'CANVAS' && !!n.closest('#board'),
          // Picture the bars at full strength; the video fades them while writing.
          onclone: (doc) => {
            const still = doc.createElement('style');
            still.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;scale:none!important}';
            doc.head.appendChild(still);
            const me = doc.querySelector<HTMLElement>('[data-rec-shot]');
            if (me) {
              me.style.transform = 'none';
              me.style.translate = 'none';
              me.style.rotate = 'none';
            }
            doc.querySelectorAll('.drawing').forEach((n) => n.classList.remove('drawing'));
            // The sliding highlight is placed by a transform the picture tool
            // gets wrong: show the same highlight on the chosen button itself.
            doc.querySelectorAll<HTMLElement>('.tb-ind').forEach((n) => (n.style.display = 'none'));
            doc.querySelectorAll<HTMLElement>('.toolbar .tb-btn.active').forEach((n) => {
              n.style.background = '#e4ecff';
              n.style.boxShadow = 'none';
              n.style.border = '1.5px solid #9db5ec';
              n.style.borderRadius = '12px';
            });
            doc.querySelectorAll<HTMLElement>('.toolbar').forEach((n) => {
              n.style.opacity = '1';
              n.style.translate = 'none';
              n.style.animation = 'none';
            });
          },
        });
        delete el.dataset.recShot;
        next.push({ img, x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height, bar: el.classList.contains('toolbar') });
      }
      if (!this.stopped) {
        this.shots = next;
        this.ver++;
      }
    } catch {
      /* a picture could not be made: the video still has the board */
      this.host.querySelectorAll<HTMLElement>('[data-rec-shot]').forEach((n) => delete n.dataset.recShot);
    } finally {
      this.busy = false;
      if (this.again) {
        this.again = false;
        this.soon();
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const k = this.scale;
    // While writing the bars fade (as on screen).
    const fade = this.host.classList.contains('drawing') ? 0.35 : 1;
    for (const s of this.shots) {
      ctx.globalAlpha = s.bar ? fade : 1;
      ctx.drawImage(s.img, s.x * k, s.y * k, s.w * k, s.h * k);
    }
    ctx.globalAlpha = 1;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.obs.disconnect();
    this.shots = [];
  }
}

/**
 * In the video only: a soft see-through circle wherever a finger, pen or
 * pressed mouse touches, so viewers can follow the teacher's hand. It fades
 * out gently after lifting.
 */
class Touches {
  private pts = new Map<number, { x: number; y: number; up: number }>();
  /** A finger is down or its circle is still fading (the video needs new frames). */
  get active(): boolean {
    return this.pts.size > 0;
  }
  private onDown = (e: PointerEvent) => this.set(e, 0);
  private onMove = (e: PointerEvent) => {
    if (this.pts.has(e.pointerId) && !this.pts.get(e.pointerId)!.up) this.set(e, 0);
  };
  private onUp = (e: PointerEvent) => {
    const p = this.pts.get(e.pointerId);
    if (p) p.up = performance.now();
  };

  constructor(
    private host: HTMLElement,
    private board: Board,
    private scale: number,
  ) {
    const o = { capture: true, passive: true } as const;
    host.addEventListener('pointerdown', this.onDown, o);
    host.addEventListener('pointermove', this.onMove, o);
    host.addEventListener('pointerup', this.onUp, o);
    host.addEventListener('pointercancel', this.onUp, o);
  }

  private set(e: PointerEvent, up: number): void {
    const b = this.board.el.getBoundingClientRect();
    this.pts.set(e.pointerId, { x: e.clientX - b.left, y: e.clientY - b.top, up });
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.pts.size) return;
    const k = this.scale, now = performance.now(), FADE = 250;
    for (const [id, p] of this.pts) {
      const a = p.up ? 1 - (now - p.up) / FADE : 1;
      if (a <= 0) {
        this.pts.delete(id);
        continue;
      }
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(p.x * k, p.y * k, 17 * k, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(128, 128, 128, 0.35)';
      ctx.fill();
      ctx.lineWidth = 1.5 * k;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  stop(): void {
    const o = { capture: true } as const;
    this.host.removeEventListener('pointerdown', this.onDown, o);
    this.host.removeEventListener('pointermove', this.onMove, o);
    this.host.removeEventListener('pointerup', this.onUp, o);
    this.host.removeEventListener('pointercancel', this.onUp, o);
    this.pts.clear();
  }
}
