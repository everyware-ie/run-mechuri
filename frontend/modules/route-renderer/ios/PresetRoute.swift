import CoreGraphics
import UIKit

// FRD: docs/specs/frd/route-rendering.md §6 프리셋, docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 프리셋으로 경로를 그린다. 혼자 만드는 영상(RouteRendererModule)과 러너리즈 한 장(BoardClip)이 함께 쓴다.
// 수치와 계산은 PresetSpecs.swift에, 불꽃과 발자국과 메추리 효과의 그리기는 CandidateDrawing.swift에 있다.

enum RoutePreset: String {
  case trace = "trace"
  case defaultDrawing = "default-drawing"
  case lightRunner = "light-runner"
  case segmentLighting = "segment-lighting"
}

/// 구간 점등 km 글자의 글꼴과 그림자(큰 글자, 작은 글자). 영상 하나를 만들 때 한 번만 만들어 프레임끼리 나눠 쓴다.
struct SegmentLabelStyle {
  let big: (attributes: [NSAttributedString.Key: Any], ascender: CGFloat)
  let small: (attributes: [NSAttributedString.Key: Any], ascender: CGFloat)

  static func make() -> SegmentLabelStyle {
    let shadow = NSShadow()
    shadow.shadowOffset = .zero
    shadow.shadowBlurRadius = 8
    shadow.shadowColor = UIColor.black.withAlphaComponent(0.6)
    func look(size: CGFloat, opacity: CGFloat) -> (attributes: [NSAttributedString.Key: Any], ascender: CGFloat) {
      let font = UIFont(name: "Pretendard-Bold", size: size) ?? UIFont.boldSystemFont(ofSize: size)
      return ([.font: font, .foregroundColor: UIColor.white.withAlphaComponent(opacity), .shadow: shadow], font.ascender)
    }
    return SegmentLabelStyle(big: look(size: SegmentLightSpec.labelBigSize, opacity: 1),
      small: look(size: SegmentLightSpec.labelSmallSize, opacity: SegmentLightSpec.labelSmallOpacity))
  }
}

/// 경로 하나와 그 프리셋. 영상 하나에 한 번 만들고 프레임마다 draw만 부른다. 값이 바뀌지 않아 여러 worker가 함께 쓴다.
struct PresetRoute {
  static let drawSeconds: Double = 9
  static let canvas = CGSize(width: 1080, height: 1920)

  private let preset: RoutePreset
  private let candidate: CandidatePreset?
  private let candidateGeo: CandidateGeo?
  private let candidateEnv: CandidateEnv?
  /// 변형까지 끝난 좌표
  private let points: [RouteVertex]
  private let cumulative: [Double]
  private let total: Double
  private let bounds: [(start: Double, end: Double, endMeters: Double)]
  /// 구간 점등의 km 글자. nil이면 쓰지 않는다.
  private let labelStyle: SegmentLabelStyle?
  private let colorHex: String
  private let transform: RouteTransformInput
  private let lineScale: CGFloat
  private let routeScale: CGFloat

