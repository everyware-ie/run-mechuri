import AVFoundation
import CoreGraphics
import ExpoModulesCore
import UIKit

// FRD: docs/specs/frd/group-drawing.md §9 이미지와 영상 만들기
// 러너리즈 한 장을 9:16 영상이나 사진으로 만든다. 모든 칸의 경로가 함께 그려지고, 끝나면 완성 장면을 보여 준다.
//
// 칸의 자리, 경로 좌표, 문구, 한 줄 글의 줄바꿈은 JS(src/lib/drawing-export.ts)가 정해 넘긴다. 미리보기와 같은 값을 쓰기 위해서다.
// 여기서는 그리기만 한다. 경로는 혼자 만드는 영상과 같은 PresetRoute로 그리고, 배경과 글자는 한 번만 그려 두고 겹친다.

struct BoardClipCellInput: Record {
  // 1080x1920 틀 안의 칸 자리
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  /// 아직 안 올린 사람의 빈 자리. 이름과 문구(sub)만 쓴다
  @Field var seat: Bool = false
  /// "default"는 칸에 맞춰 덮고, "photo"는 9:16 틀을 덮게 맞춘 뒤 칸 크기의 창만 보인다
  @Field var kind: String = "default"
  @Field var backgroundPath: String = ""
  @Field var cropX: Double = 0.5
  @Field var cropY: Double = 0.5
  @Field var preset: String = "default-drawing"
  /// 구간을 나누는 실제 거리
  @Field var meters: Double = 0
  /// x0, y0, x1, y1 ... 칸 왼쪽 위가 0이고 칸 너비를 1080으로 본 좌표
  @Field var points: [Double] = []
  @Field var name: String = ""
  @Field var captionLines: [String] = []
  @Field var distance: String = ""
  @Field var sub: String = ""
}

struct BoardClipOptionsInput: Record {
  @Field var cells: [BoardClipCellInput] = []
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

/// 칸 안의 자리와 크기. 칸 너비 358을 기준으로 하고 다른 너비는 비율대로 늘인다.
/// 앱 화면(src/components/cell-face.tsx, src/lib/cell-caption.ts, src/components/board-poster.tsx)과 같은 값이다.
/// src/lib/board-clip-parity.test.ts가 두 쪽이 같은지 검사한다.
enum BoardCellSpec {
  static let base: CGFloat = 358
  static let left: CGFloat = 14
  static let nameTop: CGFloat = 12
  static let nameSize: CGFloat = 17
  static let nameLine: CGFloat = 21
  static let captionTop: CGFloat = 35
  static let captionSize: CGFloat = 13
  static let captionLine: CGFloat = 17
  static let statBottom: CGFloat = 9
  static let subSize: CGFloat = 13
  static let subLine: CGFloat = 17
  static let distanceSize: CGFloat = 27
  static let distanceLine: CGFloat = 33
  static let unitSize: CGFloat = 14
  static let shadowBlur: CGFloat = 6
  static let dim: CGFloat = 0.34
  static let seatNameSize: CGFloat = 20
  static let seatNameLine: CGFloat = 27
  static let seatTextSize: CGFloat = 15
  static let seatTextLine: CGFloat = 21
  static let seatBorder: CGFloat = 1.5
  static let markRight: CGFloat = 16
  static let markTop: CGFloat = 12
  static let markSize: CGFloat = 15
  static let markLine: CGFloat = 21
  static let markOpacity: CGFloat = 0.82
}

enum BoardClip {
  static let width = 1080
  static let height = 1920
  static let fps: Int32 = 30
  static let holdSeconds = 3.0
  static var drawFrames: Int { Int(PresetRoute.drawSeconds) * Int(fps) }
  static var holdFrames: Int { Int(holdSeconds) * Int(fps) }
  static var totalFrames: Int { drawFrames + holdFrames }

