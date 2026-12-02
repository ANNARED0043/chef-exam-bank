param(
    [string]$SourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
    [string]$OutputFile = (Join-Path $PSScriptRoot '..\data\questions.json')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-DocumentParagraphs {
    param([string]$Path)

    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $entry = $zip.GetEntry('word/document.xml')
        if (-not $entry) { throw "找不到 word/document.xml：$Path" }
        $reader = [System.IO.StreamReader]::new($entry.Open())
        try { [xml]$xml = $reader.ReadToEnd() } finally { $reader.Dispose() }
        $ns = [System.Xml.XmlNamespaceManager]::new($xml.NameTable)
        $ns.AddNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main')
        foreach ($paragraph in $xml.SelectNodes('//w:body//w:p', $ns)) {
            $text = (($paragraph.SelectNodes('.//w:t', $ns) | ForEach-Object { $_.'#text' }) -join '').Trim()
            if ($text) { $text }
        }
    }
    finally { $zip.Dispose() }
}

function Get-Category {
    param([string]$Text)

    if ($Text -match '道德|职业|从业|公德|爱岗|社会主义|集体利益|个人利益|服务意识') { return '职业素养' }
    if ($Text -match '营养|维生素|蛋白质|脂肪|碳水|食品卫生|食物中毒|中毒|污染|细菌|霉菌|毒素|消毒|卫生') { return '食品安全与营养' }
    if ($Text -match '设备|机器|机械|电器|电热|蒸箱|炸炉|压面机|和面机|搅拌机|打蛋机|烤箱|工具|刀具|安全事故|触电|防火') { return '设备与安全' }
    if ($Text -match '蒸制|煮制|炸制|烘烤|烤制|烙制|煎制|成熟方法|成熟工艺|火候|油温|水温') { return '成熟工艺' }
    if ($Text -match '面坯|和面|揉面|搓条|下剂|制皮|擀|包制|卷|叠|捏|按|抻|成形|馅心|馅料|饧发|发酵|膨松') { return '面坯与成形' }
    if ($Text -match '面粉|小麦|籼米|粳米|糯米|大米|小米|玉米|杂粮|淀粉|油脂|食糖|白糖|食盐|原料|酵母') { return '原料知识' }
    return '面点品种与制作'
}

function Normalize-Key {
    param([string]$Text)
    return (($Text -replace '[\s　]+', '') -replace '[，,。．.!！?？:：;；“”"''（）()\[\]【】]', '').ToLowerInvariant()
}

$rawQuestions = [System.Collections.Generic.List[object]]::new()
$docxFiles = Get-ChildItem -LiteralPath $SourceRoot -Recurse -File -Filter '*.docx' |
    Where-Object { $_.Name -notlike '~$*' } |
    Sort-Object FullName

foreach ($file in $docxFiles) {
    $current = $null
    foreach ($line in @(Get-DocumentParagraphs -Path $file.FullName)) {
        if ($line -match '^\s*(\d+)\s*[\.、．]\s*【(单选题|判断题)】\s*(.*)$') {
            if ($current) { $rawQuestions.Add([pscustomobject]$current) }
            $current = [ordered]@{
                sourceNumber = [int]$Matches[1]
                type = if ($Matches[2] -eq '单选题') { 'single' } else { 'judge' }
                question = $Matches[3].Trim()
                options = [ordered]@{}
                answer = ''
                explanation = ''
                source = $file.BaseName
            }
            continue
        }
        if (-not $current) { continue }
        if ($line -match '^([A-H])\s*[、\.．:：]\s*(.*)$') {
            $current.options[$Matches[1]] = $Matches[2].Trim()
            continue
        }
        if ($line -match '^答案\s*[：:]\s*(.*)$') {
            $current.answer = $Matches[1].Trim()
            continue
        }
        if ($line -match '^解析\s*[：:]\s*(.*)$') {
            $value = $Matches[1].Trim()
            $current.explanation = if ($value -eq '无') { '' } else { $value }
            continue
        }
        if (-not $current.answer) {
            if ($current.options.Count -gt 0) {
                $lastKey = @($current.options.Keys)[-1]
                $current.options[$lastKey] = ($current.options[$lastKey] + $line).Trim()
            }
            else { $current.question = ($current.question + $line).Trim() }
        }
        elseif ($line -ne '无') { $current.explanation = ($current.explanation + $line).Trim() }
    }
    if ($current) { $rawQuestions.Add([pscustomobject]$current) }
}

$deduped = [ordered]@{}
foreach ($raw in $rawQuestions) {
    if ($raw.type -eq 'judge') {
        $options = @(
            [pscustomobject]@{ key = 'T'; text = '正确' },
            [pscustomobject]@{ key = 'F'; text = '错误' }
        )
        $answer = if ($raw.answer -match '^(对|正确|T|√)$') { 'T' } else { 'F' }
    }
    else {
        # 个别原卷把 C、D 两项写在同一段且缺少 D 后的顿号。
        if (-not $raw.options.Contains('D') -and $raw.options.Contains('C') -and $raw.options['C'] -match '^(.+?)D[、,，\.．:：\s]*(.+)$') {
            $raw.options['C'] = $Matches[1].Trim()
            $raw.options['D'] = $Matches[2].Trim()
        }
        $options = @($raw.options.GetEnumerator() | ForEach-Object { [pscustomobject]@{ key = $_.Key; text = $_.Value } })
        $answer = $raw.answer.Trim().ToUpperInvariant()
    }

    $key = "$(Normalize-Key $raw.question)|$($raw.type)|$answer"
    if ($deduped.Contains($key)) {
        if ($deduped[$key].sources -notcontains $raw.source) { $deduped[$key].sources += $raw.source }
        continue
    }

    $deduped[$key] = [pscustomobject]@{
        id = ''
        type = $raw.type
        category = Get-Category -Text $raw.question
        question = $raw.question
        options = $options
        answer = $answer
        explanation = $raw.explanation
        sources = @($raw.source)
    }
}

$index = 0
$questions = @($deduped.Values | ForEach-Object {
    $index++
    $_.id = 'q' + $index.ToString('D4')
    $_
})

$categories = @($questions | Group-Object category | Sort-Object Name | ForEach-Object {
    [pscustomobject]@{ name = $_.Name; count = $_.Count }
})
$types = [pscustomobject]@{
    single = @($questions | Where-Object type -eq 'single').Count
    judge = @($questions | Where-Object type -eq 'judge').Count
}
$payload = [ordered]@{
    meta = [ordered]@{
        title = '初级中式面点师题库'
        generatedAt = (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz')
        sourceFiles = $docxFiles.Count
        rawCount = $rawQuestions.Count
        questionCount = $questions.Count
        duplicateCount = $rawQuestions.Count - $questions.Count
        types = $types
        categories = $categories
    }
    questions = $questions
}

$outputDirectory = Split-Path -Parent $OutputFile
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$payload | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutputFile -Encoding utf8
$javascriptFile = [System.IO.Path]::ChangeExtension($OutputFile, '.js')
$json = $payload | ConvertTo-Json -Depth 8 -Compress
"window.EXAM_DB = $json;" | Set-Content -LiteralPath $javascriptFile -Encoding utf8
Write-Output "已读取 $($docxFiles.Count) 个 DOCX，提取 $($rawQuestions.Count) 道，去重后 $($questions.Count) 道。"
Write-Output "题库：$OutputFile"
