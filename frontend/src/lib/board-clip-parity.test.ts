import { readFileSync } from 'fs';
import { join } from 'path';

import { MARK, SEAT } from '@/components/board-poster';
import { NAME } from '@/components/cell-face';
import { CAPTION, CELL_BASE } from '@/lib/cell-caption';

// FRD: docs/specs/frd/group-drawing.md §9 "미리보기와 저장한 영상의 모습이 같아야 한다"
// 미리보기(앱)와 저장하는 파일(네이티브)이 같은 자리와 크기를 쓰는지 본다.
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/components/board-cell', () => ({ RunFace: () => null }));
jest.mock('@/components/cell-route', () => ({ CellRoute: () => null }));

const swift = readFileSync(join(__dirname, '../../modules/route-renderer/ios/BoardClip.swift'), 'utf8');
const spec = Object.fromEntries([...swift.slice(swift.indexOf('enum BoardCellSpec'), swift.indexOf('enum BoardClip {')).matchAll(/static let (\w+): CGFloat = ([\d.]+)/g)]
  .map(([, key, value]) => [key, Number(value)]));
const face = readFileSync(join(__dirname, '../components/cell-face.tsx'), 'utf8');

it('칸 안의 자리와 글자 크기가 같다', () => {
  expect(spec).toMatchObject({
    base: CELL_BASE, left: CAPTION.left, nameTop: NAME.top, nameSize: NAME.size, nameLine: NAME.line,
    captionTop: CAPTION.top, captionSize: CAPTION.size, captionLine: CAPTION.line,
    seatNameSize: SEAT.nameSize, seatNameLine: SEAT.nameLine, seatTextSize: SEAT.textSize, seatTextLine: SEAT.textLine, seatBorder: SEAT.border,
    markRight: MARK.right, markTop: MARK.top, markSize: MARK.size, markLine: MARK.line, markOpacity: MARK.opacity,
  });
});

it('거리와 시간, 어두운 막도 같다', () => {
  expect(face).toContain(`bottom: ${spec.statBottom} * u`);
  expect(face).toContain(`fontSize: ${spec.subSize} * u, lineHeight: ${spec.subLine} * u`);
  expect(face).toContain(`fontSize: ${spec.distanceSize} * u, lineHeight: ${spec.distanceLine} * u`);
  expect(face).toContain(`fontSize: ${spec.unitSize} * u`);
  expect(face).toContain(`textShadowRadius: ${spec.shadowBlur} * u`);
  expect(face).toContain(`rgba(11,13,16,${spec.dim})`);
});
