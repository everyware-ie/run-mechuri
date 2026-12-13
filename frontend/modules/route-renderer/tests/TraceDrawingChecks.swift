import Foundation
import CoreGraphics

@main
struct TraceDrawingChecks {
  static func main() {
    var checks = 0
    for scale: CGFloat in [0.5, 1, 2] {
      for width: CGFloat in [0.5, 1, 2] {
        for background in [true, false] {
          let cg = CGContext(data: nil, width: 1100, height: 450, bitsPerComponent: 8, bytesPerRow: 4400,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
          if background {
            cg.setFillColor(CGColor(colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, components: [36/255, 120/255, 160/255, 1])!)
            cg.fill(CGRect(x: 0, y: 0, width: 1100, height: 450))
          }
          let color = CGColor(colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, components: [1, 243/255, 236/255, 1])!
          let start = CGPoint(x: 100 * scale, y: 100 * scale)
          TraceDrawing.draw(cg, start: start, color: color, widthScale: width * scale) {
            cg.setStrokeColor(color)
            cg.setLineWidth(TraceSpec.lineWidth * width * scale)
            cg.setLineCap(.round)
            cg.move(to: start)
            cg.addLine(to: CGPoint(x: 500 * scale, y: start.y))
            cg.strokePath()
          }
          func pixel(_ x: CGFloat, _ y: CGFloat) -> [UInt8] {
            let p = cg.data!.assumingMemoryBound(to: UInt8.self) + (449 - Int(y)) * 4400 + Int(x) * 4
            return Array(UnsafeBufferPointer(start: p, count: 4))
          }
          precondition(pixel(start.x, start.y) == [255, 243, 236, 255], "dot color")
          precondition(pixel((100 + 16.5 * width) * scale, start.y) == (background ? [36, 120, 160, 255] : [0, 0, 0, 0]), "gap preserves background")
          precondition(pixel((100 + 30 * width) * scale, start.y) == [255, 243, 236, 255], "route outside gap")
          // 함수가 클립을 복원해야 뒤에 그리는 러닝 데이터가 잘리지 않는다.
          cg.setFillColor(color)
          cg.fill(CGRect(x: 0, y: 0, width: 1100, height: 450))
          precondition(pixel((100 + 16.5 * width) * scale, start.y) == [255, 243, 236, 255], "clip restored")
          checks += 1
        }
      }
    }
    print("Trace CoreGraphics pixel checks passed: \(checks) scale/width/background combinations")
  }
}
