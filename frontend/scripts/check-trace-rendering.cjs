// 실제 TraceRouteLayer를 Skia의 headless 렌더러로 그려 배경/점/틈을 검증한다.
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const React = require('react');
const ts = require('typescript');
const headless = require('@shopify/react-native-skia/lib/commonjs/headless');
const root = path.resolve(__dirname, '..');
async function main() {
  const wasm = path.dirname(require.resolve('canvaskit-wasm/bin/full/canvaskit.js'));
  global.CanvasKit = await require('canvaskit-wasm/bin/full/canvaskit.js')({ locateFile: f => path.join(wasm, f) });
  const { Skia } = headless.getSkiaExports();
  function load(file) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const code = ts.transpile(source, { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(id => {
      if (id === '@shopify/react-native-skia') return { ...headless, Skia };
      if (id === '@/lib/trace-style') return load('src/lib/trace-style.ts');
      return require(id);
    }, module, module.exports);
    return module.exports;
  }
  const { TraceRouteLayer } = load('src/components/trace-route-layer.tsx');
  let count = 0;
  for (const scale of [0.5, 1, 2]) for (const widthScale of [0.5, 1, 2]) for (const end of [0, 0.3, 1]) {
    const line = Skia.PathBuilder.Make().moveTo(100, 100).lineTo(500, 100).detach();
    const element = React.createElement(React.Fragment, null,
      React.createElement(headless.Fill, { color: '#2478A0' }),
      React.createElement(headless.Group, { transform: [{ scale }] },
        React.createElement(TraceRouteLayer, { path: line, startPoint: { x: 100, y: 100 }, color: '#FFF3EC', widthScale, end })));
    const result = await headless.drawOffscreen(headless.makeOffscreenSurface(1100, 450), element);
    const pixels = result.readPixels();
    const pixel = (x, y) => Array.from(pixels.slice((Math.floor(y) * 1100 + Math.floor(x)) * 4, (Math.floor(y) * 1100 + Math.floor(x)) * 4 + 4));
    assert.deepEqual(pixel(100 * scale, 100 * scale), [255, 243, 236, 255], '점은 경로 색');
    assert.deepEqual(pixel((100 + 16.5 * widthScale) * scale, 100 * scale), [36, 120, 160, 255], '틈은 배경 색');
    if (end > 0) assert.deepEqual(pixel((100 + 30 * widthScale) * scale, 100 * scale), [255, 243, 236, 255], '틈 밖 경로 유지');
    count++;
  }
  if (process.argv[2]) {
    const line = Skia.PathBuilder.Make().moveTo(460, 120).lineTo(380, 155).lineTo(250, 190).lineTo(160, 250).lineTo(80, 280).detach();
    const el = React.createElement(React.Fragment, null, React.createElement(headless.Fill, { color: '#9baeb6' }),
      React.createElement(TraceRouteLayer, { path: line, startPoint: { x: 460, y: 120 }, color: '#FFF3EC', widthScale: 1 }));
    const result = await headless.drawOffscreen(headless.makeOffscreenSurface(600, 360), el);
    fs.writeFileSync(process.argv[2], result.encodeToBytes());
  }
  console.log(`Trace Skia pixel checks passed: ${count} scale/width/progress combinations`);
}
main().catch(e => { console.error(e); process.exit(1); });
