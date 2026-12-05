import AVFoundation
import UIKit

// FRD: docs/specs/frd/export-and-share.md §1-1 영상과 사진
// 구현 노트: docs/product/features/still-image-save.md
//
// 저장된 결과물 영상의 마지막 장면(완성 장면)을 사진으로 꺼낸다. 다시 그리지 않으므로
// 예전에 만든 결과물에도 쓸 수 있고 영상과 그림이 어긋나지 않는다. 영상 끝 3초는
// 정지 장면이라 마지막 프레임은 인코더가 같은 그림을 여러 번 다듬은 뒤의 것이다.

enum StillFrameError: Error, LocalizedError {
  case videoNotFound
  case encodeFailed

  var errorDescription: String? {
    switch self {
    case .videoNotFound: return "사진을 만들 영상을 찾을 수 없습니다"
    case .encodeFailed: return "사진을 만들지 못했습니다"
    }
  }
}

enum StillFrame {
  /// 결과물 mp4의 마지막 장면을 Caches/still-images/에 jpg로 쓰고 file:// 주소를 돌려준다.
  /// 같은 영상에서 이미 꺼낸 사진이 있고 영상보다 새것이면 그대로 쓴다.
  static func extractLast(videoPath: String) async throws -> String {
    let parsed = videoPath.contains("://") ? URL(string: videoPath) : URL(fileURLWithPath: videoPath)
    guard let videoURL = parsed, FileManager.default.fileExists(atPath: videoURL.path) else {
      throw StillFrameError.videoNotFound
    }

    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    let directory = caches.appendingPathComponent("still-images", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let outputURL = directory.appendingPathComponent(videoURL.deletingPathExtension().lastPathComponent + "-last.jpg")

    if let made = modified(outputURL), let source = modified(videoURL), made >= source {
      return outputURL.absoluteString
    }

    let asset = AVURLAsset(url: videoURL)
    let duration = try await asset.load(.duration)
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    // 끝 시각 바로 앞을 달라고 하면 마지막 프레임이 온다.
    let lastFrameTime = CMTimeMaximum(CMTimeSubtract(duration, CMTime(value: 1, timescale: 60)), .zero)
    let (image, _) = try await generator.image(at: lastFrameTime)

    guard let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.92) else {
      throw StillFrameError.encodeFailed
    }
    try data.write(to: outputURL, options: .atomic)
    return outputURL.absoluteString
  }

  private static func modified(_ url: URL) -> Date? {
    try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
  }
}
