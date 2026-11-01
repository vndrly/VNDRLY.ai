$rows = Import-Csv 'research/service-catalog/2026-10-30/vendors/extracted-services.csv'
$wt = @{
30='Workover/completion rig operating time';31='Workover/completion crew travel without rig';32='Blowout preventer hire';33='Power swivel hire';34='Washout head and rudder hire';35='Triplex mud pump hire';36='Mud tank rental';37='Pipe skid rental';39='Fishing tool rental';40='Rod tongs hire';41='Vacuum truck service';42='Rig-up mat hire';44='Workover/completion rig supervision';45='Accumulator hire';47='Roustabout crew foreman';48='Roustabout crew labor';49='Roustabout truck and tools';50='Generator hire';51='Portable air compressor hire';52='Field superintendent supervision';54='String trimmer hire';55='Tiller hire';56='Leaf blower hire';57='Chainsaw hire';58='Roustabout travel time';59='Welding labor';61='Bulldozer hire';62='Bulldozer hire';63='Excavator hire';64='Backhoe hire';65='Skid steer hire';66='Bulldozer hire';67='Telehandler hire';68='Heavy tractor-trailer truck service';69='Tractor with rotary cutter hire';70='Side boom cutter hire';71='Pickup truck hire';72='Truck hire';73='Truck hire';74='Pressure washer hire';75='Pipe trailer hire';76='Trailer hire';77='Trailer hire';79='Oil spill containment boom hire';86='Boat hire';87='Four-wheel-drive ATV hire';88='Utility terrain vehicle hire'
}
$adt = @{
45='Bulldozer with operator';46='Bulldozer with winch and operator';47='Bulldozer with ripper and operator';48='Bulldozer with operator';49='Motor grader with operator';50='Scraper with operator';51='Scraper with operator';52='Tracked excavator with operator';53='Tracked excavator with operator';56='Wheel loader service';57='Dump truck with backhoe and operator';58='Tank truck with operator';59='Winch truck with operator';60='Bobtail truck with operator';61='Dump truck with operator';62='Dump truck with operator';63='Saltwater and flowback hauling';64='Potassium chloride transportation';67='Soil mixer/stabilizer hire';68='Tractor and scraper pans service';69='Rubber-tired backhoe with operator';70='Drum roller with operator';71='Padfoot roller with operator';72='Frac tank rental';73='Mud pit rental';74='Freshwater hauling';75='Roustabout services';78='Roustabout crew with truck';79='Roustabout crew with truck';80='Roustabout crew with truck';81='Welding labor';82='Trencher labor';83='Skid steer with operator';84='Steamer with crew';85='Mower with operator';86='Tractor with shredder and operator'
}
$rbc = @{
13='Clean flowback/freshwater disposal';15='Dirty water/flowback disposal';17='Gel/water mixture disposal';19='Water-based drilling fluid disposal';21='Tank bottoms/basic sediment disposal';23='Oil/synthetic-based drilling fluid disposal';25='Heavy-material-bearing vacuum truck fluid disposal';27='Containerized fluid waste disposal';34='Vacuum truck tank rinse-out';37='ISO tank rinse-out';40='Lidded/sealed or trailer dump truck rinse-out';43='Frac tank rinse-out'
}
$mongoose = @{
44='Truck with flatbed service';45='Wellsite service work';46='Super Suckers';47='Winch truck service';48='Winch truck with trailer service';49='Mechanic labor';50='Pusher';51='Frac/hotshot standby';52='Flowback standby';53='Crude oil truck service';54='Rig move loader service';55='Hydrovac service';56='Hydrovac travel/standby';57='Lowboy service';58='Side dump service'
}
$review = [ordered]@{}
foreach ($row in $rows) {
  $line = [int]([regex]::Match($row.locator, 'line (\d+)').Groups[1].Value)
  $map = switch ($row.source_id) {'WT' {$wt}; 'ADT' {$adt}; 'RBC' {$rbc}; 'MONGOOSE' {$mongoose}}
  if (-not $map.ContainsKey($line)) { throw "Unreviewed row $($row.source_id):$line" }
  $name = $map[$line]
  $entry = [ordered]@{generic_name=$name;reason='Source label and section reviewed; normalize wording, preserve original equipment/configuration as source variant; never infer operator inclusion.';source_variant=$row.original_name;include=$true}
  if ($row.source_id -eq 'WT' -and $line -eq 37) { $entry.original_name_correction='2 – 34 ft Pipe Skid Rental'; $entry.source_variant='2 – 34 ft Pipe Skid Rental'; $entry.reason='Extraction error: split on dash reduced label to 2; preserved text explicitly says 2 – 34 ft Pipe Skid Rental.' }
  if ($row.source_id -eq 'MONGOOSE' -and $line -in @(46,50)) { $entry.include=$false; $entry.reason='Ambiguous shorthand/trade term lacks explanation in preserved source. Exclude from generic master rather than invent service scope.' }
  if ($row.source_id -eq 'WT' -and $line -in @(61,62,66,72,73,76,77) -or $row.source_id -eq 'ADT' -and $line -in @(45,48,50,51,52,53,61,62,78,79,80)) { $entry.reason='Same generic service concept; model, configuration, wheel count or crew count belongs in source variant. Preserve explicit operator distinction.' }
  if ($row.source_id -eq 'RBC') { $entry.reason='Disposal or rinse-out scope comes directly from source section; retain material distinctions. Source restrictions remain in original. No rates generalized.' }
  $review["$($row.source_id)|$($row.locator)"]=$entry
}
$review | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath 'research/service-catalog/2026-10-30/partners/vendor-review.json' -Encoding utf8
[pscustomobject]@{reviewed=$rows.Count;included=($review.Values | Where-Object include).Count;excluded=($review.Values | Where-Object { -not $_.include }).Count}