  private static let boardColor = UIColor(red: 0x14 / 255, green: 0x18 / 255, blue: 0x1D / 255, alpha: 1)
  private static let seatColor = UIColor(red: 0x11 / 255, green: 0x16 / 255, blue: 0x1B / 255, alpha: 1)
  private static let seatLine = UIColor(red: 237 / 255, green: 241 / 255, blue: 245 / 255, alpha: 0.16)
  private static let seatMuted = UIColor(red: 0xA3 / 255, green: 0xAC / 255, blue: 0xB8 / 255, alpha: 1)

  /// 움직이지 않는 두 층과 칸마다의 경로. 만든 뒤에는 바뀌지 않아 두 worker가 함께 읽는다.
  private struct Scene {
    let background: CGImage
    let text: CGImage
    let tiles: [(rect: CGRect, route: PresetRoute)]
    /// 이 프레임부터 끝까지 같은 장면이다
    let stillFrame: Int
  }

  // MARK: - 만들기

  /// 영상(mp4)을 만들어 파일 주소를 돌려준다.
  static func render(_ options: BoardClipOptionsInput, job: RenderJob, onProgress: (Double) -> Void) throws -> URL {
    let started = CFAbsoluteTimeGetCurrent()
    let scene = try makeScene(options)
    // 저장하거나 올리면 할 일이 끝나는 파일이라, iOS가 비울 수 있는 곳에 둔다
    let url = try cacheFile(options, folder: "board-clips", type: "mp4")
    try? FileManager.default.removeItem(at: url)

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
    defer {
      if !completed {
        if writer.status == .writing { writer.cancelWriting() }
        try? FileManager.default.removeItem(at: url)
      }
    }
    guard let pool = adaptor.pixelBufferPool else { throw BoardClipError.pixelBufferPoolMissing }

    // 두 프레임을 함께 그리고 순서대로 넣는다. 기기가 뜨겁거나 메모리가 모자라면 하나씩 그린다(ParallelRenderBudget).
    let budget = ParallelRenderBudget()
    var still: CVPixelBuffer?
    var frame = 0
    while frame < totalFrames {
      try autoreleasepool {
        try job.checkCancellation()
        var buffers: [CVPixelBuffer] = []
        if let still {
          buffers = [still]
        } else {
          let count = min(budget.allowsParallel ? 2 : 1, scene.stillFrame + 1 - frame)
          for _ in 0..<count { buffers.append(try makeBuffer(pool)) }
          let first = frame
          let targets = buffers
          var drawn = [Bool](repeating: false, count: count)
          drawn.withUnsafeMutableBufferPointer { flags in
            let slots = UncheckedFlags(flags)
            DispatchQueue.concurrentPerform(iterations: count) { lane in
              autoreleasepool { slots.set(lane, draw(scene, frame: first + lane, into: targets[lane])) }
            }
          }
          guard drawn.allSatisfy({ $0 }) else { throw BoardClipError.pixelBufferPoolMissing }
        }
        for buffer in buffers {
          while !input.isReadyForMoreMediaData {
            try job.checkCancellation()
            guard writer.status == .writing else { throw writer.error ?? BoardClipError.encodingFailed }
            Thread.sleep(forTimeInterval: 0.002)
          }
          guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(frame), timescale: fps)) else {
            throw writer.error ?? BoardClipError.encodingFailed
          }
          if frame == scene.stillFrame { still = buffer }
          if frame % 6 == 0 { onProgress(Double(frame) / Double(totalFrames)) }
          frame += 1
        }
      }
    }

