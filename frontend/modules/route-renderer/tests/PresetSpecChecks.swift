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
    // 구간 점등: TS segmentLightingState, segmentLabel과 같은 결과.
    precondition(!SegmentLightSpec.state(age: -0.1, hold: -1).lit, "Not lit before the boundary")
    precondition(abs(SegmentLightSpec.state(age: SegmentLightSpec.onSeconds, hold: -1).on - 1) < 1e-9, "Fully on after onSeconds")
    precondition(abs(SegmentLightSpec.state(age: 0, hold: -1).glow - (1 + SegmentLightSpec.flashBoost)) < 1e-9, "Flash at lighting")
    precondition(abs(SegmentLightSpec.state(age: 5, hold: 0).glow - (1 + SegmentLightSpec.pulseBoost)) < 1e-9, "Pulse at finish")
    precondition(SegmentLightSpec.state(age: 1, hold: -1).big && !SegmentLightSpec.state(age: 1.2, hold: -1).big, "Label shrinks")
    precondition(SegmentLightSpec.label(endMeters: 500) == "0.5 km" && SegmentLightSpec.label(endMeters: 1500) == "1.5 km", "Half km labels")
    precondition(SegmentLightSpec.label(endMeters: 6000) == "6 km" && SegmentLightSpec.label(endMeters: 10000) == "10 km", "Whole km labels")
    precondition(SegmentLightSpec.endingFrames(fps: 30) == 36, "Ending frames at 30fps")
    print("Preset specs: 15 checks passed")
  }
}
