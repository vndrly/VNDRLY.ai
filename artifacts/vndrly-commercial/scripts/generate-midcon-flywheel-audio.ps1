param(
  [string]$FfmpegPath = $env:FFMPEG_PATH,
  [string]$FfprobePath = $env:FFPROBE_PATH,
  [string]$VoiceName = "Microsoft David Desktop"
)

$ErrorActionPreference = "Stop"
$commercialRoot = Split-Path -Parent $PSScriptRoot
$campaignRoot = Join-Path $commercialRoot "public\campaigns\midcon-flywheel-gate"
$audioRoot = Join-Path $campaignRoot "audio"
$scratchRoot = Join-Path $env:TEMP "vndrly-midcon-flywheel-audio"
$scriptPath = Join-Path $commercialRoot "src\campaigns\midcon-flywheel-gate\script.ts"

if (-not $FfmpegPath -or -not (Test-Path -LiteralPath $FfmpegPath)) {
  throw "Set FFMPEG_PATH to an ffmpeg executable. This script does not download tools or dependencies."
}
if (-not $FfprobePath -or -not (Test-Path -LiteralPath $FfprobePath)) {
  throw "Set FFPROBE_PATH to an ffprobe executable. This script does not download tools or dependencies."
}

New-Item -ItemType Directory -Force -Path $audioRoot, $scratchRoot | Out-Null
$source = Get-Content -LiteralPath $scriptPath -Raw
$matches = [regex]::Matches($source, 'voiceover:\s*\r?\n?\s*"([^"]*)"')
$sceneDurations = @(15, 17, 26, 20, 24, 18)
$sceneIds = @("problem", "answer", "verified-entry", "live-awareness", "intelligence", "pilot-close")
if ($matches.Count -ne $sceneDurations.Count) {
  throw "Expected six approved narration scenes, found $($matches.Count)."
}

Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice($VoiceName)
$synth.Rate = 0
$synth.Volume = 100

$sceneFiles = @()
try {
  for ($index = 0; $index -lt $matches.Count; $index++) {
    $rawPath = Join-Path $scratchRoot ("scene-{0}-raw.wav" -f ($index + 1))
    $scenePath = Join-Path $scratchRoot ("scene-{0}.wav" -f ($index + 1))
    # Branding stays visually exact while the spoken form is intentionally "Vendor-ly."
    $spokenText = $matches[$index].Groups[1].Value.Replace("VNDRLY.ai", "Vendorly")
    $synth.SetOutputToWaveFile($rawPath)
    $synth.Speak($spokenText)
    $synth.SetOutputToNull()

    $rawDuration = [double](& $FfprobePath -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 $rawPath)
    $spokenTarget = $sceneDurations[$index] - 1.0
    $tempo = $rawDuration / $spokenTarget
    if ($tempo -lt 0.5 -or $tempo -gt 2.0) {
      throw "Scene $($index + 1) needs unsupported timing adjustment $tempo."
    }
    $filter = "[1:a]atempo=$($tempo.ToString('0.000000', [Globalization.CultureInfo]::InvariantCulture)),aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,asetpts=N/SR/TB,adelay=300|300[speech];[0:a][speech]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,atrim=duration=$($sceneDurations[$index]),asetpts=N/SR/TB[out]"
    & $FfmpegPath -hide_banner -loglevel error -y -f lavfi -t $sceneDurations[$index] -i "anullsrc=r=48000:cl=stereo" -i $rawPath -filter_complex $filter -map "[out]" -t $sceneDurations[$index] -c:a pcm_s16le -ar 48000 -ac 2 $scenePath
    if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while timing scene $($index + 1)." }
    $sceneFiles += $scenePath
  }
} finally {
  $synth.Dispose()
}

$concatPath = Join-Path $scratchRoot "concat.txt"
$concatLines = $sceneFiles | ForEach-Object { "file '$($_.Replace("'", "''"))'" }
[IO.File]::WriteAllLines($concatPath, $concatLines, (New-Object Text.UTF8Encoding($false)))
$voiceoverPath = Join-Path $audioRoot "voiceover.wav"
& $FfmpegPath -hide_banner -loglevel error -y -f concat -safe 0 -i $concatPath -c:a pcm_s16le -ar 48000 -ac 2 $voiceoverPath
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while joining scratch narration." }

$musicPath = Join-Path $audioRoot "music.wav"
$musicFilter = "aevalsrc='0.055*sin(2*PI*55*t)+0.028*sin(2*PI*82.41*t)+0.018*sin(2*PI*110*t)+0.012*sin(2*PI*164.81*t)':s=48000:d=120,lowpass=f=1500,tremolo=f=0.1:d=0.18,afade=t=in:st=0:d=4,afade=t=out:st=114:d=6,aformat=sample_fmts=s16:channel_layouts=stereo"
& $FfmpegPath -hide_banner -loglevel error -y -f lavfi -i $musicFilter -c:a pcm_s16le -ar 48000 -ac 2 $musicPath
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while creating repository-original music." }

$metadataFiles = @($voiceoverPath, $musicPath) | ForEach-Object {
  $probe = (& $FfprobePath -v error -show_entries format=duration:stream=codec_name,sample_rate,channels -of json $_ | ConvertFrom-Json)
  [ordered]@{
    file = Split-Path -Leaf $_
    duration = [math]::Round([double]$probe.format.duration, 3)
    codec = $probe.streams[0].codec_name
    sampleRate = [int]$probe.streams[0].sample_rate
    channels = [int]$probe.streams[0].channels
    sha256 = (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLowerInvariant()
  }
}
$sceneStartSample = [int64]0
$sceneMetadata = for ($index = 0; $index -lt $sceneFiles.Count; $index++) {
  $sceneProbe = (& $FfprobePath -v error -show_entries format=duration:stream=sample_rate,channels -of json $sceneFiles[$index] | ConvertFrom-Json)
  $sceneSampleCount = [int64]($sceneDurations[$index] * 48000)
  $entry = [ordered]@{
    id = $sceneIds[$index]
    duration = [math]::Round([double]$sceneProbe.format.duration, 6)
    sampleCount = $sceneSampleCount
    startSample = $sceneStartSample
    endSample = $sceneStartSample + $sceneSampleCount
  }
  $sceneStartSample += $sceneSampleCount
  $entry
}
$metadata = [ordered]@{
  files = $metadataFiles
  scenes = $sceneMetadata
  timelineSampleCount = [int64](120 * 48000)
}
$metadataPath = Join-Path $audioRoot "audio-metadata.json"
[IO.File]::WriteAllText($metadataPath, ($metadata | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))

Write-Host "Created scratch narration and original music in $audioRoot"
Write-Host "The voice is NOT FINAL and requires user listening approval."
