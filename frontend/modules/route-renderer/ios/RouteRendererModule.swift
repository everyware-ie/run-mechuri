import AVFoundation
import BackgroundTasks
import CoreGraphics
import ExpoModulesCore
import UIKit
import os

// FRD: docs/specs/frd/route-rendering.md, docs/specs/frd/result-editing.md
//
// 접근: 실시간 화면 캡처가 아니라 프레임을 최대 둘씩 오프라인으로 그려
// AVAssetWriter로 인코딩한다 (2026-08-16 mp4 스파이크 테스트에서
// 실시간 캡처가 배경 합성과 함께 무너지는 것을 확인하고 전환하기로 한 방향).
//
// result-editing FRD §4: 렌더러는 초기값(회전0·화면맞춤·가운데)을 정하고,
// 편집은 같은 값을 사용자가 바꾼다. 여기서는 그 "바뀐 값"(transform)을 받아 적용한다.
// 편집 화면의 실시간 미리보기(frontend/src/components/route-preview.tsx, SVG 기반)와
// 같은 투영·변형 순서를 쓴다 — 미리보기와 최종 결과물 모양이 어긋나면 안 되기 때문이다.

// MARK: - 출력 규격 (§9)

private enum ClipSpec {
  static let width = 1080
  static let height = 1920
  static let fps: Int32 = 30
  static let drawSeconds: Double = 9
  static let holdSeconds: Double = 3
  static var drawFrames: Int { Int(drawSeconds) * Int(fps) }
  static var holdFrames: Int { Int(holdSeconds) * Int(fps) }
  static var totalFrames: Int { drawFrames + holdFrames }
  /// §4 프레이밍 제안값: 경로 바깥 여백은 화면 짧은 축 기준 8%.
  static let marginRatio: CGFloat = 0.08
}

// 불빛 러너(§6-2)와 구간 점등(§6-3)의 수치와 계산은 PresetSpecs.swift에 있다.

/// 구간 점등 km 글자의 글꼴과 그림자(큰 글자, 작은 글자). 영상 하나를 만들 때 한 번만 만들어 프레임끼리 나눠 쓴다.
private struct SegmentLabelStyle {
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

struct RoutePointInput: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var segment: Int = 0
}

struct RouteTransformInput: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var scale: Double = 1
  @Field var rotationDeg: Double = 0
}

/// result-editing FRD §7 · route-rendering FRD §7 각인 항목 중 어느 게 켜져 있나.
/// (date·place는 시안 S6에서 추가, 2026-09-01)
struct StampItemsInput: Record {
  @Field var calories: Bool = true
  @Field var cadence: Bool = true
  @Field var elevation: Bool = true
  @Field var distance: Bool = true
  @Field var time: Bool = true
  @Field var pace: Bool = true
  @Field var heartRate: Bool = true
  @Field var date: Bool = false
  @Field var place: Bool = false
}

struct InkPointInput: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
}

struct HandStrokeInput: Record {
  @Field var brush: String = "pen"
  @Field var color: String = "#FFFFFF"
  @Field var width: Double = 12
  @Field var points: [InkPointInput] = []
  @Field var offset: InkPointInput? = nil
  @Field var scale: Double = 1
}

struct RenderClipOptionsInput: Record {
  @Field var handDrawing: [HandStrokeInput] = []
  @Field var points: [RoutePointInput] = []
  @Field var backgroundImagePath: String = ""
  /// 배경 영상(선택). 비어 있으면 backgroundImagePath만 쓴다. 있으면 backgroundImagePath는 첫 장면이다.
  @Field var backgroundVideoPath: String = ""
  @Field var backgroundVideoCrop: VideoCropInput? = nil
  @Field var outputFileName: String = ""
  @Field var preset: String = "default-drawing"
  @Field var transform: RouteTransformInput = RouteTransformInput()
  /// 스토리형 편집 2단계. 생략하면 옛 저장분의 색·두께·폰트가 그대로다.
  @Field var routeColor: String = ""
  @Field var routeWidthScale: Double = 1
  @Field var stampFont: String = "preset"
  @Field var stampTextColor: String = ""
  /// result-editing FRD §5. 0~100, 기본 0(무보정).
  @Field var smooth: Double = 0
  /// result-editing FRD §5 고급 설정: 모서리 라운딩. 0~100, 기본 0(무보정).
  @Field var corner: Double = 0
  /// result-editing FRD §7. "always" | "after" | "hidden".
  @Field var stampMode: String = "hidden"
  /// 각인 배치 프리셋 (시안 S6). "row" | "hero".
  @Field var stampLayout: String = "row"
  @Field var stampItems: StampItemsInput = StampItemsInput()
  @Field var stampX: Double = 0
  @Field var stampY: Double = 0
  /// 각인 묶음 크기 배율(2026-09-02 추가) — route-preview.tsx StampConfig.scale과 같은 개념.
  /// 자리(stampX/Y)는 그대로 두고 글자 크기·내부 간격에만 곱한다.
  @Field var stampScale: Double = 1
  /// 시안 S6 "한 줄 문구". 빈 문자열이면 안 그린다.
  @Field var caption: String = ""
  @Field var captionLines: [String]? = nil
  /// 스토리형 편집(2026-10-04, result-editing §7): 참이면 문구는 인스타처럼 화면에 바로 쓰는 글자들
  /// (freeCaptions)이고 러닝 데이터 프리셋과 상관없다. 거짓이면 옛 저장분이라 문구(caption) 하나가
  /// 프리셋 배치 안에 있다. route-preview.tsx StampConfig.captions와 같은 값이다.
  @Field var captionFree: Bool = false
  @Field var freeCaptions: [FreeCaptionInput] = []
  /// 러닝 데이터를 숨겼는지(result-editing §7-2). 문구는 남는다.
  @Field var stampHidden: Bool = false
  /// '장소' 각인 값 (역지오코딩 결과). 빈 문자열이면 장소 항목은 안 나온다.
  @Field var placeName: String = ""
  /// '날짜' 각인 값 계산용 — 러닝한 날 (ISO 8601).
  @Field var runDate: String = ""
  /// 각인 값 계산용 — 그려진 선 길이가 아니라 기록된 값을 쓴다(route-rendering §7-3).
  @Field var distanceMeters: Double = 0
  @Field var durationSeconds: Double = 0
  @Field var averagePaceSecPerKm: Double? = nil
  @Field var paceSamples: [Double] = []
  /// 새 프리셋 후보(탐색용) 속도 굵기의 곡선. 경로 비율 0~1을 등분한 자리의 0(빠름)~1(느림). 미리보기와 같은 값(preset-candidates.ts).
  /// 데이터가 없으면 nil(§2-3, 빈 자리를 남기지 않는다 — 항목 자체가 빠진다).
  @Field var activeCalories: Double? = nil
  @Field var averageCadence: Double? = nil
  @Field var elevationAscendedMeters: Double? = nil
  @Field var averageHeartRate: Double? = nil
}

/// 화면에 바로 쓰는 문구 하나. 자리(x, y)는 화면 가운데로부터의 오프셋(캔버스 px), scale은
/// freeCaptionSize에 곱한다. 줄은 JS(caption-layout.ts freeCaptionLines)가 나눠 보낸다.
struct FreeCaptionInput: Record {
  @Field var lines: [String] = []
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var scale: Double = 1
}

struct RenderClipResultPayload: Record {
  @Field var outputPath: String = ""
  @Field var jobId: String = ""
}

enum RouteRendererError: Error, LocalizedError {
  case notEnoughPoints
  case backgroundImageNotFound
  case writerSetupFailed
  case pixelBufferPoolMissing
  case encodingFailed
  case backgroundExpired
  /// export-and-share FRD §2-4·F2: 취소는 실패가 아니다. JS 쪽은 이 케이스를 문자열로
  /// 구분하지 않고, 취소 버튼을 누른 시점을 자체적으로 기억해뒀다가 구분한다(share.tsx).
  case cancelled

  var errorDescription: String? {
    switch self {
    case .notEnoughPoints:
      return "그릴 수 있는 좌표가 2개 미만입니다"
    case .backgroundImageNotFound:
      return "배경 이미지를 불러올 수 없습니다"
    case .writerSetupFailed:
      return "비디오 인코더 초기화에 실패했습니다"
    case .pixelBufferPoolMissing:
      return "프레임 버퍼 풀을 만들지 못했습니다"
    case .encodingFailed:
      return "영상 파일을 완성하지 못했습니다"
    case .backgroundExpired:
      return "백그라운드 처리 시간이 종료됐어요. 편집 내용은 유지됩니다."
    case .cancelled:
      return "취소했습니다"
    }
  }
}

private enum RoutePreset: String {
  case trace = "trace"
  case defaultDrawing = "default-drawing"
  case lightRunner = "light-runner"
  case segmentLighting = "segment-lighting"
}

/// 새 프리셋 후보(탐색용) 영상 하나에 한 번 만드는 값. 그리기는 CandidateDrawing.swift.
/// 미리보기는 변형 전 좌표에 그린 뒤 그룹 변형(크기, 회전, 이동)을 그림 전체에 건다. 영상도 같게 변형 전 좌표로 그리고 변형은 CTM으로 건다.
private struct CandidateClip {
  let preset: CandidatePreset
  let geo: CandidateGeo
  let env: CandidateEnv
  let transform: RouteTransformInput
}

// 취소 상태는 JS 호출, 시스템 만료, 렌더 큐가 함께 읽으므로 작업별로 잠근다.
private final class RenderJob {
  let id = UUID().uuidString
  let outputFileName: String
  private let lock = NSLock()
  private var cancellation: RouteRendererError?

  init(outputFileName: String) { self.outputFileName = outputFileName }
  func cancel(_ reason: RouteRendererError = .cancelled) {
    lock.lock(); defer { lock.unlock() }
    if cancellation == nil { cancellation = reason }
  }
  func checkCancellation() throws {
    lock.lock(); let reason = cancellation; lock.unlock()
    if let reason { throw reason }
  }
}

// 한 작업에서 최대 두 프레임만 유지한다. 압박이 생기면 남은 작업은 직렬로 유지한다.
private final class ParallelRenderBudget {
  private let lock = NSLock()
  private var serialOnly = false
  private let pressure = DispatchSource.makeMemoryPressureSource(
    eventMask: [.warning, .critical], queue: DispatchQueue.global(qos: .utility)
  )

  init() {
    pressure.setEventHandler { [weak self] in self?.useSerial() }
    pressure.resume()
  }
  deinit { pressure.cancel() }

  private func useSerial() {
    lock.lock(); serialOnly = true; lock.unlock()
  }

  var allowsParallel: Bool {
    if ProcessInfo.processInfo.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
      || os_proc_available_memory() < 256 * 1024 * 1024 {
      useSerial()
    }
    lock.lock(); defer { lock.unlock() }
    return !serialOnly
  }
}

// 모든 메서드는 main queue에서 호출한다. 프레임 생성은 별도 serial queue에서 실행한다.
// 보관함 저장 ACK까지 유지해, 네이티브 Promise 반환 직후 JS가 중단되는 틈을 막는다.
private final class RenderBackgroundLease {
  let job: RenderJob
  private var legacyTask: UIBackgroundTaskIdentifier = .invalid
  private var task: BGTask?
  private var work: (() -> Void)?
  private var started = false
  private var finished = false
  var onFinish: (() -> Void)?

  init(job: RenderJob) { self.job = job }

  deinit {
    let remainingLegacy = legacyTask
    let remainingTask = task
    if remainingLegacy != .invalid || remainingTask != nil {
      DispatchQueue.main.async {
        remainingTask?.setTaskCompleted(success: false)
        if remainingLegacy != .invalid { UIApplication.shared.endBackgroundTask(remainingLegacy) }
      }
    }
  }

  func start(_ work: @escaping () -> Void) {
    self.work = work
    legacyTask = UIApplication.shared.beginBackgroundTask(withName: "러닝 영상 만들기") { [weak self] in
      guard let self else { return }
      self.job.cancel(.backgroundExpired)
      self.runOnce()
      self.finish(success: false)
    }
    if #available(iOS 26.0, *) {
      let identifier = "\(Bundle.main.bundleIdentifier!).render.\(job.id)"
      // 각 작업의 ID를 한 번만 등록한다. 늦게 오는 콜백이 새 작업에 붙지 않는다.
      let registered = BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: .main) { [weak self] task in
        guard let self, !self.finished, let task = task as? BGContinuedProcessingTask else {
          task.setTaskCompleted(success: false)
          return
        }
        self.task = task
        task.progress.totalUnitCount = Int64(ClipSpec.totalFrames + 1)
        task.expirationHandler = { [weak self] in
          self?.job.cancel(.backgroundExpired)
        }
        self.endLegacyTask()
        self.runOnce()
      }
      if registered {
        let request = BGContinuedProcessingTaskRequest(
          identifier: identifier, title: "러닝 영상 만들기", subtitle: "완성하면 보관함에 저장해요"
        )
        request.strategy = .fail
        do {
          try BGTaskScheduler.shared.submit(request)
          return
        } catch {
          // 장시간 실행을 받을 수 없으면 기존 OS와 같은 유한한 실행 시간을 사용한다.
          NSLog("[encoding] continued processing unavailable; using finite background time")
        }
      }
    }
    runOnce()
  }

  private func runOnce() {
    guard !started else { return }
    started = true
    let callback = work
    work = nil
    callback?()
  }

  func updateProgress(_ frames: Int) {
    guard !finished else { return }
    if #available(iOS 26.0, *), let task = task as? BGContinuedProcessingTask {
      task.progress.completedUnitCount = Int64(frames)
    }
  }

  func didEncode() {
    updateProgress(ClipSpec.totalFrames)
    // JS reload/종료로 ACK가 사라져도 백그라운드 권한을 계속 붙들지 않는다.
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
      self?.finish(success: false)
    }
  }

  func finish(success: Bool) {
    guard !finished else { return }
    finished = true
    if #available(iOS 26.0, *), let task = task as? BGContinuedProcessingTask, success {
      task.progress.completedUnitCount = task.progress.totalUnitCount
    }
    task?.setTaskCompleted(success: success)
    task = nil
    endLegacyTask()
    onFinish?()
    onFinish = nil
  }

  private func endLegacyTask() {
    if legacyTask != .invalid {
      UIApplication.shared.endBackgroundTask(legacyTask)
      legacyTask = .invalid
    }
  }
}

public class RouteRendererModule: Module {
  private let renderQueue = DispatchQueue(label: "com.mechuri.runmechuri.encoding", qos: .userInitiated)
  private let jobLock = NSLock()
  private var activeJob: RenderJob?
  // main queue에서만 접근한다.
  private var leases: [String: RenderBackgroundLease] = [:]

