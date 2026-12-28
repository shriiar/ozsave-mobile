import ExpoModulesCore
import AVFoundation
import Speech
import os

private let voiceLog = Logger(subsystem: "com.shriiar.ozsave", category: "Voice")

/// Live speech to text with Apple's SpeechAnalyzer (iOS 26+), on the phone only: the model runs on the
/// device, and only its files are ever downloaded (once, from Apple, if missing). It keeps listening through
/// pauses until `stop()`, then hands back the whole sentence.
///
/// Two engines, picked by the app:
/// - "standard": SpeechTranscriber, Apple's newest model, best with everyday words. Takes no custom words.
/// - "trained": DictationTranscriber with a vocabulary built on this phone (`train`) from the housemates' names,
///   the things this person usually buys and the words they've corrected, plus those words as contextual
///   strings. Nothing about it leaves the phone.
///
/// Events: onText { text } while talking, onLevel { level 0–1 }, onEnd { text }, onError { code, message }.
/// Permissions (microphone, speech recognition) are asked for by the app before `start`.
public class VoiceListenModule: Module {
  private var live: AnyObject?

  public func definition() -> ModuleDefinition {
    Name("VoiceListen")
    Events("onText", "onLevel", "onEnd", "onError")

    /// True when this phone can run Apple's newer speech model
    Function("isAvailable") { () -> Bool in
      if #available(iOS 26.0, *) {
        return SpeechTranscriber.isAvailable
      }
      return false
    }

    /// Build (or reuse) the trained engine's vocabulary. Returns "full" (custom language model ready),
    /// "words" (only contextual strings: the language model couldn't be built for this language) or "none".
    AsyncFunction("train") { (names: [String], items: [String], phrases: [String], lang: String) async -> String in
      guard #available(iOS 26.0, *) else { return "none" }
      return await VoiceTraining.shared.train(names: names, items: items, phrases: phrases, lang: lang)
    }

    AsyncFunction("start") { (lang: String, engine: String, words: [String]) async throws in
      guard #available(iOS 26.0, *) else { throw VoiceListenUnavailable() }
      if let old = self.live as? LiveTranscription { old.cancel() }
      let session = LiveTranscription { [weak self] name, body in self?.sendEvent(name, body) }
      self.live = session
      do {
        try await session.start(lang: lang, trained: engine == "trained", words: words)
      } catch {
        session.cancel()
        self.live = nil
        voiceLog.error("Voice: couldn't start: \(String(describing: error), privacy: .public)")
        throw VoiceListenFailed(String(describing: error))
      }
    }

    /// Stop listening and finish the sentence (onEnd follows)
    AsyncFunction("stop") { () async in
      guard #available(iOS 26.0, *), let session = self.live as? LiveTranscription else { return }
      self.live = nil
      await session.stop()
    }

    /// Stop and throw away what was heard (no onEnd)
    Function("cancel") {
      guard #available(iOS 26.0, *), let session = self.live as? LiveTranscription else { return }
      self.live = nil
      session.cancel()
    }

    OnDestroy {
      if #available(iOS 26.0, *), let session = self.live as? LiveTranscription { session.cancel() }
    }
  }
}

final class VoiceListenUnavailable: Exception, @unchecked Sendable {
  override var reason: String { "Apple's newer speech recognition needs iOS 26." }
}

final class VoiceListenFailed: GenericException<String>, @unchecked Sendable {
  override var reason: String { "Couldn't start listening: \(param)" }
}

struct VoiceListenError: Error, CustomStringConvertible {
  let description: String
}

@available(iOS 26.0, *)
final class LiveTranscription: @unchecked Sendable {
  private let send: (String, [String: Any]) -> Void
  private let engine = AVAudioEngine()
  private var analyzer: SpeechAnalyzer?
  private var input: AsyncStream<AnalyzerInput>.Continuation?
  private var results: Task<Void, Never>?
  private var finished = ""
  private var partial = ""
  private var lastLevel = Date.distantPast
  private var tapInstalled = false
  /// The mic starts the moment listening starts; until the speech model is ready its sound waits here,
  /// so the first words aren't lost while the model loads
  private let feedLock = NSLock()
  private var pending: [AVAudioPCMBuffer] = []
  private var feed: ((AVAudioPCMBuffer) -> Void)?
  private var stopped = false

  init(send: @escaping (String, [String: Any]) -> Void) {
    self.send = send
  }

  private var text: String {
    [finished, partial].filter { !$0.isEmpty }.joined(separator: " ")
      .replacingOccurrences(of: "  ", with: " ")
      .trimmingCharacters(in: .whitespacesAndNewlines)
  }

