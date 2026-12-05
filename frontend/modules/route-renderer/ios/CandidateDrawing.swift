import CoreGraphics
import CoreText
import Foundation

// 새 프리셋 후보(탐색용, 2026-12-02)의 영상 그리기. src/lib/candidate-drawing.ts(시안 함수를 옮긴 것)를 줄마다 그대로 옮겼다.
// 미리보기와 같은 그림이 나오도록 함수 이름, 순서, 수치를 바꾸지 않는다. 고칠 때는 두 파일을 함께 고친다.
// 그리기 함수가 쓰는 브라우저 캔버스 함수(beginPath, arc, fill, fillText 등)는 CandidateCanvas가 CoreGraphics 위에 맞춘다.
// 합성 규칙은 미리보기(preset-candidates.tsx)와 같다. 빛 번짐(그러데이션)은 가산, 선과 점은 보통 합성이고
// 머리 가까이의 짧은 빛(additive)만 선을 가산으로 그린다.
// UIKit 없이 CoreGraphics와 CoreText만 써서 맥에서도 같은 코드로 비교 그림을 만들 수 있다.

enum CandidatePreset: String, CaseIterable {
  case sparkParticles = "spark-particles"
  case footprintGlow = "footprint-glow"
  case paceWidth = "pace-width"
  case sparkleCursor = "sparkle-cursor"
  case pixelLine = "pixel-line"
  case runwayLights = "runway-lights"
  case quailRunner = "quail-runner"
  case neonJoints = "neon-joints"
  case neonAlternate = "neon-alternate"

  /// 완주 뒤 움직임이 끝나는 시각(초). 그 뒤 장면은 그대로라 영상은 그 장면을 반복한다. nil이면 끝까지 움직인다.
  var endingSeconds: Double? {
    switch self {
    case .sparkParticles: return 1.2      // 끝점 불티(수명 1.1초, 시작 0~0.08초 늦음)
    case .footprintGlow: return 1.1       // 되짚는 물결
    case .paceWidth: return 0
    case .sparkleCursor: return nil       // 반짝이가 계속 깜빡임
    case .pixelLine: return 0.8           // 깜빡임
    case .runwayLights: return 1.5        // 완주 빛 달리기(0.15초 늦게, 1.1초, 0.25초 꼬리)
    case .quailRunner: return nil         // 하트가 계속 흔들림
    case .neonJoints, .neonAlternate: return 1.2  // 글자가 작아지는 시각
    }
  }
}

/// 시안의 rgba(): 색은 정수로 반올림하고 불투명도는 소수 넷째 자리까지(0~1).
struct CandidateColor {
  var r: Double, g: Double, b: Double, a: Double
  static let white = CandidateColor(r: 1, g: 1, b: 1, a: 1)
}

func candidateRGBA(_ c: [Double], _ a: Double) -> CandidateColor {
  func round255(_ v: Double) -> Double { (v + 0.5).rounded(.down) / 255 }
  let alpha = (max(0, min(1, a)) * 10000).rounded() / 10000
  return CandidateColor(r: round255(c[0]), g: round255(c[1]), b: round255(c[2]), a: alpha)
}

func candidateHex(_ hex: String) -> [Double] {
  let value = UInt32(hex.dropFirst(), radix: 16) ?? 0xFFFFFF
  return [Double((value >> 16) & 255), Double((value >> 8) & 255), Double(value & 255)]
}

struct CandidateGeo {
  let P: [CGPoint]
  let C: [Double]
  let L: Double

  init(points: [CGPoint]) {
    P = points
    var cumulative: [Double] = [0]
    for i in 1..<max(1, points.count) {
      cumulative.append(cumulative[i - 1] + Double(hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)))
    }
    C = cumulative
    L = cumulative.last ?? 0
  }

  func idx(_ d: Double) -> Int {
    var lo = 0, hi = C.count - 1
    while lo < hi - 1 { let m = (lo + hi) >> 1; if C[m] <= d { lo = m } else { hi = m } }
    return lo
  }

  func at(_ distance: Double) -> (Double, Double) {
    let d = max(0, min(L, distance))
    let i = idx(d)
    let span = C[i + 1] - C[i]
    let seg = span == 0 ? 1 : span
    let t = (d - C[i]) / seg
    let x = Double(P[i].x) + Double(P[i + 1].x - P[i].x) * t
    let y = Double(P[i].y) + Double(P[i + 1].y - P[i].y) * t
    return (x, y)
  }

  /// 시안의 path(): d0~d1 구간을 지금 경로에 더한다.
  func trace(_ ctx: CandidateCanvas, _ from: Double, _ to: Double) -> Bool {
    let d0 = max(0, from), d1 = min(L, to)
    if d1 <= d0 { return false }
    let a = at(d0)
    ctx.moveTo(a.0, a.1)
    var i = idx(d0) + 1
    while i < P.count && C[i] < d1 { ctx.lineTo(Double(P[i].x), Double(P[i].y)); i += 1 }
    let b = at(d1)
    ctx.lineTo(b.0, b.1)
    return true
  }
}

struct CandidatePixelCell {
  let i: Int, j: Int
  var a: Double, r: Double
}

struct CandidatePixelCells {
  let cell: Int
  let list: [CandidatePixelCell]
}

struct CandidateEnv {
  var DRAW: Double
  /// 구간 경계(경로 비율). 마지막은 1.
  var BOUNDS: [Double]
  /// 마지막을 뺀 경계의 거리 글자.
  var LABELS: [String]
  var line: [Double], glow: [Double], core: [Double]
  /// 오렌지, 민트, 하늘, 분홍, 보라
  var PAL: [[Double]]
  var ws: Double
  var pace: [Double]
  var px: CandidatePixelCells?
  var LREF: Double

  /// 시안 예시 경로의 길이(1080×1920 캔버스). candidate-drawing.ts LREF_PX와 같다.
  static let lrefPx: Double = 2016
  /// 반짝이와 픽셀 표식에 쓰는 앱 기본 팔레트 다섯 색(preset-candidates.ts CANDIDATE_PASTELS).
  static let pastels: [[Double]] = ["#FF985C", "#8EF0CE", "#8ECFFF", "#FFADD5", "#C5AEFF"].map(candidateHex)
}

// MARK: - 캔버스

/// 브라우저 캔버스(CanvasRenderingContext2D) 중 후보 그리기가 쓰는 것만 CoreGraphics 위에 같은 이름으로 맞춘다.
/// 좌표계는 위가 0인 캔버스 좌표다(UIGraphicsImageRenderer의 기본 좌표계와 같음).
final class CandidateCanvas {
  enum Fill {
    case color(CandidateColor)
    case radial(x: Double, y: Double, r: Double, stops: [(Double, CandidateColor)])
  }