  public func definition() -> ModuleDefinition {
    Name("RouteRenderer")
    Events("onRenderProgress")
    OnCreate {
      // Apply the same exclusion to clips made by an older app version.
      do {
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        _ = try LocalClipStorage.prepare(in: documents, create: false)
      } catch {
        NSLog("Runary: stored video backup exclusion could not be applied")
      }
    }
    View(RouteColorPickerView.self) {
      Events("onColorChange")
      Prop("color") { (view: RouteColorPickerView, color: String) in view.setColor(color) }
    }

    Function("cancelRender") {
      self.jobLock.lock(); let job = self.activeJob; self.jobLock.unlock()
      job?.cancel()
    }

    Function("finishRender") { (jobId: String, persisted: Bool) in
      DispatchQueue.main.async { self.leases[jobId]?.finish(success: persisted) }
    }

    /// 배경 선택 FRD §5: 고른 영상의 앞부분만 보관하고 첫 장면 이미지를 만든다.
    AsyncFunction("prepareVideoBackground") { (inputUri: String, maxSeconds: Double) async throws -> PreparedVideoPayload in
      try await VideoBackground.prepare(inputUri: inputUri, maxSeconds: maxSeconds)
    }

    /// 내보내기·공유·저장 FRD §1-1: 저장된 영상의 마지막 장면(완성 장면)을 사진으로 꺼낸다.
    AsyncFunction("extractLastFrame") { (videoPath: String) async throws -> String in
      try await StillFrame.extractLast(videoPath: videoPath)
    }

    /// 합동 그리기 FRD §9: 판 전체를 9:16 mp4 하나로 만든다. 칸 배치와 경로 좌표는 JS가 정해 넘긴다.
    AsyncFunction("renderBoardClip") { (options: BoardClipOptionsInput) throws -> BoardClipResultPayload in
      let url = try BoardClip.render(options) { progress in
        self.sendEvent("onRenderProgress", ["progress": progress, "outputFileName": options.outputFileName])
      }
      var payload = BoardClipResultPayload()
      payload.outputPath = url.absoluteString
      return payload
    }

    AsyncFunction("renderClip") { (options: RenderClipOptionsInput) async throws -> RenderClipResultPayload in
      let job = self.replaceActiveJob(outputFileName: options.outputFileName)
      return try await withCheckedThrowingContinuation { continuation in
        DispatchQueue.main.async {
          let lease = RenderBackgroundLease(job: job)
          self.leases[job.id] = lease
          lease.onFinish = { [weak self] in self?.leases.removeValue(forKey: job.id) }
          lease.start {
            self.renderQueue.async {
              do {
                let result = try self.render(options, job: job)
                DispatchQueue.main.async { lease.didEncode() }
                continuation.resume(returning: result)
              } catch {
                DispatchQueue.main.async { lease.finish(success: false) }
                continuation.resume(throwing: error)
              }
            }
          }
        }
      }
    }
  }

  private func replaceActiveJob(outputFileName: String) -> RenderJob {
    jobLock.lock(); defer { jobLock.unlock() }
    activeJob?.cancel()
    let job = RenderJob(outputFileName: outputFileName)
    activeJob = job
    return job
  }

  private func reportProgress(_ frames: Int, job: RenderJob) {
    jobLock.lock(); let current = activeJob === job; jobLock.unlock()
    guard current else { return }
    sendEvent("onRenderProgress", [
      "progress": Double(frames) / Double(ClipSpec.totalFrames),
      "outputFileName": job.outputFileName,
    ])
    DispatchQueue.main.async { self.leases[job.id]?.updateProgress(frames) }
  }

  private func render(_ options: RenderClipOptionsInput, job: RenderJob) throws -> RenderClipResultPayload {
    try job.checkCancellation()
    guard options.points.count >= 2 else { throw RouteRendererError.notEnoughPoints }
    let renderStart = CFAbsoluteTimeGetCurrent()
    guard let background = loadImage(path: options.backgroundImagePath) else {
      throw RouteRendererError.backgroundImageNotFound
    }
    var videoSource: VideoBackgroundSource?
    if !options.backgroundVideoPath.isEmpty {
      let crop = options.backgroundVideoCrop.map { CGRect(x: $0.originX, y: $0.originY, width: $0.width, height: $0.height) } ?? .zero
      videoSource = try VideoBackgroundSource(
        path: options.backgroundVideoPath, crop: crop,
        outputSize: CGSize(width: ClipSpec.width, height: ClipSpec.height), fps: ClipSpec.fps
      )
    }
    let imageLoadSeconds = CFAbsoluteTimeGetCurrent() - renderStart
    let routeStart = CFAbsoluteTimeGetCurrent()
    let preset = RoutePreset(rawValue: options.preset) ?? .defaultDrawing
    let candidatePreset = CandidatePreset(rawValue: options.preset)
    let baseProjected = projectPoints(options.points)
    var projected: [RouteVertex] = []
    var untransformed: [CGPoint] = []
    var start = 0
    for end in 1...options.points.count {
      if end == options.points.count || options.points[end].segment != options.points[start].segment {
        let smoothed = applySmoothing(Array(baseProjected[start..<end]), smooth: options.smooth, corner: options.corner)
        untransformed += smoothed
        projected += applyTransform(smoothed, transform: options.transform).map { RouteVertex(point: $0, segment: options.points[start].segment) }
        start = end
      }
    }
    let candidateGeo = candidatePreset.map { _ in
      CandidateGeo(points: untransformed, segments: projected.map(\.segment))
    }
    let distances = cumulativeCanvasDistances(projected)
    let routePreparationSeconds = CFAbsoluteTimeGetCurrent() - routeStart
    let output = try outputURL(named: options.outputFileName)
    try writeClip(preset: preset, candidatePreset: candidatePreset, candidateGeo: candidateGeo, projectedPoints: projected,
                  cumulativeDistances: distances, totalDistance: distances.last ?? 0, background: background, videoSource: videoSource,
                  stamp: options, to: output, job: job)
    NSLog("[encoding-preparation] load=%.4f route=%.4f nativeTotal=%.4f points=%d",
          imageLoadSeconds, routePreparationSeconds, CFAbsoluteTimeGetCurrent() - renderStart, options.points.count)
    reportProgress(ClipSpec.totalFrames, job: job)
    var result = RenderClipResultPayload()
    result.outputPath = output.absoluteString
    result.jobId = job.id
    return result
  }

  // MARK: - 좌표 처리

  /// 위경도를 캔버스 좌표(0..<width, 0..<height)로 투영한다. 렌더러 초기값(§4):
  /// 회전 0(북쪽이 위), 여백 안에 들어오는 최대 크기, 화면 가운데.
  private func projectPoints(_ points: [RoutePointInput]) -> [CGPoint] {
    let lats = points.map { $0.latitude }
    let lons = points.map { $0.longitude }
    let minLat = lats.min()!
    let maxLat = lats.max()!
    let minLon = lons.min()!
    let maxLon = lons.max()!
    let midLat = (minLat + maxLat) / 2

    let lonScale = cos(midLat * .pi / 180)

    let spanX = (maxLon - minLon) * lonScale
    let spanY = maxLat - minLat
    let span = max(spanX, spanY, 0.000001)

    let shortSide = CGFloat(min(ClipSpec.width, ClipSpec.height))
    let usable = shortSide * (1 - ClipSpec.marginRatio * 2)
    let scale = usable / CGFloat(span)

    let centerX = CGFloat(ClipSpec.width) / 2
    let centerY = CGFloat(ClipSpec.height) / 2
    var raw: [CGPoint] = points.map { point in
      let x = (point.longitude - minLon) * lonScale
      let y = maxLat - point.latitude
      return CGPoint(x: x * scale, y: y * scale)
    }
    let rawMinX = raw.map { $0.x }.min()!
    let rawMaxX = raw.map { $0.x }.max()!
    let rawMinY = raw.map { $0.y }.min()!
    let rawMaxY = raw.map { $0.y }.max()!
    let rawCenterX = (rawMinX + rawMaxX) / 2
    let rawCenterY = (rawMinY + rawMaxY) / 2

    raw = raw.map { CGPoint(x: $0.x - rawCenterX + centerX, y: $0.y - rawCenterY + centerY) }
    return raw
  }

  /// result-editing FRD §4: 사용자가 바꾼 크기·위치·회전을 렌더러 초기값 위에 적용한다.
  /// 편집 화면 미리보기(route-preview.tsx)와 같은 순서: 중심 기준 스케일 → 회전 → 이동.
  private func applyTransform(_ points: [CGPoint], transform: RouteTransformInput) -> [CGPoint] {
    let centerX = CGFloat(ClipSpec.width) / 2
    let centerY = CGFloat(ClipSpec.height) / 2
    let rotationRad = CGFloat(transform.rotationDeg) * .pi / 180
    let scale = CGFloat(transform.scale)
    let cosR = cos(rotationRad)
    let sinR = sin(rotationRad)

    return points.map { point in
      let relX = (point.x - centerX) * scale
      let relY = (point.y - centerY) * scale
      let rotatedX = relX * cosR - relY * sinR
      let rotatedY = relX * sinR + relY * cosR
      return CGPoint(
        x: rotatedX + centerX + CGFloat(transform.x),
        y: rotatedY + centerY + CGFloat(transform.y)
      )
    }
  }

  private func cumulativeDistances(_ points: [RoutePointInput]) -> [Double] {
    var result: [Double] = [0]
    for i in 1..<points.count {
      let d = haversineMeters(
        lat1: points[i - 1].latitude, lon1: points[i - 1].longitude,
        lat2: points[i].latitude, lon2: points[i].longitude
      )
      result.append(result[i - 1] + (points[i].segment == points[i - 1].segment ? d : 0))
    }
    return result
  }

