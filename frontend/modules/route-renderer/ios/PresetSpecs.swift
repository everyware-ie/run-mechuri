import Foundation
import CoreGraphics

// 프리셋 연출 수치와 계산(FRD route-rendering §6-2 불빛 러너, §6-3 구간 점등).
// 미리보기의 src/lib/light-runner.ts(LIGHT_RUNNER)와 src/lib/segment-lighting.ts(SEGMENT_LIGHT)와 같은 값이다.
// 이름도 같게 둔다. src/lib/preset-spec-parity.test.ts가 두 쪽 숫자가 같은지 검사하고,
// tests/PresetSpecChecks.swift가 계산을 검사한다(scripts/check-clip-storage.sh).
// 수치는 1080×1920 캔버스 기준. 근거: docs/product/features/light-runner-refinement.md, segment-lighting-refinement.md

enum LightRunnerSpec {
  // 최근 잔광(혜성 꼬리) 길이: 시안처럼 경로 길이의 16%, 너무 짧거나 긴 경로만 범위 안으로(경로 크기 1배 px).
  static let hotTrailRatio: Double = 0.16
  static let hotTrailMinPx: Double = 200
  static let hotTrailMaxPx: Double = 600
  // 혜성 꼬리를 나눠 계산하는 조각 수(시안과 같음). 그릴 때는 조각마다 머리까지 겹쳐 쌓는다(cometLayer).
  static let cometSegments = 14
  // 조각의 중심 선: 시안처럼 굵기 4.4 → 10.4, 불투명도 0.25 → 1. 지나온 길(굵기 6, 0.6) 위에 겹친다.
  static let cometWidthTail: CGFloat = 4.4
  static let cometWidthHead: CGFloat = 10.4
  static let cometOpacityTail: CGFloat = 0.25
  // 조각의 빛: 시안처럼 기준 굵기 4.4 → 10, 세기 0.25 → 0.9. 지나온 길의 빛(0.5) 위에 겹친다.
  static let cometGlowWidthTail: CGFloat = 4.4
  static let cometGlowWidthHead: CGFloat = 10
  static let cometGlowStrengthTail: CGFloat = 0.25
  static let cometGlowStrengthHead: CGFloat = 0.9
  // 혜성 꼬리 중심 선에 가산 합성으로 한 번 더 얹는 주변 빛의 세기(선 굵기로만 그림, 2026-12-02).
  static let cometCoreTint: CGFloat = 0.12
  // 지나온 길: 가는 중심 선과 옅은 빛. 혜성 꼬리만 밝고 지나온 길은 은은하게 남는다(시안 2026-12-01).
  static let trailWidth: CGFloat = 6
  static let trailOpacity: CGFloat = 0.6
  static let trailGlowStrength: CGFloat = 0.5
  // 마무리에서 밝아진 선.
  static let finishWidth: CGFloat = 9.2
  static let finishOpacity: CGFloat = 0.96
  static let finishGlowWidth: CGFloat = 8.8
  static let finishGlowStrength: CGFloat = 1.15
  // 빛 세 겹. 기준 굵기의 배수와 불투명도. 바깥 겹부터. 세기를 곱한다.
  // 밝은 배경에서도 빛이 보이게 보통 합성으로 그린다(2026-12-01). 어두운 배경에서는 가산 합성과 거의 같다.
  static let glowWideScale: CGFloat = 6.5
  static let glowWideOpacity: CGFloat = 0.045
  static let glowMidScale: CGFloat = 3.6
  static let glowMidOpacity: CGFloat = 0.09
  static let glowNearScale: CGFloat = 2
  static let glowNearOpacity: CGFloat = 0.2
  static let headRadius: CGFloat = 36
  static let sweepHeadRadius: CGFloat = 28
  static let sweepSeconds: Double = 0.9
  static let ringSeconds: Double = 0.8
  static let ringRadiusFrom: CGFloat = 24
  static let ringRadiusTo: CGFloat = 216
  static let ringWidth: CGFloat = 6.4
  static let ringOpacity: CGFloat = 0.6
  static let endDotRadius: CGFloat = 10.4

  /// 마무리가 움직이는 프레임 수. 사진 배경 영상은 이만큼 더 그린 뒤 장면을 반복한다.
  static func endingFrames(fps: Int) -> Int { Int((max(sweepSeconds, ringSeconds) * Double(fps)).rounded(.up)) }

