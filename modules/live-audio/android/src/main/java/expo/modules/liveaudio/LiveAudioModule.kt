package expo.modules.liveaudio

import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS side: `modules/live-audio`. One call at a time; `start` again after `stop` opens a new one. */
class LiveAudioModule : Module() {
  private var engine: LiveAudioEngine? = null

  override fun definition() = ModuleDefinition {
    Name("LiveAudio")

    Events("onMicData", "onPlaybackLevel", "onPlaybackEnd", "onError")

    AsyncFunction("start") {
      val context = appContext.reactContext ?: throw IllegalStateException("The app is not ready")
      val current = engine ?: LiveAudioEngine(context, listener).also { engine = it }
      current.start()
      mapOf("echoCancellation" to current.echoCancellation)
    }

    AsyncFunction("stop") {
      engine?.stop()
      engine = null
    }

    Function("setMicEnabled") { enabled: Boolean ->
      engine?.micEnabled = enabled
    }

    Function("enqueue") { base64: String ->
      engine?.enqueue(base64)
    }

    Function("flush") {
      engine?.flush()
    }

    Function("isPlaying") {
      engine?.isPlaying ?: false
    }

    OnDestroy {
      engine?.stop()
      engine = null
    }
  }

  private val listener = object : LiveAudioEngine.Listener {
    override fun onMicData(base64: String, level: Double) {
      sendEvent("onMicData", Bundle().apply {
        putString("data", base64)
        putDouble("level", level)
      })
    }

    override fun onPlaybackLevel(level: Double) {
      sendEvent("onPlaybackLevel", Bundle().apply { putDouble("level", level) })
    }

    override fun onPlaybackEnd() {
      sendEvent("onPlaybackEnd", Bundle())
    }

    override fun onError(message: String) {
      sendEvent("onError", Bundle().apply { putString("message", message) })
    }
  }
}
