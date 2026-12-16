import AVFoundation
import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

private struct WorkHubCreateOptions: Record {
  @Field var occurrenceId: String = ""
  @Field var generation: UInt64 = 0
  @Field var sourceId: String = ""
  @Field var iceServers: [[String: Any]] = []
}
private struct WorkHubGenerationOptions: Record { @Field var generation: UInt64 = 0 }
private struct WorkHubMuteOptions: Record { @Field var generation: UInt64 = 0; @Field var muted: Bool = true; @Field var leaseGeneration: UInt64 = 0; @Field var leaseExpiresAtMs: Double = 0 }
private struct WorkHubTranscriptionOptions: Record {
  @Field var generation: UInt64 = 0; @Field var enabled: Bool = false; @Field var policyRevision: UInt64 = 0
}
private struct WorkHubPeerOptions: Record { @Field var generation: UInt64 = 0; @Field var peerUserId: Int = 0 }
private struct WorkHubSignalOptions: Record {
  @Field var generation: UInt64 = 0; @Field var peerUserId: Int = 0; @Field var kind: String = ""; @Field var payload: [String: Any] = [:]
}
private struct WorkHubAckOptions: Record { @Field var generation: UInt64 = 0; @Field var sequence: UInt64 = 0 }

public final class WorkHubMeetingModule: Module, WorkHubMeetingSessionDelegate {
  private var documentPicker: WorkHubDocumentPicker?
  private var session: WorkHubMeetingSession?
  private var generation: UInt64?
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("WorkHubMeeting")
    AsyncFunction("copyMeetingLink") { (url: String) in
      UIPasteboard.general.string = url
    }.runOnQueue(.main)
    AsyncFunction("pickDocument") { (mimeTypes: [String], multiple: Bool, promise: Promise) in
      guard self.documentPicker == nil else { promise.reject("PICKER_BUSY", "A document picker is already open."); return }
      guard var presenter = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap({ $0.windows }).first(where: { $0.isKeyWindow })?.rootViewController else { promise.reject("PICKER_UNAVAILABLE", "Document picker is unavailable."); return }
      while let next = presenter.presentedViewController { presenter = next }
      let picker = WorkHubDocumentPicker { result in
        self.documentPicker = nil
        switch result { case .success(let value): promise.resolve(value); case .failure(let error): promise.reject("DOCUMENT_PICK_FAILED", error.localizedDescription) }
      }
      self.documentPicker = picker
      picker.present(from: presenter, mimeTypes: mimeTypes, multiple: multiple)
    }.runOnQueue(.main)
    Events("onMeetingSignal", "onMeetingPCMFrame", "onMeetingError", "onMeetingTranscriptionError")
    OnCreate { self.observeLifecycle() }
    AsyncFunction("createSession") { (options: WorkHubCreateOptions) in
      self.invalidate()
      guard UIApplication.shared.applicationState == .active else { throw NSError(domain: "WorkHubMeeting", code: 1) }
      self.generation = options.generation
      self.session = WorkHubMeetingSession(occurrenceId: options.occurrenceId, generation: options.generation,
        sourceId: options.sourceId, iceServers: options.iceServers, delegate: self)
    }.runOnQueue(.main)
    AsyncFunction("setMuted") { (options: WorkHubMuteOptions) in
      if self.generation == options.generation { self.session?.setMuted(options.muted, leaseGeneration: options.leaseGeneration, leaseExpiresAtMs: options.leaseExpiresAtMs) }
    }.runOnQueue(.main)
    AsyncFunction("setTranscription") { (options: WorkHubTranscriptionOptions) in
      if self.generation == options.generation { self.session?.setTranscriptionEnabled(options.enabled, policyRevision: options.policyRevision) }
    }.runOnQueue(.main)
    AsyncFunction("acknowledgeFrame") { (options: WorkHubAckOptions) in if self.generation == options.generation { self.session?.acknowledgeSequence(options.sequence) } }
    AsyncFunction("createOffer") { (options: WorkHubPeerOptions) in if self.generation == options.generation { self.session?.createOffer(forPeerUserId: options.peerUserId) } }
    AsyncFunction("applySignal") { (options: WorkHubSignalOptions) in
      if self.generation == options.generation { self.session?.applySignal(forPeerUserId: options.peerUserId, kind: options.kind, payload: options.payload) }
    }
    AsyncFunction("removePeer") { (options: WorkHubPeerOptions) in if self.generation == options.generation { self.session?.removePeerUserId(options.peerUserId) } }
    Function("invalidateSession") { (options: WorkHubGenerationOptions) in
      self.onMain {
        if self.generation == options.generation { self.invalidate() }
      }
    }
    OnDestroy { self.teardown() }
    OnAppContextDestroys { self.teardown() }
  }

  private func onMain(_ body: () -> Void) {
    if Thread.isMainThread { body() } else { DispatchQueue.main.sync(execute: body) }
  }

  private func observeLifecycle() {
    guard observers.isEmpty else { return }
    let center = NotificationCenter.default
    for name in [UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification,
                 AVAudioSession.interruptionNotification, AVAudioSession.mediaServicesWereResetNotification,
                 AVAudioSession.routeChangeNotification] {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.invalidate(code: "AUDIO_INTERRUPTED") })
    }
  }
  private func invalidate(expectedGeneration: UInt64? = nil, code: String? = nil) {
    if let expectedGeneration, generation != expectedGeneration { return }
    let old = generation; session?.invalidate(); session = nil; generation = nil
    if let old, let code { sendEvent("onMeetingError", ["generation": old, "code": code]) }
  }
  private func teardown() { invalidate(); observers.forEach(NotificationCenter.default.removeObserver); observers.removeAll() }
  public func meetingSessionDidEmitSignal(_ signal: [String : Any]) { sendEvent("onMeetingSignal", signal) }
  public func meetingSessionDidEmitPCMFrame(_ frame: [String : Any]) { sendEvent("onMeetingPCMFrame", frame) }
  public func meetingSessionDidPauseTranscription(_ code: String, generation: UInt64) {
    onMain {
      guard self.generation == generation else { return }
      self.sendEvent("onMeetingTranscriptionError", ["generation": generation, "code": code])
    }
  }
  public func meetingSessionDidFail(_ code: String, generation: UInt64) {
    guard self.generation == generation else { return }
    sendEvent("onMeetingError", ["generation": generation, "code": code])
    invalidate(expectedGeneration: generation)
  }
}