    input.markAsFinished()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    while done.wait(timeout: .now() + 0.05) == .timedOut { try job.checkCancellation() }
    try job.checkCancellation()
    guard writer.status == .completed else { throw writer.error ?? BoardClipError.encodingFailed }
    completed = true
    onProgress(1)
    NSLog("[board-clip] cells=%d drawn=%d total=%.3f", options.cells.count, scene.stillFrame + 1, CFAbsoluteTimeGetCurrent() - started)
    return url
  }

  /// 모두 그려진 마지막 장면 한 장(jpg). 영상의 마지막 프레임과 같은 그림이고 영상을 만들지 않는다.
  static func photo(_ options: BoardClipOptionsInput) throws -> URL {
    let scene = try makeScene(options)
    let size = CGSize(width: width, height: height)
    let image = UIGraphicsImageRenderer(size: size, format: staticFormat(opaque: true)).image { context in
      draw(scene, frame: totalFrames - 1, in: context.cgContext)
    }
    guard let data = image.jpegData(compressionQuality: 0.92) else { throw BoardClipError.encodingFailed }
    let url = try cacheFile(options, folder: "still-images", type: "jpg")
    try data.write(to: url, options: .atomic)
    return url
  }

  private static func cacheFile(_ options: BoardClipOptionsInput, folder: String, type: String) throws -> URL {
    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    let directory = caches.appendingPathComponent(folder, isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let name = options.outputFileName.isEmpty ? "board-\(UUID().uuidString)" : options.outputFileName
    return directory.appendingPathComponent("\(name).\(type)")
  }

  /// worker마다 자기 칸에만 쓴다.
  private struct UncheckedFlags: @unchecked Sendable {
    private let flags: UnsafeMutableBufferPointer<Bool>
    init(_ flags: UnsafeMutableBufferPointer<Bool>) { self.flags = flags }
    func set(_ index: Int, _ value: Bool) { flags[index] = value }
  }

  private static func makeBuffer(_ pool: CVPixelBufferPool) throws -> CVPixelBuffer {
    var buffer: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let buffer else {
      throw BoardClipError.pixelBufferPoolMissing
    }
    return buffer
  }

  // MARK: - 한 프레임

  /// 프레임을 버퍼에 바로 그린다. 그리지 못하면 false.
  private static func draw(_ scene: Scene, frame: Int, into buffer: CVPixelBuffer) -> Bool {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let context = CGContext(
      data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8,
      bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
    ) else { return false }
    // 왼쪽 위가 원점인 좌표로 바꾼다
    context.translateBy(x: 0, y: CGFloat(height))
    context.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(context)
    defer { UIGraphicsPopContext() }
    draw(scene, frame: frame, in: context)
    return true
  }

  /// 배경, 칸마다의 경로, 글자 순서로 겹친다. context는 왼쪽 위가 원점이고 지금 UIKit 컨텍스트다.
  private static func draw(_ scene: Scene, frame: Int, in context: CGContext) {
    layer(scene.background, in: context)
    let progress = min(1, Double(frame) / Double(drawFrames))
    let hold = max(0, Double(frame - drawFrames) / Double(fps))
    for tile in scene.tiles {
      // 앱 화면(cell-route.tsx)처럼 칸 너비를 1080으로 보고 그린 뒤 칸 크기로 줄인다
      let shrink = tile.rect.width / PresetRoute.canvas.width
      context.saveGState()
      context.clip(to: tile.rect)
      // 투명한 판에 그린 뒤 얹는다. 배경에 빛을 바로 더하면 밝은 배경에서 미리보기보다 하얘진다
      context.beginTransparencyLayer(in: tile.rect, auxiliaryInfo: nil)
      context.translateBy(x: tile.rect.minX, y: tile.rect.minY)
      context.scaleBy(x: shrink, y: shrink)
      tile.route.draw(in: context, progress: progress, holdSeconds: hold, shrink: shrink)
      context.endTransparencyLayer()
      context.restoreGState()
    }
    layer(scene.text, in: context)
  }

  private static func layer(_ image: CGImage, in context: CGContext) {
    context.saveGState()
    context.translateBy(x: 0, y: CGFloat(height))
    context.scaleBy(x: 1, y: -1)
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    context.restoreGState()
  }

  // MARK: - 움직이지 않는 층

  private static func makeScene(_ options: BoardClipOptionsInput) throws -> Scene {
    let cells = options.cells.filter { $0.width > 0 && $0.height > 0 }
    let filled = cells.filter { !$0.seat }
    guard !filled.isEmpty, let background = makeBackgroundLayer(cells), let text = makeTextLayer(cells) else {
      throw BoardClipError.noCells
    }
    let tiles: [(rect: CGRect, route: PresetRoute)] = filled.compactMap { cell in
      let points = stride(from: 0, to: cell.points.count - 1, by: 2).map { i in
        RouteVertex(point: CGPoint(x: cell.points[i], y: cell.points[i + 1]), segment: 0)
      }
      guard points.count >= 2 else { return nil }
      // 구간의 km 글자는 칸이 작아 쓰지 않는다(FRD §5 경로 프리셋)
      return (rect(of: cell), PresetRoute(preset: cell.preset, points: points, meters: cell.meters, kmLabels: false))
    }
    let ending = tiles.map { $0.route.endingFrames(fps: Int(fps), holdFrames: holdFrames) }.max() ?? 0
    return Scene(background: background, text: text, tiles: tiles, stillFrame: drawFrames + min(ending, holdFrames - 1))
  }

  private static func rect(of cell: BoardClipCellInput) -> CGRect {
    CGRect(x: cell.x, y: cell.y, width: cell.width, height: cell.height)
  }

  private static func staticFormat(opaque: Bool) -> UIGraphicsImageRendererFormat {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = opaque
    format.preferredRange = .standard
    return format
  }

  /// 배경 사진과 어두운 막, 빈 자리의 바탕. 칸 사이는 판 색이 보인다.
  private static func makeBackgroundLayer(_ cells: [BoardClipCellInput]) -> CGImage? {
    let size = CGSize(width: width, height: height)
    return UIGraphicsImageRenderer(size: size, format: staticFormat(opaque: true)).image { rendererContext in
      let ctx = rendererContext.cgContext
      boardColor.setFill()
      ctx.fill(CGRect(origin: .zero, size: size))
      for cell in cells {
        let rect = rect(of: cell)
        ctx.saveGState()
        ctx.clip(to: rect)
        if cell.seat {
          seatColor.setFill()
          ctx.fill(rect)
          let line = BoardCellSpec.seatBorder * rect.width / BoardCellSpec.base
          seatLine.setStroke()
          ctx.stroke(rect.insetBy(dx: line / 2, dy: line / 2), width: line)
        } else {
          let path = cell.backgroundPath.replacingOccurrences(of: "file://", with: "")
          if let image = UIImage(contentsOfFile: path), image.size.width > 0, image.size.height > 0 {
            image.draw(in: backgroundRect(for: cell, image: image, rect: rect, frame: size))
          }
          UIColor(red: 11 / 255, green: 13 / 255, blue: 16 / 255, alpha: BoardCellSpec.dim).setFill()
          ctx.fill(rect)
        }
        ctx.restoreGState()
      }
    }.cgImage
  }

  /// 칸에 놓을 사진의 자리. 앱 화면(cell-background.tsx, drawing.ts visibleRegion)과 같은 계산이다.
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

  /// 이름, 한 줄 글, 거리, 빈 자리의 문구와 오른쪽 위의 워터마크. 경로 위에 겹친다.
  private static func makeTextLayer(_ cells: [BoardClipCellInput]) -> CGImage? {
    typealias Spec = BoardCellSpec
    return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: staticFormat(opaque: false)).image { rendererContext in
      let ctx = rendererContext.cgContext
      for cell in cells {
        let rect = rect(of: cell)
        let u = rect.width / Spec.base
        ctx.saveGState()
        ctx.clip(to: rect)
        if cell.seat {
          let top = rect.midY - (Spec.seatNameLine + Spec.seatTextLine) * u / 2
          line(styled(cell.name, "Pretendard-Bold", Spec.seatNameSize * u), top: top, height: Spec.seatNameLine * u, in: rect, align: .center)
          line(styled(cell.sub, "Pretendard-Medium", Spec.seatTextSize * u, color: seatMuted), top: top + Spec.seatNameLine * u,
            height: Spec.seatTextLine * u, in: rect, align: .center)
        } else {
          let inner = rect.insetBy(dx: Spec.left * u, dy: 0)
          let shade = shadow(blur: Spec.shadowBlur * u, offset: u, opacity: 0.6)
          line(styled(cell.name, "Pretendard-Bold", Spec.nameSize * u, shadow: shade), top: rect.minY + Spec.nameTop * u, height: Spec.nameLine * u,
            in: inner, align: .left)
          // 줄은 JS가 이미 나눴다. 여기서 다시 나누거나 자르지 않는다
          for (i, text) in cell.captionLines.enumerated() {
            line(styled(text, "Pretendard-Medium", Spec.captionSize * u, shadow: shade), top: rect.minY + (Spec.captionTop + CGFloat(i) * Spec.captionLine) * u,
              height: Spec.captionLine * u, in: inner, align: .left)
          }
          let distanceTop = rect.maxY - (Spec.statBottom + Spec.distanceLine) * u
          let distance = NSMutableAttributedString(attributedString: styled(cell.distance, "Pretendard-Bold", Spec.distanceSize * u, shadow: shade))
          distance.append(styled("km", "Pretendard-Bold", Spec.unitSize * u, shadow: shade))
          line(distance, top: distanceTop, height: Spec.distanceLine * u, in: inner, align: .right)
          line(styled(cell.sub, "Pretendard-Bold", Spec.subSize * u, shadow: shade), top: distanceTop - Spec.subLine * u, height: Spec.subLine * u,
            in: inner, align: .right)
        }
        ctx.restoreGState()
      }
      // 칸의 글자와 같은 비율로 커지고 작아진다. 두 줄일 때 둘째 칸의 경로를 덮지 않는다
      let u = CGFloat(cells.first?.width ?? 0) / Spec.base
      ctx.saveGState()
      ctx.setAlpha(Spec.markOpacity)
      ctx.beginTransparencyLayer(auxiliaryInfo: nil)
      line(styled("Runary", "Pretendard-Bold", Spec.markSize * u, shadow: shadow(blur: Spec.shadowBlur * u, offset: u, opacity: 0.6)),
        top: Spec.markTop * u, height: Spec.markLine * u, in: CGRect(x: 0, y: 0, width: CGFloat(width) - Spec.markRight * u, height: CGFloat(height)), align: .right)
      ctx.endTransparencyLayer()
      ctx.restoreGState()
    }.cgImage
  }

  private static func shadow(blur: CGFloat, offset: CGFloat, opacity: CGFloat) -> NSShadow {
    let shadow = NSShadow()
    shadow.shadowColor = UIColor.black.withAlphaComponent(opacity)
    shadow.shadowOffset = CGSize(width: 0, height: offset)
    shadow.shadowBlurRadius = blur
    return shadow
  }

  private static func styled(_ text: String, _ fontName: String, _ size: CGFloat, color: UIColor = .white, shadow: NSShadow? = nil) -> NSAttributedString {
    let font = UIFont(name: fontName, size: size) ?? .systemFont(ofSize: size, weight: fontName.hasSuffix("Bold") ? .bold : .medium)
    var attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
    if let shadow { attributes[.shadow] = shadow }
    return NSAttributedString(string: text, attributes: attributes)
  }

  /// 높이가 정해진 한 줄. 앱의 lineHeight처럼 줄 높이의 가운데에 글을 놓는다.
  private static func line(_ text: NSAttributedString, top: CGFloat, height: CGFloat, in rect: CGRect, align: NSTextAlignment) {
    guard text.length > 0, let font = text.attribute(.font, at: 0, effectiveRange: nil) as? UIFont else { return }
    let width = ceil(text.size().width)
    let x = align == .left ? rect.minX : align == .right ? rect.maxX - width : rect.midX - width / 2
    text.draw(at: CGPoint(x: x, y: top + (height - font.lineHeight) / 2))
  }
}