  static func easeOutCubic(_ t: Double) -> Double {
    let x = min(1, max(0, t))
    return 1 - pow(1 - x, 3)
  }

  /// front: 밝아진 구간의 시작(경로 비율, 1이면 아직, 0이면 전체). ring: 빛 고리 진행(0~1).
  static func ending(holdSeconds: Double) -> (front: Double, ring: Double) {
    let hold = max(0, holdSeconds)
    return (1 - easeOutCubic(hold / sweepSeconds), min(1, hold / ringSeconds))
  }

  static func ring(_ progress: Double) -> (radius: CGFloat, opacity: CGFloat) {
    let k = min(1, max(0, progress))
    return (ringRadiusFrom + (ringRadiusTo - ringRadiusFrom) * CGFloat(easeOutCubic(k)), k >= 1 ? 0 : ringOpacity * CGFloat(1 - k))
  }

  /// 혜성 꼬리 길이(px). totalDistance는 경로 전체 길이, scale은 경로 크기 배율. TS cometLength와 같다.
  static func cometLength(totalDistance: Double, scale: Double) -> Double {
    min(hotTrailMaxPx * scale, max(hotTrailMinPx * scale, hotTrailRatio * totalDistance))
  }

  /// 혜성 꼬리의 index번째 조각(0이 뒤 끝). 거리는 캔버스 픽셀이고 trailLength는 꼬리 전체 길이.
  static func cometSegment(_ index: Int, headDistance: Double, trailLength: Double)
    -> (start: Double, end: Double, width: CGFloat, opacity: CGFloat, glowWidth: CGFloat, glowStrength: CGFloat) {
    let a = Double(index) / Double(cometSegments), b = Double(index + 1) / Double(cometSegments)
    return (max(0, headDistance - trailLength * (1 - a)), max(0, headDistance - trailLength * (1 - b)),
      max(trailWidth, cometWidthTail + (cometWidthHead - cometWidthTail) * CGFloat(b)),
      cometOpacityTail + (1 - cometOpacityTail) * CGFloat(b),
      cometGlowWidthTail + (cometGlowWidthHead - cometGlowWidthTail) * CGFloat(b),
      cometGlowStrengthTail + (cometGlowStrengthHead - cometGlowStrengthTail) * CGFloat(b))
  }

  /// 불투명도 from인 곳에 한 겹을 얹어 to가 되게 하는 그 겹의 불투명도. TS stackedAlpha와 같다.
  static func stackedAlpha(from: CGFloat, to: CGFloat) -> CGFloat {
    from >= 1 ? 0 : max(0, 1 - (1 - to) / (1 - from))
  }

  /// 지나온 길 위에 index번째 조각의 중심 선을 얹은 불투명도(시안과 같은 결과). TS cometCoreOpacity와 같다.
  static func cometCoreOpacity(_ index: Int) -> CGFloat {
    1 - (1 - trailOpacity) * (1 - cometSegment(index, headDistance: 0, trailLength: 1).opacity)
  }

