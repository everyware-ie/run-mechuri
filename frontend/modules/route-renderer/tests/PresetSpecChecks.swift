import Foundation
import CoreGraphics
@main struct PresetSpecChecks {
  static func main() {
    // 불빛 러너 마무리: 완주 순간에는 아직 밝아지지 않았고 훑기가 끝나면 전체가 밝다.
    precondition(LightRunnerSpec.ending(holdSeconds: 0).front == 1, "Sweep starts at the end point")
    precondition(LightRunnerSpec.ending(holdSeconds: LightRunnerSpec.sweepSeconds).front == 0, "Sweep reaches the start")
    precondition(LightRunnerSpec.ring(1).opacity == 0 && LightRunnerSpec.ring(0).radius == LightRunnerSpec.ringRadiusFrom, "Ring fades out")
    precondition(LightRunnerSpec.endingFrames(fps: 30) == 27, "Ending frames at 30fps")
    let tail = LightRunnerSpec.cometSegment(0, headDistance: 1000, trailLength: 260)
    let head = LightRunnerSpec.cometSegment(LightRunnerSpec.cometSegments - 1, headDistance: 1000, trailLength: 260)
    precondition(tail.start == 740 && head.end == 1000 && head.width == LightRunnerSpec.cometWidthHead, "Comet spans the trail")
    let layers = LightRunnerSpec.glowLayers(width: 6, strength: 0.5)
    precondition(layers.count == 3 && layers[0].width == 39 && abs(layers[2].opacity - 0.1) < 1e-9, "Three glow layers")
    precondition(head.glowStrength == LightRunnerSpec.cometGlowStrengthHead && head.opacity == 1, "Comet head is brightest")
    // 혜성 꼬리 겹: 지나온 길 위에 쌓으면 시안의 중심 선 밝기가 된다.
    var clear = 1 - LightRunnerSpec.trailOpacity
    for index in 0..<LightRunnerSpec.cometSegments {
      let layer = LightRunnerSpec.cometLayer(index, headDistance: 1000, trailLength: 260)
      clear *= 1 - layer.opacity
      let part = LightRunnerSpec.cometSegment(index, headDistance: 1000, trailLength: 260)
      let expected = 1 - (1 - LightRunnerSpec.trailOpacity) * (1 - part.opacity)
      precondition(layer.end == 1000 && abs((1 - clear) - expected) < 1e-9, "Comet layers stack to the mockup core")
    }
    // 혜성 꼬리 빛: TS cometLayer와 같은 기준값(light-runner.test.ts).
    let ref = LightRunnerSpec.cometLayer(7, headDistance: 1000, trailLength: 322.58)
    let thick = LightRunnerSpec.cometLayer(7, headDistance: 1000, trailLength: 322.58, widthScale: 1.5)
    precondition(abs(ref.opacity - 0.142857) < 1e-5 && abs(ref.glowOpacities[0] - 0.010392) < 1e-5
      && abs(ref.glowOpacities[2] - 0.063009) < 1e-5 && abs(thick.glowOpacities[0] - 0.015135) < 1e-5, "Comet glow matches TS")
    // 구간 점등 머리 끝 겹: 쌓으면 조각마다 시안의 밝기(0.5 → 0.95)가 된다.
    var tipClear: CGFloat = 1
    for index in 0..<SegmentLightSpec.headTipParts {
      tipClear *= 1 - SegmentLightSpec.headTipLayer(index).opacity
      let expected = CGFloat(0.5 + 0.45 * Double(index + 1) / Double(SegmentLightSpec.headTipParts))
      precondition(abs((1 - tipClear) - expected) < 1e-9, "Head tip layers stack to the mockup brightness")
    }
    // 구간 점등: TS segmentLightingState, segmentLabel과 같은 결과.
    precondition(!SegmentLightSpec.state(age: -0.1, hold: -1).lit, "Not lit before the boundary")
    precondition(abs(SegmentLightSpec.state(age: SegmentLightSpec.onSeconds, hold: -1).on - 1) < 1e-9, "Fully on after onSeconds")
    precondition(abs(SegmentLightSpec.state(age: 0, hold: -1).glow - (1 + SegmentLightSpec.flashBoost)) < 1e-9, "Flash at lighting")
    precondition(abs(SegmentLightSpec.state(age: 5, hold: 0).glow - (1 + SegmentLightSpec.pulseBoost)) < 1e-9, "Pulse at finish")
    precondition(SegmentLightSpec.state(age: 1, hold: -1).big && !SegmentLightSpec.state(age: 1.2, hold: -1).big, "Label shrinks")
    precondition(SegmentLightSpec.label(endMeters: 500) == "0.5 km" && SegmentLightSpec.label(endMeters: 1500) == "1.5 km", "Half km labels")
    precondition(SegmentLightSpec.label(endMeters: 6000) == "6 km" && SegmentLightSpec.label(endMeters: 10000) == "10 km", "Whole km labels")
    precondition(SegmentLightSpec.endingFrames(fps: 30) == 36, "Ending frames at 30fps")
    print("Preset specs: 18 checks passed")
  }
}