  /// points는 변형 전, transformed는 변형을 마친 좌표다. 새 프리셋은 변형 전 좌표로 그리고 변형을 그림 전체에 건다.
  /// 구간은 실제 미터(meters)로 나누고 캔버스에는 비율만 대응한다.
  init(preset name: String, points: [RouteVertex], transformed: [RouteVertex]? = nil, transform: RouteTransformInput = RouteTransformInput(),
    meters: Double, colorHex: String = "", widthScale: Double = 1, kmLabels: Bool = true) {
    preset = RoutePreset(rawValue: name) ?? .defaultDrawing
    candidate = CandidatePreset(rawValue: name)
    self.points = transformed ?? points
    cumulative = SegmentedRoute.cumulative(self.points)
    total = cumulative.last ?? 0
    self.colorHex = colorHex
    self.transform = transform
    lineScale = CGFloat(widthScale.isFinite ? min(2, max(0.5, widthScale)) : 1)
    // 미리보기는 경로 크기 변형을 그림 전체(선 굵기, 빛, 점)에 적용하고 영상은 좌표에만 적용한다.
    // 굵기, 빛, 점 크기에 같은 배율을 곱해 미리보기와 맞춘다(2026-11-30). km 글자는 늘 같은 크기다.
    routeScale = CGFloat(transform.scale.isFinite && transform.scale > 0 ? transform.scale : 1)
    let unit = Self.segmentUnitMeters(meters)
    let usesBounds = preset == .segmentLighting || candidate != nil
    let count = usesBounds && meters.isFinite && meters > 0 ? Int(ceil(meters / unit)) : 0
    // 튜플 리터럴 하나로 쓰면 Swift 타입 추론이 시간 초과로 빌드가 실패한다(2026-12-01 맥 빌드). 타입을 적고 나눠 계산한다.
    let bounds: [(start: Double, end: Double, endMeters: Double)] = (0..<count).map { index in
      let startMeters: Double = Double(index) * unit
      let endMeters: Double = min(meters, Double(index + 1) * unit)
      return (start: startMeters / meters, end: endMeters / meters, endMeters: endMeters)
    }
    self.bounds = bounds
    // km 글자 글꼴과 그림자는 프레임마다 만들지 않고 영상 하나에 한 번만 만든다.
    labelStyle = preset == .segmentLighting && kmLabels ? SegmentLabelStyle.make() : nil
    candidateGeo = candidate.map { _ in CandidateGeo(points: points.map(\.point), segments: points.map(\.segment)) }
    candidateEnv = candidate.map { _ in Self.makeCandidateEnv(bounds: bounds, colorHex: colorHex, widthScale: widthScale) }
  }

  /// 완주한 뒤 움직임이 끝나는 프레임(완주한 장면이 0). 그 뒤는 같은 장면이라 반복해서 쓴다.
  /// 불빛 러너는 마무리(§6-2)가 움직이는 시간만큼, 끝까지 움직이는 프리셋(메추리)은 마지막 프레임까지다.
  func endingFrames(fps: Int, holdFrames: Int) -> Int {
    if let candidate {
      return min(candidate.endingSeconds.map { Int(ceil($0 * Double(fps))) } ?? holdFrames - 1, holdFrames - 1)
    }
    switch preset {
    case .lightRunner: return LightRunnerSpec.endingFrames(fps: fps)
    case .segmentLighting: return SegmentLightSpec.endingFrames(fps: fps)
    case .trace, .defaultDrawing: return 0
    }
  }

