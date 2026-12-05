import AVFoundation

/**
 Full-duplex audio for a voice call with a model: the microphone as 16 kHz PCM chunks, and the model's
 24 kHz PCM voice played as it arrives.

 The audio session runs in voice-chat mode with Apple's voice processing on, which cancels the echo of
 what the speaker plays: the learner can talk over the tutor without the tutor hearing itself.
 */
final class LiveAudioEngine {
  /// 40 ms of microphone audio, base64 PCM16 LE mono 16 kHz, and its loudness 0...1.
  var onMicData: ((String, Double) -> Void)?
  /// Loudness 0...1 of the voice being played, about 20 times a second; 0 when it stops.
  var onPlaybackLevel: ((Double) -> Void)?
  /// Everything queued has been played (or was flushed).
  var onPlaybackEnd: (() -> Void)?
  var onError: ((String) -> Void)?

  /// While false the microphone keeps running, but nothing is sent.
  var micEnabled = true

  private static let micChunkBytes = 16_000 / 25 * 2
  private static let levelInterval: TimeInterval = 0.05

  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let outputFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24_000, channels: 1, interleaved: false)!
  private let micFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
  private let lock = NSLock()

  private var converter: AVAudioConverter?
  private var pendingMic = Data()
  private var running = false
  /// Moves on with every flush: completions of audio scheduled before it are ignored.
  private var generation = 0
  private var scheduled = 0
  private var lastLevelAt: TimeInterval = 0
  private var observers: [NSObjectProtocol] = []

  var isPlaying: Bool {
    lock.lock()
    defer { lock.unlock() }
    return scheduled > 0
  }

  func start() throws {
    guard !running else { return }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
    try? session.setPreferredIOBufferDuration(0.02)
    try session.setActive(true)

    // Echo cancellation, noise suppression and level control for the microphone.
    try engine.inputNode.setVoiceProcessingEnabled(true)
    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: outputFormat)
    installTaps()

    engine.prepare()
    try engine.start()
    player.play()
    running = true
    observe()
  }

  func stop() {
    guard running else { return }
    running = false
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()

    lock.lock()
    generation += 1
    scheduled = 0
    lock.unlock()

    engine.inputNode.removeTap(onBus: 0)
    engine.mainMixerNode.removeTap(onBus: 0)
    player.stop()
    engine.stop()
    try? engine.inputNode.setVoiceProcessingEnabled(false)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    pendingMic.removeAll()
  }

  /// Queues a piece of the model's voice (base64 PCM16 LE mono 24 kHz).
  func enqueue(_ base64: String) {
    guard running, let data = Data(base64Encoded: base64), data.count >= 2 else { return }
    let frames = data.count / 2
    guard let buffer = AVAudioPCMBuffer(pcmFormat: outputFormat, frameCapacity: AVAudioFrameCount(frames)),
          let channel = buffer.floatChannelData?[0] else { return }
    buffer.frameLength = AVAudioFrameCount(frames)
    data.withUnsafeBytes { raw in
      for i in 0..<frames {
        let sample = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: i * 2, as: Int16.self))
        channel[i] = Float(sample) / 32768
      }
    }

    lock.lock()
    let current = generation
    scheduled += 1
    lock.unlock()

    player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
      self?.played(current)
    }
    if !player.isPlaying { player.play() }
  }

  /// Drops everything queued at once: the learner interrupted the tutor.
  func flush() {
    lock.lock()
    generation += 1
    let wasPlaying = scheduled > 0
    scheduled = 0
    lock.unlock()

    player.stop()
    if running { player.play() }
    if wasPlaying {
      onPlaybackLevel?(0)
      onPlaybackEnd?()
    }
  }

  // MARK: - Private

  private func played(_ bufferGeneration: Int) {
    lock.lock()
    guard bufferGeneration == generation else {
      lock.unlock()
      return
    }
    scheduled = max(0, scheduled - 1)
    let drained = scheduled == 0
    lock.unlock()

    if drained {
      onPlaybackLevel?(0)
      onPlaybackEnd?()
    }
  }

  /// The microphone tap (converted to 16 kHz) and a tap on what is played, for its loudness.
  private func installTaps() {
    let input = engine.inputNode
    let inputFormat = input.outputFormat(forBus: 0)
    converter = AVAudioConverter(from: inputFormat, to: micFormat)
    input.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { [weak self] buffer, _ in
      self?.capture(buffer)
    }

    let mixer = engine.mainMixerNode
    mixer.installTap(onBus: 0, bufferSize: 1024, format: mixer.outputFormat(forBus: 0)) { [weak self] buffer, _ in
      self?.measurePlayback(buffer)
    }
  }

  private func capture(_ buffer: AVAudioPCMBuffer) {
    guard micEnabled, let converter else { return }
    let ratio = micFormat.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
    guard let converted = AVAudioPCMBuffer(pcmFormat: micFormat, frameCapacity: capacity) else { return }

    var supplied = false
    var error: NSError?
    converter.convert(to: converted, error: &error) { _, status in
      if supplied {
        status.pointee = .noDataNow
        return nil
      }
      supplied = true
      status.pointee = .haveData
      return buffer
    }
    guard error == nil, converted.frameLength > 0, let samples = converted.int16ChannelData?[0] else { return }

    pendingMic.append(Data(bytes: samples, count: Int(converted.frameLength) * 2))
    while pendingMic.count >= Self.micChunkBytes {
      let chunk = Data(pendingMic.prefix(Self.micChunkBytes))
      pendingMic.removeFirst(Self.micChunkBytes)
      onMicData?(chunk.base64EncodedString(), Self.level(of: chunk))
    }
  }

  private func measurePlayback(_ buffer: AVAudioPCMBuffer) {
    guard isPlaying, let channel = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
    let now = Date().timeIntervalSince1970
    guard now - lastLevelAt >= Self.levelInterval else { return }
    lastLevelAt = now

    var sum: Float = 0
    for i in 0..<Int(buffer.frameLength) {
      sum += channel[i] * channel[i]
    }
    onPlaybackLevel?(Self.level(rms: Double(sqrt(sum / Float(buffer.frameLength)))))
  }

  private func observe() {
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] note in
      guard let self,
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
            let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
      if type == .ended {
        self.restart()
      } else {
        self.onError?("interrupted")
      }
    })
    // A headset plugged in or out reconfigures the engine, which stops it.
    observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { [weak self] _ in
      self?.restart()
    })
  }

  private func restart() {
    guard running else { return }
    engine.inputNode.removeTap(onBus: 0)
    engine.mainMixerNode.removeTap(onBus: 0)
    installTaps()
    do {
      try AVAudioSession.sharedInstance().setActive(true)
      if !engine.isRunning { try engine.start() }
      player.play()
    } catch {
      onError?("Audio restart failed: \(error.localizedDescription)")
    }
  }

  private static func level(of chunk: Data) -> Double {
    let count = chunk.count / 2
    guard count > 0 else { return 0 }
    var sum: Double = 0
    chunk.withUnsafeBytes { raw in
      for i in 0..<count {
        let sample = Double(Int16(littleEndian: raw.loadUnaligned(fromByteOffset: i * 2, as: Int16.self))) / 32768
        sum += sample * sample
      }
    }
    return level(rms: sqrt(sum / Double(count)))
  }

  /// Loudness on a perceptual scale: -48 dBFS and below is 0, -8 dBFS and above is 1.
  private static func level(rms: Double) -> Double {
    let db = 20 * log10(rms + 1e-9)
    return min(1, max(0, (db + 48) / 40))
  }
}