private final class WorkHubDocumentPicker: NSObject, UIDocumentPickerDelegate {
  private var completion: ((Result<[String: Any], Error>) -> Void)?
  init(completion: @escaping (Result<[String: Any], Error>) -> Void) { self.completion = completion }
  func present(from presenter: UIViewController, mimeTypes: [String], multiple: Bool) {
    let types = mimeTypes.contains("*/*") ? [UTType.data] : mimeTypes.compactMap { UTType(mimeType: $0) }
    let controller = UIDocumentPickerViewController(forOpeningContentTypes: types.isEmpty ? [.data] : types, asCopy: true)
    controller.allowsMultipleSelection = multiple
    controller.delegate = self
    presenter.present(controller, animated: true)
  }
  private func finish(_ result: Result<[String: Any], Error>) { let callback = completion; completion = nil; callback?(result) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(.success(["canceled": true, "assets": NSNull()])) }
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    do {
      var assets: [[String: Any]] = []
      let directory = FileManager.default.temporaryDirectory.appendingPathComponent("work-hub-documents", isDirectory: true)
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      for url in urls {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let destination = directory.appendingPathComponent(UUID().uuidString + "-" + url.lastPathComponent)
        try FileManager.default.copyItem(at: url, to: destination)
        let values = try destination.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
        assets.append(["uri": destination.absoluteString, "name": url.lastPathComponent, "mimeType": values.contentType?.preferredMIMEType ?? "application/octet-stream", "size": values.fileSize ?? 0])
      }
      finish(.success(["canceled": false, "assets": assets]))
    } catch { finish(.failure(error)) }
  }
}
