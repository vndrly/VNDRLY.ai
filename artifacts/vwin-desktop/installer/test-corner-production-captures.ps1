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
$bitmap=[Drawing.Bitmap]::new((Join-Path $OutputDirectory 'production-three-panels.png'))
try {
  foreach($left in @(40,230,420)){
    foreach($position in @(@($left,80),@(($left+173),80),@($left,313),@(($left+173),313))){
      $patch=Measure-Patch $bitmap $position[0] $position[1]
      if($patch.Range -lt 150){throw "Panel at $left has blurred outside corner: contrast=$($patch.Range)"}
    }
    $center=Measure-Patch $bitmap ($left+85) 200
    if($center.Range -gt 15){throw "Panel at $left lost interior blur: contrast=$($center.Range)"}
    Write-Output "PASS production panel at $left : four crisp corners and live blurred interior"
  }
} finally {$bitmap.Dispose()}