  private struct State {
    var fill: Fill = .color(CandidateColor(r: 0, g: 0, b: 0, a: 1))
    var stroke = CandidateColor(r: 0, g: 0, b: 0, a: 1)
    var lineWidth: Double = 1
    var lineCap: CGLineCap = .butt
    var lineJoin: CGLineJoin = .miter
    var lighter = false
    var additive = false
    var shadowColor = CandidateColor(r: 0, g: 0, b: 0, a: 0)
    var shadowBlur: Double = 0
    var fontSize: Double = 10
    var scale: Double = 1
  }

  /// 캔버스의 shadowBlur를 CoreGraphics 그림자 흐림 값으로 바꾸는 비율(맥 비교 그림으로 맞춤).
  static var shadowBlurFactor: Double = 1

  let cg: CGContext
  private let fontName: String
  private let baseScale: Double
  private let space = CGColorSpace(name: CGColorSpace.sRGB)!
  private var state = State()
  private var stack: [State] = []
  private var path = CGMutablePath()
  private var fonts: [Double: CTFont] = [:]

  /// baseScale: 컨텍스트가 처음부터 가진 배율(UIGraphicsImageRenderer의 format.scale). 그림자 흐림은 이 배율이 이미 곱해진
  /// 공간에서 정해지므로 빼고 계산한다(2026-12-04 시뮬레이터 영상에서 메추리 빛이 세 배 넓게 번진 것을 보고 고침).
  init(_ cg: CGContext, fontName: String, baseScale: Double = 1) {
    self.cg = cg
    self.fontName = fontName
    self.baseScale = baseScale
  }

  var fillStyle: Fill { get { state.fill } set { state.fill = newValue } }
  var fillColor: CandidateColor { get { if case .color(let c) = state.fill { return c }; return CandidateColor.white } set { state.fill = .color(newValue) } }
  var strokeStyle: CandidateColor { get { state.stroke } set { state.stroke = newValue } }
  var lineWidth: Double { get { state.lineWidth } set { state.lineWidth = newValue } }
  var lineCap: CGLineCap { get { state.lineCap } set { state.lineCap = newValue } }
  var lineJoin: CGLineJoin { get { state.lineJoin } set { state.lineJoin = newValue } }
  /// globalCompositeOperation = 'lighter'
  var lighter: Bool { get { state.lighter } set { state.lighter = newValue } }
  var additive: Bool { get { state.additive } set { state.additive = newValue } }
  var shadowColor: CandidateColor { get { state.shadowColor } set { state.shadowColor = newValue } }
  var shadowBlur: Double { get { state.shadowBlur } set { state.shadowBlur = newValue } }
  var fontSize: Double { get { state.fontSize } set { state.fontSize = newValue } }

  private func color(_ c: CandidateColor) -> CGColor {
    CGColor(colorSpace: space, components: [CGFloat(c.r), CGFloat(c.g), CGFloat(c.b), CGFloat(c.a)])!
  }

  func save() { stack.append(state); cg.saveGState() }
  func restore() { if let previous = stack.popLast() { state = previous }; cg.restoreGState() }
  func translate(_ x: Double, _ y: Double) { cg.translateBy(x: CGFloat(x), y: CGFloat(y)) }
  func scale(_ x: Double, _ y: Double) { cg.scaleBy(x: CGFloat(x), y: CGFloat(y)); state.scale *= sqrt(abs(x * y)) }
  func rotate(_ radians: Double) { cg.rotate(by: CGFloat(radians)) }

  func beginPath() { path = CGMutablePath() }
  func moveTo(_ x: Double, _ y: Double) { path.move(to: CGPoint(x: x, y: y)) }
  func lineTo(_ x: Double, _ y: Double) {
    if path.isEmpty { path.move(to: CGPoint(x: x, y: y)) } else { path.addLine(to: CGPoint(x: x, y: y)) }
  }
  func quadraticCurveTo(_ cx: Double, _ cy: Double, _ x: Double, _ y: Double) {
    if path.isEmpty { path.move(to: CGPoint(x: cx, y: cy)) }
    path.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy))
  }
  func bezierCurveTo(_ c1x: Double, _ c1y: Double, _ c2x: Double, _ c2y: Double, _ x: Double, _ y: Double) {
    if path.isEmpty { path.move(to: CGPoint(x: c1x, y: c1y)) }
    path.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: c1x, y: c1y), control2: CGPoint(x: c2x, y: c2y))
  }
  func closePath() { if !path.isEmpty { path.closeSubpath() } }
  /// 캔버스처럼 각도가 커지는 쪽으로 그린다. 지금 점이 있으면 시작점까지 선을 잇는다(캔버스와 같음).
  func arc(_ x: Double, _ y: Double, _ r: Double, _ a0: Double, _ a1: Double) {
    path.addRelativeArc(center: CGPoint(x: x, y: y), radius: CGFloat(r), startAngle: CGFloat(a0), delta: CGFloat(a1 - a0))
  }
  func ellipse(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ rotation: Double, _ a0: Double, _ a1: Double) {
    let transform = CGAffineTransform(translationX: CGFloat(x), y: CGFloat(y)).rotated(by: CGFloat(rotation)).scaledBy(x: CGFloat(rx), y: CGFloat(ry))
    path.addRelativeArc(center: .zero, radius: 1, startAngle: CGFloat(a0), delta: CGFloat(a1 - a0), transform: transform)
  }

  /// 그림자는 캔버스처럼 화면 픽셀 기준이다. 지금 변형(경로 크기 변형 포함)에서 ctx.scale로 바꾼 몫만 빼고 곱한다.
  /// 미리보기의 Skia 그림자(시그마 = shadowBlur/2/_scale)가 그룹 변형을 따라 커지는 것과 같다.
  private func applyShadow() {
    guard state.shadowBlur > 0, state.shadowColor.a > 0 else { return }
    let m = cg.userSpaceToDeviceSpaceTransform
    let total = sqrt(abs(Double(m.a * m.d - m.b * m.c)))
    let blur = state.shadowBlur * total / max(1e-6, state.scale * baseScale) * CandidateCanvas.shadowBlurFactor
    cg.setShadow(offset: .zero, blur: CGFloat(blur), color: color(state.shadowColor))
  }

  func fill(_ shape: CGPath? = nil) {
    let target = shape ?? path
    cg.saveGState()
    switch state.fill {
    case .color(let c):
      // 단색 채우기는 'lighter'여도 보통 합성(미리보기와 같음).
      applyShadow()
      cg.setFillColor(color(c))
      cg.addPath(target)
      cg.fillPath(using: .winding)
    case .radial(let x, let y, let r, let stops):
      cg.addPath(target)
      cg.clip(using: .winding)
      if state.lighter { cg.setBlendMode(.plusLighter) }
      let colors = stops.map { color($0.1) } as CFArray
      let locations = stops.map { CGFloat($0.0) }
      if let gradient = CGGradient(colorsSpace: space, colors: colors, locations: locations) {
        let center = CGPoint(x: x, y: y)
        cg.drawRadialGradient(gradient, startCenter: center, startRadius: 0, endCenter: center, endRadius: CGFloat(max(0.01, r)), options: [])
      }
    }
    cg.restoreGState()
  }

  /// 선을 외곽선으로 바꿔 한 번에 채운다. CoreGraphics의 strokePath는 선분이 127개쯤을 넘으면 선을 나눠 그리고,
  /// 나뉜 자리의 둥근 끝이 반투명일 때 두 번 칠해져 밝은 반달이 생긴다(2026-12-04 맥 비교 그림에서 확인).
  /// 브라우저 캔버스와 Skia는 한 선을 한 번만 칠한다.
  func stroke(_ shape: CGPath? = nil) {
    let target = shape ?? path
    let outline = target.copy(strokingWithWidth: CGFloat(state.lineWidth), lineCap: state.lineCap, lineJoin: state.lineJoin, miterLimit: 10)
    cg.saveGState()
    cg.setFillColor(color(state.stroke))
    // 선은 보통 합성. additive를 켠 곳만 시안처럼 가산.
    if state.additive && state.lighter { cg.setBlendMode(.plusLighter) }
    cg.addPath(outline)
    cg.fillPath(using: .winding)
    cg.restoreGState()
  }

  func fillRect(_ x: Double, _ y: Double, _ w: Double, _ h: Double) {
    fill(CGPath(rect: CGRect(x: x, y: y, width: w, height: h), transform: nil))
  }

  /// 왼쪽 기준선(alphabetic)에 쓴다. 굵기는 글꼴 이름(Pretendard-Bold)으로 정한다.
  func fillText(_ text: String, _ x: Double, _ y: Double) {
    let font: CTFont
    if let cached = fonts[state.fontSize] { font = cached } else {
      font = CTFontCreateWithName(fontName as CFString, CGFloat(state.fontSize), nil)
      fonts[state.fontSize] = font
    }
    let attributes: [NSAttributedString.Key: Any] = [
      NSAttributedString.Key(kCTFontAttributeName as String): font,
      NSAttributedString.Key(kCTForegroundColorAttributeName as String): color(fillColor),
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
    cg.saveGState()
    applyShadow()
    cg.textMatrix = .identity
    cg.translateBy(x: CGFloat(x), y: CGFloat(y))
    cg.scaleBy(x: 1, y: -1)
    cg.textPosition = .zero
    CTLineDraw(line, cg)
    cg.restoreGState()
  }
}