  private func haversineMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double) -> Double {
    let earthRadius = 6_371_000.0
    let dLat = (lat2 - lat1) * .pi / 180
    let dLon = (lon2 - lon1) * .pi / 180
    let a = sin(dLat / 2) * sin(dLat / 2)
      + cos(lat1 * .pi / 180) * cos(lat2 * .pi / 180) * sin(dLon / 2) * sin(dLon / 2)
    let c = 2 * atan2(sqrt(a), sqrt(1 - a))
    return earthRadius * c
  }

  /// 캔버스(픽셀) 좌표계 누적 거리. route-projection.ts의 cumulativeCanvasDistances와 동일.
  private func cumulativeCanvasDistances(_ points: [RouteVertex]) -> [Double] {
    SegmentedRoute.cumulative(points)
  }

  // MARK: - 다듬기 (result-editing FRD §5)
  //
  // route-smoothing.ts와 동일한 파이프라인: 중복 제거 → 이동평균 → RDP 단순화 → 모서리
  // 라운딩. 미리보기와 최종 결과물 모양이 어긋나지 않도록 두 언어에 각각 이식했다.

  private func applySmoothing(_ points: [CGPoint], smooth: Double, corner: Double) -> [CGPoint] {
    guard points.count >= 3 else { return points }
    let window = 3 + Int((smooth / 100 * 12).rounded()) * 2
    let smoothed = movingAverage(dedupe(points, minDist: 4), window: window)
    let dg = max(diagonal(smoothed), 1)
    let simplified = rdpSimplify(smoothed, epsilon: dg * (0.0008 + smooth / 100 * 0.011))
    return roundCorners(simplified, radius: corner * (dg / 620))
  }

  private func dedupe(_ points: [CGPoint], minDist: CGFloat) -> [CGPoint] {
    guard var last = points.first else { return points }
    var out = [last]
    for p in points.dropFirst() where hypot(p.x - last.x, p.y - last.y) >= minDist {
      out.append(p)
      last = p
    }
    if out.count < 2, let lastPoint = points.last { out.append(lastPoint) }
    return out
  }

  private func movingAverage(_ points: [CGPoint], window: Int) -> [CGPoint] {
    guard points.count >= 3 else { return points }
    let half = window / 2
    var out: [CGPoint] = []
    for i in 0..<points.count {
      var sx: CGFloat = 0
      var sy: CGFloat = 0
      var k: CGFloat = 0
      for j in (i - half)...(i + half) where j >= 0 && j < points.count {
        sx += points[j].x
        sy += points[j].y
        k += 1
      }
      out.append(CGPoint(x: sx / k, y: sy / k))
    }
    out[0] = points[0]
    out[out.count - 1] = points[points.count - 1]
    return out
  }

  private func segmentDistance(_ p: CGPoint, _ a: CGPoint, _ b: CGPoint) -> CGFloat {
    let dx = b.x - a.x
    let dy = b.y - a.y
    let lenSq = dx * dx + dy * dy
    guard lenSq > 0 else { return hypot(p.x - a.x, p.y - a.y) }
    var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
    t = max(0, min(1, t))
    return hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
  }

  private func rdpSimplify(_ points: [CGPoint], epsilon: CGFloat) -> [CGPoint] {
    guard points.count >= 3 else { return points }
    var maxDist: CGFloat = -1
    var idx = 0
    for i in 1..<(points.count - 1) {
      let d = segmentDistance(points[i], points[0], points[points.count - 1])
      if d > maxDist {
        maxDist = d
        idx = i
      }
    }
    if maxDist > epsilon {
      let left = rdpSimplify(Array(points[0...idx]), epsilon: epsilon)
      let right = rdpSimplify(Array(points[idx...]), epsilon: epsilon)
      return Array(left.dropLast()) + right
    }
    return [points[0], points[points.count - 1]]
  }

  private func roundCorners(_ points: [CGPoint], radius: CGFloat) -> [CGPoint] {
    guard radius > 0, points.count >= 3 else { return points }
    var out: [CGPoint] = [points[0]]
    for i in 1..<(points.count - 1) {
      let a = points[i - 1]
      let v = points[i]
      let b = points[i + 1]
      let d1 = hypot(v.x - a.x, v.y - a.y)
      let d2 = hypot(v.x - b.x, v.y - b.y)
      guard d1 > 1e-6, d2 > 1e-6 else { continue }
      let t = min(radius, d1 * 0.45, d2 * 0.45)
      let p1 = CGPoint(x: v.x + (a.x - v.x) / d1 * t, y: v.y + (a.y - v.y) / d1 * t)
      let p2 = CGPoint(x: v.x + (b.x - v.x) / d2 * t, y: v.y + (b.y - v.y) / d2 * t)
      out.append(p1)
      for k in 1..<10 {
        let u = CGFloat(k) / 10
        let w = 1 - u
        out.append(CGPoint(
          x: w * w * p1.x + 2 * w * u * v.x + u * u * p2.x,
          y: w * w * p1.y + 2 * w * u * v.y + u * u * p2.y
        ))
      }
      out.append(p2)
    }
    out.append(points[points.count - 1])
    return out
  }

  private func diagonal(_ points: [CGPoint]) -> CGFloat {
    guard !points.isEmpty else { return 0 }
    let xs = points.map { $0.x }
    let ys = points.map { $0.y }
    return hypot(xs.max()! - xs.min()!, ys.max()! - ys.min()!)
  }

  /// §5-4: 진행률은 점 인덱스가 아니라 거리(호 길이) 기준.
  private func pointsUpTo(distance targetDistance: Double, projected: [RouteVertex], cumulative: [Double]) -> [RouteVertex] {
    SegmentedRoute.prefix(distance: targetDistance, points: projected, cumulative: cumulative)
  }

  // MARK: - 프레임 렌더링
  //
  // 색상·레이어 구성은 2026-08-04 JiEung2 목업
  // (docs/ideation/JiEung2/2026-08-04-route-overlay-mockup.html)의 캔버스 드로잉 로직을
  // 그대로 옮긴 것이다 — 미리보기(route-preview.tsx)도 같은 값을 쓴다.

  // JS editor-style.ts와 같이 6자리 HEX를 검증하고 잘못된 문자열은 기본색으로 읽는다.
  private func selectedRouteColor(_ value: String) -> UIColor {
    return routeHexColor(value) ?? lineWarm
  }

  // JS runnerLightColors와 같은 RGB 계산. 파스텔 본선과 주변 빛의 대비를 보존한다.
  private func runnerLightColors(_ color: UIColor) -> (glow: UIColor, core: UIColor) {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    let channels = [r, g, b], high = channels.max() ?? 1, low = channels.min() ?? 0
    let glow = channels.map { high == low ? $0 : (255 * (1 - 0.78 * (high - $0) / (high - low))).rounded() / 255 }
    let core = channels.map { (255 * ($0 * 0.22 + 0.78)).rounded() / 255 }
    return (UIColor(red: glow[0], green: glow[1], blue: glow[2], alpha: 1),
      UIColor(red: core[0], green: core[1], blue: core[2], alpha: 1))
  }

  private func selectedTextColor(_ stamp: RenderClipOptionsInput) -> UIColor {
    stamp.stampTextColor == "black" ? UIColor(white: 17 / 255, alpha: 1)
      : stamp.stampTextColor == "white" ? .white : lineWarm
  }

  private func selectedFont(_ stamp: RenderClipOptionsInput, name: String, size: CGFloat, fallback: UIFont) -> UIFont {
    let bold = name.hasSuffix("Bold")
    let selected = stamp.stampFont == "pretendard" ? (bold ? "Pretendard-Bold" : "Pretendard-Medium")
      : stamp.stampFont == "noto" ? (bold ? "NotoSansKR-Bold" : "NotoSansKR-Medium") : name
    return UIFont(name: selected, size: size) ?? fallback
  }

  private let lineWarm = UIColor(red: 255 / 255, green: 243 / 255, blue: 236 / 255, alpha: 1)
  private let glowColor = UIColor(red: 255 / 255, green: 107 / 255, blue: 74 / 255, alpha: 1)
  /// 따뜻한 흰색 불빛 러너의 주변 빛. editor-style.ts runnerLightColors의 #FF5A2B와 같다.
  private let runnerWarmGlow = UIColor(red: 255 / 255, green: 90 / 255, blue: 43 / 255, alpha: 1)

  private func loadImage(path: String) -> UIImage? {
    let cleanedPath = path.replacingOccurrences(of: "file://", with: "")
    return UIImage(contentsOfFile: cleanedPath)
  }

  /// 불꽃, 발자국, 메추리 효과의 그리기 값. 미리보기(preset-candidates.tsx CandidatePresetLayer)와 같은 값을 만든다.
  /// 색은 segmentLightColors와 같다(따뜻한 흰색은 주변 빛을 살구색으로, 다른 색은 주변 빛이 그 색이고 중심은 흰색 쪽으로).
  private func candidateEnv(bounds: [(start: Double, end: Double, endMeters: Double)],
    stamp: RenderClipOptionsInput) -> CandidateEnv {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    selectedRouteColor(stamp.routeColor).getRed(&r, green: &g, blue: &b, alpha: &a)
    let line: [Double] = [r, g, b].map { (Double($0) * 255).rounded() }
    let isWarm = line == [255, 243, 236]
    let glow: [Double] = isWarm ? candidateHex(SegmentLightSpec.warmGlow) : line
    let core: [Double] = isWarm ? line : line.map { ($0 * 0.22 + 255 * 0.78 + 0.5).rounded(.down) }
    let lineScale = stamp.routeWidthScale.isFinite ? min(2, max(0.5, stamp.routeWidthScale)) : 1
    let ends: [Double] = bounds.map { $0.end }
    let labels: [String] = bounds.dropLast().map { SegmentLightSpec.label(endMeters: $0.endMeters) }
    return CandidateEnv(DRAW: ClipSpec.drawSeconds, BOUNDS: ends.isEmpty ? [1] : ends, LABELS: labels, line: line, glow: glow, core: core,
      PAL: CandidateEnv.pastels, ws: lineScale, LREF: CandidateEnv.lrefPx)
  }

  /// §6-3 구간 점등: 점등 횟수 5~8회 목표로 구간 단위를 자동 선택 (route-projection.ts와 동일).
  private func segmentUnitMeters(_ totalDistanceMeters: Double) -> Double {
    let km = totalDistanceMeters / 1000
    if km <= 3 { return 500 }
    if km <= 8 { return 1000 }
    if km <= 16 { return 2000 }
    return 5000
  }

  private func strokePath(_ points: [CGPoint], color: UIColor, width: CGFloat, glowRadius: CGFloat = 0, glowColor: UIColor? = nil) {
    strokePath(points.map { RouteVertex(point: $0, segment: 0) }, color: color, width: width, glowRadius: glowRadius, glowColor: glowColor)
  }

  private func strokePath(_ points: [RouteVertex], color: UIColor, width: CGFloat, glowRadius: CGFloat = 0, glowColor: UIColor? = nil,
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
  private func strokeGlow(_ points: [RouteVertex], color: UIColor, width: CGFloat, strength: CGFloat, cap: CGLineCap = .round) {
    for layer in LightRunnerSpec.glowLayers(width: width, strength: strength) {
      strokePath(points, color: color.withAlphaComponent(layer.opacity), width: layer.width, cap: cap)
    }
  }

  /// 불빛 러너 머리의 빛 번짐(가산 합성, 시안과 같음). 테두리 없이 가장자리로 갈수록 사라진다.
  /// 미리보기의 RadialGradient + blendMode plus와 같다. 밝은 배경에서는 혜성 꼬리의 빛이 머리 둘레를 대신 밝힌다.
  private func fillBloom(at center: CGPoint, radius: CGFloat, core: UIColor, glow: UIColor, coreAlpha: CGFloat, glowAlpha: CGFloat) {
    fillRadialGlow(at: center, radius: radius, stops: [(core, coreAlpha, 0), (glow, glowAlpha, 0.35), (glow, 0, 1)])
  }

  private func strokeCircle(center: CGPoint, radius: CGFloat, width: CGFloat, color: UIColor) {
    let circle = UIBezierPath(arcCenter: center, radius: radius, startAngle: 0, endAngle: .pi * 2, clockwise: true)
    circle.lineWidth = width
    color.setStroke()
    circle.stroke()
  }

  private func fillDot(at point: CGPoint, radius: CGFloat, color: UIColor, glowRadius: CGFloat = 0, glowColor: UIColor? = nil) {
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

  // JS segmentMarkerSize·SegmentGlowMarker와 같은 크기와 빛 분포.
  /// 경계 점: 밝은 점 하나와 은은한 빛(가산 합성). 미리보기의 SegmentGlowMarker와 같다.
  /// 완주 끝점은 조금 더 크고 밝다. 점 크기는 선 두께의 제곱근과 경로 크기를 따른다(미리보기와 같음).
  private func fillSegmentMarker(at point: CGPoint, glow: UIColor, core: UIColor, lineScale: CGFloat, routeScale: CGFloat,
    pop: Double, isFinish: Bool) {
    let scale = sqrt(lineScale) * routeScale * CGFloat(pop)
    fillRadialGlow(at: point, radius: (isFinish ? SegmentLightSpec.finishGlowRadius : SegmentLightSpec.markerGlowRadius) * scale,
      stops: [(glow, isFinish ? SegmentLightSpec.finishGlowOpacity : SegmentLightSpec.markerGlowOpacity, 0), (glow, 0, 1)])
    fillDot(at: point, radius: (isFinish ? SegmentLightSpec.finishCoreRadius : SegmentLightSpec.markerCoreRadius) * scale, color: core)
  }

  /// 경계의 km 글자. 경로 변형과 상관없이 늘 똑바로, 같은 크기로 그린다(미리보기도 변형을 되돌려 맞춘다).
  private func drawSegmentLabel(_ text: String, at point: CGPoint, big: Bool, style: SegmentLabelStyle) {
    let look = big ? style.big : style.small
    // 미리보기의 글자 기준선 위치와 맞추려고 글꼴의 위쪽 높이만큼 올려 그린다.
    let baseline = CGPoint(x: point.x + SegmentLightSpec.labelOffsetX, y: point.y + SegmentLightSpec.labelOffsetY)
    (text as NSString).draw(at: CGPoint(x: baseline.x, y: baseline.y - look.ascender), withAttributes: look.attributes)
  }

  /// 반경 그라데이션 빛(기본은 가산 합성). stops는 (색, 불투명도, 위치 0~1).
  private func fillRadialGlow(at center: CGPoint, radius: CGFloat, stops: [(UIColor, CGFloat, CGFloat)], blend: CGBlendMode = .plusLighter) {
    guard radius > 0, let ctx = UIGraphicsGetCurrentContext(), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return }
    let colors = stops.map { $0.0.withAlphaComponent($0.1).cgColor } as CFArray
    let locations = stops.map { $0.2 }
    guard let gradient = CGGradient(colorsSpace: space, colors: colors, locations: locations) else { return }
    ctx.saveGState()
    ctx.setBlendMode(blend)
    ctx.drawRadialGradient(gradient, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
    ctx.restoreGState()
  }

  /// 배경을 출력 크기(1080×1920)로 한 번만 크롭·스케일한다(짧은 축 기준 확대 후 중앙 크롭).
  /// writeClip 루프에서 프레임마다 원본을 다시 그리지 않도록.
  private func prepareBackground(_ background: UIImage) -> UIImage {
    let size = CGSize(width: ClipSpec.width, height: ClipSpec.height)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      let bgSize = background.size
      let bgScale = max(size.width / bgSize.width, size.height / bgSize.height)
      let scaledSize = CGSize(width: bgSize.width * bgScale, height: bgSize.height * bgScale)
      let origin = CGPoint(x: (size.width - scaledSize.width) / 2, y: (size.height - scaledSize.height) / 2)
      background.draw(in: CGRect(origin: origin, size: scaledSize))
    }
  }

  /// 손그림은 처음부터 고정된다. 투명 이미지를 한 번 만들어 두 렌더 worker에서 재사용한다.
  private func makeDrawingOverlay(_ strokes: [HandStrokeInput]) -> UIImage? {
    guard !strokes.isEmpty else { return nil }
    let size = CGSize(width: ClipSpec.width, height: ClipSpec.height)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    format.preferredRange = .standard
    let renderer = UIGraphicsImageRenderer(size: size, format: format)
    return renderer.image { context in
      var remaining = 10_000
      for stroke in strokes.prefix(100) {
        guard remaining > 0, ["pen", "highlight", "neon"].contains(stroke.brush) else { continue }
        let points = stroke.points.prefix(remaining).filter { $0.x.isFinite && $0.y.isFinite }.map {
          CGPoint(x: min(1080, max(0, $0.x)), y: min(1920, max(0, $0.y)))
        }
        remaining -= points.count
        guard !points.isEmpty else { continue }
        let palette = ["#FFFFFF", "#111111", "#FFF3EC", "#FF985C", "#8EF0CE", "#8ECFFF", "#FFADD5", "#C5AEFF"]
        let rgb = palette.contains(stroke.color) ? UInt32(stroke.color.dropFirst(), radix: 16) ?? 0xFFFFFF : 0xFFFFFF
        let color = UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
        let scale = CGFloat(stroke.scale.isFinite ? min(3, max(1.0 / 3, stroke.scale)) : 1)
        let center = CGPoint(x: ((points.map(\.x).min() ?? 0) + (points.map(\.x).max() ?? 0)) / 2,
                             y: ((points.map(\.y).min() ?? 0) + (points.map(\.y).max() ?? 0)) / 2)
        let ox = stroke.offset?.x ?? 0, oy = stroke.offset?.y ?? 0
        let offset = CGPoint(x: ox.isFinite ? min(3240, max(-3240, ox)) : 0,
                             y: oy.isFinite ? min(5760, max(-5760, oy)) : 0)
        let width = CGFloat(stroke.width.isFinite ? min(48, max(4, stroke.width)) : 12)
        let neon = stroke.brush == "neon"
        context.cgContext.saveGState()
        context.cgContext.translateBy(x: center.x + offset.x, y: center.y + offset.y)
        context.cgContext.scaleBy(x: scale, y: scale)
        context.cgContext.translateBy(x: -center.x, y: -center.y)
        if stroke.brush == "highlight" { context.cgContext.setAlpha(0.4) }
        if points.count == 1 {
          self.fillDot(at: points[0], radius: width / 2, color: color, glowRadius: neon ? 16 * scale : 0, glowColor: color)
          if neon { self.fillDot(at: points[0], radius: width * 0.19, color: .white) }
        } else {
          self.strokePath(points, color: color, width: width, glowRadius: neon ? 16 * scale : 0, glowColor: color)
          if neon { self.strokePath(points, color: .white, width: width * 0.38) }
        }
        context.cgContext.restoreGState()
      }
    }
  }

  /// §8 합성 순서(배경 → 경로 → 각인) + 프리셋별 진행 표현(§6).
  /// `background`는 prepareBackground로 이미 출력 크기에 맞춰진 이미지다.
  private func drawFrame(
    preset: RoutePreset,
    background: UIImage,
    projectedPoints: [RouteVertex],
    cumulativeDistances: [Double],
    totalDistance: Double,
    progressFraction: Double,
    holdSeconds: Double,
    lightingBounds: [(start: Double, end: Double, endMeters: Double)],
    labelStyle: SegmentLabelStyle?,
    candidate: CandidateClip?,
    drawingOverlay: UIImage?,
    stamp: RenderClipOptionsInput,
    renderer: UIGraphicsImageRenderer
  ) -> UIImage {
    let size = CGSize(width: ClipSpec.width, height: ClipSpec.height)
    let routeColor = selectedRouteColor(stamp.routeColor)
    let lineScale = CGFloat(stamp.routeWidthScale.isFinite ? min(2, max(0.5, stamp.routeWidthScale)) : 1)
    // 미리보기는 경로 크기 변형을 그림 전체(선 굵기, 빛, 점)에 적용하고 영상은 좌표에만 적용한다.
    // 굵기, 빛, 점 크기에 같은 배율을 곱해 미리보기와 맞춘다(2026-11-30). km 글자는 늘 같은 크기다.
    let routeScale = CGFloat(stamp.transform.scale.isFinite && stamp.transform.scale > 0 ? stamp.transform.scale : 1)
    let widthScale = lineScale * routeScale
    let routeGlow = stamp.routeColor.isEmpty || stamp.routeColor == "#FFF3EC" ? glowColor : routeColor
    let targetDistance = totalDistance * progressFraction

    return renderer.image { context in
      // 배경은 이미 출력 크기 — 그대로 채운다.
      background.draw(in: CGRect(origin: .zero, size: size))

      if let candidate {
        // 새 프리셋 후보(탐색용). 미리보기 그룹 변형과 같은 순서(가운데 기준 크기 → 회전 → 이동)를 CTM으로 건다.
        let cg = context.cgContext
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        cg.saveGState()
        cg.translateBy(x: center.x + CGFloat(candidate.transform.x), y: center.y + CGFloat(candidate.transform.y))
        cg.rotate(by: CGFloat(candidate.transform.rotationDeg) * .pi / 180)
        cg.scaleBy(x: routeScale, y: routeScale)
        cg.translateBy(x: -center.x, y: -center.y)
        CandidateDrawing.draw(candidate.preset, CandidateCanvas(cg, fontName: "Pretendard-Bold",
          baseScale: Double((context.format as? UIGraphicsImageRendererFormat)?.scale ?? 1)), candidate.geo,
          progressFraction, progressFraction >= 1 ? holdSeconds : -1, CandidateDrawing.canvasScale, candidate.env)
        cg.restoreGState()
      } else {
      switch preset {
      case .trace:
        let visible = self.pointsUpTo(distance: targetDistance, projected: projectedPoints, cumulative: cumulativeDistances)
        if let start = projectedPoints.first, let cg = UIGraphicsGetCurrentContext() {
          TraceDrawing.draw(cg, start: start.point, color: routeColor.cgColor, widthScale: widthScale) {
            self.strokePath(visible, color: routeColor, width: TraceSpec.lineWidth * widthScale)
          }
        }
      case .defaultDrawing:
        // §6-1: 빈 화면에서 시작해 선으로 그려져 나간다. 따뜻한 흰색 + 옅은 글로우.
        let visible = self.pointsUpTo(distance: targetDistance, projected: projectedPoints, cumulative: cumulativeDistances)
        self.strokePath(visible, color: routeColor, width: 10 * widthScale, glowRadius: 6 * routeScale, glowColor: stamp.routeColor.isEmpty || stamp.routeColor == "#FFF3EC" ? .white : routeGlow)

      case .lightRunner:
        let coloredLight = !stamp.routeColor.isEmpty && stamp.routeColor.uppercased() != "#FFF3EC"
        let light = self.runnerLightColors(routeColor)
        // 따뜻한 흰색의 주변 빛은 미리보기(runnerLightColors)와 같은 #FF5A2B.
        let runnerGlow = coloredLight ? light.glow : runnerWarmGlow
        let coreColor = coloredLight ? light.core : routeColor
        // §6-2 시작 상태는 빈 화면이라 아직 지나지 않은 경로는 그리지 않는다. 시안(2026-12-01 현수 확인)대로
        // 지나온 길은 가는 중심 선과 옅은 빛 세 겹으로 은은하게 남기고 혜성 꼬리와 머리만 밝게 한다.
        // 빛은 보통 합성이라 밝은 배경에서도 선 둘레에 빛 색이 옅게 남는다. 끝점에 닿으면 빛이 경로를 거꾸로 훑으며
        // 밝아지고 끝점에서 빛 고리가 한 번 퍼진다(2026-11-30). 수치는 LightRunnerSpec(src/lib/light-runner.ts와 같음).
        let isComplete = progressFraction >= 1
        let traveled = self.pointsUpTo(distance: targetDistance, projected: projectedPoints, cumulative: cumulativeDistances)
        let ending = isComplete ? LightRunnerSpec.ending(holdSeconds: holdSeconds) : (front: 1.0, ring: 0.0)
        // 최근 잔광(혜성 꼬리) 길이는 미리보기와 같이 경로 길이의 16%, 범위는 경로 크기 1배 px(2026-12-01 시안과 맞춤).
        // 영상 좌표에는 크기 변형이 이미 들어 있어 경로 길이는 그대로 쓰고 범위에만 크기 배율을 곱한다.
        let trailLength = LightRunnerSpec.cometLength(totalDistance: totalDistance, scale: Double(routeScale))
        // 지나온 길은 머리까지 깔고 그 위에 혜성 꼬리를 겹쳐 쌓는다(cometLayer, 2026-12-02). 조각을 끝과 끝으로 이으면
        // 굽은 길에서 이음매가 벌어지거나 겹쳐 꼬리에 금이 가 보였다. 완주 뒤에는 아직 밝아지지 않은 앞부분만 남는다.
        let dimEnd = isComplete ? totalDistance * ending.front : targetDistance
        let dim = SegmentedRoute.slice(from: 0, to: dimEnd, points: projectedPoints, cumulative: cumulativeDistances)
        // 빛을 모두 먼저 깔고 중심 선을 그 위에 그린다. 빛이 선 위에 오면 보통 합성이라 선이 분홍빛으로 탁해진다(2026-12-02).
        self.strokeGlow(dim, color: runnerGlow, width: LightRunnerSpec.trailWidth * widthScale, strength: LightRunnerSpec.trailGlowStrength)
        let comet: [(layer: (start: Double, end: Double, width: CGFloat, opacity: CGFloat, glowWidth: CGFloat, glowOpacities: [CGFloat]),
          piece: [RouteVertex])] = isComplete ? [] : (0..<LightRunnerSpec.cometSegments).map { index in
          let layer = LightRunnerSpec.cometLayer(index, headDistance: targetDistance, trailLength: trailLength, widthScale: widthScale)
          return (layer, SegmentedRoute.slice(from: layer.start, to: layer.end, points: projectedPoints, cumulative: cumulativeDistances))
        }
        for part in comet {
          let glows = LightRunnerSpec.glowLayers(width: part.layer.glowWidth * widthScale, strength: 1)
          for (glow, opacity) in zip(glows, part.layer.glowOpacities) {
            self.strokePath(part.piece, color: runnerGlow.withAlphaComponent(opacity), width: glow.width)
          }
        }
        self.strokePath(dim, color: coreColor.withAlphaComponent(LightRunnerSpec.trailOpacity), width: LightRunnerSpec.trailWidth * widthScale)

        if !isComplete {
          for part in comet {
            self.strokePath(part.piece, color: coreColor.withAlphaComponent(part.layer.opacity), width: part.layer.width * widthScale)
          }
          // 시안은 빛이 선 위에 더해져 꼬리 선이 붉은 흰빛이 된다. 선 굵기로만 가산 합성해 밝은 배경에는 번지지 않게 한다.
          let tail = SegmentedRoute.slice(from: max(0, targetDistance - trailLength), to: targetDistance,
            points: projectedPoints, cumulative: cumulativeDistances)
          self.strokePath(tail, color: runnerGlow.withAlphaComponent(LightRunnerSpec.cometCoreTint),
            width: LightRunnerSpec.trailWidth * widthScale, blend: .plusLighter)
          if let head = traveled.last {
            self.fillBloom(at: head.point, radius: LightRunnerSpec.headRadius * widthScale, core: coreColor, glow: runnerGlow,
              coreAlpha: 0.75, glowAlpha: 0.45)
          }
        } else {
          let bright = SegmentedRoute.slice(from: totalDistance * ending.front, to: totalDistance,
            points: projectedPoints, cumulative: cumulativeDistances)
          self.strokeGlow(bright, color: runnerGlow, width: LightRunnerSpec.finishGlowWidth * widthScale,
            strength: LightRunnerSpec.finishGlowStrength)
          self.strokePath(bright, color: coreColor.withAlphaComponent(LightRunnerSpec.finishOpacity),
            width: LightRunnerSpec.finishWidth * widthScale)
          if ending.front > 0.001, let front = bright.first {
            self.fillBloom(at: front.point, radius: LightRunnerSpec.sweepHeadRadius * widthScale, core: coreColor, glow: runnerGlow,
              coreAlpha: 0.6, glowAlpha: 0.36)
          }
          if let end = projectedPoints.last {
            let ring = LightRunnerSpec.ring(ending.ring)
            if ring.opacity > 0 {
              self.strokeCircle(center: end.point, radius: ring.radius * routeScale, width: LightRunnerSpec.ringWidth * routeScale,
                color: runnerGlow.withAlphaComponent(ring.opacity))
            }
            self.fillDot(at: end.point, radius: LightRunnerSpec.endDotRadius * widthScale, color: coreColor)
          }
        }

      case .segmentLighting:
        // §6-3: 경로 전체가 희미하게 깔린 채 시작한다. 그리는 중인 구간은 흐리게 흐르고, 경계를 지나면
        // 그 구간이 밝아지며 빛이 잠깐 번졌다가 가라앉는다. 마지막 구간이 켜지면 켜진 구간 전체가 한 번 더
        // 밝아진다. 경계에는 밝은 점 하나와 은은한 빛, km 글자가 남는다(2026-11-30). 수치는 SegmentLightSpec.
        self.strokePath(projectedPoints, color: UIColor.white.withAlphaComponent(SegmentLightSpec.ghostOpacity),
          width: SegmentLightSpec.ghostWidth * widthScale)
        guard totalDistance > 0 else { return }
        let isWarm = stamp.routeColor.isEmpty || stamp.routeColor.uppercased() == "#FFF3EC"
        let segmentGlow = isWarm ? (routeHexColor(SegmentLightSpec.warmGlow) ?? routeColor) : routeColor
        let segmentCore = isWarm ? routeColor : self.runnerLightColors(routeColor).core
        let hold = progressFraction >= 1 ? holdSeconds : -1

        var completedMarkers: [(point: CGPoint, age: Double, label: String?, isFinish: Bool)] = []
        for (index, bound) in lightingBounds.enumerated() {
          let segStartDist = bound.start * totalDistance
          let segEndDist = bound.end * totalDistance
          if progressFraction <= bound.start { break }

          let age = (progressFraction - bound.end) * ClipSpec.drawSeconds + max(0, holdSeconds)
          let light = SegmentLightSpec.state(age: progressFraction >= bound.end ? age : -1, hold: hold)
          let endDistance = min(segEndDist, progressFraction * totalDistance)
          let slice = SegmentedRoute.slice(from: segStartDist, to: endDistance, points: projectedPoints, cumulative: cumulativeDistances)
          // 시안(2026-12-01): 켜지면 굵고 밝은 선에 옅은 빛 세 겹. 세기는 번쩍임·맥박(glow)과 켜짐(on)을 따른다.
          if light.lit {
            self.strokeGlow(slice, color: segmentGlow, width: SegmentLightSpec.glowWidth * widthScale,
              strength: SegmentLightSpec.glowStrength * CGFloat(light.glow * light.on))
          }
          let on = CGFloat(light.on)
          self.strokePath(slice, color: segmentCore.withAlphaComponent(SegmentLightSpec.lineOpacity + (SegmentLightSpec.lineOpacityOn - SegmentLightSpec.lineOpacity) * on),
            width: (SegmentLightSpec.lineWidth + (SegmentLightSpec.lineWidthOn - SegmentLightSpec.lineWidth) * on) * widthScale)
          if light.lit, let boundary = self.pointsUpTo(distance: segEndDist, projected: projectedPoints, cumulative: cumulativeDistances).last {
            let isFinish = index == lightingBounds.count - 1
            completedMarkers.append((point: boundary.point, age: age, label: isFinish ? nil : SegmentLightSpec.label(endMeters: bound.endMeters),
              isFinish: isFinish))
          }
        }
        // 그려지는 선 끝(머리): 끝으로 갈수록 조금씩 밝아지고 둘레는 가장자리 없이 사라지는 작은 빛.
        if progressFraction < 1 {
          // 조각마다 시작에서 머리까지 겹쳐 쌓는다(굽은 길에서 이음매가 계단처럼 보이지 않게, 2026-12-02).
          for part in 0..<SegmentLightSpec.headTipParts {
            let layer = SegmentLightSpec.headTipLayer(part)
            let piece = SegmentedRoute.slice(from: max(0, targetDistance - layer.back * Double(routeScale)), to: targetDistance,
              points: projectedPoints, cumulative: cumulativeDistances)
            self.strokePath(piece, color: segmentCore.withAlphaComponent(layer.opacity), width: layer.width * widthScale)
          }
          if let head = self.pointsUpTo(distance: targetDistance, projected: projectedPoints, cumulative: cumulativeDistances).last {
            self.fillRadialGlow(at: head.point, radius: SegmentLightSpec.headGlowRadius * widthScale,
              stops: [(segmentCore, 0.55, 0), (segmentGlow, 0.3, 0.2), (segmentGlow, 0.09, 0.55), (segmentGlow, 0, 1)])
            self.fillDot(at: head.point, radius: SegmentLightSpec.headDotRadius * widthScale, color: segmentCore)
          }
        }
        // 선을 모두 그린 뒤 표시해 다음 구간이 경계 점을 덮지 않게 한다.
        for marker in completedMarkers {
          let light = SegmentLightSpec.state(age: marker.age, hold: hold)
          self.fillSegmentMarker(at: marker.point, glow: segmentGlow, core: segmentCore, lineScale: lineScale,
            routeScale: routeScale, pop: light.pop, isFinish: marker.isFinish)
          if let label = marker.label, let labelStyle { self.drawSegmentLabel(label, at: marker.point, big: light.big, style: labelStyle) }
        }
      }
      }

      drawingOverlay?.draw(in: CGRect(origin: .zero, size: size))
      self.drawStamps(stamp, progressFraction: progressFraction, canvasSize: size)
    }
  }

  // MARK: - 각인 (result-editing FRD §7 · route-rendering FRD §7)
  //
  // route-preview.tsx의 StampLayer와 같은 규칙: 넷을 다 새기되 심박은 데이터 있을 때만,
  // 거리는 그려진 선 길이가 아니라 기록된 총 거리를 쓴다. 폰트는 미리보기(SVG, 로드된
  // JetBrains Mono)와 다르게 시스템 모노스페이스를 쓴다 — 번들에 폰트 파일을 넣는
  // 네이티브 자산 파이프라인이 아직 없어서, 미리보기와 최종 결과물의 폰트가 다를 수
  // 있다(v0 근사, 프리셋 글로우 반경 근사와 같은 종류의 타협).

  private func formatDistanceKm(_ meters: Double) -> String {
    String(format: "%.2fkm", meters / 1000)
  }

  private func formatDuration(_ seconds: Double) -> String {
    let total = max(0, Int(seconds.rounded()))
    let h = total / 3600
    let m = (total % 3600) / 60
    let s = total % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%02d:%02d", m, s)
  }

  /// TS paceAtProgress와 동일. 전처리는 JS에서 한 번만 수행해 미리보기와 공유한다.
  private func paceAtProgress(_ stamp: RenderClipOptionsInput, _ progress: Double) -> Double {
    let samples = stamp.paceSamples
    guard samples.count >= 2, progress.isFinite, progress < 1 else { return stamp.averagePaceSecPerKm ?? 0 }
    let index = max(0, progress) * Double(samples.count - 1)
    let lo = Int(floor(index)), hi = min(lo + 1, samples.count - 1)
    let value = samples[lo] + (samples[hi] - samples[lo]) * (index - Double(lo))
    return value.isFinite && value > 0 ? value : (stamp.averagePaceSecPerKm ?? 0)
  }

  private func formatPace(_ secPerKm: Double) -> String {
    guard secPerKm.isFinite, secPerKm > 0 else { return "-" }
    let total = max(0, Int(secPerKm.rounded()))
    return String(format: "%d'%02d\"/km", total / 60, total % 60)
  }

  private func formatHeartRate(_ bpm: Double, includeUnit: Bool = true) -> String {
    String(format: "%.0f", bpm) + (includeUnit ? "bpm" : "")
  }

  /// 러닝한 날 (ISO) → "MM.dd". route-preview.tsx formatStampDate와 같은 규칙.
  private func formatStampDate(_ iso: String) -> String {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    var date = f.date(from: iso)
    if date == nil {
      f.formatOptions = [.withInternetDateTime]
      date = f.date(from: iso)
    }
    guard let d = date else { return "" }
    let c = Calendar.current.dateComponents([.month, .day], from: d)
    guard let m = c.month, let day = c.day else { return "" }
    return String(format: "%02d.%02d", m, day)
  }

  // TS stamp-columns.ts와 동일한 보수적 글자 폭. 통계 칸 배치에만 사용한다.
  private func estimateStampTextWidth(_ text: String, _ size: CGFloat) -> CGFloat {
    text.unicodeScalars.reduce(CGFloat.zero) { sum, char in
      let em: CGFloat = char.value > 127 || "mMwW@".unicodeScalars.contains(char)
        ? 1.05 : " .,:;\'\"/".unicodeScalars.contains(char) ? 0.45 : 0.72
      return sum + size * em
    }
  }

  // JetBrains Mono의 원라인 전용 폭. TS estimateOneLineTextWidth와 동일하다.
  private func estimateOneLineTextWidth(_ text: String, _ size: CGFloat) -> CGFloat {
    text.unicodeScalars.reduce(CGFloat.zero) { sum, char in
      let mono = char.value <= 127 || "·′″‘’“”".unicodeScalars.contains(char)
      return sum + size * (mono ? 0.62 : 1.05)
    }
  }

  // TS fitStampColumns와 동일: 간격을 확보하고 통계 글자를 함께 축소한다.
  private func fitStampColumns(_ widths: [CGFloat], _ availableWidth: CGFloat, _ minGap: CGFloat) -> (scale: CGFloat, offsets: [CGFloat]) {
    let gaps = CGFloat(max(0, widths.count - 1))
    let total = widths.reduce(0, +)
    let scale = min(1, max(1, availableWidth - gaps * minGap) / max(1, total))
    let gap = gaps > 0 ? (availableWidth - total * scale) / gaps : 0
    var cursor: CGFloat = 0
    let offsets = widths.map { width -> CGFloat in
      let x = cursor
      cursor += width * scale + gap
      return x
    }
    return (scale, offsets)
  }

  // 스토리형 편집(2026-10-04): 문구는 러닝 데이터 프리셋과 상관없는 자유 문구다. 프리셋 배치는
  // 문구 없이 그리고 문구는 drawFreeCaption이 따로 그린다. 옛 저장분은 문구가 프리셋 안에 있던
  // 모습 그대로 그린다. route-preview.tsx stampLayoutDescriptors와 같은 규칙이다.
  private func drawStamps(_ stamp: RenderClipOptionsInput, progressFraction: Double, canvasSize: CGSize) {
    if stamp.captionFree {
      if !stamp.stampHidden {
        drawStampPass(stamp, progressFraction: progressFraction, canvasSize: canvasSize,
          ox: CGFloat(stamp.stampX), oy: CGFloat(stamp.stampY), s: CGFloat(stamp.stampScale),
          caption: "", itemPass: true, captionPass: false)
      }
      drawFreeCaptions(stamp, canvasSize: canvasSize)
      return
    }
    drawStampPass(stamp, progressFraction: progressFraction, canvasSize: canvasSize,
      ox: CGFloat(stamp.stampX), oy: CGFloat(stamp.stampY), s: CGFloat(stamp.stampScale),
      caption: stamp.caption, itemPass: !stamp.stampHidden, captionPass: true)
  }

  /// 자유 문구의 기본 글자 크기(캔버스 px). caption-layout.ts FREE_CAPTION_SIZE와 같다.
  private static let freeCaptionSize: CGFloat = 64

  /// 화면에 바로 쓰는 문구들. 넣은 순서대로 그려 나중에 넣은 것이 위에 온다. 가운데 정렬이고 줄
  /// 묶음의 가운데가 자리에 온다. 줄의 시각적 가운데는 기준선보다 글자 크기의 0.35배 위로 본다.
  /// route-preview.tsx freeCaptionNodes와 같은 식이다.
  private func drawFreeCaptions(_ stamp: RenderClipOptionsInput, canvasSize: CGSize) {
    // 자유 문구는 러닝 데이터의 옛 표시 모드와 무관하게 클립 내내 보인다.
    guard let ctx = UIGraphicsGetCurrentContext() else { return }
    ctx.saveGState()
    // 글자와 반대 색의 옅은 그림자. 외곽선을 겹치면 작은 검정 라벨이 흰색처럼 보여 생략한다.
    ctx.setShadow(offset: .zero, blur: 6, color: (stamp.stampTextColor == "black" ? UIColor.white : UIColor.black).withAlphaComponent(0.55).cgColor)
    for caption in stamp.freeCaptions where !caption.lines.isEmpty {
      let size = Self.freeCaptionSize * CGFloat(caption.scale)
      let font = selectedFont(stamp, name: "NotoSansKR-Bold", size: size, fallback: .systemFont(ofSize: size, weight: .bold))
      let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: selectedTextColor(stamp)]
      let lineHeight = size * 1.3
      let centerX = canvasSize.width / 2 + CGFloat(caption.x)
      let top = canvasSize.height / 2 + CGFloat(caption.y) - CGFloat(caption.lines.count) * lineHeight / 2
      for (i, line) in caption.lines.enumerated() {
        let baseline = top + (CGFloat(i) + 0.5) * lineHeight + size * 0.35
        let width = (line as NSString).size(withAttributes: attrs).width
        (line as NSString).draw(at: CGPoint(x: centerX - width / 2, y: baseline - font.ascender), withAttributes: attrs)
      }
    }
    ctx.restoreGState()
  }

  /// 프리셋 배치 한 번. itemPass가 거짓이면 러닝 데이터를, captionPass가 거짓이면 프리셋 안의 문구를
  /// 그리지 않는다. 그리지 않아도 자리 계산에는 들어간다. 옛 저장분은 숨긴 러닝 데이터 자리에
  /// 문구가 그대로 남아야 해서 이렇게 나눴다.
  private func drawStampPass(_ stamp: RenderClipOptionsInput, progressFraction: Double, canvasSize: CGSize,
    ox: CGFloat, oy: CGFloat, s: CGFloat, caption rawCaption: String, itemPass: Bool, captionPass: Bool) {
    let isComplete = progressFraction >= 1
    if stamp.stampMode == "hidden" { return }
    if stamp.stampMode == "after" && !isComplete { return }

    // 활성 항목을 키 → 값 순서대로. route-preview.tsx StampLayerSvg와 같은 순서·규칙.
    var keyed: [(String, String)] = []
    if stamp.stampItems.distance { keyed.append(("distance", formatDistanceKm(stamp.distanceMeters * progressFraction))) }
    if stamp.stampItems.time { keyed.append(("time", formatDuration(stamp.durationSeconds * progressFraction))) }
    if stamp.stampItems.pace { keyed.append(("pace", formatPace(paceAtProgress(stamp, progressFraction)))) }
    if stamp.stampItems.date {
      let s = formatStampDate(stamp.runDate)
      if !s.isEmpty { keyed.append(("date", s)) }
    }
    if stamp.stampItems.place && !stamp.placeName.isEmpty { keyed.append(("place", stamp.placeName)) }
    if stamp.stampItems.heartRate, let hr = stamp.averageHeartRate {
      let hasUnitLabel = ["bar", "corner", "glass", "rail"].contains(stamp.stampLayout)
      keyed.append(("heartRate", formatHeartRate(hr, includeUnit: !hasUnitLabel)))
    }

    let caption = rawCaption.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "" : rawCaption
    if keyed.isEmpty && caption.isEmpty && stamp.stampLayout != "volt" { return }

    // route-preview.tsx SAFE_AREA_TOP/BOTTOM_RATIO와 같은 값이어야 미리보기와 결과물의 각인 위치가 맞는다.
    let safeAreaTopRatio: CGFloat = 0.17
    let safeAreaBottomRatio: CGFloat = 0.17
    guard let ctx = UIGraphicsGetCurrentContext() else { return }

    // 2026-09-17 — "각인이 흐리게 보이고 화질이 안 좋다"(2026-09-16 결정 §1
    // 각인 가독성)의 실제 원인. route-preview.tsx는 'row'(레거시, 이제 선택
    // 목록에 없다)에서만 흰색 발광(글로우, softShadow=false)을 쓰고, 실제로
    // 고를 수 있는 나머지 여섯 프리셋(코너 등)은 옅은 검정 그림자 하나만 쓴다
    // (2026-09-02 결정 — "안쪽만 빛나고 겉은 새까맣게 되어 구리다"는 실기기
    // 피드백으로 나뉜 것). 이 파일은 그 구분 없이 전부 흰색 글로우로 그리고
    // 있었다 — 지금 쓰는 프리셋 전부가 미리보기보다 더 "빛나 보이는" 원인이다.
    let isSoftShadow = stamp.stampLayout != "row"
    let stampShadowColor: UIColor = stamp.stampTextColor == "black" ? UIColor.white.withAlphaComponent(0.55)
      : isSoftShadow ? UIColor.black.withAlphaComponent(0.55) : UIColor.white
    let textColor = selectedTextColor(stamp)
    // route-preview.tsx의 STAMP_MUTED_ALPHA·STAMP_MUTED_SHADOW_ALPHA와 같은 값이어야 한다.
    // 라벨(muted)은 값보다 옅게 두되, 밝은 배경에서 사라지지 않을 만큼만 올렸다(QA 2026-09-29).
    let stampMutedAlpha: CGFloat = 0.9
    let stampMutedShadowAlpha: CGFloat = 0.9
    // row는 그림자가 이미 불투명한 흰색이라 그대로 둔다. 옅은 그림자(.55)를 쓰는 쪽만 라벨에서 진하게 한다.
    let mutedShadowColor: UIColor = (stamp.stampTextColor == "black" || isSoftShadow)
      ? stampShadowColor.withAlphaComponent(stampMutedShadowAlpha) : stampShadowColor

    // 2026-09-17 — 폰트 불일치(v0 근사, 구현 노트 "폰트 불일치" 참고) 수정.
    // 미리보기(route-preview.tsx)는 @expo-google-fonts로 로드한 실제 폰트를
    // 쓰는데 이 파일은 시스템 폰트로 근사하고 있었다. expo-font가 JS에서
    // Font.loadAsync를 부르면 CTFontManagerRegisterFontsForURL로 프로세스
    // 전역에 등록되므로(node_modules/expo-font/ios/FontLoaderModule.swift),
    // 실제 PostScript 이름으로 여기서도 찾을 수 있다 — 못 찾으면(등록 전 등)
    // 기존 시스템 폰트로 그대로 폴백한다.
    func loadedFont(_ postscriptName: String, size: CGFloat, fallback: UIFont) -> UIFont {
      selectedFont(stamp, name: postscriptName, size: size, fallback: fallback)
    }
    // route-preview.tsx의 'JetBrainsMono_500Medium'/'_700Bold' — 라벨·날짜·mono 값.
    func monoFont(_ size: CGFloat, bold: Bool) -> UIFont {
      loadedFont(bold ? "JetBrainsMono-Bold" : "JetBrainsMono-Medium", size: size,
        fallback: .monospacedSystemFont(ofSize: size, weight: bold ? .bold : .medium))
    }
    // route-preview.tsx의 'SpaceGrotesk_700Bold' — 히어로·통계 숫자값(항상 굵게).
    func heroValueFont(_ size: CGFloat) -> UIFont {
      loadedFont("SpaceGrotesk-Bold", size: size, fallback: .systemFont(ofSize: size, weight: .bold))
    }
    // route-preview.tsx의 'NotoSansKR_500Medium'/'_700Bold' — 한글 문구(caption).
    func hangulFont(_ size: CGFloat, bold: Bool) -> UIFont {
      loadedFont(bold ? "NotoSansKR-Bold" : "NotoSansKR-Medium", size: size,
        fallback: .systemFont(ofSize: size, weight: bold ? .bold : .medium))
    }

    // 어두운 아웃라인 사본 위에 밝은 글씨 — route-preview.tsx glowText와 같은 처리.
    // color 생략 시 기본 밝은 톤. 라벨류(muted)는 호출부에서 mutedColor를 넘긴다
    // (route-preview.tsx StampTextDescriptor.muted와 같은 개념, 2026-09-02).
    // drawCaption 안에서만 참이다. 문구와 러닝 데이터를 이 값으로 갈라 그린다.
    var drawingCaption = false
    func draw(_ text: String, _ origin: CGPoint, _ font: UIFont, _ align: NSTextAlignment, color: UIColor? = nil) {
      if drawingCaption ? !captionPass : !itemPass { return }
      let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color ?? textColor]
      let w = (text as NSString).size(withAttributes: attrs).width
      let x = align == .center ? origin.x - w / 2 : align == .right ? origin.x - w : origin.x
      // 실기기 피드백(2026-09-08) "인스타 공유 결과물에서 각인이 다 겹쳐 보인다":
      // 이 파일의 모든 y 좌표(headerBaseline·valueBaseline·cursor 등)는
      // route-preview.tsx(SVG, y="baseline")와 값을 맞추려고 전부 "베이스라인"
      // 기준으로 계산해뒀다. 그런데 NSString.draw(at:)는 origin을 텍스트 박스의
      // "맨 위"로 잡는다(베이스라인이 아니다) — 베이스라인 y를 그대로 넘기면 모든
      // 글자가 font.ascender만큼 아래로 밀려 그려지고, 그 결과 서로 다른 줄끼리
      // 겹쳐 보였다. 베이스라인 y에서 ascender를 빼 실제 "맨 위" y로 바꿔서 넘긴다.
      let topY = origin.y - font.ascender
      ctx.saveGState()
      // color를 넘기는 호출은 라벨(muted)뿐이다. 라벨은 그림자도 조금 더 진하게 건다.
      let shadow = color != nil ? mutedShadowColor : stampShadowColor
      ctx.setShadow(offset: .zero, blur: 6, color: shadow.cgColor)
      (text as NSString).draw(at: CGPoint(x: x, y: topY), withAttributes: attrs)
      ctx.restoreGState()
    }
    let mutedColor = textColor.withAlphaComponent(stampMutedAlpha)

    // route-preview.tsx StampConfig.scale과 같은 배율 — 자리(ox/oy)는 그대로 두고
    // 글자 크기·내부 간격에만 곱한다. 문구 배치에서는 문구 크기(captionScale)가 들어온다.

    // route-preview.tsx splitHeroValue와 같은 규칙 — "5.23km"처럼 끝의 단위 글자(있으면,
    // "/km"처럼 슬래시 포함)를 떼어 작게 그린다. "28:14"처럼 단위가 없으면 nil.
    func splitHeroValue(_ text: String) -> (main: String, unit: String)? {
      guard let range = text.range(of: "/?[a-zA-Z%]+$", options: .regularExpression) else { return nil }
      let main = String(text[..<range.lowerBound])
      if main.isEmpty { return nil }
      return (main, String(text[range]))
    }
    // 숫자(크게) + 단위(작게)를 한 줄로 이어 align 기준으로 그린다. origin.y는 다른
    // 곳과 같은 "베이스라인" 기준 — main·unit 둘 다 자기 font.ascender로 top y를
    // 구해서 같은 베이스라인(origin.y)에 나란히 앉힌다(위 draw()와 같은 이유의 같은 수정).
    func drawHeroValue(_ text: String, _ origin: CGPoint, _ size: CGFloat, align: NSTextAlignment = .center) {
      if !itemPass { return }
      guard let split = splitHeroValue(text) else {
        draw(text, origin, heroValueFont(size), align)
        return
      }
      let mainFont = heroValueFont(size)
      let unitFont = heroValueFont(size * 0.42)
      let mainAttrs: [NSAttributedString.Key: Any] = [.font: mainFont, .foregroundColor: textColor]
      let unitAttrs: [NSAttributedString.Key: Any] = [.font: unitFont, .foregroundColor: textColor]
      let mainW = (split.main as NSString).size(withAttributes: mainAttrs).width
      let unitText = " \(split.unit)"
      let unitW = (unitText as NSString).size(withAttributes: unitAttrs).width
      let totalW = mainW + unitW
      let startX: CGFloat
      switch align {
      case .center: startX = origin.x - totalW / 2
      case .right: startX = origin.x - totalW
      default: startX = origin.x
      }
      ctx.saveGState()
      ctx.setShadow(offset: .zero, blur: 6, color: stampShadowColor.cgColor)
      (split.main as NSString).draw(at: CGPoint(x: startX, y: origin.y - mainFont.ascender), withAttributes: mainAttrs)
      (unitText as NSString).draw(at: CGPoint(x: startX + mainW, y: origin.y - unitFont.ascender), withAttributes: unitAttrs)
      ctx.restoreGState()
    }
    // route-preview.tsx STAT_LABEL과 같음 — 통계 칸 라벨.
    let statLabel: [String: String] = [
      "distance": "DIST", "time": "TIME", "pace": "PACE", "heartRate": "BPM", "date": "DATE", "place": "PLACE",
    ]
    let heroKeys = ["distance", "time", "pace"]
    func hasKey(_ k: String) -> Bool { keyed.contains { $0.0 == k } }
    func valueFor(_ k: String) -> String { keyed.first { $0.0 == k }?.1 ?? "" }
    func finalValueFor(_ k: String) -> String {
      k == "distance" ? formatDistanceKm(stamp.distanceMeters)
        : k == "time" ? formatDuration(stamp.durationSeconds)
        : k == "pace" ? formatPace(max(600, stamp.averagePaceSecPerKm ?? 0)) : valueFor(k)
    }
    // 채운 사각형(카드 배경·구분선·레일 선) — route-preview.tsx StampRectDescriptor와 같은 개념.
    func fillRect(_ rect: CGRect, radius: CGFloat, color: UIColor, strokeColor: UIColor? = nil) {
      if !itemPass { return }
      let path = UIBezierPath(roundedRect: rect, cornerRadius: radius)
      ctx.saveGState()
      color.setFill()
      path.fill()
      if let strokeColor {
        strokeColor.setStroke()
        path.lineWidth = 1
        path.stroke()
      }
      ctx.restoreGState()
    }

    // 아래 6개(stack~line)는 디자인 프로젝트 "런 기록 카드 프리셋"의 2a~2f를 그대로
    // 옮긴 것이다(2026-09-02, route-preview.tsx stampLayoutDescriptors와 같은 수식).
    // 목업은 300x533 캔버스라 M=3.6을 곱해 1080x1920으로 옮긴다.
    let M: CGFloat = 3.6
    // JS의 caption-layout.ts에서 계산한 행을 받아 결과물의 줄 구성을 동일하게 유지한다.
    let captionLines = caption.isEmpty ? [] : (stamp.captionLines ?? caption.components(separatedBy: "\n"))
    // 2026-09-16 실기기 피드백, TS와 동일 — line 문구가 너무 크게 나와 26→22로 줄였다.
    let captionSize: CGFloat = stamp.stampLayout == "row" ? 34 * s
      : (stamp.stampLayout == "line" ? 22 : stamp.stampLayout == "bar" ? 15 : 13) * M * s
    let captionLineHeight = captionSize * 1.3
    let captionExtra = CGFloat(max(0, captionLines.count - 1)) * captionLineHeight
    let captionMargin = canvasSize.width * 0.08
    let captionPanelWidth = canvasSize.width - 32 * M
    let captionLeft = stamp.stampLayout == "glass"
      ? max(captionMargin, 16 * M + min(20 * M * s, captionPanelWidth * 0.15)) : captionMargin
    let captionRight = canvasSize.width - captionLeft
    let captionDateSpace = stamp.stampItems.date && ["bar", "corner", "glass"].contains(stamp.stampLayout)
      ? estimateStampTextWidth("00.00", 11 * M * s) + 12 * M : 0
    let captionWidth = max(captionSize, captionRight - captionLeft - captionDateSpace)
    func drawCaption(_ origin: CGPoint, _ font: UIFont, _ align: NSTextAlignment, fromTop: Bool = false) {
      if !captionPass { return }
      drawingCaption = true
      defer { drawingCaption = false }
      let half: CGFloat = align == .center ? captionWidth / 2 : 0
      let minX = captionLeft + (align == .right ? captionWidth : half)
      let maxX = captionRight - (align == .left ? captionWidth : half)
      let x = min(maxX, max(minX, origin.x - ox)) + ox
      for (i, line) in captionLines.enumerated() {
        let y = origin.y + CGFloat(i) * captionLineHeight - (fromTop ? 0 : captionExtra)
        draw(line, CGPoint(x: x, y: y), font, align)
      }
    }


    if stamp.stampLayout == "volt" {
      func metric(_ value: Double?, _ unit: String) -> String {
        guard let value, value.isFinite, value >= 0 else { return "—" }
        return String(format: "%.0f", value.rounded()) + unit
      }
      let paceText: String
      if let pace = stamp.averagePaceSecPerKm, pace.isFinite, pace > 0 {
        paceText = formatPace(pace)
      } else { paceText = "—" }
      let metrics: [(String, String, Bool)] = [
        ("평균 페이스", paceText, stamp.stampItems.pace),
        ("러닝 시간", stamp.durationSeconds.isFinite && stamp.durationSeconds >= 0 ? formatDuration(stamp.durationSeconds) : "—", stamp.stampItems.time),
        ("평균 심박수", metric(stamp.averageHeartRate, "bpm"), stamp.stampItems.heartRate),
        ("칼로리", metric(stamp.activeCalories, "kcal"), stamp.stampItems.calories),
        ("케이던스", metric(stamp.averageCadence, "spm"), stamp.stampItems.cadence),
        ("상승 고도", metric(stamp.elevationAscendedMeters, "m"), stamp.stampItems.elevation),
      ]
      let left = canvasSize.width / 2 - 420 * s + ox
      let top = canvasSize.height * (1 - safeAreaBottomRatio) - 300 * s + oy
      if metrics.contains(where: { $0.2 }) {
        for offset in [CGFloat(-55), CGFloat(255)] {
          fillRect(CGRect(x: left, y: top + offset * s, width: 840 * s, height: 2 * s),
            radius: 0, color: textColor.withAlphaComponent(56.0 / 255))
        }
      }
      for (index, metric) in metrics.enumerated() where metric.2 {
        let x = left + CGFloat(index % 3) * 290 * s
        let y = top + CGFloat(index / 3) * 150 * s
        let size = min(62, 260 / max(1, estimateStampTextWidth(metric.1, 1))) * s
        draw(metric.0, CGPoint(x: x, y: y), hangulFont(29 * s, bold: false), .left, color: mutedColor)
        drawHeroValue(metric.1, CGPoint(x: x, y: y + 70 * s), size, align: .left)
      }
      return
    }

    if stamp.stampLayout == "stack" {
      // 2a "좌하단 스택" — 문구 → 큰 숫자(단위 작게) → 시간·페이스·BPM·날짜 한 줄.
      let u = M * s
      let leftX = 24 * M + ox
      // 실기기 피드백(2026-09-03), TS와 동일 — 디자인 bottom:26px, M 곱하는 걸
      // 빠뜨렸던 버그. 26*M로 맞춘다.
      let bottomAnchor = canvasSize.height * (1 - safeAreaBottomRatio) - 26 * M + oy
      let hero = keyed.first { heroKeys.contains($0.0) }
      let metaItems = keyed.filter { $0.0 != hero?.0 }

      let metaFont = 12 * u
      let heroSize = 58 * u
      let titleFont = 13 * u
      let rowGap = 10 * u

      // 실기기 피드백(2026-09-03), TS와 동일(route-preview.tsx stampLayoutDescriptors
      // 'stack' 참고): 가운데 줄(hero)·meta가 꺼져 있어도 문구가 항상 그 몫의
      // 간격까지 띄운 채였다 — 실제로 있는 줄끼리만 간격을 둔다.
      let hasMeta = !metaItems.isEmpty
      let hasHero = hero != nil
      let metaBaseline = bottomAnchor
      let heroBaseline = hasMeta ? bottomAnchor - rowGap - heroSize * 0.85 : bottomAnchor
      // 실기기 피드백(2026-09-03), TS와 동일 — hero 위 간격이 heroSize*0.3뿐이라
      // 큰 글자 몸통과 문구가 겹쳐 보였다. glass 프리셋의 hero 위쪽 간격(0.92)과
      // 같은 값으로 맞춘다.
      let captionBaseline: CGFloat
      if hasHero {
        captionBaseline = heroBaseline - heroSize * 0.92 - rowGap - titleFont * 0.3
      } else if hasMeta {
        captionBaseline = metaBaseline - rowGap - titleFont * 0.85
      } else {
        captionBaseline = bottomAnchor - rowGap - titleFont * 0.85
      }

      if !metaItems.isEmpty {
        let metaGap = 14 * u
        let widths = metaItems.map { estimateStampTextWidth(finalValueFor($0.0), metaFont) }
        let rowWidth = min(canvasSize.width - 48 * M, widths.reduce(0, +) + metaGap * CGFloat(metaItems.count - 1))
        let fitted = fitStampColumns(widths, rowWidth, min(metaGap, 12 * M))
        let font = monoFont(metaFont * fitted.scale, bold: false)
        for (i, item) in metaItems.enumerated() {
          draw(item.1, CGPoint(x: leftX + fitted.offsets[i], y: metaBaseline), font, .left)
        }
      }
      if let hero { drawHeroValue(hero.1, CGPoint(x: leftX, y: heroBaseline), heroSize, align: .left) }
      if !caption.isEmpty {
        drawCaption(CGPoint(x: leftX, y: captionBaseline), hangulFont(titleFont, bold: false), .left)
      }
      return
    }

    if stamp.stampLayout == "bar" {
      // 2b "하단 스탯 바" — 문구+날짜 머리글, 구분선, 그 아래 4칸 통계(거리 칸이 더 넓다).
      let u = M * s
      let leftX = 20 * M + ox
      let rightX = canvasSize.width - 20 * M + ox
      let bottomAnchor = canvasSize.height * (1 - safeAreaBottomRatio) - 24 * M + oy
      let dateText = valueFor("date")
      let statOrder = ["distance", "time", "pace", "heartRate", "place"].filter(hasKey)

      let headerFont = 15 * u
      let labelFont = 9 * u
      let dividerGap = 16 * u
      let rowPadTop = 12 * u

      // 실기기 피드백(2026-09-03), TS와 동일 — 통계 4칸을 다 꺼도 머리글이 그 몫의
      // 간격까지 띄운 채였다.
      let hasStats = !statOrder.isEmpty
      let valueBaseline = bottomAnchor
      let labelBaseline = valueBaseline - 22 * u * 1.15
      let dividerY = hasStats ? labelBaseline - labelFont * 0.9 - rowPadTop : bottomAnchor
      let headerBaseline = dividerY - dividerGap - headerFont * 0.3

      if !caption.isEmpty { drawCaption(CGPoint(x: leftX, y: headerBaseline), hangulFont(headerFont, bold: true), .left) }
      if !dateText.isEmpty { draw(dateText, CGPoint(x: rightX, y: headerBaseline), monoFont(11 * u, bold: false), .right, color: mutedColor) }
      if !caption.isEmpty || !dateText.isEmpty {
        fillRect(CGRect(x: leftX, y: dividerY, width: rightX - leftX, height: max(1, u)), radius: 0, color: UIColor(white: stamp.stampTextColor == "black" ? 0 : 1, alpha: 0.28))
      }
      if !statOrder.isEmpty {
        let widths = statOrder.map { key -> CGFloat in
          let finalValue = key == "distance" ? formatDistanceKm(stamp.distanceMeters)
            : key == "time" ? formatDuration(stamp.durationSeconds)
            : key == "pace" ? formatPace(max(600, stamp.averagePaceSecPerKm ?? 0)) : valueFor(key)
          return max(estimateStampTextWidth(statLabel[key] ?? "", labelFont),
            estimateStampTextWidth(finalValue, (key == "distance" ? 22 : 18) * u))
        }
        let totalWidth = rightX - leftX
        let total = widths.reduce(0, +)
        let gaps = CGFloat(max(0, statOrder.count - 1))
        let fittedScale = min(1, max(1, totalWidth - gaps * 12 * M) / max(1, total))
        let gap = gaps > 0 ? (totalWidth - total * fittedScale) / gaps : 0
        var cursorX = leftX
        for (index, key) in statOrder.enumerated() {
          let isDist = key == "distance"
          draw(statLabel[key] ?? "", CGPoint(x: cursorX, y: labelBaseline), monoFont(labelFont * fittedScale, bold: false), .left, color: mutedColor)
          draw(valueFor(key), CGPoint(x: cursorX, y: valueBaseline), heroValueFont((isDist ? 22 : 18) * u * fittedScale), .left)
          cursorX += widths[index] * fittedScale + gap
        }
      }
      return
    }

    if stamp.stampLayout == "corner" {
      // 2c "코너 분산" — 위쪽 문구·날짜, 오른쪽에 시간·페이스·평균심박 스택, 왼쪽 아래에 큰 숫자.
      let u = M * s
      let topLeftX = 24 * M + ox
      let topRightX = canvasSize.width - 24 * M + ox
      let headerFont = 13 * u
      let headerBaseline = canvasSize.height * safeAreaTopRatio + 24 * M + headerFont * 0.85 + oy

      if !caption.isEmpty { drawCaption(CGPoint(x: topLeftX, y: headerBaseline), hangulFont(headerFont, bold: true), .left, fromTop: true) }
      // route-preview.tsx 코너 분기와 같은 규칙(경로 렌더링 FRD §7-5, 2026-10-22).
      // 큰 숫자로 쓴 항목은 통계에서 빼고, 날짜는 통계가 있으면 그 묶음의 첫 줄로,
      // 통계가 없고 큰 숫자가 있으면 큰 숫자 바로 위로 붙인다.
      let heroKey = keyed.first(where: { heroKeys.contains($0.0) })?.0
      let statItems = ["time", "pace", "heartRate", "place"].filter { hasKey($0) && $0 != heroKey }
      let dateText = valueFor("date")
      let dateInStack = !dateText.isEmpty && !statItems.isEmpty
      let dateAboveHero = !dateText.isEmpty && statItems.isEmpty && heroKey != nil
      let heroSize = 66 * u
      // 실기기 피드백(2026-09-03), TS와 동일 — 디자인 bottom:26px, M 곱하는 걸
      // 빠뜨렸던 버그. 26*M로 맞춘다.
      let heroBaseline = canvasSize.height * (1 - safeAreaBottomRatio) - 26 * M + oy
      if !dateText.isEmpty {
        if dateAboveHero {
          draw(dateText, CGPoint(x: 22 * M + ox, y: heroBaseline - heroSize * 0.78 - 8 * u), monoFont(11 * u, bold: false), .left, color: mutedColor)
        } else {
          draw(dateText, CGPoint(x: topRightX, y: headerBaseline), monoFont(11 * u, bold: false), .right, color: mutedColor)
        }
      }

      if !statItems.isEmpty {
        let labelFont = 9 * u
        let valueFont = 19 * u
        let rowGap = 14 * u
        // 날짜가 있으면 그 바로 아래에서, 없으면 날짜 자리(맨 위)에서 시작한다.
        var cursorY = (dateInStack ? headerBaseline + 12 * u : headerBaseline - headerFont * 0.85) + captionExtra
        for key in statItems {
          let labelY = cursorY + labelFont * 0.85
          let valueY = labelY + valueFont * 1.05
          let label = key == "heartRate" ? "AVG BPM" : (statLabel[key] ?? "")
          draw(label, CGPoint(x: topRightX, y: labelY), monoFont(labelFont, bold: false), .right, color: mutedColor)
          draw(valueFor(key), CGPoint(x: topRightX, y: valueY), heroValueFont(valueFont), .right)
          cursorY = valueY + rowGap
        }
      }

      if let hero = keyed.first(where: { heroKeys.contains($0.0) }) {
        drawHeroValue(hero.1, CGPoint(x: 22 * M + ox, y: heroBaseline), heroSize, align: .left)
      }
      return
    }

    if stamp.stampLayout == "glass" {
      // 2d "글래스 플레이트" — 반투명 유리판 카드(블러는 CoreGraphics로 흉내 못 내
      // 반투명 채우기 + 옅은 테두리로 근사).
      let u = M * s
      let hero = keyed.first { heroKeys.contains($0.0) }
      let statItems = keyed.filter { $0.0 != hero?.0 && $0.0 != "date" }
      let dateText = valueFor("date")
      let hasHeader = !caption.isEmpty || !dateText.isEmpty

      let panelWidth = canvasSize.width - 32 * M
      let padX = min(20 * u, panelWidth * 0.15)
      let padY = 20 * u
      let gap = 14 * u
      let headerFont = 13 * u
      let heroSize = 46 * u
      let labelFont = 9 * u
      let valueFont = 16 * u
      let colGap = 20 * u // 통계 칸 사이 최소 간격(겹침 방지)

      let headerLineH = hasHeader ? headerFont * 1.3 + captionExtra : 0
      let heroLineH = hero != nil ? heroSize * 1.05 : 0
      let statLineH = !statItems.isEmpty ? labelFont * 1.3 + valueFont * 1.15 : 0
      var inner = headerLineH
      if hero != nil { inner += (hasHeader ? gap : 0) + heroLineH }
      if !statItems.isEmpty { inner += (hero != nil ? gap : hasHeader ? gap : 0) + statLineH }
      let panelHeight = inner + padY * 2

      // 카드 너비를 유지하고 내부 통계만 가용 폭에 맞춘다(TS와 동일).
      let contentWidth = panelWidth - padX * 2
      let statWidths: [CGFloat] = statItems.map { pair in
        max(estimateStampTextWidth(statLabel[pair.0] ?? "", labelFont),
          estimateStampTextWidth(finalValueFor(pair.0), valueFont))
      }
      let rowWidth = min(contentWidth, statWidths.reduce(0, +) + colGap * CGFloat(max(0, statItems.count - 1)))
      let fitted = fitStampColumns(statWidths, rowWidth, min(colGap, 12 * M))

      let panelLeft = 16 * M + ox
      let panelRight = panelLeft + panelWidth
      // 실기기 피드백(2026-09-03), TS와 동일 — 디자인 bottom:18px, M 곱하는 걸
      // 빠뜨렸던 버그. 18*M로 맞춘다.
      let panelBottom = canvasSize.height * (1 - safeAreaBottomRatio) - 18 * M + oy
      let panelTop = panelBottom - panelHeight

      fillRect(
        CGRect(x: panelLeft, y: panelTop, width: panelWidth, height: panelHeight),
        radius: 18 * u,
        color: stamp.stampTextColor == "black" ? UIColor(white: 1, alpha: 0.72) : UIColor(red: 12 / 255, green: 14 / 255, blue: 17 / 255, alpha: 0.42),
        strokeColor: UIColor(white: stamp.stampTextColor == "black" ? 0 : 1, alpha: 0.14)
      )

      var cursor = panelTop + padY
      if hasHeader {
        cursor += headerFont * 0.85
        if !caption.isEmpty { drawCaption(CGPoint(x: panelLeft + padX, y: cursor), hangulFont(headerFont, bold: true), .left, fromTop: true) }
        if !dateText.isEmpty { draw(dateText, CGPoint(x: panelRight - padX, y: cursor), monoFont(11 * u, bold: false), .right, color: mutedColor) }
      }
      cursor += captionExtra
      if let hero {
        cursor += (hasHeader ? gap : 0) + heroSize * 0.92
        drawHeroValue(hero.1, CGPoint(x: panelLeft + padX, y: cursor), heroSize, align: .left)
      }
      if !statItems.isEmpty {
        cursor += (hero != nil ? gap : hasHeader ? gap : 0) + labelFont * 0.85
        let valueY = cursor + valueFont * 1.05
        for (i, item) in statItems.enumerated() {
          let colX = panelLeft + padX + fitted.offsets[i]
          draw(statLabel[item.0] ?? "", CGPoint(x: colX, y: cursor), monoFont(labelFont * fitted.scale, bold: false), .left, color: mutedColor)
          draw(item.1, CGPoint(x: colX, y: valueY), heroValueFont(valueFont * fitted.scale), .left)
        }
      }
      return
    }

    if stamp.stampLayout == "rail" {
      // 2e "사이드 레일" — 왼쪽 끝 세로 네온 선 + 거리·시간·페이스·평균심박·날짜를
      // 위아래로 쌓는다(거리만 크게).
      //
      // 실기기 피드백(2026-09-03), TS와 동일 — label(9*u)은 bar·corner·glass와
      // 공유하는 크기라 그대로 두고, 값 크기만 황금비(φ≈1.618)로 다시 짰다.
      let phi: CGFloat = 1.618
      let u = M * s
      let railPadLeft = 22 * M
      let labelFont = 9 * u
      let otherValueFont = 22 * u
      let distValueFont = otherValueFont * phi
      let rowGap = 20 * u
      let captionFont = 13 * u

      var rows: [(label: String, text: String, big: Bool)] = []
      if hasKey("distance") { rows.append(("DISTANCE", valueFor("distance"), true)) }
      if hasKey("time") { rows.append(("TIME", valueFor("time"), false)) }
      if hasKey("pace") { rows.append(("PACE", valueFor("pace"), false)) }
      if hasKey("heartRate") { rows.append(("AVG BPM", valueFor("heartRate"), false)) }
      if hasKey("date") { rows.append(("DATE", valueFor("date"), false)) }
      if hasKey("place") { rows.append(("PLACE", valueFor("place"), false)) }

      let railX = ox
      let hasRail = !rows.isEmpty
      // 실기기 피드백: "위치도 저기가 최선인가?" — 스택(rows)만 캔버스 세로
      // 중앙에 놓고 문구를 그 아래 덧붙이던 것을, 문구 몫까지 포함한 블록
      // 전체를 안전 영역(§7-1) 안에서 가운데 두도록 고쳤다(TS와 동일).
      let rowHeights = rows.map { labelFont * 1.2 + ($0.big ? distValueFont : otherValueFont) * 1.05 }
      let totalHeight = rowHeights.reduce(0, +) + rowGap * CGFloat(max(0, rows.count - 1))
      let captionBlockHeight = (!caption.isEmpty && hasRail) ? rowGap + captionFont * 1.15 + captionExtra : 0
      let combinedHeight = totalHeight + captionBlockHeight
      let safeTop = canvasSize.height * safeAreaTopRatio
      let safeBottom = canvasSize.height * (1 - safeAreaBottomRatio)
      let blockTop = safeTop + max(0, (safeBottom - safeTop - combinedHeight) / 2)
      let railTop = blockTop + oy
      var railBottom = railTop

      if hasRail {
        railBottom = railTop + totalHeight
        fillRect(CGRect(x: railX, y: railTop, width: 3 * u, height: totalHeight), radius: 0, color: self.glowColor)

        var cursorY = railTop
        for (i, row) in rows.enumerated() {
          let valueFont = row.big ? distValueFont : otherValueFont
          let labelY = cursorY + labelFont * 0.85
          let valueY = labelY + valueFont * 0.95
          draw(row.label, CGPoint(x: railX + railPadLeft, y: labelY), monoFont(labelFont, bold: false), .left, color: mutedColor)
          draw(row.text, CGPoint(x: railX + railPadLeft, y: valueY), heroValueFont(valueFont), .left)
          cursorY += rowHeights[i] + rowGap
        }
      }
      if !caption.isEmpty {
        // 실기기 피드백(2026-09-03), TS와 동일 — 원본 디자인의 오른쪽 아래 고립
        // 배치 대신, 스택이 있으면 그 바로 아래(왼쪽 정렬)로 붙인다. 스택이 아예
        // 없을 때만 기존 자리(안전 영역 하단, 오른쪽 정렬)로 돌아간다.
        let x = hasRail ? railX + railPadLeft : canvasSize.width - 22 * M + ox
        let y = hasRail
          ? railBottom + rowGap + captionFont * 0.8
          : canvasSize.height * (1 - safeAreaBottomRatio) - 24 * M + oy
        drawCaption(CGPoint(x: x, y: y), hangulFont(captionFont, bold: true), hasRail ? .left : .right, fromTop: hasRail)
      }
      return
    }

    if stamp.stampLayout == "line" {
      // 2f "원 라인" — 문구(크게) 아래 짧은 구분선, 그 아래 통계를 한 줄로 이어붙인다.
      let u = M * s
      let centerX = canvasSize.width / 2 + ox
      let bottomAnchor = canvasSize.height * (1 - safeAreaBottomRatio) - 30 * M + oy
      let gap = 12 * u
      let titleFont = 22 * u
      let dividerW = 28 * u

      let lineItems = ["distance", "time", "pace", "heartRate", "date", "place"].filter(hasKey)
      func lineText(_ getValue: (String) -> String) -> String {
        lineItems.map { key in
          let text = getValue(key)
          return ["distance", "pace", "heartRate"].contains(key) ? text.uppercased() : text
        }.joined(separator: " · ")
      }
      let oneLine = lineText(valueFor)
      // 미리보기와 같은 완성 값 기준 너비 보정. 사용자 크기 배율은 유지한다.
      let fitted = fitStampColumns([(stamp.stampFont == "pretendard" || stamp.stampFont == "noto" ? estimateStampTextWidth(lineText(finalValueFor), 11 * M) : estimateOneLineTextWidth(lineText(finalValueFor), 11 * M))], canvasSize.width - 24 * M, 0)
      let oneLineFont = 11 * u * fitted.scale

      // 실기기 피드백(2026-09-03), TS와 동일 — 통계 한 줄이 비어도 문구가 그 몫의
      // 간격까지 띄운 채였다.
      let hasOneLine = !oneLine.isEmpty
      let oneLineBaseline = bottomAnchor
      let dividerY = oneLineBaseline - oneLineFont * 1.3 - gap
      let titleBaseline = hasOneLine ? dividerY - gap - titleFont * 0.7 : bottomAnchor - titleFont * 0.75

      if !oneLine.isEmpty {
        draw(oneLine, CGPoint(x: centerX, y: oneLineBaseline), monoFont(oneLineFont, bold: false), .center)
        fillRect(CGRect(x: centerX - dividerW / 2, y: dividerY, width: dividerW, height: max(1, 2 * u)), radius: 0, color: UIColor(white: stamp.stampTextColor == "black" ? 0 : 1, alpha: 0.5))
      }
      if !caption.isEmpty {
        drawCaption(CGPoint(x: centerX, y: titleBaseline), hangulFont(titleFont, bold: true), .center)
      }
      return
    }

    // "hero" 프리셋은 폐지됐다(2026-09-02, "크게" 삭제 요청) — 옛 저장분에 남아
    // 있어도 아래 'row' 처리로 자연히 떨어진다(TS stampLayoutDescriptors와 동일).

    // 'row' — 가운데 한 줄 + 문구는 그 위.
    let items = keyed.map { $0.1 }
    let centerX = canvasSize.width / 2 + ox
    let baseY = canvasSize.height * (1 - safeAreaBottomRatio) - 90 + oy

    if !caption.isEmpty {
      drawCaption(CGPoint(x: centerX, y: baseY - 58 * s), hangulFont(34 * s, bold: false), .center)
    }
    if !items.isEmpty {
      let fontSize: CGFloat = 28 * s
      let gap: CGFloat = 22 * s
      let widths = keyed.map { estimateStampTextWidth(finalValueFor($0.0), fontSize) }
      let totalWidth = min(canvasSize.width - 48 * M, widths.reduce(0, +) + gap * CGFloat(items.count - 1))
      let fitted = fitStampColumns(widths, totalWidth, min(gap, 12 * M))
      let font = monoFont(fontSize * fitted.scale, bold: true)
      for (i, text) in items.enumerated() {
        draw(text, CGPoint(x: centerX - totalWidth / 2 + fitted.offsets[i], y: baseY), font, .left)
      }
    }
  }

  // MARK: - 인코딩

  private func outputURL(named name: String) throws -> URL {
    // 홈과 보관함 FRD §2-3: 완성 파일은 임시 공간 정리로 사라지면 안 된다.
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let directory = try LocalClipStorage.prepare(in: documents)
    return directory.appendingPathComponent("\(name).mp4")
  }

  // 각 slot은 한 worker만 쓰고, 합류 후 renderQueue에서 읽는다.
  private final class FrameSlot {
    var buffer: CVPixelBuffer?
    var error: Error?
    var rasterSeconds = 0.0
    var copySeconds = 0.0
  }

  private func writeClip(
    preset: RoutePreset,
    candidatePreset: CandidatePreset?,
    candidateGeo: CandidateGeo?,
    projectedPoints: [RouteVertex],
    cumulativeDistances: [Double],
    totalDistance: Double,
    background: UIImage,
    videoSource: VideoBackgroundSource?,
    stamp: RenderClipOptionsInput,
    to outputURL: URL,
    job: RenderJob
  ) throws {
    let drawingOverlay = makeDrawingOverlay(stamp.handDrawing)
    // 실제 미터로 구간을 나누고 변형된 캔버스에는 비율만 대응한다. 프레임마다 GPS를 계산하지 않는다.
    let recordedMeters = stamp.distanceMeters
    let meters = recordedMeters.isFinite && recordedMeters > 0 ? recordedMeters
      : (self.cumulativeDistances(stamp.points).last ?? 0)
    let unit = segmentUnitMeters(meters)
    let usesBounds = preset == .segmentLighting || candidatePreset != nil
    let count = usesBounds && meters.isFinite && meters > 0 ? Int(ceil(meters / unit)) : 0
    // 튜플 리터럴 하나로 쓰면 Swift 타입 추론이 시간 초과로 빌드가 실패한다(2026-12-01 맥 빌드). 타입을 적고 나눠 계산한다.
    let lightingBounds: [(start: Double, end: Double, endMeters: Double)] = (0..<count).map { index in
      let startMeters: Double = Double(index) * unit
      let endMeters: Double = min(meters, Double(index + 1) * unit)
      return (start: startMeters / meters, end: endMeters / meters, endMeters: endMeters)
    }
    let candidate = candidatePreset.flatMap { kind in
      candidateGeo.map { geo in CandidateClip(preset: kind, geo: geo, env: candidateEnv(bounds: lightingBounds, stamp: stamp),
        transform: stamp.transform) }
    }
    if FileManager.default.fileExists(atPath: outputURL.path) {
      try? FileManager.default.removeItem(at: outputURL)
    }

    var completed = false
    defer {
      if !completed { try? FileManager.default.removeItem(at: outputURL) }
    }

    guard let writer = try? AVAssetWriter(outputURL: outputURL, fileType: .mp4) else {
      throw RouteRendererError.writerSetupFailed
    }

    let videoSettings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: ClipSpec.width,
      AVVideoHeightKey: ClipSpec.height,
    ]
    let writerInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
    writerInput.expectsMediaDataInRealTime = false

    let pixelBufferAttributes: [String: Any] = [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
      kCVPixelBufferWidthKey as String: ClipSpec.width,
      kCVPixelBufferHeightKey as String: ClipSpec.height,
    ]
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: writerInput,
      sourcePixelBufferAttributes: pixelBufferAttributes
    )

    guard writer.canAdd(writerInput) else {
      throw RouteRendererError.writerSetupFailed
    }
    writer.add(writerInput)

    guard writer.startWriting() else { throw writer.error ?? RouteRendererError.writerSetupFailed }
    writer.startSession(atSourceTime: .zero)
    let start = CFAbsoluteTimeGetCurrent()
    var rasterSeconds = 0.0, copySeconds = 0.0, waitSeconds = 0.0
    var renderedFrames = 0
    do {
      let backgroundStart = CFAbsoluteTimeGetCurrent()
      let preparedBackground = prepareBackground(background)
      let backgroundPreparationSeconds = CFAbsoluteTimeGetCurrent() - backgroundStart
      // renderer별 컨텍스트를 재사용하며 기존 format/scale은 유지한다.
      let budget = ParallelRenderBudget()
      let size = CGSize(width: ClipSpec.width, height: ClipSpec.height)
      var renderers = [UIGraphicsImageRenderer(size: size)]
      var completedFrame: CVPixelBuffer?
      // 사진 배경은 완주 뒤 장면 하나를 반복한다. 불빛 러너는 마무리(§6-2)가 움직이므로
      // 그 시간만큼 더 그린 뒤의 장면을 반복한다.
      // km 글자 글꼴과 그림자는 프레임마다 만들지 않고 영상 하나에 한 번만 만든다.
      let labelStyle = preset == .segmentLighting ? SegmentLabelStyle.make() : nil
      // 후보는 완주 뒤 움직임이 끝나는 시각까지, 끝까지 움직이는 후보(반짝이, 메추리)는 마지막 프레임까지 그린다.
      let candidateEnding: Int? = candidate.map { clip in
        clip.preset.endingSeconds.map { Int(ceil($0 * Double(ClipSpec.fps))) } ?? ClipSpec.holdFrames - 1
      }
      let stillFrameIndex = ClipSpec.drawFrames + (candidateEnding.map { min($0, ClipSpec.holdFrames - 1) }
        ?? (preset == .lightRunner ? LightRunnerSpec.endingFrames(fps: Int(ClipSpec.fps))
        : preset == .segmentLighting ? SegmentLightSpec.endingFrames(fps: Int(ClipSpec.fps)) : 0))
      var frameIndex = 0
      var parallelBatches = 0
      var serialBatches = 0
      var renderScale: CGFloat = 0
      while frameIndex < ClipSpec.totalFrames {
        try autoreleasepool {
          try job.checkCancellation()
          guard writer.status == .writing else { throw writer.error ?? RouteRendererError.encodingFailed }
          let batchStart = frameIndex
          let isHoldingStill = videoSource == nil && completedFrame != nil
          let remainingToDraw = (videoSource == nil ? stillFrameIndex + 1 : ClipSpec.totalFrames) - frameIndex
          // 영상 압축 픽셀 차이는 제품 적용 노트에 기록하고, 자원 상황에 따라 직렬 전환한다.
          let canRenderParallel = budget.allowsParallel
          let count = isHoldingStill ? 1 : min(canRenderParallel ? 2 : 1, remainingToDraw)
          if count == 2, renderers.count == 1 {
            renderers.append(UIGraphicsImageRenderer(size: size))
          } else if count == 1, renderers.count == 2 {
            renderers.removeLast()
          }
          renderScale = (renderers[0].format as? UIGraphicsImageRendererFormat)?.scale ?? 0
          let slots = (0..<count).map { _ in FrameSlot() }
          if isHoldingStill {
            slots[0].buffer = completedFrame
          } else {
            // 영상 reader는 시간순으로 한 큐에서만 읽는다. immutable 장면만 worker에 전달한다.
            var backgrounds: [UIImage] = []
            for lane in 0..<count {
              try job.checkCancellation()
              if let videoSource,
                 let scene = try videoSource.image(atClipTime: Double(batchStart + lane) / Double(ClipSpec.fps)) {
                backgrounds.append(UIImage(cgImage: scene))
              } else {
                backgrounds.append(preparedBackground)
              }
            }
            let scenes = backgrounds
            let pool = adaptor.pixelBufferPool
            let lanes = renderers
            let draw: (Int) -> Void = { lane in
              autoreleasepool {
                do {
                  try job.checkCancellation()
                  let rasterStart = CFAbsoluteTimeGetCurrent()
                  let image = self.drawFrame(
                    preset: preset, background: scenes[lane], projectedPoints: projectedPoints,
                    cumulativeDistances: cumulativeDistances, totalDistance: totalDistance,
                    progressFraction: min(1, Double(batchStart + lane) / Double(ClipSpec.drawFrames)),
                    holdSeconds: max(0, Double(batchStart + lane - ClipSpec.drawFrames) / Double(ClipSpec.fps)),
                    lightingBounds: lightingBounds, labelStyle: labelStyle, candidate: candidate, drawingOverlay: drawingOverlay,
                    stamp: stamp, renderer: lanes[lane]
                  )
                  slots[lane].rasterSeconds = CFAbsoluteTimeGetCurrent() - rasterStart
                  try job.checkCancellation()
                  let copyStart = CFAbsoluteTimeGetCurrent()
                  guard let buffer = self.pixelBuffer(from: image, pool: pool) else {
                    throw RouteRendererError.pixelBufferPoolMissing
                  }
                  slots[lane].buffer = buffer
                  slots[lane].copySeconds = CFAbsoluteTimeGetCurrent() - copyStart
                  try job.checkCancellation()
                } catch { slots[lane].error = error }
              }
            }
            if count == 2 {
              parallelBatches += 1
              DispatchQueue.concurrentPerform(iterations: count, execute: draw)
            } else {
              serialBatches += 1
              draw(0)
            }
            for slot in slots { if let error = slot.error { throw error } }
          }
          // writer와 진행률은 renderQueue에서만 다루며 입력 순서를 유지한다.
          for lane in 0..<count {
            try job.checkCancellation()
            let index = batchStart + lane
            let slot = slots[lane]
            guard let buffer = slot.buffer else { throw RouteRendererError.encodingFailed }
            let waitStart = CFAbsoluteTimeGetCurrent()
            while !writerInput.isReadyForMoreMediaData {
              try job.checkCancellation()
              guard writer.status == .writing else { throw writer.error ?? RouteRendererError.encodingFailed }
              Thread.sleep(forTimeInterval: 0.002)
            }
            waitSeconds += CFAbsoluteTimeGetCurrent() - waitStart
            try job.checkCancellation()
            guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(index), timescale: ClipSpec.fps)) else {
              throw writer.error ?? RouteRendererError.encodingFailed
            }
            if !isHoldingStill {
              renderedFrames += 1
              rasterSeconds += slot.rasterSeconds
              copySeconds += slot.copySeconds
            }
            if videoSource == nil, index == stillFrameIndex { completedFrame = buffer }
            slot.buffer = nil
            if index % 6 == 0 { reportProgress(index, job: job) }
          }
          frameIndex += count
        }
      }
      NSLog("[encoding-batches] parallel=%d serial=%d", parallelBatches, serialBatches)
      writerInput.markAsFinished()
      let semaphore = DispatchSemaphore(value: 0)
      writer.finishWriting { semaphore.signal() }
      while semaphore.wait(timeout: .now() + 0.05) == .timedOut { try job.checkCancellation() }
      try job.checkCancellation()
      guard writer.status == .completed else { throw writer.error ?? RouteRendererError.encodingFailed }
      completed = true
      NSLog("[encoding-performance] total=%.3f raster=%.3f copy=%.3f wait=%.3f background=%.4f video=%.3f rendered=%d encoded=%d scale=%.1f",
            CFAbsoluteTimeGetCurrent() - start, rasterSeconds, copySeconds, waitSeconds,
            backgroundPreparationSeconds, videoSource?.readSeconds ?? 0, renderedFrames, ClipSpec.totalFrames,
            renderScale)
    } catch {
      if writer.status == .writing { writer.cancelWriting() }
      try? FileManager.default.removeItem(at: outputURL)
      throw error
    }
  }

  private func pixelBuffer(from image: UIImage, pool: CVPixelBufferPool?) -> CVPixelBuffer? {
    guard let pool = pool else { return nil }
    var pixelBufferOut: CVPixelBuffer?
    let status = CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixelBufferOut)
    guard status == kCVReturnSuccess, let pixelBuffer = pixelBufferOut else { return nil }

    CVPixelBufferLockBaseAddress(pixelBuffer, [])
    defer { CVPixelBufferUnlockBaseAddress(pixelBuffer, []) }

    guard let context = CGContext(
      data: CVPixelBufferGetBaseAddress(pixelBuffer),
      width: ClipSpec.width,
      height: ClipSpec.height,
      bitsPerComponent: 8,
      bytesPerRow: CVPixelBufferGetBytesPerRow(pixelBuffer),
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
    ) else { return nil }

    guard let cgImage = image.cgImage else { return nil }
    context.draw(cgImage, in: CGRect(x: 0, y: 0, width: ClipSpec.width, height: ClipSpec.height))

    return pixelBuffer
  }
}

