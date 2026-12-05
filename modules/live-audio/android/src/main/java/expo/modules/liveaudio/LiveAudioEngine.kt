package expo.modules.liveaudio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AudioEffect
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.util.Base64
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Full-duplex audio for a voice call with a model: the microphone as 16 kHz PCM chunks, and the
 * model's 24 kHz PCM voice played as it arrives.
 *
 * Both run in the phone's communication mode (what call apps use), which gives the platform echo
 * canceller a reference of what the speaker plays: the learner can talk over the tutor without the
 * tutor hearing itself. The call goes to a headset when one is connected, otherwise to the speaker.
 */
internal class LiveAudioEngine(context: Context, private val listener: Listener) {
  interface Listener {
    /** 40 ms of microphone audio, base64 PCM16 LE mono 16 kHz, and its loudness 0..1. */
    fun onMicData(base64: String, level: Double)

    /** Loudness 0..1 of the voice being played, about 20 times a second; 0 when it stops. */
    fun onPlaybackLevel(level: Double)

    /** Everything queued has been played (or was flushed). */
    fun onPlaybackEnd()

    fun onError(message: String)
  }

  companion object {
    const val INPUT_RATE = 16_000
    const val OUTPUT_RATE = 24_000

    /** 40 ms per message, inside the 20–100 ms the Live API recommends. */
    const val INPUT_CHUNK_BYTES = INPUT_RATE / 25 * 2

    /** 20 ms per write, so a flush is heard at once and the level follows the voice. */
    const val OUTPUT_SLICE_BYTES = OUTPUT_RATE / 50 * 2

    private const val LEVEL_INTERVAL_MS = 50L

    /** Loudness on a perceptual scale: -48 dBFS and below is 0, -8 dBFS and above is 1. */
    fun level(data: ByteArray, offset: Int, length: Int): Double {
      var sum = 0.0
      var count = 0
      var i = offset
      val end = offset + length
      while (i + 1 < end) {
        val sample = ((data[i + 1].toInt() shl 8) or (data[i].toInt() and 0xFF)).toShort().toDouble()
        sum += sample * sample
        count++
        i += 2
      }
      if (count == 0) return 0.0
      val db = 20 * log10(sqrt(sum / count) / 32768.0 + 1e-9)
      return ((db + 48) / 40).coerceIn(0.0, 1.0)
    }
  }

  private class Chunk(val data: ByteArray, val generation: Int)

  private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val running = AtomicBoolean(false)
  private val queue = LinkedBlockingQueue<Chunk>()
  /** Moves on with every flush: audio queued before it is never played. */
  private val generation = AtomicInteger(0)
  private val flushRequested = AtomicBoolean(false)
  private val effects = mutableListOf<AudioEffect>()

  private var record: AudioRecord? = null
  private var track: AudioTrack? = null
  private var captureThread: Thread? = null
  private var playThread: Thread? = null
  private var focusRequest: AudioFocusRequest? = null
  private var previousMode = AudioManager.MODE_NORMAL
  private var previousSpeaker = false

  /** Frames handed to the track since it was last flushed; only the play thread touches it. */
  private var framesWritten = 0L

  /** While false the microphone keeps running, but nothing is sent. */
  @Volatile var micEnabled = true

  @Volatile var isPlaying = false
    private set

  /** Whether the platform echo canceller is on, so the learner can talk over the tutor. */
  var echoCancellation = false
    private set

  fun start() {
    if (!running.compareAndSet(false, true)) return
    try {
      enterCommunicationMode()
      startPlayer()
      startCapture()
    } catch (e: Exception) {
      stop()
      throw e
    }
  }

  fun stop() {
    if (!running.getAndSet(false)) return
    generation.incrementAndGet()
    queue.clear()

    // Stopping the recorder releases a read that is waiting for audio.
    record?.let { runCatching { it.stop() } }
    captureThread?.join(500)
    playThread?.join(500)
    captureThread = null
    playThread = null

    record?.release()
    record = null
    effects.forEach { runCatching { it.release() } }
    effects.clear()
    track?.let {
      runCatching {
        it.pause()
        it.flush()
        it.stop()
      }
      it.release()
    }
    track = null
    isPlaying = false
    framesWritten = 0
    runCatching { leaveCommunicationMode() }
  }

  /** Queues a piece of the model's voice (base64 PCM16 LE mono 24 kHz). */
  fun enqueue(base64: String) {
    if (!running.get()) return
    val data = try {
      Base64.decode(base64, Base64.DEFAULT)
    } catch (e: IllegalArgumentException) {
      return
    }
    if (data.size < 2) return
    queue.offer(Chunk(if (data.size % 2 == 0) data else data.copyOf(data.size - 1), generation.get()))
  }

  /** Drops everything queued or buffered at once: the learner interrupted the tutor. */
  fun flush() {
    generation.incrementAndGet()
    queue.clear()
    flushRequested.set(true)
  }

  // region Routing

  private fun voiceAttributes(): AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  private fun enterCommunicationMode() {
    previousMode = audioManager.mode
    requestFocus()
    audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
    routeOutput()
  }