  func start(lang: String, trained: Bool, words: [String]) async throws {
    try startMic()
    let module: any SpeechModule
    let locale: Locale
    if trained {
      locale = try await VoiceTraining.dictationLocale(for: lang)
      var hints: Set<DictationTranscriber.ContentHint> = []
      if let model = VoiceTraining.shared.model(for: locale) {
        hints.insert(.customizedLanguage(modelConfiguration: model))
      }
      let dictation = DictationTranscriber(
        locale: locale,
        contentHints: hints,
        transcriptionOptions: [.punctuation],
        reportingOptions: [.volatileResults],
        attributeOptions: []
      )
      module = dictation
      results = Task { [weak self] in
        do {
          for try await result in dictation.results {
            self?.heard(String(result.text.characters), final: result.isFinal)
          }
        } catch {
          if Task.isCancelled { return }
          self?.send("onError", ["code": "failed", "message": String(describing: error)])
        }
      }
      voiceLog.notice("Voice: trained engine, own language model: \(hints.isEmpty ? "no" : "yes", privacy: .public)")
    } else {
      if let fit = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: lang)) {
        locale = fit
      } else if let fallback = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-AU")) {
        locale = fallback
      } else {
        throw VoiceListenError(description: "language not supported")
      }
      let transcriber = SpeechTranscriber(
        locale: locale,
        transcriptionOptions: [],
        // Words as soon as possible, then corrected as the sentence goes on
        reportingOptions: [.volatileResults, .fastResults],
        attributeOptions: []
      )
      module = transcriber
      results = Task { [weak self] in
        do {
          for try await result in transcriber.results {
            self?.heard(String(result.text.characters), final: result.isFinal)
          }
        } catch {
          if Task.isCancelled { return }
          self?.send("onError", ["code": "failed", "message": String(describing: error)])
        }
      }
    }

    // The speech model's files, once per language. A download from Apple; no audio is sent.
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
      voiceLog.notice("Voice: downloading the speech model for \(locale.identifier, privacy: .public)")
      try await request.downloadAndInstall()
    }

    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
      throw VoiceListenError(description: "no audio format")
    }
    let analyzer = SpeechAnalyzer(modules: [module])
    self.analyzer = analyzer
    // Names and words to listen out for (the trained engine uses them; the standard one ignores them)
    let wanted = Array(words.prefix(100))
    if !wanted.isEmpty {
      let context = AnalysisContext()
      context.contextualStrings = [.general: wanted]
      try? await analyzer.setContext(context)
    }
    let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
    self.input = continuation

    try await analyzer.start(inputSequence: stream)

    // The mic has been recording since start: from now on its sound goes to the speech model, starting
    // with what was said while the model was loading
    let micFormat = engine.inputNode.outputFormat(forBus: 0)
    guard micFormat.sampleRate > 0, let converter = AVAudioConverter(from: micFormat, to: format) else {
      throw VoiceListenError(description: "no microphone")
    }
    converter.primeMethod = .none
    let send: (AVAudioPCMBuffer) -> Void = { buffer in
      if let converted = Self.convert(buffer, with: converter, to: format) {
        continuation.yield(AnalyzerInput(buffer: converted))
      }
    }
    feedLock.lock()
    let waiting = pending
    pending = []
    feed = send
    feedLock.unlock()
    waiting.forEach(send)
    voiceLog.notice("Voice: listening (\(locale.identifier, privacy: .public))")
  }

  /// Start recording right away (the speech model is fed once it's ready; see `pending`)
  private func startMic() throws {
    let audio = AVAudioSession.sharedInstance()
    try audio.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, .allowBluetoothHFP])
    try audio.setActive(true, options: .notifyOthersOnDeactivation)
    let mic = engine.inputNode
    let micFormat = mic.outputFormat(forBus: 0)
    guard micFormat.sampleRate > 0 else { throw VoiceListenError(description: "no microphone") }
    mic.installTap(onBus: 0, bufferSize: 4096, format: micFormat) { [weak self] buffer, _ in
      guard let self else { return }
      self.reportLevel(buffer)
      self.feedLock.lock()
      if let feed = self.feed {
        self.feedLock.unlock()
        feed(buffer)
        return
      }
      // Model still loading: keep a copy (up to about 30 seconds)
      if !self.stopped, self.pending.count < 400, let copy = Self.copy(buffer) { self.pending.append(copy) }
      self.feedLock.unlock()
    }
    tapInstalled = true
    engine.prepare()
    try engine.start()
  }

  private static func copy(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    guard let out = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength) else { return nil }
    out.frameLength = buffer.frameLength
    let channels = Int(buffer.format.channelCount)
    let frames = Int(buffer.frameLength)
    if let src = buffer.floatChannelData, let dst = out.floatChannelData {
      for c in 0..<channels { dst[c].update(from: src[c], count: frames) }
    } else if let src = buffer.int16ChannelData, let dst = out.int16ChannelData {
      for c in 0..<channels { dst[c].update(from: src[c], count: frames) }
    } else {
      return nil
    }
    return out
  }

  private func heard(_ raw: String, final: Bool) {
    let words = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if final {
      if !words.isEmpty { finished = finished.isEmpty ? words : "\(finished) \(words)" }
      partial = ""
    } else {
      partial = words
    }
    send("onText", ["text": text])
  }

  func stop() async {
    stopAudio()
    input?.finish()
    do {
      try await analyzer?.finalizeAndFinishThroughEndOfInput()
    } catch {
      voiceLog.error("Voice: finishing failed: \(String(describing: error), privacy: .public)")
    }
    await results?.value
    send("onEnd", ["text": text])
  }

  func cancel() {
    stopAudio()
    input?.finish()
    results?.cancel()
    let analyzer = self.analyzer
    Task { await analyzer?.cancelAndFinishNow() }
  }

  private func stopAudio() {
    feedLock.lock()
    stopped = true
    pending = []
    feedLock.unlock()
    if engine.isRunning { engine.stop() }
    if tapInstalled {
      engine.inputNode.removeTap(onBus: 0)
      tapInstalled = false
    }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  /// How loud, 0–1, ten times a second, for the moving bars
  private func reportLevel(_ buffer: AVAudioPCMBuffer) {
    let now = Date()
    guard now.timeIntervalSince(lastLevel) >= 0.1, let samples = buffer.floatChannelData?[0] else { return }
    lastLevel = now
    let n = Int(buffer.frameLength)
    guard n > 0 else { return }
    var sum: Float = 0
    for i in 0..<n { sum += samples[i] * samples[i] }
    let rms = sqrt(sum / Float(n))
    let db = 20 * log10(max(rms, 0.000_01))
    // -50 dB (quiet room) .. -10 dB (talking close)
    let level = max(0, min(1, (db + 50) / 40))
    send("onLevel", ["level": Double(level)])
  }

  private static func convert(_ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter, to format: AVAudioFormat) -> AVAudioPCMBuffer? {
    if buffer.format == format { return buffer }
    let ratio = format.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 16
    guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
    var given = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      if given {
        status.pointee = .noDataNow
        return nil
      }
      given = true
      status.pointee = .haveData
      return buffer
    }
    return error == nil && out.frameLength > 0 ? out : nil
  }
}