  /// 지금 UIKit 컨텍스트(cg와 같은 것)에 경로를 그린다. 좌표는 왼쪽 위가 0인 1080 너비 기준이다.
  /// baseScale은 컨텍스트가 처음부터 가진 배율, shrink는 부르는 쪽이 CTM으로 줄인 배율이다.
  /// 그림자는 CTM을 따르지 않아 shrink를 따로 곱한다(새 프리셋은 CandidateCanvas가 CTM에서 읽는다).
  func draw(in cg: CGContext, progress progressFraction: Double, holdSeconds: Double, baseScale: Double = 1, shrink: CGFloat = 1) {
    let size = Self.canvas
    let routeColor = RouteInk.routeColor(colorHex)
    let widthScale = lineScale * routeScale
    let routeGlow = colorHex.isEmpty || colorHex == "#FFF3EC" ? RouteInk.glowColor : routeColor
    let targetDistance = total * progressFraction
    if let candidate, let candidateGeo, let candidateEnv {
      // 미리보기는 변형 전 좌표에 그린 뒤 그룹 변형을 그림 전체에 건다. 같은 순서(가운데 기준 크기 → 회전 → 이동)를 CTM으로 건다.
      let center = CGPoint(x: size.width / 2, y: size.height / 2)
      cg.saveGState()
      cg.translateBy(x: center.x + CGFloat(transform.x), y: center.y + CGFloat(transform.y))
      cg.rotate(by: CGFloat(transform.rotationDeg) * .pi / 180)
      cg.scaleBy(x: routeScale, y: routeScale)
      cg.translateBy(x: -center.x, y: -center.y)
      CandidateDrawing.draw(candidate, CandidateCanvas(cg, fontName: "Pretendard-Bold", baseScale: baseScale), candidateGeo,
        progressFraction, progressFraction >= 1 ? holdSeconds : -1, CandidateDrawing.canvasScale, candidateEnv)
      cg.restoreGState()
      return
    }
    switch preset {
    case .trace:
      let visible = pointsUpTo(targetDistance)
      if let start = points.first {
        TraceDrawing.draw(cg, start: start.point, color: routeColor.cgColor, widthScale: widthScale) {
          RouteInk.strokePath(visible, color: routeColor, width: TraceSpec.lineWidth * widthScale)
        }
      }
    case .defaultDrawing:
      // §6-1: 빈 화면에서 시작해 선으로 그려져 나간다. 따뜻한 흰색 + 옅은 글로우.
      let visible = pointsUpTo(targetDistance)
      RouteInk.strokePath(visible, color: routeColor, width: 10 * widthScale, glowRadius: 6 * routeScale * shrink,
        glowColor: colorHex.isEmpty || colorHex == "#FFF3EC" ? .white : routeGlow)

    case .lightRunner:
      let coloredLight = !colorHex.isEmpty && colorHex.uppercased() != "#FFF3EC"
      let light = RouteInk.runnerLightColors(routeColor)
      // 따뜻한 흰색의 주변 빛은 미리보기(runnerLightColors)와 같은 #FF5A2B.
      let runnerGlow = coloredLight ? light.glow : RouteInk.runnerWarmGlow
      let coreColor = coloredLight ? light.core : routeColor
      // §6-2 시작 상태는 빈 화면이라 아직 지나지 않은 경로는 그리지 않는다. 시안(2026-12-01 현수 확인)대로
      // 지나온 길은 가는 중심 선과 옅은 빛 세 겹으로 은은하게 남기고 혜성 꼬리와 머리만 밝게 한다.
      // 빛은 보통 합성이라 밝은 배경에서도 선 둘레에 빛 색이 옅게 남는다. 끝점에 닿으면 빛이 경로를 거꾸로 훑으며
      // 밝아지고 끝점에서 빛 고리가 한 번 퍼진다(2026-11-30). 수치는 LightRunnerSpec(src/lib/light-runner.ts와 같음).
      let isComplete = progressFraction >= 1
      let traveled = pointsUpTo(targetDistance)
      let ending = isComplete ? LightRunnerSpec.ending(holdSeconds: holdSeconds) : (front: 1.0, ring: 0.0)
      // 최근 잔광(혜성 꼬리) 길이는 미리보기와 같이 경로 길이의 16%, 범위는 경로 크기 1배 px(2026-12-01 시안과 맞춤).
      // 영상 좌표에는 크기 변형이 이미 들어 있어 경로 길이는 그대로 쓰고 범위에만 크기 배율을 곱한다.
      let trailLength = LightRunnerSpec.cometLength(totalDistance: total, scale: Double(routeScale))
      // 지나온 길은 머리까지 깔고 그 위에 혜성 꼬리를 겹쳐 쌓는다(cometLayer, 2026-12-02). 조각을 끝과 끝으로 이으면
      // 굽은 길에서 이음매가 벌어지거나 겹쳐 꼬리에 금이 가 보였다. 완주 뒤에는 아직 밝아지지 않은 앞부분만 남는다.
      let dimEnd = isComplete ? total * ending.front : targetDistance
      let dim = slice(from: 0, to: dimEnd)
      // 빛을 모두 먼저 깔고 중심 선을 그 위에 그린다. 빛이 선 위에 오면 보통 합성이라 선이 분홍빛으로 탁해진다(2026-12-02).
      RouteInk.strokeGlow(dim, color: runnerGlow, width: LightRunnerSpec.trailWidth * widthScale, strength: LightRunnerSpec.trailGlowStrength)
      let comet: [(layer: (start: Double, end: Double, width: CGFloat, opacity: CGFloat, glowWidth: CGFloat, glowOpacities: [CGFloat]),
        piece: [RouteVertex])] = isComplete ? [] : (0..<LightRunnerSpec.cometSegments).map { index in
        let layer = LightRunnerSpec.cometLayer(index, headDistance: targetDistance, trailLength: trailLength, widthScale: widthScale)
        return (layer, slice(from: layer.start, to: layer.end))
      }
      for part in comet {
        let glows = LightRunnerSpec.glowLayers(width: part.layer.glowWidth * widthScale, strength: 1)
        for (glow, opacity) in zip(glows, part.layer.glowOpacities) {
          RouteInk.strokePath(part.piece, color: runnerGlow.withAlphaComponent(opacity), width: glow.width)
        }
      }
      RouteInk.strokePath(dim, color: coreColor.withAlphaComponent(LightRunnerSpec.trailOpacity), width: LightRunnerSpec.trailWidth * widthScale)

      if !isComplete {
        for part in comet {
          RouteInk.strokePath(part.piece, color: coreColor.withAlphaComponent(part.layer.opacity), width: part.layer.width * widthScale)
        }
        // 시안은 빛이 선 위에 더해져 꼬리 선이 붉은 흰빛이 된다. 선 굵기로만 가산 합성해 밝은 배경에는 번지지 않게 한다.
        let tail = slice(from: max(0, targetDistance - trailLength), to: targetDistance)
        RouteInk.strokePath(tail, color: runnerGlow.withAlphaComponent(LightRunnerSpec.cometCoreTint),
          width: LightRunnerSpec.trailWidth * widthScale, blend: .plusLighter)
        if let head = traveled.last {
          RouteInk.fillBloom(at: head.point, radius: LightRunnerSpec.headRadius * widthScale, core: coreColor, glow: runnerGlow,
            coreAlpha: 0.75, glowAlpha: 0.45)
        }
      } else {
        let bright = slice(from: total * ending.front, to: total)
        RouteInk.strokeGlow(bright, color: runnerGlow, width: LightRunnerSpec.finishGlowWidth * widthScale,
          strength: LightRunnerSpec.finishGlowStrength)
        RouteInk.strokePath(bright, color: coreColor.withAlphaComponent(LightRunnerSpec.finishOpacity),
          width: LightRunnerSpec.finishWidth * widthScale)
        if ending.front > 0.001, let front = bright.first {
          RouteInk.fillBloom(at: front.point, radius: LightRunnerSpec.sweepHeadRadius * widthScale, core: coreColor, glow: runnerGlow,
            coreAlpha: 0.6, glowAlpha: 0.36)
        }
        if let end = points.last {
          let ring = LightRunnerSpec.ring(ending.ring)
          if ring.opacity > 0 {
            RouteInk.strokeCircle(center: end.point, radius: ring.radius * routeScale, width: LightRunnerSpec.ringWidth * routeScale,
              color: runnerGlow.withAlphaComponent(ring.opacity))
          }
          RouteInk.fillDot(at: end.point, radius: LightRunnerSpec.endDotRadius * widthScale, color: coreColor)
        }
      }

    case .segmentLighting:
      // §6-3: 경로 전체가 희미하게 깔린 채 시작한다. 그리는 중인 구간은 흐리게 흐르고, 경계를 지나면
      // 그 구간이 밝아지며 빛이 잠깐 번졌다가 가라앉는다. 마지막 구간이 켜지면 켜진 구간 전체가 한 번 더
      // 밝아진다. 경계에는 밝은 점 하나와 은은한 빛, km 글자가 남는다(2026-11-30). 수치는 SegmentLightSpec.
      RouteInk.strokePath(points, color: UIColor.white.withAlphaComponent(SegmentLightSpec.ghostOpacity),
        width: SegmentLightSpec.ghostWidth * widthScale)
      guard total > 0 else { return }
      let isWarm = colorHex.isEmpty || colorHex.uppercased() == "#FFF3EC"
      let segmentGlow = isWarm ? (RouteInk.hex(SegmentLightSpec.warmGlow) ?? routeColor) : routeColor
      let segmentCore = isWarm ? routeColor : RouteInk.runnerLightColors(routeColor).core
      let hold = progressFraction >= 1 ? holdSeconds : -1

      var completedMarkers: [(point: CGPoint, age: Double, label: String?, isFinish: Bool)] = []
      for (index, bound) in bounds.enumerated() {
        let segStartDist = bound.start * total
        let segEndDist = bound.end * total
        if progressFraction <= bound.start { break }

        let age = (progressFraction - bound.end) * Self.drawSeconds + max(0, holdSeconds)
        let light = SegmentLightSpec.state(age: progressFraction >= bound.end ? age : -1, hold: hold)
        let endDistance = min(segEndDist, progressFraction * total)
        let slice = slice(from: segStartDist, to: endDistance)
        // 시안(2026-12-01): 켜지면 굵고 밝은 선에 옅은 빛 세 겹. 세기는 번쩍임·맥박(glow)과 켜짐(on)을 따른다.
        if light.lit {
          RouteInk.strokeGlow(slice, color: segmentGlow, width: SegmentLightSpec.glowWidth * widthScale,
            strength: SegmentLightSpec.glowStrength * CGFloat(light.glow * light.on))
        }
        let on = CGFloat(light.on)
        RouteInk.strokePath(slice, color: segmentCore.withAlphaComponent(SegmentLightSpec.lineOpacity + (SegmentLightSpec.lineOpacityOn - SegmentLightSpec.lineOpacity) * on),
          width: (SegmentLightSpec.lineWidth + (SegmentLightSpec.lineWidthOn - SegmentLightSpec.lineWidth) * on) * widthScale)
        if light.lit, let boundary = pointsUpTo(segEndDist).last {
          let isFinish = index == bounds.count - 1
          completedMarkers.append((point: boundary.point, age: age, label: isFinish ? nil : SegmentLightSpec.label(endMeters: bound.endMeters),
            isFinish: isFinish))
        }
      }
      // 그려지는 선 끝(머리): 끝으로 갈수록 조금씩 밝아지고 둘레는 가장자리 없이 사라지는 작은 빛.
      if progressFraction < 1 {
        // 조각마다 시작에서 머리까지 겹쳐 쌓는다(굽은 길에서 이음매가 계단처럼 보이지 않게, 2026-12-02).
        for part in 0..<SegmentLightSpec.headTipParts {
          let layer = SegmentLightSpec.headTipLayer(part)
          let piece = slice(from: max(0, targetDistance - layer.back * Double(routeScale)), to: targetDistance)
          RouteInk.strokePath(piece, color: segmentCore.withAlphaComponent(layer.opacity), width: layer.width * widthScale)
        }
        if let head = pointsUpTo(targetDistance).last {
          RouteInk.fillRadialGlow(at: head.point, radius: SegmentLightSpec.headGlowRadius * widthScale,
            stops: [(segmentCore, 0.55, 0), (segmentGlow, 0.3, 0.2), (segmentGlow, 0.09, 0.55), (segmentGlow, 0, 1)])
          RouteInk.fillDot(at: head.point, radius: SegmentLightSpec.headDotRadius * widthScale, color: segmentCore)
        }
      }
      // 선을 모두 그린 뒤 표시해 다음 구간이 경계 점을 덮지 않게 한다.
      for marker in completedMarkers {
        let light = SegmentLightSpec.state(age: marker.age, hold: hold)
        Self.fillSegmentMarker(at: marker.point, glow: segmentGlow, core: segmentCore, lineScale: lineScale,
          routeScale: routeScale, pop: light.pop, isFinish: marker.isFinish)
        if let label = marker.label, let labelStyle { Self.drawSegmentLabel(label, at: marker.point, big: light.big, style: labelStyle) }
      }
    }
  }

