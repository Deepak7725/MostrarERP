<#
Uploads Mostrar's prop 3D models (.glb) and product photos to a running ERP, matched by name and height.

    .\tools\props\upload-props.ps1 -Url https://mostrar-erp-test.onrender.com -Login owner@example.com                           # shows the matches only
    .\tools\props\upload-props.ps1 -Url https://mostrar-erp-test.onrender.com -Login owner@example.com -CreateMissing             # also shows what it would add
    .\tools\props\upload-props.ps1 -Url https://mostrar-erp-test.onrender.com -Login owner@example.com -CreateMissing -Upload     # adds, then uploads

It asks for the password (never stored). A model goes to the prop whose product name matches the file name
("J1 NECK NEW 23,27,34 - 2 - H270mm.glb": an exact name first, else most shared words) and whose height is within 5%
of the file's H...mm; one file per size, the nearest. A photo ("WORLD CUP.jpeg") becomes the main photo of the matching product.
-CreateMissing first adds what a model has no size for: a new size on the matching product, or a new product (named as
the file, code MP-..., price 0, category/unit/HSN/GST copied from an existing prop's product), and a prop for each new
size. Length and depth come from the convert-report.md next to the models. For a test site: fill in prices later.
Unmatched files are listed, not sent. Needs the Owner (Design library and Products rights).
#>
param(
    [Parameter(Mandatory)][string]$Url,
    [Parameter(Mandatory)][string]$Login,
    [string[]]$Folders = @((Join-Path $PSScriptRoot '..\..\inputs\from-mostrar')),
    [switch]$CreateMissing,
    [switch]$Upload
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$Url = $Url.TrimEnd('/')
$Tolerance = 0.05

$handler = New-Object System.Net.Http.HttpClientHandler
$handler.CookieContainer = New-Object System.Net.CookieContainer
$http = New-Object System.Net.Http.HttpClient($handler)
$http.Timeout = [TimeSpan]::FromMinutes(5)

function Send-Request([string]$Method, [string]$Path, $Content) {
    $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::new($Method), "$Url$Path")
    if ($Content) { $req.Content = $Content }
    $res = $http.SendAsync($req).Result
    $text = $res.Content.ReadAsStringAsync().Result
    if (-not $res.IsSuccessStatusCode) { throw "$Method $Path -> $([int]$res.StatusCode) $text" }
    if ($text) { $out = $text | ConvertFrom-Json; return $out } # return unrolls a list, so callers can pipe it
}
function Send-Json([string]$Method, [string]$Path, $Body) {
    $content = if ($null -ne $Body) { New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Depth 6 -Compress), [Text.Encoding]::UTF8, 'application/json') }
    Send-Request $Method $Path $content
}
function Send-File([string]$Method, [string]$Path, [string]$File) {
    $form = New-Object System.Net.Http.MultipartFormDataContent
    $form.Add([System.Net.Http.ByteArrayContent]::new([IO.File]::ReadAllBytes($File)), 'file', [IO.Path]::GetFileName($File))
    Send-Request $Method $Path $form
}

