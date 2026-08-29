param(
  [string]$OutputDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) "dist\audio\voice-samples")
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
Add-Type -AssemblyName System.Speech

$sample = "Flywheel Energy, Mid Consolutions proposes Vendorly Gate: one controlled workflow for every arrival and departure at Flywheel Energy Spur."
$candidates = @(
  @{ File = "microsoft-mark-measured.wav"; Voice = "Microsoft Mark"; Rate = -1 },
  @{ File = "microsoft-mark-business.wav"; Voice = "Microsoft Mark"; Rate = 0 }
)

foreach ($candidate in $candidates) {
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    $synth.SelectVoice($candidate.Voice)
    $synth.Rate = $candidate.Rate
    $synth.Volume = 100
    $synth.SetOutputToWaveFile((Join-Path $OutputDirectory $candidate.File))
    $synth.Speak($sample)
  } finally {
    $synth.Dispose()
  }
}

Write-Host "Created two local Microsoft Mark comparison samples in $OutputDirectory"
Write-Host "These are voice-selection samples, not approved final narration."
