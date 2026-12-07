$ErrorActionPreference = 'Stop'
$valueUrl = 'https://raw.githubusercontent.com/Ricky-Koe-1776/elvebredd-value-api/main/data/values.json'
$demandUrl = 'https://amvgg.com/calculator'
$elvebredd = (Invoke-WebRequest $valueUrl).Content | ConvertFrom-Json
$calculator = (Invoke-WebRequest $demandUrl).Content

# Read the public calculator's serialized pet records.
$demandByName = @{}
$ratings = @{ Low = 1; Medium = 2; High = 3 }
foreach ($script in [regex]::Matches($calculator, '(?s)<script>self\.__next_f\.push\((.*?)\)</script>')) {
    $chunk = ConvertFrom-Json -InputObject $script.Groups[1].Value -NoEnumerate
    if ($chunk.Length -lt 2 -or $chunk[1] -isnot [string]) { continue }
    foreach ($match in [regex]::Matches($chunk[1], '\{"id":"[^"]+","name":"(?:[^"\\]|\\.)*"[^{}]*"regularDemand":[^{}]+\}')) {
        $pet = ConvertFrom-Json -InputObject $match.Value -AsHashtable
        $key = $pet.name.Trim()
        if ($demandByName.ContainsKey($key)) { throw "Duplicate AMVGG pet name: $key" }
        $demandByName[$key] = $pet
    }
}

$forms = [ordered]@{
    regular = @{
        source = 'default'
        demand = @('npRegularDemand', 'rDemand', 'fDemand', 'regularDemand')
    }
    neon = @{
        source = 'neon'
        demand = @('npNeonDemand', 'nrDemand', 'nfDemand', 'neonDemand')
    }
    mega = @{
        source = 'mega'
        demand = @('npMegaDemand', 'mrDemand', 'mfDemand', 'megaDemand')
    }
}
$potions = @('nopotion', 'ride', 'fly', 'fly_ride')
$supplementUrl = 'https://elvebredd.net/values/'
$demandAliases = @{
    'Black Dog' = 'The Black Dog'
    'Mr. Whiskerpips' = 'Mr Whiskerpips'
    'Mrs. Whiskerpips' = 'Mrs Whiskerpips'
}
foreach ($alias in $demandAliases.Keys) {
    if ($demandByName.ContainsKey($alias)) {
        $demandByName[$demandAliases[$alias]] = $demandByName[$alias]
        $demandByName.Remove($alias)
    }
}

$sourcePets = @($elvebredd.items | Where-Object type -eq 'pets')
$knownNames = @{}
foreach ($pet in $sourcePets) { $knownNames[$pet.name.Trim()] = $true }

$supplement = @(foreach ($name in $demandByName.Keys | Sort-Object) {
    if ($knownNames.ContainsKey($name)) { continue }
    $slug = ($name.ToLowerInvariant().Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}', '' -replace '[^a-z0-9]+', '-').Trim('-')
    $url = "$supplementUrl$slug/"
    $response = Invoke-WebRequest $url -SkipHttpErrorCheck
    if ($response.StatusCode -eq 404) {
        Write-Warning "No supplemental values found for $name."
        continue
    }
    if ($response.StatusCode -ne 200) { throw "Could not read the value table for ${name}: HTTP $($response.StatusCode)." }
    $page = $response.Content
    $rarity = [regex]::Match($page, '<a class="badge" href="/values/pets/">Pets</a><span class="badge rar [^"]+">([^<]+)</span>').Groups[1].Value
    $table = [regex]::Match($page, '(?s)<table class="vtable">.*?<tbody>(.*?)</tbody>').Groups[1].Value
    $tableRows = [regex]::Matches($table, '(?s)<tr><td><span class="tag tag-([DNM])">.*?</span>[^<]*</td>(.*?)</tr>')
    if (!$rarity -or $tableRows.Count -ne 3) { throw "Unexpected value table for $name." }
    $values = @{}
    $formByTag = @{ D = 'default'; N = 'neon'; M = 'mega' }
    $tableOrder = @('nopotion', 'fly', 'ride', 'fly_ride')
    foreach ($row in $tableRows) {
        $cells = [regex]::Matches($row.Groups[2].Value, '<td>([\d.]+)</td>')
        if ($cells.Count -ne 4) { throw "Incomplete potion values for $name." }
        $tier = @{}
        for ($index = 0; $index -lt $tableOrder.Count; $index++) {
            $tier[$tableOrder[$index]] = [double]::Parse($cells[$index].Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)
        }
        $values[$formByTag[$row.Groups[1].Value]] = $tier
    }
    if ($values.Count -ne 3) { throw "Repeated pet forms in the value table for $name." }
    [pscustomobject]@{
        name = $name
        rarity = $rarity.ToLowerInvariant()
        image = 'https://img.elvebredd.net/t/400/' + [Uri]::EscapeDataString($name) + '.webp'
        values = $values
        valueSource = $url
    }
})

$matchedCount = 0
$pets = foreach ($pet in ($sourcePets + $supplement)) {
    $demand = $demandByName[$pet.name.Trim()]
    if ($null -ne $demand) { $matchedCount++ }
    $variants = [ordered]@{}
    foreach ($form in $forms.Keys) {
        $mapping = $forms[$form]
        $sourceValues = $pet.values.($mapping.source)
        $variants[$form] = [ordered]@{}
        for ($index = 0; $index -lt $potions.Count; $index++) {
            $potion = $potions[$index]
            $level = if ($null -ne $demand) { $demand[$mapping.demand[$index]] }
            $variants[$form][$potion] = @{
                value = $sourceValues.$potion
                demand = if ($level) { $ratings[$level] } else { $null }
            }
        }
    }
    $entry = [ordered]@{
        name = $pet.name
        rarity = $pet.rarity
        image = 'https://data.amverse.co/v/128/images/pets/' + [Uri]::EscapeDataString($pet.name) + '.webp'
        fallbackImage = [Uri]::new($pet.image).AbsoluteUri
        variants = $variants
    }
    if ($pet.valueSource) { $entry.valueSource = $pet.valueSource }
    $entry
}
if (@($pets).Count -lt 500 -or $matchedCount -lt 500 -or !$elvebredd.updated_at) {
    throw 'The upstream catalog changed or returned incomplete data. The previous snapshot was kept.'
}
$catalog = [ordered]@{
    sources = @{
        values = @{
            url = $valueUrl
            updatedAt = [DateTimeOffset]::FromUnixTimeSeconds($elvebredd.updated_at).ToString('o')
            supplement = @{
                url = $supplementUrl
                retrievedAt = [DateTimeOffset]::UtcNow.ToString('o')
            }
        }
        demand = @{
            url = $demandUrl
            retrievedAt = [DateTimeOffset]::UtcNow.ToString('o')
        }
    }
    pets = @($pets)
}
$output = Join-Path $PSScriptRoot 'dist/api/pets.json'
[IO.Directory]::CreateDirectory((Split-Path $output)) | Out-Null
[IO.File]::WriteAllText($output, ($catalog | ConvertTo-Json -Depth 10 -Compress))
Write-Output "Saved $(@($pets).Count) pets and $matchedCount matches with AMVGG."