// MARK: - 시안의 도우미 함수

private func ease(_ t: Double) -> Double { 1 - pow(1 - t, 3) }
/// 자바스크립트 Math.round와 같게(.5는 위로).
private func jsRound(_ v: Double) -> Double { (v + 0.5).rounded(.down) }
private func positiveMod1(_ v: Double) -> Double { let m = v.truncatingRemainder(dividingBy: 1); return m < 0 ? m + 1 : m }
private let OUT = CandidateColor(r: 14.0 / 255, g: 16.0 / 255, b: 20.0 / 255, a: 0.92)

private func stroke(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ d0: Double, _ d1: Double, _ w: Double, _ color: CandidateColor) {
  ctx.beginPath()
  if !g.trace(ctx, d0, d1) { return }
  ctx.lineWidth = w; ctx.strokeStyle = color; ctx.lineCap = .round; ctx.lineJoin = .round; ctx.stroke()
}

/// 시안의 glow(): 같은 선을 굵기만 바꿔 세 번. 보통 합성으로 가산 합과 같게(불투명도를 나눈다).
private func glow(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ d0: Double, _ d1: Double, _ w: Double, _ k: Double, _ E: CandidateEnv) {
  if k <= 0 { return }
  let wide = min(0.95, 0.045 * k)
  let mid = min(0.95, wide + 0.09 * k)
  let near = min(0.98, mid + 0.2 * k)
  let alphas = [wide, 1 - (1 - mid) / (1 - wide), 1 - (1 - near) / (1 - mid)]
  ctx.save(); ctx.lighter = false
  for (m, a) in zip([6.5, 3.6, 2], alphas) { stroke(ctx, g, d0, d1, w * m * E.ws, candidateRGBA(E.glow, a)) }
  ctx.restore()
}

/// 시안 그대로의 가산 빛 세 겹. 머리 가까이의 짧은 빛에만 쓴다.
private func glowAdd(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ d0: Double, _ d1: Double, _ w: Double, _ k: Double, _ E: CandidateEnv) {
  ctx.save(); ctx.lighter = true; ctx.additive = true
  for (m, a) in [(6.5, 0.045), (3.6, 0.09), (2.0, 0.2)] { stroke(ctx, g, d0, d1, w * m * E.ws, candidateRGBA(E.glow, a * k)) }
  ctx.additive = false; ctx.restore()
}

private func dot(_ ctx: CandidateCanvas, _ x: Double, _ y: Double, _ r: Double, _ color: CandidateColor) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Double.pi * 2); ctx.fillColor = color; ctx.fill()
}

private func rnd(_ i: Double) -> Double {
  let x = sin(i * 127.1 + 311.7) * 43758.5453
  return x - floor(x)
}

private func tan(_ g: CandidateGeo, _ d: Double) -> (Double, Double) {
  let a = g.at(d - 1.5), b = g.at(d + 1.5)
  let dx = b.0 - a.0, dy = b.1 - a.1
  let h = hypot(dx, dy)
  let n = h == 0 ? 1 : h
  return (dx / n, dy / n)
}

private func STAR(_ ctx: CandidateCanvas, _ x: Double, _ y: Double, _ r: Double, _ color: CandidateColor) {
  ctx.beginPath(); ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r)
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r)
  ctx.fillColor = color; ctx.fill()
}

private func bitmap(_ ctx: CandidateCanvas, _ rows: [String], _ x: Double, _ y: Double, _ px: Double, _ colors: [Character: CandidateColor]) {
  for (j, row) in rows.enumerated() {
    for (i, ch) in row.enumerated() {
      guard let c = colors[ch] else { continue }
      ctx.fillColor = c
      ctx.fillRect(jsRound(x + Double(i) * px), jsRound(y + Double(j) * px), ceil(px), ceil(px))
    }
  }
}

private func radialFill(_ ctx: CandidateCanvas, _ x: Double, _ y: Double, _ r: Double, _ stops: [(Double, CandidateColor)]) {
  ctx.save(); ctx.lighter = true
  ctx.fillStyle = .radial(x: x, y: y, r: r, stops: stops)
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  ctx.restore()
}

private func kmLabel(_ ctx: CandidateCanvas, _ m: (Double, Double), _ j: Int, _ age: Double, _ s: Double, _ E: CandidateEnv, _ smallAlpha: Double = 0.62) {
  ctx.save(); ctx.fontSize = (age < 1.2 ? 10.5 : 9.5) * s
  ctx.fillColor = candidateRGBA([255, 255, 255], age < 1.2 ? 1 : smallAlpha)
  ctx.shadowColor = CandidateColor(r: 0, g: 0, b: 0, a: 0.6); ctx.shadowBlur = 4 * s
  ctx.fillText(j < E.LABELS.count ? E.LABELS[j] : "\(j + 1) km", m.0 + 8 * s, m.1 - 7 * s); ctx.restore()
}