  private fun leaveCommunicationMode() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audioManager.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      audioManager.isSpeakerphoneOn = previousSpeaker
    }
    audioManager.mode = previousMode
    abandonFocus()
  }

  /** A headset when one is connected, otherwise the loudspeaker (never the earpiece). */
  private fun routeOutput() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val devices = audioManager.availableCommunicationDevices
      val preferred = listOf(
        AudioDeviceInfo.TYPE_BLE_HEADSET,
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
        AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_USB_HEADSET,
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
      )
      val device = preferred.firstNotNullOfOrNull { type -> devices.firstOrNull { it.type == type } }
      if (device != null) audioManager.setCommunicationDevice(device)
    } else {
      @Suppress("DEPRECATION")
      previousSpeaker = audioManager.isSpeakerphoneOn
      val headset = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
        it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
          it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
          it.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
          it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
      }
      @Suppress("DEPRECATION")
      audioManager.isSpeakerphoneOn = !headset
    }
  }

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(voiceAttributes())
        .setOnAudioFocusChangeListener { }
        .build()
      focusRequest = request
      audioManager.requestAudioFocus(request)
    } else {
      @Suppress("DEPRECATION")
      audioManager.requestAudioFocus(null, AudioManager.STREAM_VOICE_CALL, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
  }

  private fun abandonFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      audioManager.abandonAudioFocus(null)
    }
    focusRequest = null
  }

  // endregion

  // region Playback

  private fun startPlayer() {
    val format = AudioFormat.Builder()
      .setSampleRate(OUTPUT_RATE)
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
      .build()
    val minBuffer = AudioTrack.getMinBufferSize(OUTPUT_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val output = AudioTrack.Builder()
      .setAudioAttributes(voiceAttributes())
      .setAudioFormat(format)
      .setBufferSizeInBytes(maxOf(minBuffer, OUTPUT_SLICE_BYTES * 4))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .build()
    if (output.state != AudioTrack.STATE_INITIALIZED) {
      output.release()
      throw IllegalStateException("The speaker could not be opened")
    }
    output.play()
    track = output
    playThread = Thread({ playLoop(output) }, "LiveAudio-play").apply {
      priority = Thread.MAX_PRIORITY
      start()
    }
  }

  private fun playLoop(output: AudioTrack) {
    var lastLevelAt = 0L
    try {
      while (running.get()) {
        if (flushRequested.getAndSet(false)) {
          output.pause()
          output.flush()
          output.play()
          framesWritten = 0
          finishPlayback()
        }

        val chunk = queue.poll(20, TimeUnit.MILLISECONDS)
        if (chunk == null) {
          // Nothing new: once the track has played what it was given, the tutor has finished.
          if (isPlaying && output.playbackHeadPosition.toLong() >= framesWritten) finishPlayback()
          continue
        }
        if (chunk.generation != generation.get()) continue

        isPlaying = true
        var offset = 0
        while (offset < chunk.data.size && running.get() && chunk.generation == generation.get()) {
          val length = minOf(OUTPUT_SLICE_BYTES, chunk.data.size - offset)
          val written = output.write(chunk.data, offset, length)
          if (written <= 0) break
          framesWritten += written / 2
          val now = System.currentTimeMillis()
          if (now - lastLevelAt >= LEVEL_INTERVAL_MS) {
            lastLevelAt = now
            listener.onPlaybackLevel(level(chunk.data, offset, written))
          }
          offset += written
        }
      }
    } catch (e: Exception) {
      if (running.get()) listener.onError("Playback failed: ${e.message}")
    }
  }

  private fun finishPlayback() {
    if (!isPlaying) return
    isPlaying = false
    listener.onPlaybackLevel(0.0)
    listener.onPlaybackEnd()
  }

  // endregion

  // region Capture

  @SuppressLint("MissingPermission")
  private fun startCapture() {
    val minBuffer = AudioRecord.getMinBufferSize(INPUT_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    if (minBuffer <= 0) throw IllegalStateException("16 kHz recording is not supported on this device")
    val input = AudioRecord(
      MediaRecorder.AudioSource.VOICE_COMMUNICATION,
      INPUT_RATE,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
      maxOf(minBuffer, INPUT_CHUNK_BYTES * 4)
    )
    if (input.state != AudioRecord.STATE_INITIALIZED) {
      input.release()
      throw IllegalStateException("The microphone could not be opened")
    }
    attachEffects(input.audioSessionId)
    input.startRecording()
    record = input
    captureThread = Thread({ captureLoop(input) }, "LiveAudio-capture").apply {
      priority = Thread.MAX_PRIORITY
      start()
    }
  }

  private fun attachEffects(session: Int) {
    if (AcousticEchoCanceler.isAvailable()) {
      AcousticEchoCanceler.create(session)?.let {
        it.enabled = true
        effects.add(it)
        echoCancellation = it.enabled
      }
    }
    if (NoiseSuppressor.isAvailable()) {
      NoiseSuppressor.create(session)?.let {
        it.enabled = true
        effects.add(it)
      }
    }
  }

  private fun captureLoop(input: AudioRecord) {
    val buffer = ByteArray(INPUT_CHUNK_BYTES)
    try {
      while (running.get()) {
        var filled = 0
        while (filled < buffer.size && running.get()) {
          val read = input.read(buffer, filled, buffer.size - filled)
          if (read < 0) {
            if (running.get()) listener.onError("Microphone read failed ($read)")
            return
          }
          filled += read
        }
        if (!running.get() || !micEnabled || filled == 0) continue
        listener.onMicData(Base64.encodeToString(buffer, 0, filled, Base64.NO_WRAP), level(buffer, 0, filled))
      }
    } catch (e: Exception) {
      if (running.get()) listener.onError("Microphone failed: ${e.message}")
    }
  }

  // endregion
}
