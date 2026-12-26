// 카카오톡 초대 카드에 넣는 그림을 만든다. FRD: docs/specs/frd/group-drawing.md §3 보내는 것
// 앱의 R, U, N 샘플(src/components/runaries-art.tsx)과 같은 글자, 배경, 선을 쓴다. 그쪽을 바꾸면 다시 돌린다.
//   node scripts/make-invite-card.cjs
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const art = read('src/components/runaries-art.tsx');
const images = [...read('src/constants/drawing-backgrounds.ts').matchAll(/image: require\('\.\.\/\.\.\/(assets\/[^']+)'\)/g)].map((m) => m[1]);
const glyph = (letter) => art.match(new RegExp(`\\b${letter}: '([^']+)'`))[1];
const rows = [...art.match(/RUN_SAMPLE: Sample\[\] = \[([\s\S]*?)\];/)[1].matchAll(/word: '(\w)', background: (\d+), neon: (true|false)/g)]
  .map(([, letter, background, neon]) => ({ d: glyph(letter), image: images[Number(background)], neon: neon === 'true' }));
if (rows.length !== 3) throw new Error('샘플 그림을 읽지 못했습니다');

const WIDTH = 1200, HEIGHT = 900, GAP = 3;

require('canvaskit-wasm')({ locateFile: (file) => path.join(root, 'node_modules/canvaskit-wasm/bin', file) }).then((CK) => {
  const surface = CK.MakeSurface(WIDTH, HEIGHT);
  const canvas = surface.getCanvas();
  canvas.clear(CK.parseColorString('#0B0D10'));
  const h = (HEIGHT - GAP * (rows.length - 1)) / rows.length;
  rows.forEach((row, i) => {
    const top = i * (h + GAP);
    canvas.save();
    canvas.clipRect(CK.LTRBRect(0, top, WIDTH, top + h), CK.ClipOp.Intersect, true);
    const image = CK.MakeImageFromEncoded(fs.readFileSync(path.join(root, row.image)));
    const scale = Math.max(WIDTH / image.width(), h / image.height());
    const w = WIDTH / scale, crop = h / scale;
    const dim = new CK.Paint();
    dim.setAlphaf(0.6);
    canvas.drawImageRectCubic(image, CK.XYWHRect((image.width() - w) / 2, (image.height() - crop) / 2, w, crop),
      CK.LTRBRect(0, top, WIDTH, top + h), 1 / 3, 1 / 3, dim);
    // 글자는 60×30 칸의 가운데가 (30, 15)이고, 그 칸이 줄 높이의 62%다(LetterRow와 같다)
    const size = (h * 0.62) / 30;
    canvas.translate(WIDTH / 2, top + h / 2);
    canvas.scale(size, size);
    canvas.translate(-30, -15);
    const line = CK.Path.MakeFromSVGString(row.d);
    const stroke = (color, alpha, width) => {
      const paint = new CK.Paint();
      paint.setAntiAlias(true);
      paint.setStyle(CK.PaintStyle.Stroke);
      paint.setStrokeCap(CK.StrokeCap.Round);
      paint.setStrokeJoin(CK.StrokeJoin.Round);
      paint.setColor(CK.parseColorString(color));
      paint.setAlphaf(alpha);
      paint.setStrokeWidth(width);
      canvas.drawPath(line, paint);
    };
    if (row.neon) { stroke('#FF5A2B', 0.35, 5.4); stroke('#FF5A2B', 0.7, 3.24); }
    stroke('#FFFFFF', 1, 1.71);
    canvas.restore();
  });
  // canvaskit은 PNG만 쓴다. 보낼 때마다 카카오 서버에 올리므로 macOS의 sips로 JPEG로 줄인다
  const png = path.join(os.tmpdir(), 'runary-invite-card.png');
  const out = path.join(root, 'assets/images/invite-card.jpg');
  fs.writeFileSync(png, surface.makeImageSnapshot().encodeToBytes());
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '85', png, '--out', out], { stdio: 'ignore' });
  fs.unlinkSync(png);
  console.log(`${path.relative(root, out)} ${WIDTH}x${HEIGHT} ${Math.round(fs.statSync(out).size / 1024)}KB`);
});
