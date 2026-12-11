# Generates PROVISIONAL PASAT digit recordings (1.wav … 9.wav) with a Spanish voice installed in
# Windows, for local development only. The files are git-ignored: they are a stopgap until the
# hospital provides validated recordings (see docs/DECISIONES.md, D-057).
# Usage (PowerShell):  ./apps/frontend/scripts/generate-pasat-audio.ps1
Add-Type -AssemblyName System.Speech
$out = Join-Path $PSScriptRoot '..\public\assets\audio\pasat'
$words = @('uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve')
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'es-*' } | Select-Object -First 1
  if (-not $voice) { throw 'No Spanish (es-*) voice is installed in Windows.' }
  $synth.SelectVoice($voice.VoiceInfo.Name)
  $synth.Rate = 0
  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  for ($i = 1; $i -le 9; $i++) {
    $file = Join-Path $out "$i.wav"
    $synth.SetOutputToWaveFile($file, $format)
    $synth.Speak($words[$i - 1])
    $synth.SetOutputToNull()
    Write-Output "Generated $file"
  }
} finally {
  $synth.Dispose()
}
