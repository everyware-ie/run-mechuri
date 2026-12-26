import { CAPTION, captionLines, cleanCaption, textWidth } from './cell-caption';

// FRD §5 한 줄 글의 줄바꿈. 칸은 358×159다
const circle = (r: number, cx = 179, cy = 79.5) => Array.from({ length: 73 }, (_, i) => {
  const a = i / 72 * Math.PI * 2;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
});
const MID = circle(62);
const BIG = circle(78);
/** 글이 놓인 자리에서 경로까지 가장 가까운 거리 */
const clearance = (lines: string[], route: { x: number; y: number }[]) => {
  const bottom = CAPTION.top + lines.length * CAPTION.line;
  const near = route.filter((p) => p.y > CAPTION.top && p.y < bottom).map((p) => p.x);
  return Math.min(...near) - CAPTION.left - Math.max(...lines.map(textWidth));
};

describe('한 줄 글의 줄바꿈', () => {
  test('비어 있으면 줄이 없다', () => {
    expect(captionLines('', MID).lines).toEqual([]);
    expect(captionLines('   ', MID).lines).toEqual([]);
  });

  test('들어가면 한 줄로 둔다', () => {
    expect(captionLines('오늘도 한 바퀴', MID).lines).toEqual(['오늘도 한 바퀴']);
    expect(captionLines('비 온 뒤라 공기가 좋았던', []).lines).toEqual(['비 온 뒤라 공기가 좋았던']);
  });

  test('길면 경로와 10 이상 띄우고 띄어쓰기에서만 나눈다', () => {
    const text = '비 온 뒤라 공기가 좋았던 아침';
    const { lines, cut } = captionLines(text, MID);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(' ')).toBe(text);
    expect(cut).toBe(false);
    expect(clearance(lines, MID)).toBeGreaterThanOrEqual(10);
  });

  test('경로가 커지면 줄이 늘거나 짧아진다', () => {
    const text = '퇴근하고 한강 한 바퀴';
    const small = captionLines(text, circle(48)), big = captionLines(text, BIG);
    expect(big.width).toBeLessThanOrEqual(small.width);
    expect(big.lines.length).toBeGreaterThanOrEqual(small.lines.length);
  });

  test('띄어쓰기로 안 되면 긴 낱말만 글자 사이에서 나눈다', () => {
    const { lines, cut } = captionLines('오늘은정말로행복한달리기였다', MID);
    expect(cut).toBe(true);
    expect(lines.join('')).toBe('오늘은정말로행복한달리기였다');
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.every((l) => [...l].length > 1)).toBe(true);
  });

  test('그래도 넘치면 글을 줄이거나 자르지 않고 가장 덜 겹치게 둔다', () => {
    const wall = [{ x: 60, y: 0 }, { x: 60, y: 159 }];
    const text = '스무글자를꽉채운아주아주아주긴글이에요';
    expect(captionLines(text, wall).lines.join('')).toBe(text);
    expect(captionLines(text, wall).lines).toHaveLength(3);
  });

  test('띄어쓰기가 여럿이어도 하나로 보고, 이모지를 반으로 나누지 않는다', () => {
    expect(captionLines('한강  러닝', []).lines).toEqual(['한강 러닝']);
    const { lines } = captionLines('👟👟👟👟👟👟👟👟👟👟', MID);
    expect(lines.join('')).toBe('👟👟👟👟👟👟👟👟👟👟');
    expect(lines.every((l) => !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(l))).toBe(true);
  });

  test('나눈 너비로 두면 앞에서부터 채워도 같은 자리에서 나뉜다(쓰는 칸과 보이는 칸이 같다)', () => {
    const wrap = (text: string, width: number) => text.split(' ').reduce<string[]>((out, w) => {
      const now = out[out.length - 1];
      if (now !== undefined && textWidth(`${now} ${w}`) <= width) out[out.length - 1] = `${now} ${w}`;
      else out.push(w);
      return out;
    }, []);
    for (const text of ['비 온 뒤라 공기가 좋았던 아침', '첫 10K! 다음은 하프 가자', 'Good run by the river!', '아침 일찍 나가서 뛰고 옴', '한 바퀴 더 뛸 걸 그랬나 봐']) {
      for (const route of [circle(48), MID, BIG]) {
        const { lines, width, cut } = captionLines(text, route);
        if (!cut) expect(wrap(text, width + 2)).toEqual(lines);
      }
    }
  });
});

test('쓰는 동안 줄바꿈은 띄어쓰기가 되고, 자를 때 이모지가 깨지지 않는다', () => {
  expect(cleanCaption('한강\n러닝', 20)).toBe('한강 러닝');
  expect(cleanCaption('가'.repeat(25), 20)).toHaveLength(20);
  expect(cleanCaption(`${'가'.repeat(19)}👟`, 20)).toBe('가'.repeat(19));
});