/// The trained engine's vocabulary: a custom language model built on this phone from the person's own words,
/// kept in Application Support and rebuilt only when those words change.
@available(iOS 26.0, *)
final class VoiceTraining: @unchecked Sendable {
  static let shared = VoiceTraining()
  private let lock = NSLock()
  private var ready: (locale: String, model: SFSpeechLanguageModel.Configuration)?
  private var building: Task<String, Never>?

  static func dictationLocale(for lang: String) async throws -> Locale {
    if let fit = await DictationTranscriber.supportedLocale(equivalentTo: Locale(identifier: lang)) { return fit }
    if let fallback = await DictationTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-AU")) { return fallback }
    if let fallback = await DictationTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-US")) { return fallback }
    throw VoiceListenError(description: "language not supported")
  }

  func model(for locale: Locale) -> SFSpeechLanguageModel.Configuration? {
    lock.lock()
    defer { lock.unlock() }
    guard let ready, ready.locale == locale.identifier else { return nil }
    return ready.model
  }

  func train(names: [String], items: [String], phrases: [String], lang: String) async -> String {
    // One build at a time; a newer request waits for the one running
    if let running = building { _ = await running.value }
    let task = Task<String, Never> { await self.build(names: names, items: items, phrases: phrases, lang: lang) }
    building = task
    let outcome = await task.value
    building = nil
    return outcome
  }

  private func build(names: [String], items: [String], phrases: [String], lang: String) async -> String {
    let clean = { (list: [String], max: Int) -> [String] in
      var seen = Set<String>()
      return list
        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty && $0.count <= 40 && seen.insert($0.lowercased()).inserted }
        .prefix(max)
        .map { $0 }
    }
    let people = clean(names, 30)
    let things = clean(items, 60)
    let said = clean(phrases, 60)
    guard !people.isEmpty || !things.isEmpty || !said.isEmpty else { return "words" }