  /// 혜성 꼬리 빛 세 겹의 조각마다 쌓을 불투명도. 시안은 조각의 둥근 끝이 이웃 자리까지 번지고 가산 합성이라 겹친 만큼 더해진다.
  /// 그 합을 목표로 삼아 보통 합성으로 쌓아도 같아지게 나눈다(2026-12-02). TS cometGlowStack과 같다.
  static func cometGlowStack(trailLength: Double, widthScale: CGFloat) -> [[CGFloat]] {
    let seg = trailLength / Double(cometSegments)
    let scales = [glowWideScale, glowMidScale, glowNearScale]
    let opacities = [glowWideOpacity, glowMidOpacity, glowNearOpacity]
    let pieces: [(d0: Double, d1: Double, width: CGFloat, strength: CGFloat)] = (0..<cometSegments).map { i in
      let part = cometSegment(i, headDistance: trailLength, trailLength: trailLength)
      return (Double(i) * seg, Double(i + 1) * seg, part.glowWidth * widthScale, part.glowStrength)
    }
    func target(_ m: Int, _ j: Int) -> CGFloat {
      var sum = trailGlowStrength
      for p in pieces {
        let reach = Double(scales[m] * p.width / 2)
        let overlap = min(pieces[j].d1, p.d1 + reach) - max(pieces[j].d0, p.d0 - reach)
        if overlap > 0 { sum += p.strength * CGFloat(overlap / seg) }
      }
      return min(0.95, opacities[m] * sum)
    }
    func ratio(_ j: Int) -> [CGFloat] {
      let wide = 1 - target(0, j)
      let mid = wide - target(1, j)
      let near = max(0.02, mid - target(2, j))
      return [wide, mid / wide, near / mid]
    }
    // 머리 바로 뒤에서 시안의 빛이 줄어드는 자리는 앞 값에 머물고, 다음 겹은 실제로 쌓인 값에서 이어 계산한다.
    var result: [[CGFloat]] = []
    var built = opacities.map { 1 - $0 * trailGlowStrength }
    for j in 0..<cometSegments {
      let now = ratio(j)
      let layer = (0..<3).map { max(0, 1 - now[$0] / built[$0]) }
      result.append(layer)
      built = (0..<3).map { built[$0] * (1 - layer[$0]) }
    }
    return result
  }

  /// 혜성 꼬리의 index번째 겹. index번째 조각의 시작에서 머리까지를 한 선으로 그려 겹쳐 쌓는다(2026-12-02).
  /// 빛 굵기는 바로 앞 조각을 따른다. 빛은 모두 먼저 깔고 중심 선은 그 위에 그린다. TS cometLayer와 같다.
  static func cometLayer(_ index: Int, headDistance: Double, trailLength: Double, widthScale: CGFloat = 1)
    -> (start: Double, end: Double, width: CGFloat, opacity: CGFloat, glowWidth: CGFloat, glowOpacities: [CGFloat]) {
    let part = cometSegment(index, headDistance: headDistance, trailLength: trailLength)
    let ahead = cometSegment(min(cometSegments - 1, index + 1), headDistance: headDistance, trailLength: trailLength)
    let below = index > 0 ? cometCoreOpacity(index - 1) : trailOpacity
    return (part.start, max(0, headDistance), part.width, stackedAlpha(from: below, to: cometCoreOpacity(index)),
      ahead.glowWidth, cometGlowStack(trailLength: trailLength, widthScale: widthScale)[index])
  }

  /// 빛 세 겹의 굵기와 불투명도. width는 기준 굵기, strength는 세기. TS glowLayers와 같다.
  static func glowLayers(width: CGFloat, strength: CGFloat) -> [(width: CGFloat, opacity: CGFloat)] {
    [(width * glowWideScale, min(1, glowWideOpacity * strength)),
     (width * glowMidScale, min(1, glowMidOpacity * strength)),
     (width * glowNearScale, min(1, glowNearOpacity * strength))]
  }
}

enum SegmentLightSpec {
  static let onSeconds: Double = 0.3
  static let flashSeconds: Double = 0.7
  static let flashBoost: Double = 1.3
  static let pulseSeconds: Double = 0.9
  static let pulseBoost: Double = 0.8
  static let popSeconds: Double = 0.5
  static let popBoost: Double = 0.7
  static let markerCoreRadius: CGFloat = 10
  static let finishCoreRadius: CGFloat = 12
  static let markerGlowRadius: CGFloat = 28
  static let markerGlowOpacity: CGFloat = 0.55
  static let finishGlowRadius: CGFloat = 35
  static let finishGlowOpacity: CGFloat = 0.75
  static let labelBigSeconds: Double = 1.2
  static let labelBigSize: CGFloat = 44
  static let labelSmallSize: CGFloat = 38
  static let labelSmallOpacity: CGFloat = 0.6
  static let labelOffsetX: CGFloat = 36
  static let labelOffsetY: CGFloat = -32
  static let headTipPx: Double = 100
  static let headTipParts = 6
  static let headGlowRadius: CGFloat = 36
  static let headDotRadius: CGFloat = 6.8
  static let headTipWidth: CGFloat = 6.8
  // 미리 깔린 흐린 전체 경로, 구간 선(켜지기 전 → 켜진 뒤), 켜진 구간의 빛 세 겹(시안 2026-12-01).
  static let ghostWidth: CGFloat = 6.4
  static let ghostOpacity: CGFloat = 0.16
  static let lineWidth: CGFloat = 6.8
  static let lineWidthOn: CGFloat = 8.8
  static let lineOpacity: CGFloat = 0.5
  static let lineOpacityOn: CGFloat = 0.96
  static let glowWidth: CGFloat = 8
  static let glowStrength: CGFloat = 0.9
  /// 따뜻한 흰색 선의 주변 빛. 다른 색은 고른 색 그대로 번진다.
  static let warmGlow = "#FFC4A3"