  private func pointsUpTo(_ distance: Double) -> [RouteVertex] {
    SegmentedRoute.prefix(distance: distance, points: points, cumulative: cumulative)
  }

  private func slice(from start: Double, to end: Double) -> [RouteVertex] {
    SegmentedRoute.slice(from: start, to: end, points: points, cumulative: cumulative)
  }

  /// 불꽃, 발자국, 메추리 효과의 그리기 값. 미리보기(preset-candidates.tsx CandidatePresetLayer)와 같은 값을 만든다.
  /// 색은 segmentLightColors와 같다(따뜻한 흰색은 주변 빛을 살구색으로, 다른 색은 주변 빛이 그 색이고 중심은 흰색 쪽으로).
  private static func makeCandidateEnv(bounds: [(start: Double, end: Double, endMeters: Double)],
    colorHex: String, widthScale: Double) -> CandidateEnv {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    RouteInk.routeColor(colorHex).getRed(&r, green: &g, blue: &b, alpha: &a)
    let line: [Double] = [r, g, b].map { (Double($0) * 255).rounded() }
    let isWarm = line == [255, 243, 236]
    let glow: [Double] = isWarm ? candidateHex(SegmentLightSpec.warmGlow) : line
    let core: [Double] = isWarm ? line : line.map { ($0 * 0.22 + 255 * 0.78 + 0.5).rounded(.down) }
    let lineScale = widthScale.isFinite ? min(2, max(0.5, widthScale)) : 1
    let ends: [Double] = bounds.map { $0.end }
    let labels: [String] = bounds.dropLast().map { SegmentLightSpec.label(endMeters: $0.endMeters) }
    return CandidateEnv(DRAW: drawSeconds, BOUNDS: ends.isEmpty ? [1] : ends, LABELS: labels, line: line, glow: glow, core: core,
      PAL: CandidateEnv.pastels, ws: lineScale, LREF: CandidateEnv.lrefPx)
  }

