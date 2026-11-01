$aliases = [ordered]@{
'Air Freight services'='Air Cargo Transport'
'Rail Freight'='Rail Cargo Transport'
'Railway Freight services'='Rail Cargo Transport'
'Road Freight services'='Road Cargo Transport'
'Intermodal Freight'='Intermodal Cargo Transport'
'Auditing Services'='Audit services'
'Casing / Tubing Running Services'='Tubing and Casing Running Services'
'Non-Destructive Testing (NDT) Services'='Non-destructive testing'
'Rental of Equipment'='Equipment rental'
'Fracturating Services'='Well Fracturing Services'
'Perforation Services'='Well Perforating Services'
'Powder Painting'='Powder coating services'
'Powdercoat Coating Service'='Powder coating services'
'Machining Services (in situ and general machining)'='Machining services'
'Well Testing Services (Surface and Downhole)'='Well Testing Services'
'Rope Access Work Positioning Service'='Rope Access Services'
}
$decisions = @()
foreach ($pair in (Import-Csv 'research/service-catalog/2026-10-30/duplicate-candidates.csv')) {
  $a = if ($aliases.Contains($pair.left)) { $aliases[$pair.left] } else { $pair.left }
  $b = if ($aliases.Contains($pair.right)) { $aliases[$pair.right] } else { $pair.right }
  $decision = if ($a -eq $b) {'merge'} else {'retain_distinct'}
  $reason = if ($a -eq $b) {'Equivalent service wording; original label/code retained in crosswalk.'} else {'Different scope, qualifier, asset, activity or bundle; lexical similarity alone does not establish equivalence. Preserve broader/narrower and bundled categories separately.'}
  if (($pair.left + ' ' + $pair.right) -match 'Equipment / Mechanical Services|Well Management / Construction|Management and Operation of all Facilities|Integrity Management Services|Energy Conservation') { $decision='context_review';$reason='Short classification label depends on parent context; defer to industry hierarchy review rather than merge from name alone.' }
  $decisions += [ordered]@{left=$pair.left;right=$pair.right;decision=$decision;reason=$reason}
}
$report=[ordered]@{
review_scope='Read all 1008 preliminary master names, duplicate candidate pairs, all 110 vendor source rows and all four preserved vendor text files. No master/source files edited.'
aliases=$aliases
decisions=$decisions
vendor_completeness=[ordered]@{
original_vendor_rows=110
nonservice_consumables='WT pipe dope, absorbent booms/pads, branded absorbents, salvage bags, dump truck liners correctly absent from service extract. Room/board expense is excluded as expense, not a service.'
rental_interpretation='WT time-priced equipment is labelled hire as generic paid-use service. No operator inclusion is inferred. Explicit rentals retain rental. Consumables are not converted to rentals.'
correction='WT line 37 source must remain 2 – 34 ft Pipe Skid Rental (now reviewed); preserve pipe skid quantity/length as variant.'
variant_gap='WT line 73 contains Ford F-550 with optional gooseneck trailer at a distinct hourly rate; original extracted name omits the option. Preserve full source variant text including w/gooseneck trailer; do not infer capacity or operator.'
additional_source_labels=@(
@{source_id='ADT';locator='adt.txt line 26';original_name='Water Hauling';generic_name='Water hauling';reason='Published service listing outside pricing table; broader than freshwater hauling.'},
@{source_id='ADT';locator='adt.txt line 28';original_name='Mud Hauling';generic_name='Mud hauling';reason='Published service listing outside pricing table.'},
@{source_id='ADT';locator='adt.txt line 30';original_name='Vacuum Trucking';generic_name='Vacuum truck service';reason='Published service listing; maps to existing WT generic service.'},
@{source_id='ADT';locator='adt.txt line 32';original_name='Dirt & Rock Hauling';generic_name='Dirt and rock hauling';reason='Published service listing outside pricing table.'},
@{source_id='ADT';locator='adt.txt line 34';original_name='Winch Truck Services';generic_name='Winch truck service';reason='Published service listing; maps to existing Mongoose generic service.'}
)
}
quality_flags=@(
'Geological Evaluation Services ends with Fluid Characterisation, and unclosed parenthesis; check PDF wrap before including.',
'Students Organisations, Banking Institutions, Pension Funds, Retirement Funds and similar entity/financial-product labels should be held or qualified using explicit source service context, not invented into service descriptions.',
'Fracturating is source wording; generic Well Fracturing Services is traceable synonym.',
'Construction Site Clean Up vs Site Clean-up, Air compressor rental vs Portable air compressor hire, and well/asset-specific maintenance versus broad maintenance intentionally remain broader/narrower categories, not assumed synonyms.',
'Welding labor remains distinct from Welding and Jointing Services and Welding/Brazing/Soldering bundle; field labor line is not evidence of every process.',
'Winch truck with operator remains distinct from Winch truck service because latter source does not explicitly include operator.',
'Generic categories and specific service variants coexist hierarchically; do not represent this as exhaustive proof of no semantic overlap.'
)
}
$report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath 'research/service-catalog/2026-10-30/partners/cross-source-review.json' -Encoding utf8