private func softHead(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ d: Double, _ s: Double, _ w: Double, _ E: CandidateEnv) {
  let T = 0.035 * E.LREF, n = 6
  for i in 0..<n {
    let a = Double(i) / Double(n), b = Double(i + 1) / Double(n)
    let d0 = d - T + a * T, d1 = d - T + b * T
    if d1 <= 0 { continue }
    stroke(ctx, g, d0, d1, w * (1 + 0.35 * b) * E.ws, candidateRGBA(E.core, 0.5 + 0.45 * b))
  }
  let h = g.at(d), r = 9 * s
  radialFill(ctx, h.0, h.1, r, [(0, candidateRGBA(E.core, 0.55)), (0.2, candidateRGBA(E.glow, 0.3)), (0.55, candidateRGBA(E.glow, 0.09)), (1, candidateRGBA(E.glow, 0))])
  dot(ctx, h.0, h.1, 1.7 * s, candidateRGBA(E.core, 1))
}

// MARK: - 후보

enum CandidateDrawing {
  /// 시안 캔버스(270 폭) → 1080 폭. 미리보기(preset-candidates.tsx S)와 같다.
  static let canvasScale: Double = 4

  static func draw(_ preset: CandidatePreset, _ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    guard g.P.count > 1, g.L > 0 else { return }
    switch preset {
    case .sparkParticles: beaconB(ctx, g, p, tf, s, E)
    case .footprintGlow: beaconC(ctx, g, p, tf, s, E)
    case .paceWidth: basicPace(ctx, g, p, tf, s, E)
    case .sparkleCursor: retroA(ctx, g, p, tf, s, E)
    case .pixelLine: retroB(ctx, g, p, tf, s, E)
    case .runwayLights: segmentsB(ctx, g, p, tf, s, E)
    case .quailRunner: segmentsQ(ctx, g, p, tf, s, E)
    case .neonJoints: segmentsCvar(ctx, g, p, tf, s, E, joint: true, alt: false)
    case .neonAlternate: segmentsCvar(ctx, g, p, tf, s, E, joint: false, alt: true)
    }
  }