# Words of a name. Size lists like "23,27,34" are left out; size codes like "4_4" or "9.5_9" stay (they tell props apart).
function Get-Words([string]$Text) {
    @(($Text.ToLower() -replace '[^a-z0-9_.,]+', ' ').Split(' ', [StringSplitOptions]::RemoveEmptyEntries) |
        Where-Object { $_ -match '[a-z_]' } | ForEach-Object { $_.Trim('.,') })
}
function Get-Key([string]$Text) { (Get-Words $Text) -join ' ' }
# Share of the shorter name's words found in the other name (1 = every word).
function Get-Score([string[]]$A, [string[]]$B) {
    if (-not $A.Count -or -not $B.Count) { return 0 }
    $short, $long = if ($A.Count -le $B.Count) { $A, $B } else { $B, $A }
    @($short | Where-Object { $long -contains $_ }).Count / $short.Count
}
# The product for a file's name: the same name, else the one sharing most words (0.6 or more), from $Products.
function Find-Product([string]$Base, $Products) {
    $key = Get-Key $Base
    $exact = $Products | Where-Object { (Get-Key $_.productName) -eq $key } | Select-Object -First 1
    if ($exact) { return $exact }
    # The first word with letters must agree ("EARRING SQ 5_5" is not "Pentant Sq 5_5").
    $words = @(Get-Words $Base | Select-Object -Unique)
    $first = $words | Where-Object { $_ -match '[a-z]' } | Select-Object -First 1
    $best = $Products | Where-Object { (Get-Words $_.productName | Where-Object { $_ -match '[a-z]' } | Select-Object -First 1) -eq $first } |
        ForEach-Object { [pscustomobject]@{ P = $_; S = (Get-Score $words @(Get-Words "$($_.productName) $($_.productCode)" | Select-Object -Unique)) } } |
        Sort-Object S -Descending | Select-Object -First 1
    if ($best -and $best.S -ge 0.6) { $best.P }
}
function Get-Base($File) { ($File.BaseName -split ' - ')[0].Trim() }
# A product name from a file name: the size list is left out, a leading model number stays ("1052 SITTING BUST 15,18" -> "1052 Sitting Bust").
function Get-Name([string]$Base) {
    $t = @($Base.Split(' ', [StringSplitOptions]::RemoveEmptyEntries))
    $keep = for ($i = 0; $i -lt $t.Count; $i++) { if ($i -eq 0 -or $t[$i] -notmatch '^[\d,.]+$') { $t[$i] } }
    (Get-Culture).TextInfo.ToTitleCase((($keep -join ' ').ToLower()))
}
function Get-Height($File) { if ($File.BaseName -match 'H(\d+)mm') { [int]$Matches[1] } else { 0 } }
function Test-Near([int]$A, [int]$B) { $A -gt 0 -and $B -gt 0 -and [math]::Abs($A - $B) -le $Tolerance * $B }

