Pod::Spec.new do |s|
  s.name           = 'ReceiptAi'
  s.version        = '1.0.0'
  s.summary        = 'Reads receipts on the device: Apple Vision text in rows, and Apple Intelligence.'
  s.author         = 'OzSave'
  s.homepage       = 'https://ozsave-back.onrender.com/api/support'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # Apple Intelligence exists from iOS 26 only; weak-link so the app still starts on iOS 16–25.
  s.weak_frameworks = 'FoundationModels'
  s.frameworks = 'Vision'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
