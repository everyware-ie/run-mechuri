import CoreGraphics
import Foundation

// 새 프리셋 후보(탐색용) 영상 그리기 확인. 맥에서 CandidateDrawing.swift만 컴파일해 돌린다.
@main struct CandidateDrawingChecks {
  static func main() {
    var failures = 0
    func check(_ ok: Bool, _ message: String) { if !ok { failures += 1; print("FAIL:", message) } }

    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    func context(_ w: Int = 1080, _ h: Int = 1920) -> CGContext {
      let cg = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
      cg.setFillColor(CGColor(gray: 0, alpha: 1)); cg.fill(CGRect(x: 0, y: 0, width: w, height: h))
      cg.translateBy(x: 0, y: CGFloat(h)); cg.scaleBy(x: 1, y: -1)
      return cg
    }

    // 시작과 끝이 같은 고리(800점). 실제 기록처럼 선분이 많다.
    let loop = CandidateGeo(points: (0...800).map { i -> CGPoint in
      let t = Double(i) / 800 * 2 * .pi
      return CGPoint(x: 540 + 300 * cos(t), y: 960 + 420 * sin(t) + 60 * sin(3 * t))
    })
    let env = CandidateEnv(DRAW: 9, BOUNDS: [0.2, 0.4, 0.6, 0.8, 1], LABELS: ["1 km", "2 km", "3 km", "4 km"],
      line: [255, 243, 236], glow: [255, 196, 163], core: [255, 243, 236], PAL: CandidateEnv.pastels, ws: 1,
      pace: (0...270).map { 0.5 + 0.4 * sin(Double($0) / 20) }, px: nil, LREF: CandidateEnv.lrefPx)

    // 1. 아홉 가지 모두 그리는 중, 완주 직후, 완주 뒤에 오류 없이 무언가를 그린다.
    for kind in CandidatePreset.allCases {
      var e = env
      if kind == .pixelLine { e.px = CandidateDrawing.pixelMap(loop, CandidateDrawing.pixelCell(4)) }
      for (p, tf) in [(0.0, -1.0), (0.01, -1.0), (0.3, -1.0), (0.65, -1.0), (1.0, 0.0), (1.0, 0.3), (1.0, 1.5), (1.0, 2.97)] {
        let cg = context()
        CandidateDrawing.draw(kind, CandidateCanvas(cg, fontName: "Helvetica-Bold"), loop, p, tf, CandidateDrawing.canvasScale, e)
        if p >= 0.3 {
          let data = cg.data!.assumingMemoryBound(to: UInt8.self)
          var lit = 0
          for y in stride(from: 0, to: 1920, by: 4) { for x in stride(from: 0, to: 1080, by: 4) where data[y * cg.bytesPerRow + x * 4] > 8 { lit += 1 } }
          check(lit > 50, "\(kind.rawValue) p=\(p) tf=\(tf)에서 그린 것이 없다")
        }
      }
    }

    // 2. 반투명 선은 선분이 많아도 한 번만 칠한다(CoreGraphics strokePath는 127개쯤마다 나눠 이음매를 두 번 칠한다).
    do {
      let cg = context(1200, 400)
      let ctx = CandidateCanvas(cg, fontName: "Helvetica-Bold")
      ctx.beginPath()
      for i in 0...1000 { let t = Double(i) / 1000; ctx.lineTo(50 + 1100 * t, 200 + 120 * sin(t * 6.28)) }
      ctx.lineWidth = 52; ctx.lineCap = .round; ctx.lineJoin = .round; ctx.strokeStyle = CandidateColor(r: 1, g: 1, b: 1, a: 0.061); ctx.stroke()
      let data = cg.data!.assumingMemoryBound(to: UInt8.self)
      var doubled = 0
      for y in 0..<400 { for x in 0..<1200 where data[y * cg.bytesPerRow + x * 4] > 20 { doubled += 1 } }
      check(doubled == 0, "반투명 선의 이음매가 두 번 칠해졌다(\(doubled)px)")
    }

    // 3. 픽셀 선 칸: 시안 배율 4에서 13px, 경로 칸(r=0)이 있고 경로 순서로 정렬(candidate-drawing.test.ts와 같다).
    do {
      let px = CandidateDrawing.pixelMap(loop, CandidateDrawing.pixelCell(4))
      check(px.cell == 13, "픽셀 칸 크기 \(px.cell)")
      check(px.list.contains { $0.r == 0 }, "경로 칸이 없다")
      check(zip(px.list, px.list.dropFirst()).allSatisfy { $0.a <= $1.a }, "칸이 경로 순서가 아니다")
    }

    // 4. 색 반올림은 시안의 rgba()와 같다(정수 색, 소수 넷째 자리 불투명도).
    do {
      let c = candidateRGBA([230.5, 244.44, 255], 0.123456)
      check(c.r == 231.0 / 255 && c.g == 244.0 / 255 && c.a == 0.1235, "rgba 반올림 \(c)")
    }

    // 5. 완주 뒤 움직임이 끝나는 시각: 끝까지 움직이는 둘(반짝이, 메추리)만 nil.
    check(CandidatePreset.allCases.filter { $0.endingSeconds == nil } == [.sparkleCursor, .quailRunner], "endingSeconds")

    if failures > 0 { print("Candidate drawing: \(failures) checks failed"); exit(1) }
    print("Candidate drawing: 5 checks passed")
  }
}
