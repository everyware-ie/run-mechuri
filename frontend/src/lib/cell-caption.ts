// FRD: docs/specs/frd/group-drawing.md §5 한 줄 글의 줄바꿈
// 글은 이름 아래 왼쪽에 두고, 그 칸에 실제로 그려지는 경로를 피해 줄을 나눈다.
// 화면, 쓰는 칸, 저장하는 영상이 모두 여기서 나눈 줄을 쓴다. 네이티브에서 다시 나누지 않는다.

/** 칸 너비 358을 기준으로 한 자리와 크기. 다른 너비의 칸은 비율대로 늘이거나 줄인다. */
export const CELL_BASE = 358;
export const CAPTION = { left: 14, top: 35, size: 13, line: 17 } as const;
/** 경로와 띄우는 거리와 가장 넓은 너비 */
const GAP = 10;
const MAX_WIDTH = 200;
const MAX_LINES = 3;
/** 글자 너비는 글꼴에서 읽은 값이지만 글자 사이 좁히기까지는 세지 않는다. 그만큼의 여유. */
export const CAPTION_SLACK = 2;
/** 이보다 긴 낱말만 글자 사이에서 나눈다. 한글 6자쯤이다. */
const LONG_WORD = 70;

// Pretendard Medium의 글자 너비(1000분의 1em). 0x20부터 0x7E까지. 한글은 모두 864로 같다.
const ASCII = [
  244, 273, 378, 607, 614, 895, 622, 200, 357, 357, 494, 636, 268, 438, 264, 347, 617, 448, 595, 624, 635, 606, 623, 560, 618, 623, 264, 264, 636, 636, 636, 499,
  878, 669, 625, 703, 690, 575, 559, 717, 711, 251, 525, 636, 537, 862, 715, 735, 610, 735, 616, 614, 622, 706, 669, 943, 637, 654, 609, 357, 347, 357, 450, 435,
  472, 543, 598, 541, 598, 561, 348, 589, 574, 231, 231, 530, 231, 849, 570, 574, 589, 589, 363, 510, 350, 567, 540, 791, 525, 540, 524, 357, 322, 357, 636,
];
function charWidth(c: string): number {
  const code = c.codePointAt(0) ?? 0;
  if (code >= 0x20 && code <= 0x7e) return ASCII[code - 0x20];
  if (code >= 0xac00 && code <= 0xd7a3) return 864;
  if (code >= 0x3130 && code <= 0x318f) return 864;
  // 이모지처럼 글꼴에 없는 글자는 넉넉하게 본다
  return code > 0x2000 ? 1250 : 900;
}
/** 칸 너비 358일 때의 글 너비 */
export const textWidth = (text: string) => [...text].reduce((sum, c) => sum + charWidth(c), 0) * CAPTION.size / 1000;

type Pt = { x: number; y: number };
export type CaptionLines = {
  lines: string[];
  /** 가장 긴 줄의 너비(칸 너비 358 기준) */
  width: number;
  /** 한 줄일 때 경로까지 남는 너비. 쓰는 칸을 이만큼 넓게 두면 한 줄이 넘칠 때만 줄이 나뉜다 */
  room: number;
  /** 낱말 중간에서 나눴다 */
  cut: boolean;
};

/** 이름 아래 n줄이 놓일 높이에서 경로의 왼쪽 끝까지 남는 너비 */
function freeWidth(n: number, route: Pt[]): number {
  const top = CAPTION.top - 5, bottom = CAPTION.top + n * CAPTION.line + 8;
  let left = Infinity;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    for (let k = 0; k <= 6; k++) {
      const y = a.y + (b.y - a.y) * k / 6;
      if (y > top && y < bottom) left = Math.min(left, a.x + (b.x - a.x) * k / 6);
    }
  }
  return Math.min(MAX_WIDTH, left - CAPTION.left - GAP);
}

/** 나누는 단위. glue는 앞 단위와 띄어 쓰는지 */
type Item = { text: string; glue: boolean };
type Split = { lines: string[]; width: number };

/**
 * 글을 n줄로 나누는 방법 가운데 줄 길이가 가장 고른 것. 한 글자만 남는 줄은 피한다.
 * 쓰는 칸은 이 너비로 두고 iOS가 줄을 나누게 하므로, iOS가 같은 자리에서 나눌 방법만 고른다.
 */
function split(items: Item[], n: number): Split | null {
  if (items.length < n) return null;
  let best: (Split & { cost: number }) | null = null;
  const take = (from: number, left: number, cuts: number[]) => {
    if (left > 1) {
      for (let j = from + 1; j <= items.length - left + 1; j++) take(j, left - 1, [...cuts, j]);
      return;
    }
    const edges = [0, ...cuts, items.length];
    const lines = edges.slice(1).map((end, i) => items.slice(edges[i], end).map((x, k) => (k && x.glue ? ' ' : '') + x.text).join(''));
    const widths = lines.map(textWidth);
    const width = Math.max(...widths);
    const sameAsWrapping = cuts.every((c, i) => widths[i] + textWidth((items[c].glue ? ' ' : '') + items[c].text) > width + CAPTION_SLACK);
    if (!sameAsWrapping) return;
    const cost = width + lines.filter((l) => [...l].length < 2).length * 14 + widths.reduce((s, w) => s + (width - w) ** 2, 0) * 0.002;
    if (!best || cost < best.cost) best = { cost, width, lines };
  };
  take(0, n, []);
  return best;
}

/** 경로를 피해 들어가는 가장 적은 줄 수. 모두 넘치면 경로와 가장 적게 겹치는 방법 */
function fit(items: Item[], route: Pt[]): Split & { over: number } {
  let best: (Split & { over: number }) | null = null;
  for (let n = 1; n <= MAX_LINES; n++) {
    const s = split(items, n);
    if (!s) continue;
    const over = s.width - freeWidth(n, route);
    if (over <= 0) return { ...s, over };
    if (!best || over < best.over - 3) best = { ...s, over };
  }
  return best!;
}

/** route는 칸 너비를 358로 봤을 때의 경로 좌표(칸 왼쪽 위가 0)다. 다 그려진 경로를 넣는다. */
export function captionLines(text: string, route: Pt[]): CaptionLines {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const room = freeWidth(1, route);
  if (words.length === 0) return { lines: [], width: 0, room, cut: false };
  const whole = fit(words.map((w) => ({ text: w, glue: true })), route);
  if (whole.over <= 0) return { lines: whole.lines, width: whole.width, room, cut: false };
  // 띄어쓰기로 안 되면 긴 낱말만 글자 사이에서 나눈다
  const pieces = words.flatMap((w) => (textWidth(w) > LONG_WORD
    ? [...w].map((c, i) => ({ text: c, glue: i === 0 })) : [{ text: w, glue: true }]));
  if (pieces.length > words.length) {
    const cut = fit(pieces, route);
    if (cut.over < whole.over - 6) return { lines: cut.lines, width: cut.width, room, cut: true };
  }
  return { lines: whole.lines, width: whole.width, room, cut: false };
}

/** 쓰는 동안의 글. 줄바꿈은 띄어쓰기로 바꾸고, 길이를 자를 때 이모지를 반으로 자르지 않는다. */
export function cleanCaption(text: string, max: number): string {
  const one = text.replace(/\s*\n\s*/g, ' ').slice(0, max);
  const last = one.charCodeAt(one.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? one.slice(0, -1) : one;
}
