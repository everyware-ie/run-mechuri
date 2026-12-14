import ExpoModulesCore
import UIKit

public final class RunTrackingModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RunTracking")
    Constant("editorRoutes") { true }
    Constant("enabled") { TrackingManager.enabled }
    Constant("watchDisplayOnly") { true }
    Constant("watchAutoSync") { true }
    Constant("appVersion") { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?" }
    Constant("buildVersion") { Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?" }
    AsyncFunction("copySummary") { (text: String) throws in
      guard TrackingManager.enabled else { throw NSError(domain: "RunaryTracking", code: 1) }
      UIPasteboard.general.string = text
    }.runOnQueue(.main)
    AsyncFunction("setWatchWorkoutEnabled") { (value: Bool) throws in try TrackingManager.shared.setWatchWorkoutEnabled(value) }.runOnQueue(.main)
    AsyncFunction("setHealthExportEnabled") { (value: Bool, promise: Promise) in
      TrackingManager.shared.setHealthExportEnabled(value) { error in
        if let error { promise.reject(error) } else { promise.resolve(nil) }
      }
    }.runOnQueue(.main)
    AsyncFunction("exportHealth") { (id: String, promise: Promise) in
      do {
        try TrackingManager.shared.exportHealth(id) { error in
          if let error { promise.reject("ERR_HEALTH_EXPORT", error.localizedDescription) } else { promise.resolve(nil) }
        }
      } catch { promise.reject("ERR_HEALTH_EXPORT", error.localizedDescription) }
    }.runOnQueue(.main)
    AsyncFunction("state") { TrackingManager.shared.snapshot() }.runOnQueue(.main)
    AsyncFunction("mapSnapshot") { (revision: String?, after: Int) throws -> [String: Any] in
      try TrackingManager.shared.mapSnapshot(revision, after: after)
    }.runOnQueue(.main)
    AsyncFunction("prepare") { () throws -> [String: Any] in
      try TrackingManager.shared.prepare(); return TrackingManager.shared.snapshot()
    }.runOnQueue(.main)
    AsyncFunction("cancelPreparation") { TrackingManager.shared.cancelPreparation() }.runOnQueue(.main)
    AsyncFunction("start") { (watch: Bool) throws -> [String: Any] in
      try TrackingManager.shared.start(); return TrackingManager.shared.snapshot()
    }.runOnQueue(.main)
    AsyncFunction("startImmediately") { () throws -> [String: Any] in
      try TrackingManager.shared.startImmediately(); return TrackingManager.shared.snapshot()
    }.runOnQueue(.main)
    AsyncFunction("startWithHeartSource") { (source: String) throws -> [String: Any] in
      guard source == "health" else { throw NSError(domain: "RunaryTracking", code: 1) }
      try TrackingManager.shared.start()
      return TrackingManager.shared.snapshot()
    }.runOnQueue(.main)
    AsyncFunction("reconnectHealthHeart") { () throws in try TrackingManager.shared.reconnectHealthHeart() }.runOnQueue(.main)
    AsyncFunction("refreshHealthHeart") { (id: String, promise: Promise) in
      TrackingManager.shared.refreshHealthHeart(id) { result in
        switch result { case .success(let value): promise.resolve(value); case .failure(let error): promise.reject(error) }
      }
    }.runOnQueue(.main)
    AsyncFunction("pause") { () throws in try TrackingManager.shared.pause() }.runOnQueue(.main)
    AsyncFunction("resume") { () throws in try TrackingManager.shared.resume() }.runOnQueue(.main)
    AsyncFunction("resumeImmediately") { () throws in try TrackingManager.shared.resumeImmediately() }.runOnQueue(.main)
    AsyncFunction("finish") { () throws in try TrackingManager.shared.finish() }.runOnQueue(.main)
    AsyncFunction("finishRun") { (id: String) throws in try TrackingManager.shared.finish(expectedID: id) }.runOnQueue(.main)
    AsyncFunction("retrySave") { () throws in try TrackingManager.shared.retrySave() }.runOnQueue(.main)
    AsyncFunction("keepSaved") { () throws in try TrackingManager.shared.keepSaved() }.runOnQueue(.main)
    AsyncFunction("recover") { (id: String) throws in try TrackingManager.shared.recover(id) }.runOnQueue(.main)
    AsyncFunction("records") { () throws -> [String: Any] in try TrackingManager.shared.records() }.runOnQueue(.main)
    AsyncFunction("detail") { (id: String) throws -> [String: Any] in try TrackingManager.shared.detail(id) }.runOnQueue(.main)
    // 목록 썸네일은 기록마다 원본을 다시 읽어야 해서 메인 큐 밖(기본 큐)에서 돈다.
    AsyncFunction("routeShape") { (id: String, maxPoints: Int) throws -> [[Double]] in try TrackingManager.shared.routeShape(id, maxPoints: maxPoints) }
    AsyncFunction("deleteRecord") { (id: String) throws in try TrackingManager.shared.delete(id) }.runOnQueue(.main)
    AsyncFunction("feedback") { (id: String, text: String) throws in try TrackingManager.shared.feedback(id, text: text) }.runOnQueue(.main)
    AsyncFunction("connectWatch") { () throws in try TrackingManager.shared.connectWatch() }.runOnQueue(.main)
  }
}
public final class RunTrackingAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    if TrackingManager.enabled { _ = TrackingManager.shared }
    return true
  }
}
