$ErrorActionPreference = 'Stop'
$page = (Invoke-WebRequest 'https://amverse.co/values' -UseBasicParsing).Content
$petRows = [regex]::Matches($page, '(?s)<tr class="pet-row"[^>]*>.*?</tr>')
$pets = foreach ($match in $petRows) {
    $row = $match.Value
    $pet = [regex]::Match($row, '<a class="pet-name" href="/pet/[^"]+"[^>]*>([^<]+)</a>')
    $rarity = [regex]::Match($row, '<span class="rarity-tag[^"]*"[^>]*>([^<]+)</span>').Groups[1].Value
    $image = [regex]::Match($row, '<img class="pet-img" src="(https://data\.amverse\.co/[^"]+)"').Groups[1].Value
    if (!$pet.Success -or $image -notmatch '/images/pets/') { continue }
    $values = @()
    $ratings = @()
    foreach ($cell in [regex]::Matches($row, '(?s)<td class="val-cell val-e[^"]*">.*?</td>')) {
        $raw = [regex]::Match($cell.Value, '<span class="val-num">([\d.,]+)</span>').Groups[1].Value
        $values += if ($raw) { [double]::Parse($raw, [Globalization.CultureInfo]::InvariantCulture) } else { $null }
    }
    foreach ($cell in [regex]::Matches($row, '(?s)<td class="val-cell val-a[^"]*">.*?</td>')) {
        $ratings += switch -Regex ($cell.Value) {
            'demand-meter-high' { 3 }
            'demand-meter-medium' { 2 }
            'demand-meter-low' { 1 }
            default { 0 }
        }
    }
    if ($values.Count -ne 3 -or $ratings.Count -ne 3) { continue }
    @{
        name = [Net.WebUtility]::HtmlDecode($pet.Groups[1].Value)
        rarity = $rarity
        image = [Net.WebUtility]::HtmlDecode($image)
        values = $values
        ratings = $ratings
    }
}
$updated = [regex]::Match($page, '\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC').Value
if (@($pets).Count -lt 10 -or !$updated) { throw 'The upstream listing changed or returned incomplete data. The previous snapshot was kept.' }
$json = @{ updated = $updated; pets = @($pets) } | ConvertTo-Json -Depth 6 -Compress
$output = Join-Path $PSScriptRoot 'dist/catalog.js'
[IO.File]::WriteAllText($output, "window.marketCatalog = $json;")
Write-Output "Snapshot $updated contains $(@($pets).Count) pets."
