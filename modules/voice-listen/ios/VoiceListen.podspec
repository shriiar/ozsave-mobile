Pod::Spec.new do |s|
  s.name           = 'VoiceListen'
  s.version        = '1.0.0'
  s.summary        = 'Live speech to text on the device with Apple SpeechAnalyzer (iOS 26+).'
  s.author         = 'OzSave'
  s.homepage       = 'https://ozsave-back.onrender.com/api/support'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Speech'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
