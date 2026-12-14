import { readFileSync } from 'fs';
import { join } from 'path';
import { TRACE } from './trace-style';
import { LIGHT_RUNNER } from './light-runner';
import { SEGMENT_LIGHT } from './segment-lighting';

// 미리보기(TS)와 영상(Swift, PresetSpecs.swift)은 같은 이름, 같은 값의 수치를 쓴다.
// 한쪽만 바꾸면 미리보기와 저장 영상의 연출이 달라지므로 여기서 막는다.
const swift = readFileSync(join(__dirname, '../../modules/route-renderer/ios/PresetSpecs.swift'), 'utf8');

function swiftConstants(enumName: string): Record<string, number | string> {
  const start = swift.indexOf(`enum ${enumName} {`);
  if (start < 0) throw new Error(`${enumName} not found`);
  const end = swift.indexOf('\n}\n', start);
  const body = swift.slice(start, end);
  const values: Record<string, number | string> = {};
  for (const match of body.matchAll(/static let (\w+)(?::\s*\w+)?\s*=\s*(.+)$/gm)) {
    const raw = match[2].trim();
    values[match[1]] = raw.startsWith('"') ? raw.slice(1, -1) : Number(raw);
  }
  return values;
}

describe.each([
  ['TraceSpec', TRACE],
  ['LightRunnerSpec', LIGHT_RUNNER],
  ['SegmentLightSpec', SEGMENT_LIGHT],
] as const)('%s', (enumName, ts) => {
  const constants = swiftConstants(enumName);

  test('Swift와 TS가 같은 이름의 수치를 가진다', () => {
    expect(Object.keys(constants).sort()).toEqual(Object.keys(ts).sort());
  });

  test('값이 같다', () => {
    for (const [key, value] of Object.entries(ts)) expect([key, constants[key]]).toEqual([key, value]);
  });
});
