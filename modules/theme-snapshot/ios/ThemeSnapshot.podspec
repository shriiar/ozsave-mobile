Pod::Spec.new do |s|
  s.name           = 'ThemeSnapshot'
  s.version        = '1.0.0'
  s.summary        = 'Native crossfade cover for OzSave theme changes'
  s.author         = ''
  s.homepage       = 'https://github.com/shriiar'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
