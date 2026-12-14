import AVFoundation
import CoreGraphics
import ExpoModulesCore
import UIKit

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 합동 그리기 판을 9:16 mp4 하나로 만든다. 칸마다 경로가 그려지고(동시에 / 차례로), 끝나면 완성 장면을 보여 준다.
//
// 칸의 배치·경로 좌표·글자 문구는 JS(src/lib/drawing-export.ts)가 계산해 넘긴다. 앱 화면과 같은 값을 쓰기 위해서다.
// 여기서는 그리기만 한다. 배경과 글자는 영상 하나에 한 번만 그려 두고, 프레임마다 경로선만 새로 그린다.

struct BoardClipCellInput: Record {
  // 1080x1920 틀 안의 칸 자리
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  /// "default"는 칸에 맞춰 덮고, "photo"는 9:16 틀을 덮게 맞춘 뒤 칸 크기의 창만 보인다
  @Field var kind: String = "default"
  @Field var backgroundPath: String = ""
  @Field var cropX: Double = 0.5
  @Field var cropY: Double = 0.5
  /// 경로 상자 한 변. 칸 한가운데에 놓인다
  @Field var side: Double = 0
  /// 경로 선 스타일: plain, neon, bold, dash (앱의 RouteStroke와 같은 모양)
  @Field var style: String = "plain"
  /// x0, y0, x1, y1 ... (상자 안 좌표)
  @Field var points: [Double] = []
  @Field var name: String = ""
  @Field var caption: String = ""
  @Field var distance: String = ""
  @Field var sub: String = ""
}

struct BoardClipOptionsInput: Record {
  @Field var cells: [BoardClipCellInput] = []
  /// "together" 동시에 / "sequence" 차례로
  @Field var mode: String = "together"
  @Field var outputFileName: String = ""
}

struct BoardClipResultPayload: Record {
  @Field var outputPath: String = ""
}

enum BoardClipError: Error, LocalizedError {
  case noCells
  case writerSetupFailed
  case pixelBufferPoolMissing
  case encodingFailed

  var errorDescription: String? {
    switch self {
    case .noCells: return "영상에 넣을 칸이 없습니다"
    case .writerSetupFailed: return "비디오 인코더 초기화에 실패했습니다"
    case .pixelBufferPoolMissing: return "프레임 버퍼 풀을 만들지 못했습니다"
    case .encodingFailed: return "영상 파일을 완성하지 못했습니다"
    }
  }
}

enum BoardClip {
  static let width = 1080
  static let height = 1920
  static let fps: Int32 = 30
  static let drawSeconds = 9.0
  static let holdSeconds = 3.0
  static var drawFrames: Int { Int(drawSeconds) * Int(fps) }
  static var totalFrames: Int { drawFrames + Int(holdSeconds) * Int(fps) }

  private static let boardColor = UIColor(red: 0x14 / 255, green: 0x18 / 255, blue: 0x1D / 255, alpha: 1)
  private static let accent = UIColor(red: 1, green: 0x5A / 255, blue: 0x2B / 255, alpha: 1)
  private static let shade = UIColor(red: 11 / 255, green: 13 / 255, blue: 16 / 255, alpha: 0.30)
  private static let pill = UIColor(red: 11 / 255, green: 13 / 255, blue: 16 / 255, alpha: 0.62)

  /// src/lib/drawing.ts cellProgress와 같은 식이다.
  static func progress(mode: String, index: Int, count: Int, t: Double) -> Double {
    let clamped = min(1, max(0, t))
    if mode != "sequence" || count <= 1 { return clamped }
    return min(1, max(0, clamped * Double(count) - Double(index)))
  }

  static func outputURL(named name: String) throws -> URL {
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let directory = try LocalClipStorage.prepare(in: documents)
    return directory.appendingPathComponent("\(name).mp4")
  }

