$tempFile = Join-Path $PSScriptRoot "..\data\temps.json"
$dataDir = Split-Path $tempFile
if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Path $dataDir -Force | Out-Null }

Write-Host "OHM Sensor Sidecar started"
Write-Host "Writing to: $tempFile"
Write-Host "Press Ctrl+C to stop"

while ($true) {
    try {
        $sensors = Get-CimInstance -Namespace root/OpenHardwareMonitor -ClassName Sensor -ErrorAction Stop

        $result = @{ main = $null; cores = @(); gpu = @(); hdd = @(); motherboard = @(); power = @(); timestamp = (Get-Date -Format o) }

        foreach ($s in $sensors) {
            $val = if ($s.Value) { [math]::Round($s.Value, 1) } else { $null }

            if ($s.SensorType -eq 'Temperature') {
                if ($s.Identifier -match '/intelcpu/|/amdcpu/') {
                    if ($s.Name -match 'Package|Tctl|Tdie') { $result.main = $val }
                    elseif ($s.Name -match 'Core') { $result.cores += $val }
                }
                elseif ($s.Identifier -match '/gpu') {
                    $result.gpu += @{ name = $s.Name; value = $val; id = $s.Identifier }
                }
                elseif ($s.Identifier -match '/hdd') {
                    $result.hdd += @{ name = $s.Name; value = $val; id = $s.Identifier }
                }
                elseif ($s.Identifier -match '/lpc/') {
                    $result.motherboard += @{ name = $s.Name; value = $val; id = $s.Identifier }
                }
            }
            elseif ($s.SensorType -eq 'Power') {
                $result.power += @{ name = $s.Name; value = $val; id = $s.Identifier }
            }
        }

        if ($null -eq $result.main -and $result.cores.Count -gt 0) {
            $result.main = [math]::Round(($result.cores | Measure-Object -Average).Average, 1)
        }

        $json = $result | ConvertTo-Json -Depth 3 -Compress
        
        # Write atomically using a temp file
        $tmpFile = "$tempFile.tmp"
        [System.IO.File]::WriteAllText($tmpFile, $json, [System.Text.UTF8Encoding]::new($false))
        if (Test-Path $tmpFile) {
            Move-Item -Path $tmpFile -Destination $tempFile -Force -ErrorAction SilentlyContinue
        }
    }
    catch {
        Write-Host "[ERROR] $($_.Exception.Message)"
    }

    Start-Sleep -Seconds 2
}
