/**
 * Square share images (#209): league standings and a prediction, drawn on a
 * canvas so they work without the backend. Every image carries the brand,
 * pitwall.guru and the "unofficial" line, and no third-party marks.
 */

export interface ShareRow {
  rank: number;
  label: string;
  /** Right-aligned value, e.g. "128 pts". Omitted for predictions. */
  value?: string;
  highlight?: boolean;
}

export interface ShareCard {
  /** Small line above the title, e.g. the league name. */
  eyebrow: string;
  title: string;
  rows: ShareRow[];
}

const SIZE = 1080;
const RED = "#E8002D";
const BG = "#0D0F11";
const SURFACE = "#1A1A1A";
const TEXT = "#FFFFFF";
const MUTED = "#9CA3AF";
const FONT =
  "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
export const MAX_ROWS = 10;

/** Cuts text with an ellipsis so it fits maxWidth. */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth)
    s = s.slice(0, -1);
  return `${s}…`;
}

export function drawShareCard(
  canvas: HTMLCanvasElement,
  card: ShareCard,
): void {
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  const pad = 72;

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = RED;
  ctx.fillRect(0, 0, SIZE, 12);

  // Brand
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 40px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("Pitwall", pad, 104);
  const brandWidth = ctx.measureText("Pitwall ").width;
  ctx.fillStyle = RED;
  ctx.fillText("Guru", pad + brandWidth, 104);

  // Eyebrow and title
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(fit(ctx, card.eyebrow, SIZE - 2 * pad), pad, 172);
  ctx.font = `800 54px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(fit(ctx, card.title, SIZE - 2 * pad), pad, 238);

  // Rows
  const rows = card.rows.slice(0, MAX_ROWS + 1);
  const top = 284;
  const bottom = SIZE - 150;
  const gap = 8;
  const rowH = Math.min(
    64,
    (bottom - top - gap * (rows.length - 1)) / Math.max(rows.length, 1),
  );
  rows.forEach((row, i) => {
    const y = top + i * (rowH + gap);
    ctx.fillStyle = row.highlight ? "rgba(232, 0, 45, 0.22)" : SURFACE;
    ctx.beginPath();
    ctx.roundRect(pad, y, SIZE - 2 * pad, rowH, 12);
    ctx.fill();

    const mid = y + rowH / 2 + 11;
    ctx.font = `800 32px ${FONT}`;
    ctx.fillStyle = row.rank <= 3 ? RED : MUTED;
    ctx.textAlign = "right";
    ctx.fillText(String(row.rank), pad + 64, mid);

    ctx.textAlign = "right";
    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = TEXT;
    const valueWidth = row.value ? ctx.measureText(row.value).width + 24 : 0;
    if (row.value) ctx.fillText(row.value, SIZE - pad - 24, mid);

    ctx.textAlign = "left";
    ctx.font = `${row.highlight ? 800 : 600} 30px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(
      fit(ctx, row.label, SIZE - 2 * pad - 112 - valueWidth - 24),
      pad + 92,
      mid,
    );
  });

  // Footer
  ctx.textAlign = "left";
  ctx.font = `700 30px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("pitwall.guru", pad, SIZE - 84);
  ctx.font = `400 20px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(
    "Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.",
    pad,
    SIZE - 48,
    SIZE - 2 * pad,
  );
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not create the image"))),
      "image/png",
    ),
  );
}

/** A file-system friendly name, e.g. "pitwall-guru-my-league.png". */
export function shareFileName(part: string): string {
  const slug = part
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `pitwall-guru${slug ? `-${slug}` : ""}.png`;
}

/** Race names on images and share texts leave out "Grand Prix" (a protected term): "Bahrain". */
export function raceLabel(name: string): string {
  return name.replace(/\s*grand prix\s*/i, ' ').replace(/\s+/g, ' ').trim() || name
}

/** Draws the card into a PNG file. Build it before the click so sharing keeps the user's gesture. */
export async function prepareShareFile(card: ShareCard, fileName: string): Promise<File> {
  if (document.fonts?.ready) await document.fonts.ready
  const canvas = document.createElement('canvas')
  drawShareCard(canvas, card)
  const blob = await toBlob(canvas)
  return new File([blob], fileName, { type: 'image/png' })
}

/**
 * Opens the share sheet with the image where the browser can share files,
 * otherwise downloads it. Call it straight from the click handler, with no
 * await before it: Safari refuses navigator.share once the gesture has passed.
 */
export async function shareFile(
  file: File,
  title: string,
  text: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // Other share errors fall through to a download.
    }
  }

  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}

/** Standings rows: the top ten, plus the current user's row when they rank lower. */
export function standingsRows(
  standings: { userId: string; rank: number; totalPoints: number }[],
  nameFor: (userId: string) => string,
  currentUserId: string | undefined,
): ShareRow[] {
  const toRow = (s: (typeof standings)[number]): ShareRow => ({
    rank: s.rank,
    label: nameFor(s.userId),
    value: `${s.totalPoints} pts`,
    highlight: s.userId === currentUserId,
  });
  const top = standings.slice(0, MAX_ROWS).map(toRow);
  const me = standings.slice(MAX_ROWS).find((s) => s.userId === currentUserId);
  return me ? [...top, toRow(me)] : top;
}