  /// 연출이 움직이는 프레임 수. 마지막 경계의 km 글자가 작아질 때까지 그린다.
  static func endingFrames(fps: Int) -> Int { Int((max(pulseSeconds, labelBigSeconds) * Double(fps)).rounded(.up)) }

  static func easeOutCubic(_ t: Double) -> Double {
    let x = min(1, max(0, t))
    return 1 - pow(1 - x, 3)
  }

  /// age: 구간이 켜진 뒤 경과(초, 음수면 아직), hold: 완주 뒤 경과(초, 완주 전 음수).
  static func state(age: Double, hold: Double) -> (lit: Bool, on: Double, flash: Double, glow: Double, pop: Double, big: Bool) {
    let lit = age >= 0
    let flash = lit ? max(0, 1 - age / flashSeconds) : 0
    let pulse = hold >= 0 ? 1 + pulseBoost * max(0, 1 - hold / pulseSeconds) : 1
    let pop = lit && age < popSeconds ? 1 + popBoost * sin(.pi * age / popSeconds) : 1
    return (lit, lit ? easeOutCubic(age / onSeconds) : 0, flash, (1 + flashBoost * flash) * pulse, pop, lit && age < labelBigSeconds)
  }

  /// 경계의 거리 글자. 0.5km 단위는 소수 한 자리, 나머지는 정수.
  static func label(endMeters: Double) -> String {
    let km = (endMeters / 100).rounded() / 10
    return km == km.rounded() ? "\(Int(km)) km" : String(format: "%.1f km", km)
  }

  /// 그려지는 선 끝(머리)의 index번째 겹. index번째 조각의 시작에서 머리까지 그려 겹쳐 쌓고, 쌓인 결과가 조각마다
  /// 시안의 밝기(0.5 → 0.95)가 된다. back은 머리에서 겹의 시작까지 거리(경로 크기 1배). TS segmentHeadTipLayer와 같다.
  static func headTipLayer(_ index: Int) -> (back: Double, width: CGFloat, opacity: CGFloat) {
    let n = Double(headTipParts), a = Double(index) / n, b = Double(index + 1) / n
    let below: CGFloat = index > 0 ? CGFloat(0.5 + 0.45 * (Double(index) / n)) : 0
    return (headTipPx * (1 - a), headTipWidth * CGFloat(1 + 0.35 * b),
      LightRunnerSpec.stackedAlpha(from: below, to: CGFloat(0.5 + 0.45 * b)))
  }
}

// 수정 B HTML: 선 3 / 점 지름 8.1 / 투명 간격 3. src/lib/trace-style.ts와 같음.
enum TraceSpec {
  static let lineWidth: CGFloat = 9
  static let dotRadius: CGFloat = 12.15
  static let gap: CGFloat = 9
}

enum TraceDrawing {
  /// 클립을 선에만 적용한다. 이미 그려진 사진·영상 배경은 그대로 보인다.
  static func draw(_ cg: CGContext, start: CGPoint, color: CGColor, widthScale: CGFloat, stroke: () -> Void) {
    let inner = TraceSpec.dotRadius * widthScale
    let outer = (TraceSpec.dotRadius + TraceSpec.gap) * widthScale
    cg.saveGState()
    cg.beginPath()
    cg.addRect(cg.boundingBoxOfClipPath)
    cg.addEllipse(in: CGRect(x: start.x - outer, y: start.y - outer, width: outer * 2, height: outer * 2))
    cg.clip(using: .evenOdd)
    stroke()
    cg.restoreGState()
    cg.saveGState()
    cg.setFillColor(color)
    cg.fillEllipse(in: CGRect(x: start.x - inner, y: start.y - inner, width: inner * 2, height: inner * 2))
    cg.restoreGState()
  }
}