  /// §6-3 구간 점등: 점등 횟수 5~8회 목표로 구간 단위를 자동 선택 (route-projection.ts와 동일).
  static func segmentUnitMeters(_ totalDistanceMeters: Double) -> Double {
    let km = totalDistanceMeters / 1000
    if km <= 3 { return 500 }
    if km <= 8 { return 1000 }
    if km <= 16 { return 2000 }
    return 5000
  }

  // JS segmentMarkerSize·SegmentGlowMarker와 같은 크기와 빛 분포.
  /// 경계 점: 밝은 점 하나와 은은한 빛(가산 합성). 미리보기의 SegmentGlowMarker와 같다.
  /// 완주 끝점은 조금 더 크고 밝다. 점 크기는 선 두께의 제곱근과 경로 크기를 따른다(미리보기와 같음).
  private static func fillSegmentMarker(at point: CGPoint, glow: UIColor, core: UIColor, lineScale: CGFloat, routeScale: CGFloat,
    pop: Double, isFinish: Bool) {
    let scale = sqrt(lineScale) * routeScale * CGFloat(pop)
    RouteInk.fillRadialGlow(at: point, radius: (isFinish ? SegmentLightSpec.finishGlowRadius : SegmentLightSpec.markerGlowRadius) * scale,
      stops: [(glow, isFinish ? SegmentLightSpec.finishGlowOpacity : SegmentLightSpec.markerGlowOpacity, 0), (glow, 0, 1)])
    RouteInk.fillDot(at: point, radius: (isFinish ? SegmentLightSpec.finishCoreRadius : SegmentLightSpec.markerCoreRadius) * scale, color: core)
  }