  /* 불빛 러너 B: 불꽃 입자. 머리에서 불티가 튀고 금방 식음 */
  static func beaconB(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), DRAW = E.DRAW
    let warm = tf < 0 ? 0 : ease(min(1, tf / 0.7))
    let T = 0.08 * E.LREF, n = 10
    glow(ctx, g, 0, d, (1.3 + 0.7 * warm) * s, 0.35 + 1.0 * warm, E)
    let base = 0.5 + 0.48 * warm
    stroke(ctx, g, 0, d, (1.4 + 0.6 * warm) * s * E.ws, candidateRGBA(E.core, base))
    if tf < 0 && d > 0 {
      var below = base
      for i in 0..<n {
        let a = Double(i) / Double(n), b = Double(i + 1) / Double(n), d0 = d - T + a * T
        let target = 1 - (1 - base) * (1 - (0.4 + 0.6 * b))
        stroke(ctx, g, d0, d, (1.3 + b * 1.6) * s * E.ws, candidateRGBA(E.core, below >= 1 ? 0 : 1 - (1 - target) / (1 - below)))
        below = target
      }
      for i in 0..<n {
        let a = Double(i) / Double(n), b = Double(i + 1) / Double(n), d0 = d - T + a * T, d1 = d - T + b * T
        if d1 <= 0 { continue }
        glowAdd(ctx, g, d0, d1, (1.2 + b * 1.6) * s, 0.3 + b, E)
      }
    }
    ctx.save(); ctx.lighter = true; ctx.lineCap = .round
    func spark(_ o: (Double, Double), _ i: Double, _ age: Double, _ life: Double, _ sp0: Double) {
      let k = age / life
      if k < 0 || k > 1 { return }
      let ang = rnd(i) * Double.pi * 2, sp = sp0 * (0.4 + rnd(i + 0.37))
      func f(_ a: Double) -> Double { sp * a * (1 - 0.45 * a / life) }
      let x = o.0 + cos(ang) * f(age), y = o.1 + sin(ang) * f(age) + 30 * s * age * age
      let pa = max(0, age - 0.05)
      let px = o.0 + cos(ang) * f(pa), py = o.1 + sin(ang) * f(pa) + 30 * s * pa * pa
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y)
      ctx.strokeStyle = candidateRGBA(k < 0.35 ? E.core : E.glow, (1 - k) * 0.95); ctx.lineWidth = (0.4 + 1.1 * (1 - k)) * s; ctx.stroke()
    }
    let RATE = 75.0, LIFE = 0.65, tt = min(t, DRAW)
    var i = max(0, Int(floor((t - LIFE) * RATE)))
    while i <= Int(floor(tt * RATE)) { let ts = Double(i) / RATE; spark(g.at(ts / DRAW * L), Double(i), t - ts, LIFE, 56 * s); i += 1 }
    if tf >= 0 { let e = g.at(L); for i in 0..<44 { spark(e, Double(900 + i), tf - rnd(Double(i) + 5) * 0.08, 1.1, 80 * s) } }
    ctx.restore()
    let h = g.at(d)
    if tf < 0 {
      radialFill(ctx, h.0, h.1, 12 * s, [(0, CandidateColor.white), (0.3, candidateRGBA(E.glow, 0.7)), (1, candidateRGBA(E.glow, 0))])
      dot(ctx, h.0, h.1, 2.4 * s, CandidateColor.white)
    } else { dot(ctx, h.0, h.1, 3 * s, CandidateColor.white) }
  }

  /* 불빛 러너 C: 발자국 잔광. 밟은 자리가 번쩍였다가 은은하게 남음 */
  static func beaconC(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), DRAW = E.DRAW
    guard L > 0, let first = g.P.first, let last = g.P.last else { return }
    let targetStep = max(0.021 * E.LREF, min(0.021 * L, 0.034 * E.LREF))
    let closed = L > 2 * targetStep && hypot(last.x - first.x, last.y - first.y) < 0.5 * targetStep
    let pairs = max(1, Int((L / (2 * targetStep)).rounded()))
    let STEP = closed ? L / Double(2 * pairs) : targetStep
    let n = closed ? 2 * pairs - 1 : Int(floor(L / STEP))
    let wave = tf < 0 ? -1 : ease(min(1, tf / 1.1)) * L
    stroke(ctx, g, 0, d, 1 * s * E.ws, candidateRGBA(E.core, 0.12 + (tf >= 0 ? 0.1 * min(1, tf) : 0)))
    for i in 0...max(0, n) {
      let sd = Double(i) * STEP
      if sd > d + 1e-6 { break }
      let age = t - sd / L * DRAW, flash = max(0, 1 - age / 0.45)
      let w = wave >= 0 ? max(0, 1 - abs(wave - sd) / (0.06 * E.LREF)) : 0
      let b = min(1, 0.55 + 0.45 * flash + 0.5 * w + (tf >= 0 ? 0.18 * min(1, tf / 1.1) : 0))
      let o = g.at(sd), tn = tan(g, sd), side: Double = i % 2 == 1 ? 1 : -1
      let x = o.0 - tn.1 * side * 3 * s, y = o.1 + tn.0 * side * 3 * s, ang = atan2(tn.1, tn.0)
      let r = (6.5 + 8 * max(flash, w)) * s
      radialFill(ctx, x, y, r, [(0, candidateRGBA(E.glow, 0.7 * b)), (1, candidateRGBA(E.glow, 0))])
      ctx.beginPath(); ctx.ellipse(x, y, 2.8 * s, 1.6 * s, ang, 0, Double.pi * 2); ctx.fillColor = candidateRGBA(E.core, b); ctx.fill()
    }
  }

  /* 구간 점등 B: 활주로 불빛. 머리가 지나간 등이 차례로 켜지고, km를 넘으면 그 구간에 빛이 한 번 달림 */
  static func segmentsB(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), GAP = 0.017 * E.LREF, n = Int(floor(L / GAP)), DRAW = E.DRAW, BOUNDS = E.BOUNDS
    stroke(ctx, g, 0, L, 1 * s * E.ws, CandidateColor(r: 1, g: 1, b: 1, a: 0.08))
    var runs: [(a: Double, b: Double, age: Double, dur: Double)] = []
    var prev = 0.0
    for b in BOUNDS { if p + 1e-6 >= b { runs.append((prev, b, t - b * DRAW, 0.45)) }; prev = b }
    if tf >= 0 { runs.append((0, 1, tf - 0.15, 1.1)) }
    for i in 0...max(0, n) {
      let ld = Double(i) * GAP, u = ld / L, on = ld <= d + 1e-6
      var boost = 0.0
      for run in runs {
        if u < run.a - 1e-6 || u > run.b + 1e-6 || run.age < 0 || run.age > run.dur + 0.25 { continue }
        let pos = run.a + (run.b - run.a) * (run.age / run.dur)
        boost = max(boost, max(0, 1 - abs(u - pos) / ((run.b - run.a) * 0.12 + 0.01)))
      }
      let o = g.at(ld)
      if !on { dot(ctx, o.0, o.1, 1.2 * s, CandidateColor(r: 1, g: 1, b: 1, a: 0.18)); continue }
      radialFill(ctx, o.0, o.1, (5 + 9 * boost) * s, [(0, candidateRGBA(E.glow, 0.35 + 0.55 * boost)), (1, candidateRGBA(E.glow, 0))])
      dot(ctx, o.0, o.1, (1.6 + 1.2 * boost) * s, candidateRGBA(E.core, 0.8 + 0.2 * boost))
    }
    for (j, b) in BOUNDS.enumerated() {
      if p + 1e-6 < b { continue }
      let m = g.at(b * L), last = j == BOUNDS.count - 1, age = t - b * DRAW
      ctx.beginPath(); ctx.arc(m.0, m.1, (last ? 6.5 : 5) * s, 0, Double.pi * 2); ctx.strokeStyle = candidateRGBA(E.glow, 0.9); ctx.lineWidth = 1.4 * s; ctx.stroke()
      if !last { kmLabel(ctx, m, j, age, s, E, 0.6) }
    }
    if tf < 0 { let h = g.at(d); dot(ctx, h.0, h.1, 2.6 * s, CandidateColor.white) }
  }

  /* 구간 점등 C-1(이음 마디), C-2(번갈아 밝기): 네온관을 잇고, km를 넘으면 그 구간이 한 번 깜빡이며 켜짐 */
  static func segmentsCvar(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv, joint: Bool, alt: Bool) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), LAST = E.BOUNDS.count - 1, DRAW = E.DRAW, BOUNDS = E.BOUNDS
    func flick(_ a: Double) -> Double { a < 0 ? 0 : a < 0.1 ? 0.85 : a < 0.22 ? 0.4 : 1 }
    let hum = tf >= 0 ? 1 + 0.5 * max(0, 1 - tf / 1) : 1
    stroke(ctx, g, 0, L, 3.4 * s * E.ws, CandidateColor(r: 1, g: 1, b: 1, a: 0.07)); stroke(ctx, g, 0, L, 1.2 * s * E.ws, CandidateColor(r: 1, g: 1, b: 1, a: 0.12))
    if d > 0 { stroke(ctx, g, 0, d, 1.2 * s * E.ws, candidateRGBA(E.core, 0.5)) }
    let inner = E.core.map { $0 * 0.4 + 255 * 0.6 }
    var prev = 0.0
    for (j, b) in BOUNDS.enumerated() {
      let d0 = prev * L, d1 = b * L
      if p + 1e-6 >= b {
        let odd = alt && j % 2 == 1
        let age = t - b * DRAW, dim = odd ? 0.5 : 1, k = flick(age) * hum * dim
        glow(ctx, g, d0, d1, 2.4 * s, 1.1 * k, E)
        stroke(ctx, g, d0, d1, (odd ? 2.6 : 3) * s * E.ws, candidateRGBA(E.line, min(1, 0.95 * k)))
        stroke(ctx, g, d0, d1, 1.1 * s * E.ws, candidateRGBA(inner, min(1, k * (odd ? 1.2 : 1))))
        if j < LAST && !joint { kmLabel(ctx, g.at(b * L), j, age, s, E) }
      }
      prev = b
    }
    if joint {
      for (j, b) in BOUNDS.dropLast().enumerated() {
        let m = g.at(b * L), age = t - b * DRAW
        if p + 1e-6 < b { dot(ctx, m.0, m.1, 2.3 * s, CandidateColor(r: 1, g: 1, b: 1, a: 0.22)); continue }
        let fl = age < 0.35 ? 1 + 1.1 * sin(Double.pi * age / 0.35) : 1
        radialFill(ctx, m.0, m.1, 7.5 * s * fl, [(0, candidateRGBA(E.glow, 0.65)), (1, candidateRGBA(E.glow, 0))])
        dot(ctx, m.0, m.1, 2.5 * s * min(fl, 1.4), candidateRGBA(inner, 1))
        kmLabel(ctx, m, j, age, s, E)
      }
    }
    if tf < 0 { softHead(ctx, g, d, s, 1.2 * s, E) }
  }

  /* 메추리(11/26 다시 그림): 24 단위 상자에서 오른쪽을 보고, 발끝이 (12, 23) */
  /// QTAIL = 'M5 13.2Q1.6 11 2.3 8.1Q4.8 10.2 7 11.2Z'
  static let quailTail: CGPath = {
    let tail = CGMutablePath()
    tail.move(to: CGPoint(x: 5, y: 13.2))
    tail.addQuadCurve(to: CGPoint(x: 2.3, y: 8.1), control: CGPoint(x: 1.6, y: 11))
    tail.addQuadCurve(to: CGPoint(x: 7, y: 11.2), control: CGPoint(x: 4.8, y: 10.2))
    tail.closeSubpath()
    return tail
  }()

  static func heart(_ ctx: CandidateCanvas, _ x: Double, _ y: Double, _ r: Double, _ color: CandidateColor) {
    if r <= 0 { return }
    ctx.beginPath(); ctx.moveTo(x, y + r * 0.9)
    ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.1, x, y - r * 0.45)
    ctx.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9)
    ctx.fillColor = color; ctx.fill()
  }

  struct QuailPose { var run = false, happy = false, cheer = false, stretch = 0.0, squash = 0.0 }

  static func quail(_ ctx: CandidateCanvas, _ x: Double, _ y: Double, _ size: Double, _ dir: Double, _ phase: Double, _ o: QuailPose, _ hop: Double, _ E: CandidateEnv) {
    let PINK = E.PAL[3], ORANGE = E.PAL[0]
    let q = size / 24, run = o.run, st = sin(phase)
    let sy = 1 + (run ? 0.05 * cos(phase * 2) : 0) + 0.12 * o.stretch - 0.18 * o.squash, sx = 1 + (1 - sy) * 0.9
    let lift = run ? abs(st) * 0.9 * q : 0
    let body = E.line, shadeC = E.line.map { $0 * 0.8 }, wing = E.line.map { $0 * 0.9 }, wingLine = E.line.map { $0 * 0.66 }
    let tail = quailTail
    ctx.save(); ctx.translate(x, y - hop - lift); ctx.scale(dir * q * sx, q * sy); ctx.translate(-12, -23)
    ctx.lineCap = .round; ctx.lineJoin = .round
    if run {
      let k = positiveMod1(phase / Double.pi)
      for off in [0, 0.5] {
        let kk = positiveMod1(k + off)
        ctx.beginPath(); ctx.arc(6 - kk * 6, 22.2 - kk * 1.5, 0.9 + kk * 1.6, 0, Double.pi * 2)
        ctx.fillColor = candidateRGBA([255, 255, 255], 0.32 * (1 - kk)); ctx.fill()
      }
      ctx.strokeStyle = candidateRGBA(E.core, 0.75); ctx.lineWidth = 1.1
      ctx.beginPath(); ctx.moveTo(-2.5, 11.5); ctx.lineTo(0.8, 11.5); ctx.moveTo(-3.6, 14.6); ctx.lineTo(-0.2, 14.6); ctx.stroke()
    }
    let legA = run ? 0.65 * st : 0
    for (hx, a) in [(10.6, legA), (13.6, -legA)] {
      ctx.save(); ctx.translate(hx, 20); ctx.rotate(a); ctx.strokeStyle = candidateRGBA(ORANGE, 1); ctx.lineWidth = 1.3
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 3); ctx.lineTo(1.4, 3); ctx.stroke(); ctx.restore()
    }
    func shapes() { ctx.beginPath(); ctx.ellipse(11.5, 15.2, 8, 6.4, 0, 0, Double.pi * 2); ctx.moveTo(21.8, 8.8); ctx.arc(16.6, 8.8, 5.2, 0, Double.pi * 2) }
    ctx.strokeStyle = OUT; ctx.lineWidth = 2.6; shapes(); ctx.stroke(); ctx.stroke(tail)
    ctx.save(); ctx.shadowColor = candidateRGBA(E.glow, 0.55); ctx.shadowBlur = size * 0.22; ctx.fillColor = candidateRGBA(body, 1); ctx.fill(tail); shapes(); ctx.fill(); ctx.restore()
    ctx.beginPath(); ctx.ellipse(12.8, 17.4, 5.2, 3.2, 0, 0, Double.pi * 2); ctx.fillColor = candidateRGBA(E.core, 0.8); ctx.fill()
    for (a, b) in [(7.8, 12.6), (10.4, 11.2), (6.8, 15.4)] { ctx.beginPath(); ctx.arc(a, b, 0.6, 0, Double.pi * 2); ctx.fillColor = candidateRGBA(shadeC, 1); ctx.fill() }
    ctx.save(); ctx.translate(11.6, 13.4); ctx.rotate(o.cheer ? -1 + 0.15 * sin(phase * 1.5) : run ? 0.28 * sin(phase * 2) : 0)
    ctx.beginPath(); ctx.moveTo(1.6, -0.6); ctx.quadraticCurveTo(-1.6, -2.2, -5.4, 1.2); ctx.quadraticCurveTo(-3.6, 1.6, -4.6, 2.8); ctx.quadraticCurveTo(-0.8, 4.2, 1.6, -0.6); ctx.closePath()
    ctx.fillColor = candidateRGBA(wing, 1); ctx.fill(); ctx.strokeStyle = candidateRGBA(wingLine, 0.9); ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore()
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(15.9, 3.8); ctx.quadraticCurveTo(15.6, 1.2, 17.7, 0.9); ctx.stroke()
    ctx.beginPath(); ctx.arc(18.1, 1.1, 1, 0, Double.pi * 2); ctx.fillColor = OUT; ctx.fill()
    if o.happy { ctx.beginPath(); ctx.moveTo(17.1, 8.6); ctx.quadraticCurveTo(18.2, 6.9, 19.3, 8.6); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke() }
    else {
      ctx.beginPath(); ctx.arc(18.3, 8.2, 1.2, 0, Double.pi * 2); ctx.fillColor = OUT; ctx.fill()
      ctx.beginPath(); ctx.arc(18.7, 7.75, 0.45, 0, Double.pi * 2); ctx.fillColor = CandidateColor.white; ctx.fill()
    }
    ctx.beginPath(); ctx.ellipse(17.3, 11, 1.4, 0.85, 0, 0, Double.pi * 2); ctx.fillColor = candidateRGBA(PINK, 0.8); ctx.fill()
    ctx.beginPath(); ctx.moveTo(21.5, 8.5); ctx.lineTo(23.5, 9.5); ctx.lineTo(21.5, 10.5); ctx.closePath()
    ctx.fillColor = candidateRGBA(ORANGE, 1); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.8; ctx.stroke()
    ctx.restore()
  }

  /* 구간 점등 B 메추리 버전: 메추리가 달리며 등을 켜고, km를 넘으면 폴짝 뛰며 그 구간 등이 함께 밝아짐 */
  static func segmentsQ(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), GAP = 0.017 * E.LREF, n = Int(floor(L / GAP)), LAST = E.BOUNDS.count - 1, DRAW = E.DRAW, BOUNDS = E.BOUNDS
    stroke(ctx, g, 0, L, 1 * s * E.ws, CandidateColor(r: 1, g: 1, b: 1, a: 0.08))
    func boostAt(_ u: Double) -> Double {
      var k = 0.0, prev = 0.0
      for b in BOUNDS {
        if p + 1e-6 >= b && u >= prev - 1e-6 && u <= b + 1e-6 { let age = t - b * DRAW; if age >= 0 { k = max(k, 1 - min(1, age / 0.6)) } }
        prev = b
      }
      return tf >= 0 ? max(k, 0.7 * max(0, 1 - tf / 1)) : k
    }
    for i in 0...max(0, n) {
      let ld = Double(i) * GAP, o = g.at(ld)
      if ld > d + 1e-6 { dot(ctx, o.0, o.1, 1.2 * s, CandidateColor(r: 1, g: 1, b: 1, a: 0.18)); continue }
      let boost = boostAt(ld / L)
      radialFill(ctx, o.0, o.1, (5 + 2.5 * boost) * s, [(0, candidateRGBA(E.glow, 0.35 + 0.3 * boost)), (1, candidateRGBA(E.glow, 0))])
      dot(ctx, o.0, o.1, (1.6 + 0.8 * boost) * s, candidateRGBA(E.core, 0.8 + 0.2 * boost))
    }
    for (j, b) in BOUNDS.enumerated() {
      if p + 1e-6 < b || j == LAST { continue }
      let m = g.at(b * L)
      dot(ctx, m.0, m.1, 2.6 * s, candidateRGBA(E.core, 1)); kmLabel(ctx, m, j, t - b * DRAW, s, E)
    }
    let HOP = 0.38, LAND = 0.14
    var hop = 0.0, stretch = 0.0, squash = 0.0
    var pop: (j: Int, k: Double)? = nil
    func doHop(_ a: Double) {
      if a < 0 { return }
      if a < HOP {
        hop = max(hop, sin(Double.pi * a / HOP))
        if a < HOP * 0.5 { stretch = max(stretch, sin(Double.pi * a / (HOP * 0.5))) }
      } else if a < HOP + LAND { squash = max(squash, sin(Double.pi * (a - HOP) / LAND)) }
    }
    for (j, b) in BOUNDS.enumerated() where j < LAST {
      let a = t - b * DRAW
      doHop(a)
      if a >= 0 && a < 0.7 { pop = (j, a / 0.7) }
    }
    if tf >= 0 { doHop(tf); doHop(tf - 0.55) }
    let happy = tf >= 1.1, size = 42 * s
    let h = g.at(d), a0 = g.at(d - 0.02 * E.LREF), a1 = g.at(min(L, d + 0.02 * E.LREF))
    let dir: Double = (a1.0 - a0.0) >= 0 ? 1 : -1
    var pose = QuailPose()
    pose.run = tf < 0 && hop == 0; pose.happy = happy; pose.cheer = happy; pose.stretch = stretch; pose.squash = squash
    quail(ctx, h.0, h.1, size, dir, t * Double.pi * 2 * 2.6, pose, hop * 9 * s, E)
    if let popNow = pop {
      let k = popNow.k
      STAR(ctx, h.0 + dir * 2 * s, h.1 - size * 1.02 - 8 * s * ease(k), (3 + 2.5 * sin(Double.pi * min(1, k * 1.5))) * s, candidateRGBA(E.PAL[popNow.j % 5], 1 - k))
    }
    if happy {
      let k = min(1, (tf - 1.1) / 0.3), bob = sin((tf - 1.1) * 5) * 1.5 * s
      heart(ctx, h.0 + dir * s, h.1 - size * 1.08 - 4 * s + bob, 4.2 * s * ease(k), candidateRGBA(E.PAL[3], 0.95))
    }
  }

  /* retro web A: 반짝이 커서. 머리는 옛날 화살표 커서, 지나간 자리에 팔레트 파스텔 반짝이가 떨어지며 깜빡임 */
  static let ARROW = ["X", "XX", "X.X", "X..X", "X...X", "X....X", "X.....X", "X......X", "X.......X", "X........X", "X.....XXXXX", "X..X..X", "X.X X..X", "XX  X..X", "X    X..X", "     X..X", "      XX"]
  static func retroA(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), PAST = E.PAL, DRAW = E.DRAW
    glow(ctx, g, 0, d, 1.2 * s, 0.35, E); stroke(ctx, g, 0, d, 1.6 * s * E.ws, candidateRGBA(E.core, 0.9))
    let RATE = 22.0, LIFE = 1.6
    var i = max(0, Int(floor((t - LIFE) * RATE)))
    while i <= Int(floor(min(t, DRAW) * RATE)) {
      defer { i += 1 }
      let fi = Double(i), ts = fi / RATE, age = t - ts
      if age < 0 || age > LIFE { continue }
      let o = g.at(ts / DRAW * L), k = age / LIFE, tw = 0.55 + 0.45 * sin(age * 13 + fi * 2.1)
      let x = o.0 + (rnd(fi) - 0.5) * 16 * s + (rnd(fi + 0.3) - 0.5) * 12 * s * k
      let y = o.1 + (rnd(fi + 0.7) - 0.5) * 10 * s + 20 * s * k * k
      STAR(ctx, x, y, (3.4 + 3.2 * rnd(fi + 0.9)) * s * (1 - 0.45 * k), candidateRGBA(PAST[i % 5], (1 - k) * tw))
    }
    if tf >= 0 {
      let e = g.at(L)
      for i in 0..<26 {
        let k = tf / 1.3
        if k > 1 { break }
        let fi = Double(i), a = rnd(500 + fi) * Double.pi * 2, r = (18 + 30 * rnd(600 + fi)) * s * ease(k)
        STAR(ctx, e.0 + cos(a) * r, e.1 + sin(a) * r + 10 * s * k * k, (3.6 + 3 * rnd(700 + fi)) * s * (1 - 0.6 * k), candidateRGBA(PAST[i % 5], 1 - k))
      }
      for j in 0..<9 {
        let fj = Double(j), o = g.at((fj + 0.5) / 9 * L)
        let on = min(1, max(0, (tf - 0.3 - fj * 0.06) / 0.3)), tw = 0.45 + 0.55 * abs(sin(tf * 2.4 + fj * 1.7))
        if on > 0 { STAR(ctx, o.0 + (rnd(800 + fj) - 0.5) * 10 * s, o.1 + (rnd(900 + fj) - 0.5) * 10 * s, (3.2 + 2.4 * tw) * s, candidateRGBA(PAST[j % 5], on * tw)) }
      }
    }
    let h = g.at(d), px = 1.15 * s
    bitmap(ctx, ARROW, h.0 - px * 0.5, h.1 - px * 0.5, px, ["X": candidateRGBA(candidateHex("#0B0D10"), 1), ".": CandidateColor.white])
  }

  /* retro web B: 픽셀 선. 경로를 큰 픽셀 칸에 맞춰 그리고, 빛 번짐은 순서 디더링(Bayer 4x4) 점무늬로 그림 */
  static let BAYER: [Double] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  static let HEART = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."]

  /// 시안의 pixelMap. 경로를 따라 칸을 모으고 둘레 반지름 3칸에 빛 칸을 둔다. 영상 하나에 한 번만 계산한다.
  static func pixelMap(_ g: CandidateGeo, _ cell: Int) -> CandidatePixelCells {
    struct Key: Hashable { let i: Int, j: Int }
    var index: [Key: Int] = [:]
    var cells: [CandidatePixelCell] = []
    var line: [Int] = []
    let R = 3
    let fc = Double(cell)
    var x = 0.0
    while x <= g.L {
      let o = g.at(x), i = Int(floor(o.0 / fc)), j = Int(floor(o.1 / fc)), key = Key(i: i, j: j)
      if index[key] == nil { index[key] = cells.count; line.append(cells.count); cells.append(CandidatePixelCell(i: i, j: j, a: x, r: 0)) }
      x += fc * 0.5
    }
    for li in line {
      let c = cells[li]
      for di in -R...R {
        for dj in -R...R {
          let r = hypot(Double(di), Double(dj))
          if r == 0 || r > Double(R) + 0.01 { continue }
          let key = Key(i: c.i + di, j: c.j + dj)
          if let e = index[key] {
            if cells[e].r > 0 && (r < cells[e].r || (r == cells[e].r && c.a < cells[e].a)) { cells[e].r = r; cells[e].a = c.a }
          } else {
            index[key] = cells.count; cells.append(CandidatePixelCell(i: c.i + di, j: c.j + dj, a: c.a, r: r))
          }
        }
      }
    }
    // 자바스크립트 sort처럼 같은 값은 넣은 순서를 지킨다.
    let sorted = cells.enumerated().sorted { $0.element.a != $1.element.a ? $0.element.a < $1.element.a : $0.offset < $1.offset }.map(\.element)
    return CandidatePixelCells(cell: cell, list: sorted)
  }

  static func pixelCell(_ s: Double) -> Int { max(2, Int(jsRound(3.2 * s))) }

  static func retroB(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let L = g.L, d = p * L, t = p * E.DRAW + max(0, tf), BOUNDS = E.BOUNDS
    guard let m = E.px else { return }
    let cell = m.cell, fc = Double(cell)
    let blink = tf >= 0 && tf < 0.8 && Int(floor(tf / 0.2)) % 2 == 1 ? 0.55 : 1
    for c in m.list {
      if c.a > d { break }
      if c.r == 0 { ctx.fillColor = candidateRGBA(E.core, blink); ctx.fillRect(Double(c.i) * fc, Double(c.j) * fc, fc, fc); continue }
      let inten = (1 - c.r / 3.3) * (tf >= 0 ? 1 : 0.85), th = (BAYER[(c.j & 3) * 4 + (c.i & 3)] + 0.5) / 16
      if inten > th { ctx.fillColor = candidateRGBA(E.glow, (0.3 + 0.45 * inten) * blink); ctx.fillRect(Double(c.i) * fc, Double(c.j) * fc, fc, fc) }
    }
    for (n, b) in BOUNDS.dropLast().enumerated() {
      if b * L > d { continue }
      let o = g.at(b * L), i = Int(floor(o.0 / fc)), j = Int(floor(o.1 / fc)), col = candidateRGBA(E.PAL[n % 5], 1)
      for (a, c) in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (2, 0), (-2, 0), (0, 2), (0, -2)] {
        ctx.fillColor = col; ctx.fillRect(Double(i + a) * fc, Double(j + c) * fc, fc, fc)
      }
    }
    if tf < 0 {
      if Int(floor(t * 4)) % 2 == 0 {
        let h = g.at(d), i = Int(floor(h.0 / fc)), j = Int(floor(h.1 / fc))
        ctx.fillColor = CandidateColor.white; ctx.fillRect(Double(i) * fc, Double(j - 1) * fc, fc * 2, fc * 3)
      }
    } else {
      let e = g.at(L), i = Int(floor(e.0 / fc)), j = Int(floor(e.1 / fc)), k = min(1, tf / 0.3)
      if k > 0.5 { bitmap(ctx, HEART, Double(i - 3) * fc, Double(j - 9) * fc, fc, ["X": candidateRGBA(E.PAL[3], 1)]) }
    }
  }

  /* 새 프리셋 후보 속도 굵기(11/26): 머리와 동그라미 없이 선 하나로 그리고, 굵기만 달린 속도를 따름(천천히 달린 곳이 굵음) */
  static func paceAt(_ E: CandidateEnv, _ u: Double) -> Double {
    let n = E.pace.count - 1
    if n < 1 { return 0.5 }
    let x = max(0, min(1, u)) * Double(n), i = min(n - 1, Int(floor(x))), f = x - Double(i)
    return E.pace[i] + (E.pace[i + 1] - E.pace[i]) * f
  }

  static func ribbon(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ d0: Double, _ d1: Double, _ wAt: (Double) -> Double, _ color: CandidateColor) {
    if d1 - d0 < 0.5 { return }
    let step = max(1, g.L / 320)
    var left: [(Double, Double)] = [], right: [(Double, Double)] = []
    var x = d0
    while true {
      let xx = min(x, d1), o = g.at(xx), tn = tan(g, xx), w = wAt(xx) / 2
      left.append((o.0 - tn.1 * w, o.1 + tn.0 * w)); right.append((o.0 + tn.1 * w, o.1 - tn.0 * w))
      if xx >= d1 { break }
      x += step
    }
    func cap(_ x: Double, _ back: Bool) -> [(Double, Double)] {
      let o = g.at(x), tn = tan(g, x), w = wAt(x) / 2
      var pts: [(Double, Double)] = []
      for i in 1..<8 {
        let th = Double.pi * Double(i) / 8, nx = back ? tn.1 : -tn.1, ny = back ? -tn.0 : tn.0, f: Double = back ? -1 : 1
        pts.append((o.0 + w * (nx * cos(th) + f * tn.0 * sin(th)), o.1 + w * (ny * cos(th) + f * tn.1 * sin(th))))
      }
      return pts
    }
    ctx.beginPath(); ctx.moveTo(left[0].0, left[0].1)
    for q in left { ctx.lineTo(q.0, q.1) }
    for q in cap(d1, false) { ctx.lineTo(q.0, q.1) }
    for q in right.reversed() { ctx.lineTo(q.0, q.1) }
    for q in cap(d0, true) { ctx.lineTo(q.0, q.1) }
    ctx.closePath(); ctx.fillColor = color; ctx.fill()
  }

  static func basicPace(_ ctx: CandidateCanvas, _ g: CandidateGeo, _ p: Double, _ tf: Double, _ s: Double, _ E: CandidateEnv) {
    let d = p * g.L
    func w(_ x: Double) -> Double { (1.1 + 6 * pow(max(0, paceAt(E, x / g.L)), 1.5)) * s * E.ws }
    ctx.save(); ctx.lighter = true; ribbon(ctx, g, 0, d, { w($0) + 5.6 * s * E.ws }, candidateRGBA(E.glow, 0.1)); ctx.restore()
    ribbon(ctx, g, 0, d, w, candidateRGBA(E.line, 1))
  }
}
