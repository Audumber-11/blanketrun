# BlanketRun API smoke test (PowerShell 5.1+ and PowerShell 7+).
#
# Runs the full workflow against a live API and checks each result:
#   donation -> shelter request -> approval (stock reserved) -> delivery
#   -> claim -> duplicate claim blocked (409) -> status steps -> stats
#
# Use it against the deployed stack (the ApiUrl output from sam deploy):
#   .\scripts\smoke-test.ps1 -ApiUrl "https://abc123.execute-api.us-east-1.amazonaws.com"
#
# Or against the local development server (MemoryStore, no AWS):
#   .\scripts\smoke-test.ps1 -ApiUrl "http://127.0.0.1:8787"
#
# The script creates real records. It prints their ids so you can find them.

param(
    [Parameter(Mandatory = $true)]
    [string]$ApiUrl,
    [string]$AdminKey = ''
)

if ([string]::IsNullOrWhiteSpace($AdminKey)) {
    if ($ApiUrl -match '127\.0\.0\.1|localhost') {
        $AdminKey = 'local-admin-key'
    } else {
        throw "An admin access key is required for deployed APIs. Pass -AdminKey."
    }
}

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ApiUrl = $ApiUrl.TrimEnd('/')

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        [object]$Body = $null,
        [int[]]$Expect = @(200)
    )

    $uri = "$ApiUrl$Path"
    $headers = @{ Accept = 'application/json' }
    if (-not [string]::IsNullOrWhiteSpace($AdminKey)) {
        $headers['x-admin-key'] = $AdminKey
    }
    $json = $null
    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 10 -Compress
        $headers['Content-Type'] = 'application/json'
    }

    $status = 0
    $text = ''
    try {
        if ($null -ne $json) {
            $response = Invoke-WebRequest -Uri $uri -Method $Method -Headers $headers -Body $json -UseBasicParsing -TimeoutSec 30
        } else {
            $response = Invoke-WebRequest -Uri $uri -Method $Method -Headers $headers -UseBasicParsing -TimeoutSec 30
        }
        $status = [int]$response.StatusCode
        $text = $response.Content
    } catch {
        $resp = $_.Exception.Response
        if ($null -eq $resp) {
            throw "No response from $Method $Path : $($_.Exception.Message)"
        }
        $status = [int]$resp.StatusCode
        # Windows PowerShell 5.1 puts the error body in ErrorDetails; PowerShell 7 can read the stream.
        if ($null -ne $_.ErrorDetails -and $_.ErrorDetails.Message) {
            $text = $_.ErrorDetails.Message
        } else {
            $stream = $resp.GetResponseStream()
            if ($null -ne $stream) {
                $reader = New-Object System.IO.StreamReader($stream)
                $text = $reader.ReadToEnd()
                $reader.Close()
            }
        }
    }

    if ($Expect -notcontains $status) {
        throw "Expected HTTP $($Expect -join ' or ') for $Method $Path but got $status. Body: $text"
    }
    if ($text) { return $text | ConvertFrom-Json }
    return $null
}

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw "Check failed: $Message" }
}

function Write-Step {
    param([string]$Message)
    Write-Host "  ok  $Message" -ForegroundColor Green
}