    let locale: Locale
    do { locale = try await Self.dictationLocale(for: lang) } catch { return "none" }

    // Built step by step: one long chain of + is too slow for older Xcode (EAS) to type-check
    var parts: [String] = [locale.identifier]
    parts.append(contentsOf: people)
    parts.append("|")
    parts.append(contentsOf: things)
    parts.append("|")
    parts.append(contentsOf: said)
    let fingerprint: String = parts.joined(separator: "\u{1F}")
    let version = String(fingerprint.hashValueStable, radix: 36)

    let fm = FileManager.default
    guard let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
      .appendingPathComponent("VoiceTraining", isDirectory: true) else { return "words" }
    try? fm.createDirectory(at: base, withIntermediateDirectories: true)
    let lm = base.appendingPathComponent("model-\(version).bin")
    let vocab = base.appendingPathComponent("vocabulary-\(version).bin")
    let config = SFSpeechLanguageModel.Configuration(languageModel: lm, vocabulary: vocab)

    // Same words as last time: the files are already built
    if fm.fileExists(atPath: lm.path), fm.fileExists(atPath: vocab.path) {
      setReady(locale, config)
      return "full"
    }

    let data = SFCustomLanguageModelData(locale: locale, identifier: "com.shriiar.ozsave.voice", version: version)
    typealias PhraseCount = SFCustomLanguageModelData.PhraseCount
    for name in people { data.insert(phraseCount: PhraseCount(phrase: name, count: 100)) }
    for thing in things { data.insert(phraseCount: PhraseCount(phrase: thing, count: 30)) }
    for phrase in said { data.insert(phraseCount: PhraseCount(phrase: phrase, count: 60)) }

    // How costs are usually said, with this house's names and this person's usual things filled in
    let firstNames = Array(Set(people.compactMap { $0.split(separator: " ").first.map(String.init) })).prefix(12)
    let usual = Array(things.prefix(30))
    let amounts = ["five", "eight", "ten", "twelve", "fifteen", "twenty", "thirty", "fifty"]
    let generator = SFCustomLanguageModelData.TemplatePhraseCountGenerator()
    generator.define(className: "amount", values: amounts)
    if !firstNames.isEmpty {
      generator.define(className: "name", values: Array(firstNames))
      generator.insert(template: "split with <name>", count: 300)
      generator.insert(template: "split with <name> and <name>", count: 300)
      generator.insert(template: "paid by <name>", count: 300)
      generator.insert(template: "<name> paid", count: 200)
      generator.insert(template: "for <name> and <name>", count: 300)
      generator.insert(template: "<amount> dollars split with <name>", count: 200)
    }
    if !usual.isEmpty {
      generator.define(className: "item", values: usual)
      generator.insert(template: "<item> <amount> dollars", count: 300)
      if !firstNames.isEmpty {
        generator.insert(template: "<item> <amount> dollars split with <name>", count: 300)
        generator.insert(template: "<item> <amount> dollars paid by <name>", count: 200)
        generator.insert(template: "<item> for <name> and <name>", count: 200)
      }
    }
    data.insert(phraseCountGenerator: generator)

    let training = base.appendingPathComponent("training-\(version).bin")
    do {
      try await data.export(to: training)
      try await SFSpeechLanguageModel.prepareCustomLanguageModel(for: training, configuration: config)
    } catch {
      voiceLog.error("Voice: couldn't build the trained vocabulary: \(String(describing: error), privacy: .public)")
      return "words"
    }
    try? fm.removeItem(at: training)
    // Older builds' files
    if let old = try? fm.contentsOfDirectory(at: base, includingPropertiesForKeys: nil) {
      for file in old where !file.lastPathComponent.contains(version) { try? fm.removeItem(at: file) }
    }
    setReady(locale, config)
    voiceLog.notice("Voice: trained vocabulary ready (\(people.count) names, \(things.count) things, \(said.count) learned)")
    return "full"
  }

  private func setReady(_ locale: Locale, _ config: SFSpeechLanguageModel.Configuration) {
    lock.lock()
    ready = (locale.identifier, config)
    lock.unlock()
  }
}

private extension String {
  /// A hash that stays the same between launches (Swift's own hashValue is seeded per launch)
  var hashValueStable: UInt64 {
    var h: UInt64 = 1469598103934665603
    for b in utf8 { h = (h ^ UInt64(b)) &* 1099511628211 }
    return h
  }
}