  /// 경계의 km 글자. 경로 변형과 상관없이 늘 똑바로, 같은 크기로 그린다(미리보기도 변형을 되돌려 맞춘다).
  private static func drawSegmentLabel(_ text: String, at point: CGPoint, big: Bool, style: SegmentLabelStyle) {
    let look = big ? style.big : style.small
    // 미리보기의 글자 기준선 위치와 맞추려고 글꼴의 위쪽 높이만큼 올려 그린다.
    let baseline = CGPoint(x: point.x + SegmentLightSpec.labelOffsetX, y: point.y + SegmentLightSpec.labelOffsetY)
    (text as NSString).draw(at: CGPoint(x: baseline.x, y: baseline.y - look.ascender), withAttributes: look.attributes)
  }
}

/// 선, 점, 빛을 그리는 도우미. 지금 UIKit 컨텍스트에 그린다.
enum RouteInk {
  static let lineWarm = UIColor(red: 255 / 255, green: 243 / 255, blue: 236 / 255, alpha: 1)
  static let glowColor = UIColor(red: 255 / 255, green: 107 / 255, blue: 74 / 255, alpha: 1)
  /// 따뜻한 흰색 불빛 러너의 주변 빛. editor-style.ts runnerLightColors의 #FF5A2B와 같다.
  static let runnerWarmGlow = UIColor(red: 255 / 255, green: 90 / 255, blue: 43 / 255, alpha: 1)