try {
    Write-Host "BlanketRun smoke test against $ApiUrl"

    # 1. Health
    $health = Invoke-Api -Method GET -Path '/health'
    Assert-True ($health.status -eq 'ok') 'GET /health returns ok'
    Write-Step 'GET /health'

    # 2. Donation
    $donationRes = Invoke-Api -Method POST -Path '/donations' -Expect @(201) -Body @{
        itemType        = 'blanket'
        quantity        = 10
        condition       = 'new'
        collectionPoint = 'Smoke Test Library'
        donorName       = 'Smoke Test Donor'
        notes           = 'Created by smoke-test.ps1'
    }
    $donation = $donationRes.donation
    Assert-True ($donation.available -eq 10) 'new donation has 10 available'
    Write-Step "POST /donations (id $($donation.id))"

    # 3. Shelter request
    $requestRes = Invoke-Api -Method POST -Path '/requests' -Expect @(201) -Body @{
        shelterName  = 'Smoke Test Shelter'
        location     = 'Smoke Test Lane'
        contactName  = 'Smoke Tester'
        contactEmail = 'smoke@example.org'
        priority     = 'high'
        items        = @(@{ itemType = 'blanket'; quantity = 6 })
    }
    $request = $requestRes.request
    Assert-True ($request.status -eq 'pending') 'new request is pending'
    Assert-True ($null -eq $request.contactEmail) 'request response hides contact email'
    Write-Step "POST /requests (id $($request.id))"

    # 4. Approval reserves stock (oldest active donation first, so check totals, not one listing)
    $before = (Invoke-Api -Method GET -Path '/donations').summary
    $approvedRes = Invoke-Api -Method PATCH -Path "/requests/$($request.id)" -Body @{ status = 'approved' }
    Assert-True ($approvedRes.request.status -eq 'approved') 'request is approved'
    $afterApproval = (Invoke-Api -Method GET -Path '/donations').summary
    Assert-True ($afterApproval.itemsReserved -eq $before.itemsReserved + 6) 'approval reserved 6 blankets'
    Assert-True ($afterApproval.itemsAvailable -eq $before.itemsAvailable - 6) 'approval removed 6 blankets from available stock'
    Write-Step 'PATCH /requests/{id} approve (6 blankets moved from available to reserved)'

    # 5. Delivery created from the reservation
    $deliveryRes = Invoke-Api -Method POST -Path '/deliveries' -Expect @(201) -Body @{
        requestId = $request.id
        notes     = 'Smoke test delivery'
    }
    $delivery = $deliveryRes.delivery
    Assert-True ($delivery.status -eq 'available') 'new delivery is available'
    Assert-True ($delivery.items[0].quantity -eq 6) 'delivery carries 6 blankets'
    Write-Step "POST /deliveries (id $($delivery.id))"

    # 6. First volunteer claims
    $claimRes = Invoke-Api -Method POST -Path "/deliveries/$($delivery.id)/claim" -Body @{
        volunteerName    = 'Maya Chen'
        volunteerContact = 'maya@example.org'
    }
    $claimToken = $claimRes.claimToken
    Assert-True ($claimRes.delivery.status -eq 'claimed') 'delivery is claimed'
    Assert-True ($claimRes.delivery.claimedBy.name -eq 'Maya Chen') 'claimedBy shows the volunteer name'
    Assert-True (-not [string]::IsNullOrWhiteSpace($claimToken)) 'claim returns a private claim token'
    Write-Step 'POST /deliveries/{id}/claim (Maya Chen)'

    # 7. Duplicate claim is blocked by the conditional write
    $duplicate = Invoke-Api -Method POST -Path "/deliveries/$($delivery.id)/claim" -Expect @(409) -Body @{
        volunteerName = 'Sam Patel'
    }
    Assert-True ($duplicate.error.code -eq 'DELIVERY_ALREADY_CLAIMED') 'second claim returns DELIVERY_ALREADY_CLAIMED'
    Write-Step 'POST /deliveries/{id}/claim again -> 409 DELIVERY_ALREADY_CLAIMED (duplicate claim blocked)'

    # 8. Status flow cannot be skipped
    $skipped = Invoke-Api -Method PATCH -Path "/deliveries/$($delivery.id)/status" -Expect @(409) -Body @{
        status        = 'in_transit'
        volunteerName = 'Maya Chen'
        claimToken    = $claimToken
    }
    Assert-True ($skipped.error.code -eq 'INVALID_STATUS_TRANSITION') 'skipping picked_up is rejected'
    Write-Step 'PATCH /deliveries/{id}/status skip step -> 409 INVALID_STATUS_TRANSITION'

    # 9. Complete the delivery
    foreach ($status in @('picked_up', 'in_transit', 'delivered')) {
        $step = Invoke-Api -Method PATCH -Path "/deliveries/$($delivery.id)/status" -Body @{
            status        = $status
            volunteerName = 'Maya Chen'
            claimToken    = $claimToken
        }
        Assert-True ($step.delivery.status -eq $status) "delivery moved to $status"
    }
    Write-Step 'PATCH /deliveries/{id}/status -> picked_up -> in_transit -> delivered'

    # 10. Stock and request totals
    $finalSummary = (Invoke-Api -Method GET -Path '/donations').summary
    Assert-True ($finalSummary.itemsReserved -eq $before.itemsReserved) 'reserved stock is back to the starting value'
    Assert-True ($finalSummary.itemsDelivered -eq $before.itemsDelivered + 6) 'delivered stock grew by 6 blankets'

    $requests = (Invoke-Api -Method GET -Path '/requests').requests
    $finalRequest = $requests | Where-Object { $_.id -eq $request.id }
    Assert-True ($finalRequest.status -eq 'fulfilled') 'request is fulfilled'
    Write-Step 'stock totals moved 6 blankets from reserved to delivered; request is fulfilled'

    # 11. Dashboard stats
    $stats = Invoke-Api -Method GET -Path '/dashboard/stats'
    Assert-True ($stats.totals.itemsDelivered -ge 6) 'stats itemsDelivered is at least 6'
    Assert-True ($stats.totals.deliveriesCompleted -ge 1) 'stats deliveriesCompleted is at least 1'
    Assert-True ($stats.totals.requestsFulfilled -ge 1) 'stats requestsFulfilled is at least 1'
    Write-Step 'GET /dashboard/stats'

    Write-Host ''
    Write-Host "Smoke test passed." -ForegroundColor Green
    Write-Host "Created records (safe to delete or ignore): donation $($donation.id), request $($request.id), delivery $($delivery.id)."
    exit 0
} catch {
    Write-Host ''
    Write-Host "Smoke test FAILED: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
