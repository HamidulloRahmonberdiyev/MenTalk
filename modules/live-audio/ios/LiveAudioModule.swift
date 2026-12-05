import ExpoModulesCore

/// JS side: `modules/live-audio`. One call at a time; `start` again after `stop` opens a new one.
public class LiveAudioModule: Module {
  private var engine: LiveAudioEngine?

  public func definition() -> ModuleDefinition {
    Name("LiveAudio")

    Events("onMicData", "onPlaybackLevel", "onPlaybackEnd", "onError")

    AsyncFunction("start") { () -> [String: Any] in
      let current = self.engine ?? self.makeEngine()
      self.engine = current
      try current.start()
      return ["echoCancellation": true]
    }

    AsyncFunction("stop") {
      self.engine?.stop()
      self.engine = nil
    }

    Function("setMicEnabled") { (enabled: Bool) in
      self.engine?.micEnabled = enabled
    }

    Function("enqueue") { (base64: String) in
      self.engine?.enqueue(base64)
    }

    Function("flush") {
      self.engine?.flush()
    }

    Function("isPlaying") { () -> Bool in
      self.engine?.isPlaying ?? false
    }

    OnDestroy {
      self.engine?.stop()
      self.engine = nil
    }
  }

  private func makeEngine() -> LiveAudioEngine {
    let engine = LiveAudioEngine()
    engine.onMicData = { [weak self] data, level in
      self?.sendEvent("onMicData", ["data": data, "level": level])
    }
    engine.onPlaybackLevel = { [weak self] level in
      self?.sendEvent("onPlaybackLevel", ["level": level])
    }
    engine.onPlaybackEnd = { [weak self] in
      self?.sendEvent("onPlaybackEnd", [:])
    }
    engine.onError = { [weak self] message in
      self?.sendEvent("onError", ["message": message])
    }
    return engine
  }
}