  // JS editor-style.ts와 같이 6자리 HEX를 검증하고 잘못된 문자열은 기본색으로 읽는다.
  static func routeColor(_ value: String) -> UIColor {
    return hex(value) ?? lineWarm
  }

  // JS runnerLightColors와 같은 RGB 계산. 파스텔 본선과 주변 빛의 대비를 보존한다.
  static func runnerLightColors(_ color: UIColor) -> (glow: UIColor, core: UIColor) {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    let channels = [r, g, b], high = channels.max() ?? 1, low = channels.min() ?? 0
    let glow = channels.map { high == low ? $0 : (255 * (1 - 0.78 * (high - $0) / (high - low))).rounded() / 255 }
    let core = channels.map { (255 * ($0 * 0.22 + 0.78)).rounded() / 255 }
    return (UIColor(red: glow[0], green: glow[1], blue: glow[2], alpha: 1),
      UIColor(red: core[0], green: core[1], blue: core[2], alpha: 1))
  }

  static func strokePath(_ points: [CGPoint], color: UIColor, width: CGFloat, glowRadius: CGFloat = 0, glowColor: UIColor? = nil) {
    strokePath(points.map { RouteVertex(point: $0, segment: 0) }, color: color, width: width, glowRadius: glowRadius, glowColor: glowColor)
  }

  static func strokePath(_ points: [RouteVertex], color: UIColor, width: CGFloat, glowRadius: CGFloat = 0, glowColor: UIColor? = nil,
    cap: CGLineCap = .round, blend: CGBlendMode = .normal) {
    guard points.count >= 2 else { return }
    let line = CGMutablePath()
    line.move(to: points[0].point)
    for index in 1..<points.count {
      if points[index].segment != points[index - 1].segment { line.move(to: points[index].point) }
      else { line.addLine(to: points[index].point) }
    }
    // 선 그리기(stroke) 대신 외곽선을 만들어 한 번에 채운다. CoreGraphics는 선분이 256개 이상인 경로를 선으로 그릴 때
    // 127개씩 나눠 그리고, 나뉜 조각이 겹치는 곳(이음매의 둥근 끝, 여러 바퀴 겹친 길)을 여러 번 칠한다. 반투명 선과 빛 겹에서
    // 이음매마다 밝은 점이 보였다. 미리보기(Skia)처럼 한 번만 칠한다. 나뉘지 않는 경로는 선 그리기와 거의 같다
    // (차이 최대 2단계, 2026-12-04 확인). 구현 노트: docs/product/features/route-stroke-seams.md
    let path = UIBezierPath(cgPath: line.copy(strokingWithWidth: width, lineCap: cap, lineJoin: .round, miterLimit: 10))

    guard let ctx = UIGraphicsGetCurrentContext(), glowRadius > 0 else {
      color.setFill()
      path.fill(with: blend, alpha: 1)
      return
    }
    ctx.saveGState()
    ctx.setShadow(offset: .zero, blur: glowRadius, color: (glowColor ?? color).cgColor)
    color.setFill()
    path.fill(with: blend, alpha: 1)
    ctx.restoreGState()
  }