// 자유 색상은 불투명 sRGB 6자리만 허용한다. 기존 팔레트도 같은 경로로 읽는다.
private func routeHexColor(_ value: String) -> UIColor? {
  guard value.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil,
    let rgb = UInt32(value.dropFirst(), radix: 16) else { return nil }
  return UIColor(red: CGFloat((rgb >> 16) & 255) / 255,
    green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
}

// 시스템 선택 UI를 앱의 완료·취소 시트 안에 둔다.
final class RouteColorPickerView: ExpoView, UIColorPickerViewControllerDelegate {
  let onColorChange = EventDispatcher()
  private let picker = UIColorPickerViewController()
  private var hasInitialColor = false
  private var receivedSelectionEvent = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.overrideUserInterfaceStyle = .dark
    clipsToBounds = true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attachPickerIfReady()
    if window == nil, picker.parent != nil {
      picker.willMove(toParent: nil)
      picker.view.removeFromSuperview()
      picker.removeFromParent()
    }
  }

  private func attachPickerIfReady() {
    if window != nil, hasInitialColor, picker.parent == nil {
      var owner: UIResponder? = self.next
      while owner != nil, !(owner is UIViewController) { owner = owner?.next }
      if let parent = owner as? UIViewController {
        parent.addChild(picker)
        addSubview(picker.view)
        picker.view.frame = bounds
        picker.didMove(toParent: parent)
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if picker.isViewLoaded { picker.view.frame = bounds }
  }

  func setColor(_ hex: String) {
    guard let color = routeHexColor(hex) else { return }
    // 뷰 생성과 초기 색 설정은 사용자의 선택으로 전달하지 않는다.
    picker.delegate = nil
    picker.selectedColor = color
    picker.supportsAlpha = false
    if #available(iOS 26.0, *) { picker.maximumLinearExposure = 0 }
    hasInitialColor = true
    attachPickerIfReady()
    picker.delegate = self
  }

  func colorPickerViewController(_ viewController: UIColorPickerViewController, didSelect color: UIColor, continuously: Bool) {
    // 기존 delegate의 selectedColor 조회 대신 시스템이 전달한 후보를 사용한다.
    guard hasInitialColor, window != nil,
      let space = CGColorSpace(name: CGColorSpace.sRGB),
      let converted = color.cgColor.converted(to: space, intent: .defaultIntent, options: nil),
      let components = converted.components, components.count >= 3 else { return }
    let rgb = components.prefix(3).map { Int((max(0, min(1, $0)) * 255).rounded()) }
    let firstEvent = !receivedSelectionEvent
    receivedSelectionEvent = true
    // iOS 26 초기화는 화면의 시작 색과 다른 검정을 첫 비연속 이벤트로 통지한다.
    // 해당 첫 이벤트만 제외하고 실제 선택과 이후 확정 이벤트는 모두 받는다.
    if ProcessInfo.processInfo.operatingSystemVersion.majorVersion == 26,
      firstEvent, !continuously, rgb == [0, 0, 0] { return }
    onColorChange(["color": String(format: "#%02X%02X%02X", rgb[0], rgb[1], rgb[2])])
  }
}