$plain = $env:MOSTRAR_PASSWORD # for unattended test runs only; normally the script asks
if (-not $plain) {
    $secure = Read-Host "Password for $Login" -AsSecureString
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
Send-Json 'POST' '/api/auth/sign-in' @{ login = $Login; password = $plain; keepSignedIn = $false } | Out-Null
$plain = $null
Write-Host "Signed in to $Url" -ForegroundColor Green

$files = foreach ($f in $Folders) { Get-ChildItem -Path $f -Recurse -File | Where-Object { $_.Extension -in '.glb', '.jpg', '.jpeg', '.png', '.webp' -and $_.Name -notlike '_*' } }
$models = @($files | Where-Object Extension -eq '.glb')
$props = @((Send-Json 'GET' '/api/design/library').props)
Write-Host "$($props.Count) props in the Design library"

# ----- Add what is missing -----
if ($CreateMissing) {
    # H x L x D mm per model file, from the Blender conversion report(s).
    $sizes = @{}
    foreach ($report in ($Folders | ForEach-Object { Get-ChildItem -Path $_ -Recurse -Filter convert-report.md })) {
        foreach ($line in Get-Content $report.FullName) {
            if ($line -match '^\|\s*(.+?\.glb)\s*\|\s*(\d+)\D+?(\d+)\D+?(\d+)\s*\|\s*([\d,]+)') { $sizes[$Matches[1]] = @([int]$Matches[2], [int]$Matches[3], [int]$Matches[4], [int]($Matches[5] -replace ',', '')) }
        }
    }
    $types = @(Send-Json 'GET' '/api/settings/lists/PropType/items' | Where-Object isActive)
    # A model with almost no triangles is a failed conversion (an empty box): left out.
    $broken = @($models | Where-Object { $s = $sizes[$_.Name]; $s -and $s[3] -lt 100 })
    if ($broken.Count) { Write-Host "Left out, broken model file: $(($broken | ForEach-Object Name) -join ', ')" -ForegroundColor Yellow }
    $models = @($models | Where-Object { $broken -notcontains $_ })
    $files = @($files | Where-Object { $broken -notcontains $_ })
    function Get-PropType([string]$Base) {
        $w = Get-Words $Base
        $want = if ($w | Where-Object { $_ -match 'neck|bust|ch?ocker|choker|pentant|pendant' }) { '^necklace$' }
            elseif ($w | Where-Object { $_ -match '^(earring|er|jumka)$' }) { '^earring$' }
            elseif ($w -contains 'bangle') { '^bangle$' }
            elseif ($w -contains 'bracelet') { '^bracelet$' }
            elseif ($w | Where-Object { $_ -match '^ring$' }) { '^ring$' }
            else { '^other$' }
        $t = if ($want) { $types | Where-Object { $_.name -match $want } | Select-Object -First 1 }
        if (-not $t) { $t = $types | Select-Object -First 1 }
        $t
    }
    $template = if ($props.Count) { Send-Json 'GET' "/api/products/$($props[0].productId)" }
    if (-not $template) { throw 'No prop in the Design library to copy the category, unit, HSN and GST from. Add one prop by hand first.' }
    $existing = @($props | Group-Object productId | ForEach-Object { $_.Group[0] })
    $codes = @($props | ForEach-Object productCode)
    $made = @()   # products this run adds, matched by exact name only
    $todo = foreach ($group in ($models | Group-Object { Get-Base $_ })) {
        $product = $made | Where-Object { (Get-Key $_.productName) -eq (Get-Key $group.Name) } | Select-Object -First 1
        if (-not $product) { $product = Find-Product $group.Name $existing }
        $have = @($props | Where-Object { $product -and $_.productId -eq $product.productId } | ForEach-Object heightMm)
        $new = @($group.Group | Where-Object { $h = Get-Height $_; $h -gt 0 -and -not ($have | Where-Object { Test-Near $h $_ }) })
        if (-not $new.Count) { continue }
        $variants = foreach ($m in $new) {
            $h = Get-Height $m; $s = $sizes[$m.Name]
            @{ id = $null; label = ('H {0:0.#} cm' -f ($h / 10)); lengthMm = $(if ($s) { $s[1] } else { $null }); widthMm = $(if ($s) { $s[2] } else { $null }); heightMm = $h; salePrice = 0; costPrice = $null; isActive = $true }
        }
        if (-not $product) {
            $code = 'MP-' + (((Get-Name $group.Name).ToUpper() -replace '[^A-Z0-9]+', '-').Trim('-'))
            if ($code.Length -gt 30) { $code = $code.Substring(0, 30).Trim('-') }
            $n = 2; $c = $code; while ($codes -contains $c) { $c = "$($code.Substring(0, [math]::Min($code.Length, 27)))-$n"; $n++ }
            $codes += $c
            $name = Get-Name $group.Name
            $product = [pscustomobject]@{ productId = $null; productCode = $c; productName = $name }
            $made += $product
        }
        [pscustomobject]@{ Product = $product; Variants = @($variants); Type = (Get-PropType $group.Name) }
    }
    Write-Host "`nTo add:" -ForegroundColor Cyan
    $todo | ForEach-Object { [pscustomobject]@{ Product = "$($_.Product.productCode) $($_.Product.productName)$(if (-not $_.Product.productId) { ' (new product)' })"; Sizes = ($_.Variants | ForEach-Object { "$($_.label) ($($_.lengthMm) x $($_.widthMm) x $($_.heightMm))" }) -join ', '; PropType = $_.Type.name } } |
        Format-Table -AutoSize | Out-String -Width 220 | Write-Host
    if ($Upload) {
        foreach ($t in $todo) {
            try {
                if ($t.Product.productId) {
                    $p = Send-Json 'GET' "/api/products/$($t.Product.productId)"
                    $keep = @($p.variants | ForEach-Object { @{ id = $_.id; label = $_.label; lengthMm = $_.lengthMm; widthMm = $_.widthMm; heightMm = $_.heightMm; salePrice = $_.salePrice; costPrice = $_.costPrice; isActive = $_.isActive } })
                    $saved = Send-Json 'PUT' "/api/products/$($p.id)" @{ code = $p.code; name = $p.name; categoryId = $p.categoryId; modelId = $p.modelId; unitId = $p.unitId; hsnCodeId = $p.hsnCodeId; taxRateId = $p.taxRateId; description = $p.description; finishIds = @($p.finishIds); colourIds = @($p.colourIds); isActive = $p.isActive; variants = @($keep + $t.Variants); version = $p.version }
                } else {
                    $saved = Send-Json 'POST' '/api/products' @{ code = $t.Product.productCode; name = $t.Product.productName; categoryId = $template.categoryId; modelId = $null; unitId = $template.unitId; hsnCodeId = $template.hsnCodeId; taxRateId = $template.taxRateId; description = 'Added from the 3D model files; price to fill in.'; finishIds = @(); colourIds = @(); isActive = $true; variants = $t.Variants; version = $null }
                }
                foreach ($v in ($saved.variants | Where-Object { $label = $_.label; $t.Variants | Where-Object { $_.label -eq $label } })) {
                    Send-Json 'POST' '/api/design/props' @{ variantId = $v.id; propTypeId = $t.Type.id; defaultPerUnit = $null; isActive = $true; version = $null } | Out-Null
                }
                Write-Host "added $($saved.code) $($saved.name): $(($t.Variants | ForEach-Object label) -join ', ')"
            } catch { Write-Host "FAIL  adding $($t.Product.productName): $($_.Exception.Message)" -ForegroundColor Red }
        }
        $props = @((Send-Json 'GET' '/api/design/library').props)
        Write-Host "$($props.Count) props in the Design library now"
    }
}

# ----- Match the files -----
$products = @($props | Group-Object productId | ForEach-Object { $_.Group[0] })
$plan = foreach ($file in $files) {
    $isModel = $file.Extension -eq '.glb'
    $product = Find-Product (Get-Base $file) $products
    $target = $null
    if ($product) {
        if ($isModel) {
            $h = Get-Height $file
            $target = $props | Where-Object { $_.productId -eq $product.productId -and (Test-Near $h $_.heightMm) } | Sort-Object { [math]::Abs($_.heightMm - $h) } | Select-Object -First 1
        } else { $target = $product }
    }
    [pscustomobject]@{ Kind = $(if ($isModel) { 'Model' } else { 'Photo' }); File = $file.Name; Height = $(if ($isModel) { Get-Height $file } else { 0 }); Target = $target; Path = $file.FullName }
}
# One model per size: the file nearest its height.
foreach ($dup in ($plan | Where-Object { $_.Kind -eq 'Model' -and $_.Target } | Group-Object { $_.Target.id } | Where-Object Count -gt 1)) {
    $dup.Group | Sort-Object { [math]::Abs($_.Height - $_.Target.heightMm) } | Select-Object -Skip 1 | ForEach-Object { $_.Target = $null }
}
$plan | Sort-Object Kind, File | ForEach-Object {
    $to = if (-not $_.Target) { '(no match)' } elseif ($_.Kind -eq 'Model') { "$($_.Target.productCode) $($_.Target.productName) $($_.Target.variantLabel)" } else { "$($_.Target.productCode) $($_.Target.productName)" }
    [pscustomobject]@{ Kind = $_.Kind; File = $_.File; To = $to }
} | Format-Table -AutoSize | Out-String -Width 220 | Write-Host

$ready = @($plan | Where-Object Target)
Write-Host "$($ready.Count) of $(@($plan).Count) files matched."
if (-not $Upload) { Write-Host 'Nothing sent. Check the lists, then run again with -Upload.' -ForegroundColor Yellow; return }

# A photo over 2 MB is sent as a 1600 px JPEG on white (the ERP refuses files over its size setting); the original stays as it is.
function Get-SmallPhoto([string]$Path) {
    if ((Get-Item $Path).Length -le 2MB) { return $Path }
    Add-Type -AssemblyName System.Drawing
    $img = [Drawing.Image]::FromFile($Path)
    try {
        $k = [math]::Min(1.0, 1600.0 / [math]::Max($img.Width, $img.Height))
        $bmp = [Drawing.Bitmap]::new([int][math]::Round($img.Width * $k), [int][math]::Round($img.Height * $k))
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.Clear([Drawing.Color]::White); $g.InterpolationMode = 'HighQualityBicubic'
        $g.DrawImage($img, 0, 0, $bmp.Width, $bmp.Height); $g.Dispose()
        $out = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetFileNameWithoutExtension($Path) + '.jpg')
        $bmp.Save($out, [Drawing.Imaging.ImageFormat]::Jpeg); $bmp.Dispose()
        $out
    } finally { $img.Dispose() }
}

$failed = 0
foreach ($p in $ready) {
    try {
        if ($p.Kind -eq 'Model') {
            $dto = Send-File 'PUT' "/api/design/props/$($p.Target.id)/model" $p.Path
            Write-Host "ok    $($p.File) -> $($p.Target.productName) $($p.Target.variantLabel)$(if ($dto.sizeWarning) { "  ($($dto.sizeWarning))" })"
        } else {
            $att = Send-File 'POST' "/api/records/product/$($p.Target.productId)/attachments" (Get-SmallPhoto $p.Path)
            Send-Json 'PUT' "/api/products/$($p.Target.productId)/main-photo" @{ attachmentId = $att.id } | Out-Null
            Write-Host "ok    $($p.File) -> $($p.Target.productName) (main photo)"
        }
    } catch {
        $failed++
        Write-Host "FAIL  $($p.File): $($_.Exception.Message)" -ForegroundColor Red
    }
}
Write-Host "Done: $($ready.Count - $failed) sent, $failed failed." -ForegroundColor $(if ($failed) { 'Red' } else { 'Green' })