  static func render(_ options: BoardClipOptionsInput, onProgress: (Double) -> Void) throws -> URL {
    let cells = options.cells.filter { $0.width > 0 && $0.height > 0 }
    guard !cells.isEmpty else { throw BoardClipError.noCells }
    let url = try outputURL(named: options.outputFileName.isEmpty ? "board-\(UUID().uuidString)" : options.outputFileName)
    if FileManager.default.fileExists(atPath: url.path) { try? FileManager.default.removeItem(at: url) }

    let size = CGSize(width: width, height: height)
    let backgroundLayer = makeBackgroundLayer(cells, size: size)
    let textLayer = makeTextLayer(cells, size: size)

    guard let writer = try? AVAssetWriter(outputURL: url, fileType: .mp4) else { throw BoardClipError.writerSetupFailed }
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
    ])
    input.expectsMediaDataInRealTime = false
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
      kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
    ])
    guard writer.canAdd(input) else { throw BoardClipError.writerSetupFailed }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? BoardClipError.writerSetupFailed }
    writer.startSession(atSourceTime: .zero)

    var completed = false
    defer { if !completed { writer.cancelWriting(); try? FileManager.default.removeItem(at: url) } }

    for frame in 0..<totalFrames {
      try autoreleasepool {
        let t = min(1, Double(frame) / Double(drawFrames))
        guard let pool = adaptor.pixelBufferPool else { throw BoardClipError.pixelBufferPoolMissing }
        var buffer: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let pixels = buffer else {
          throw BoardClipError.pixelBufferPoolMissing
        }
        CVPixelBufferLockBaseAddress(pixels, [])
        defer { CVPixelBufferUnlockBaseAddress(pixels, []) }
        guard let context = CGContext(
          data: CVPixelBufferGetBaseAddress(pixels), width: width, height: height, bitsPerComponent: 8,
          bytesPerRow: CVPixelBufferGetBytesPerRow(pixels), space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
        ) else { throw BoardClipError.pixelBufferPoolMissing }
        let full = CGRect(x: 0, y: 0, width: width, height: height)
        if let image = backgroundLayer { context.draw(image, in: full) }
        // 경로선은 왼쪽 위가 원점인 좌표로 그린다
        context.saveGState()
        context.translateBy(x: 0, y: CGFloat(height))
        context.scaleBy(x: 1, y: -1)
        for (index, cell) in cells.enumerated() {
          drawRoute(cell, progress: progress(mode: options.mode, index: index, count: cells.count, t: t), in: context)
        }
        context.restoreGState()
        if let image = textLayer { context.draw(image, in: full) }

        while !input.isReadyForMoreMediaData {
          guard writer.status == .writing else { throw writer.error ?? BoardClipError.encodingFailed }
          Thread.sleep(forTimeInterval: 0.002)
        }
        guard adaptor.append(pixels, withPresentationTime: CMTime(value: Int64(frame), timescale: fps)) else {
          throw writer.error ?? BoardClipError.encodingFailed
        }
      }
      if frame % 6 == 0 { onProgress(Double(frame) / Double(totalFrames)) }
    }

    input.markAsFinished()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    guard writer.status == .completed else { throw writer.error ?? BoardClipError.encodingFailed }
    completed = true
    onProgress(1)
    return url
  }

  // MARK: - 정적 레이어

  private static func loadImage(_ path: String) -> UIImage? {
    UIImage(contentsOfFile: path.replacingOccurrences(of: "file://", with: ""))
  }

  private static func staticFormat(opaque: Bool) -> UIGraphicsImageRendererFormat {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = opaque
    return format
  }

  /// 배경 사진과 어두운 막. 칸 사이는 판 색이 보인다.
  private static func makeBackgroundLayer(_ cells: [BoardClipCellInput], size: CGSize) -> CGImage? {
    UIGraphicsImageRenderer(size: size, format: staticFormat(opaque: true)).image { rendererContext in
      let ctx = rendererContext.cgContext
      boardColor.setFill()
      ctx.fill(CGRect(origin: .zero, size: size))
      for cell in cells {
        let rect = CGRect(x: cell.x, y: cell.y, width: cell.width, height: cell.height)
        ctx.saveGState()
        ctx.clip(to: rect)
        if let image = loadImage(cell.backgroundPath), image.size.width > 0, image.size.height > 0 {
          image.draw(in: backgroundRect(for: cell, image: image, rect: rect, frame: size))
        }
        shade.setFill()
        ctx.fill(rect)
        ctx.restoreGState()
      }
    }.cgImage
  }

  /// 칸에 놓을 사진의 자리. 앱 화면(drawing-board.tsx, drawing.ts visibleRegion)과 같은 계산이다.
  private static func backgroundRect(for cell: BoardClipCellInput, image: UIImage, rect: CGRect, frame: CGSize) -> CGRect {
    let pw = image.size.width, ph = image.size.height
    if cell.kind == "photo" {
      let s = max(frame.width / pw, frame.height / ph)
      let w = min(pw, rect.width / s), h = min(ph, rect.height / s)
      let rx = max(0, min(pw - w, cell.cropX * pw - w / 2))
      let ry = max(0, min(ph - h, cell.cropY * ph - h / 2))
      return CGRect(x: rect.minX - rx * s, y: rect.minY - ry * s, width: pw * s, height: ph * s)
    }
    let s = max(rect.width / pw, rect.height / ph)
    return CGRect(x: rect.midX - pw * s / 2, y: rect.midY - ph * s / 2, width: pw * s, height: ph * s)
  }

  private static func font(_ size: CGFloat) -> UIFont {
    UIFont(name: "Pretendard-Bold", size: size) ?? .systemFont(ofSize: size, weight: .bold)
  }

  /// 이름, 한 줄 글, 거리. 경로선 위에 겹쳐 올린다.
  private static func makeTextLayer(_ cells: [BoardClipCellInput], size: CGSize) -> CGImage? {
    UIGraphicsImageRenderer(size: size, format: staticFormat(opaque: false)).image { rendererContext in
      let ctx = rendererContext.cgContext
      for cell in cells {
        let rect = CGRect(x: cell.x, y: cell.y, width: cell.width, height: cell.height)
        let u = rect.width / 24
        let shadow = NSShadow()
        shadow.shadowColor = UIColor.black.withAlphaComponent(0.55)
        shadow.shadowOffset = CGSize(width: 0, height: 1)
        shadow.shadowBlurRadius = 6 * u / 22
        func attrs(_ size: CGFloat, alpha: CGFloat = 1) -> [NSAttributedString.Key: Any] {
          [.font: font(size), .foregroundColor: UIColor.white.withAlphaComponent(alpha), .shadow: shadow]
        }

        ctx.saveGState()
        ctx.clip(to: rect)

        // 한 줄 글: 가운데, 어두운 막 위
        if !cell.caption.isEmpty {
          let textSize = (cell.caption as NSString).size(withAttributes: [.font: font(u * 1.2)])
          let maxWidth = rect.width * 0.8 - u * 1.6
          let w = min(textSize.width, maxWidth)
          let box = CGRect(x: rect.midX - (w + u * 1.6) / 2, y: rect.midY - (textSize.height + u * 0.7) / 2,
                           width: w + u * 1.6, height: textSize.height + u * 0.7)
          pill.setFill()
          UIBezierPath(roundedRect: box, cornerRadius: u * 0.7).fill()
          let style = NSMutableParagraphStyle()
          style.alignment = .center
          style.lineBreakMode = .byTruncatingTail
          (cell.caption as NSString).draw(
            in: CGRect(x: box.minX + u * 0.8, y: box.minY + u * 0.35, width: w, height: textSize.height),
            withAttributes: [.font: font(u * 1.2), .foregroundColor: UIColor.white, .paragraphStyle: style])
        }

        // 이름: 왼쪽 위. 동그란 아이콘과 함께
        let avatar = CGRect(x: rect.minX + u * 0.8, y: rect.minY + u * 0.7, width: u * 1.9, height: u * 1.9)
        accent.setFill()
        UIBezierPath(ovalIn: avatar).fill()
        let symbol = UIImage.SymbolConfiguration(pointSize: u * 1.1, weight: .bold)
        if let icon = UIImage(systemName: "figure.run", withConfiguration: symbol)?.withTintColor(.white, renderingMode: .alwaysOriginal) {
          let s = icon.size
          icon.draw(in: CGRect(x: avatar.midX - s.width / 2, y: avatar.midY - s.height / 2, width: s.width, height: s.height))
        }
        if !cell.name.isEmpty {
          let nameFont = font(u * 1.1)
          let h = nameFont.lineHeight
          (cell.name as NSString).draw(
            in: CGRect(x: avatar.maxX + 6 * u / 22, y: avatar.midY - h / 2, width: rect.width * 0.5, height: h),
            withAttributes: attrs(u * 1.1))
        }

        // 거리와 시간·페이스: 오른쪽 아래
        let bottom = rect.maxY - u * 0.7
        let right = rect.maxX - u * 0.9
        let big = font(u * 1.9), unit = font(u * 0.95)
        let distance = NSMutableAttributedString(string: cell.distance, attributes: attrs(u * 1.9))
        distance.append(NSAttributedString(string: "km", attributes: attrs(u * 0.95)))
        let distanceSize = distance.size()
        let distanceRect = CGRect(x: right - distanceSize.width, y: bottom - big.lineHeight, width: distanceSize.width + 2, height: big.lineHeight)
        distance.draw(in: distanceRect)
        _ = unit
        if !cell.sub.isEmpty {
          let subFont = font(u * 0.9)
          let w = (cell.sub as NSString).size(withAttributes: [.font: subFont]).width
          (cell.sub as NSString).draw(
            in: CGRect(x: right - w, y: distanceRect.minY - subFont.lineHeight, width: w + 2, height: subFont.lineHeight),
            withAttributes: attrs(u * 0.9, alpha: 0.92))
        }
        ctx.restoreGState()
      }
    }.cgImage
  }

  // MARK: - 프레임마다 그리는 경로

  /// 앞에서부터 progress만큼 그린다. 점과 점 사이도 이어서 부드럽게 늘어난다.
  private static func drawRoute(_ cell: BoardClipCellInput, progress: Double, in ctx: CGContext) {
    let count = cell.points.count / 2
    guard count >= 2, progress > 0 else { return }
    let originX = cell.x + (cell.width - cell.side) / 2
    let originY = cell.y + (cell.height - cell.side) / 2
    func point(_ i: Int) -> CGPoint { CGPoint(x: originX + cell.points[i * 2], y: originY + cell.points[i * 2 + 1]) }

    let line = max(2, cell.width / 90)
    let position = progress * Double(count - 1)
    let whole = min(count - 1, Int(position))
    let path = CGMutablePath()
    path.move(to: point(0))
    if whole >= 1 { for i in 1...whole { path.addLine(to: point(i)) } }
    if whole < count - 1 {
      let a = point(whole), b = point(whole + 1)
      let f = CGFloat(position - Double(whole))
      path.addLine(to: CGPoint(x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f))
    }
    ctx.saveGState()
    ctx.clip(to: CGRect(x: cell.x, y: cell.y, width: cell.width, height: cell.height))
    ctx.setLineCap(.round)
    ctx.setLineJoin(.round)
    strokeRoute(path, line: line, style: cell.style, in: ctx)
    let start = point(0)
    let r = line * 1.6
    ctx.setFillColor(UIColor.white.cgColor)
    ctx.fillEllipse(in: CGRect(x: start.x - r, y: start.y - r, width: r * 2, height: r * 2))
    if progress >= 1 { drawFlag(at: point(count - 1), size: line * 5, in: ctx) }
    ctx.restoreGState()
  }

  /// 스타일별 선. drawing-board.tsx RouteStroke와 같은 굵기와 색이다.
  private static func strokeRoute(_ path: CGPath, line: CGFloat, style: String, in ctx: CGContext) {
    func stroke(_ color: UIColor, _ width: CGFloat, dash: [CGFloat] = []) {
      ctx.setStrokeColor(color.cgColor)
      ctx.setLineWidth(width)
      ctx.setLineDash(phase: 0, lengths: dash)
      ctx.addPath(path)
      ctx.strokePath()
    }
    switch style {
    case "neon":
      stroke(accent.withAlphaComponent(0.22), line * 5)
      stroke(accent.withAlphaComponent(0.5), line * 2.6)
      stroke(.white, line)
    case "bold":
      stroke(.white, line * 2.4)
    case "dash":
      stroke(.white, line * 1.2, dash: [line * 0.1, line * 2.4])
    default:
      stroke(.white, line)
    }
    ctx.setLineDash(phase: 0, lengths: [])
  }

  /// 도착 깃발. drawing-board.tsx Flag와 같은 모양이다.
  private static func drawFlag(at p: CGPoint, size: CGFloat, in ctx: CGContext) {
    let c = size / 4
    ctx.setStrokeColor(UIColor.white.cgColor)
    ctx.setLineWidth(c * 0.5)
    ctx.setLineCap(.round)
    ctx.move(to: p)
    ctx.addLine(to: CGPoint(x: p.x, y: p.y - size))
    ctx.strokePath()
    ctx.setFillColor(UIColor.white.cgColor)
    ctx.fill(CGRect(x: p.x, y: p.y - size, width: c * 4, height: c * 2))
    ctx.setFillColor(UIColor(white: 0.07, alpha: 1).cgColor)
    for (dx, dy) in [(0.0, 0.0), (2.0, 0.0), (1.0, 1.0), (3.0, 1.0)] {
      ctx.fill(CGRect(x: p.x + CGFloat(dx) * c, y: p.y - size + CGFloat(dy) * c, width: c, height: c))
    }
  }
}
