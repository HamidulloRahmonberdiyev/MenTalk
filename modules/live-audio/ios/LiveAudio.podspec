Pod::Spec.new do |s|
  s.name           = 'LiveAudio'
  s.version        = '1.0.0'
  s.summary        = 'Full-duplex call audio for Gemini Live: echo-cancelled 16 kHz microphone, streamed 24 kHz playback.'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'MenTalk'
  s.homepage       = 'https://github.com/expo/expo'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
