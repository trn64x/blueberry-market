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
$matchedCount = 0
$pets = foreach ($pet in $elvebredd.items | Where-Object type -eq 'pets') {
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
    [ordered]@{
        name = $pet.name
        rarity = $pet.rarity
        image = 'https://data.amverse.co/v/128/images/pets/' + [Uri]::EscapeDataString($pet.name) + '.webp'
        fallbackImage = [Uri]::new($pet.image).AbsoluteUri
        variants = $variants
    }
}
if (@($pets).Count -lt 500 -or $matchedCount -lt 500 -or !$elvebredd.updated_at) {
    throw 'The upstream catalog changed or returned incomplete data. The previous snapshot was kept.'
}
$catalog = [ordered]@{
    sources = @{
        values = @{
            url = $valueUrl
            updatedAt = [DateTimeOffset]::FromUnixTimeSeconds($elvebredd.updated_at).ToString('o')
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