  /// 빛 세 겹. 같은 선을 굵기만 바꿔 세 번 그린다(보통 합성). 미리보기의 glowLayers 경로와 같다.
  static func strokeGlow(_ points: [RouteVertex], color: UIColor, width: CGFloat, strength: CGFloat, cap: CGLineCap = .round) {
    for layer in LightRunnerSpec.glowLayers(width: width, strength: strength) {
      strokePath(points, color: color.withAlphaComponent(layer.opacity), width: layer.width, cap: cap)
    }
  }

  /// 불빛 러너 머리의 빛 번짐(가산 합성, 시안과 같음). 테두리 없이 가장자리로 갈수록 사라진다.
  /// 미리보기의 RadialGradient + blendMode plus와 같다. 밝은 배경에서는 혜성 꼬리의 빛이 머리 둘레를 대신 밝힌다.
  static func fillBloom(at center: CGPoint, radius: CGFloat, core: UIColor, glow: UIColor, coreAlpha: CGFloat, glowAlpha: CGFloat) {
    fillRadialGlow(at: center, radius: radius, stops: [(core, coreAlpha, 0), (glow, glowAlpha, 0.35), (glow, 0, 1)])
  }

  static func strokeCircle(center: CGPoint, radius: CGFloat, width: CGFloat, color: UIColor) {
    let circle = UIBezierPath(arcCenter: center, radius: radius, startAngle: 0, endAngle: .pi * 2, clockwise: true)
    circle.lineWidth = width
    color.setStroke()
    circle.stroke()
  }

  static func fillDot(at point: CGPoint, radius: CGFloat, color: UIColor, glowRadius: CGFloat = 0, glowColor: UIColor? = nil) {
    let rect = CGRect(x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2)
    let dotPath = UIBezierPath(ovalIn: rect)
    guard let ctx = UIGraphicsGetCurrentContext(), glowRadius > 0 else {
      color.setFill()
      dotPath.fill()
      return
    }
    ctx.saveGState()
    ctx.setShadow(offset: .zero, blur: glowRadius, color: (glowColor ?? color).cgColor)
    color.setFill()
    dotPath.fill()
    ctx.restoreGState()
  }

  /// 반경 그라데이션 빛(기본은 가산 합성). stops는 (색, 불투명도, 위치 0~1).
  static func fillRadialGlow(at center: CGPoint, radius: CGFloat, stops: [(UIColor, CGFloat, CGFloat)], blend: CGBlendMode = .plusLighter) {
    guard radius > 0, let ctx = UIGraphicsGetCurrentContext(), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return }
    let colors = stops.map { $0.0.withAlphaComponent($0.1).cgColor } as CFArray
    let locations = stops.map { $0.2 }
    guard let gradient = CGGradient(colorsSpace: space, colors: colors, locations: locations) else { return }
    ctx.saveGState()
    ctx.setBlendMode(blend)
    ctx.drawRadialGradient(gradient, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
    ctx.restoreGState()
  }

  // 자유 색상은 불투명 sRGB 6자리만 허용한다. 기존 팔레트도 같은 경로로 읽는다.
  static func hex(_ value: String) -> UIColor? {
    guard value.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil,
      let rgb = UInt32(value.dropFirst(), radix: 16) else { return nil }
    return UIColor(red: CGFloat((rgb >> 16) & 255) / 255,
      green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
  }
}
