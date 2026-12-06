param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
function Measure-Patch($bitmap,[int]$x,[int]$y){
  $values=@();$reds=@();$greens=@()
  for($dy=0;$dy -lt 7;$dy++){for($dx=0;$dx -lt 7;$dx++){
    $pixel=$bitmap.GetPixel($x+$dx,$y+$dy)
    $values+=[Math]::Max($pixel.R,[Math]::Max($pixel.G,$pixel.B))
    $reds+=$pixel.R;$greens+=$pixel.G
  }}
  $stats=$values | Measure-Object -Minimum -Maximum
  @{Range=$stats.Maximum-$stats.Minimum;Red=($reds|Measure-Object -Average).Average;Green=($greens|Measure-Object -Average).Average}
}
foreach($mode in @(1,2,3,4,6)){
  $path=Join-Path $OutputDirectory "corner-mode-$mode.png"
  $bitmap=[Drawing.Bitmap]::new($path)
  try {
    $width=400;$height=300;if($mode -in @(3,4)){$width=480;$height=340}
    foreach($position in @(@(80,80),@((80+$width-7),80),@(80,(80+$height-7)),@((80+$width-7),(80+$height-7)))){
      $patch=Measure-Patch $bitmap $position[0] $position[1]
      if($patch.Range -lt 150){throw "Mode $mode blurred an outside corner: contrast=$($patch.Range)"}
    }
    $center=Measure-Patch $bitmap 220 220
    if($center.Range -gt 15){throw "Mode $mode lost interior blur: contrast=$($center.Range)"}
    if($mode -eq 1 -and $center.Green -lt 100){throw 'White background was not sampled'}
    if($mode -eq 2 -and ($center.Red -lt 100 -or $center.Green -gt 20)){throw 'Live red background was not sampled'}
    Write-Output "PASS mode $mode : four crisp outside corners and blurred interior"
  } finally {$bitmap.Dispose()}
}
