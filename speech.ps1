# SpeakFlow. Read ONE in-memory WAV. Never open a microphone or a network service.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$rec=$null
$mem=$null
$stage='LOAD'
$subscribed=$false
try {
    Add-Type -AssemblyName System.Speech
    $req=[Console]::In.ReadToEnd() | ConvertFrom-Json
    $culture=if ($req.lang -eq 'zh') {'zh-CN'} else {'en-US'}
    $stage='ENGINE'
    $found=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -eq $culture })
    if ($found.Count -eq 0) { [Console]::Error.Write('SF_MISSING'); exit 2 }
    $rec=[System.Speech.Recognition.SpeechRecognitionEngine]::new($found[0])
    $stage='GRAMMAR'
    $rec.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    if ($req.bank.Count -gt 0) {
        $choices=[System.Speech.Recognition.Choices]::new([string[]]$req.bank)
        $grammar=[System.Speech.Recognition.GrammarBuilder]::new()
        $grammar.Culture=$rec.RecognizerInfo.Culture
        $grammar.Append($choices)
        $rec.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
    }
    $stage='WAVE'
    $mem=[IO.MemoryStream]::new([Convert]::FromBase64String($req.wave))
    $rec.SetInputToWaveStream($mem)
    $parts=[Collections.Generic.List[string]]::new()
    # SAPI may detach the input at EOF. Never issue a second Recognize on this stream.
    if ($req.probe -or $req.bank.Count -gt 0 -or $mem.Length -le 128044) {
        $stage='ONCE'
        $result=$rec.Recognize()
        if ($null -ne $result -and $result.Confidence -ge 0.35) { $parts.Add($result.Text) }
    } else {
        # Receive all phrases in a single recognition session. No scriptblocks run on SAPI threads.
        $stage='EVENTS'
        $subscribed=$true
        Register-ObjectEvent -InputObject $rec -EventName SpeechRecognized -SourceIdentifier SFText | Out-Null
        Register-ObjectEvent -InputObject $rec -EventName RecognizeCompleted -SourceIdentifier SFDone | Out-Null
        $stage='MULTI'
        $rec.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
        $completed=Wait-Event -SourceIdentifier SFDone -Timeout 15
        if ($null -eq $completed) { $stage='TIMEOUT'; throw 'deadline' }
        if ($completed.SourceEventArgs.Error) { throw $completed.SourceEventArgs.Error }
        # Wait-Event does not guarantee FIFO if several events are pending.
        # Collect once at EOF and keep the order in which the phrases were queued.
        $hits=@(Get-Event | Where-Object { $_.SourceIdentifier -eq 'SFText' } | Sort-Object -Property EventIdentifier)
        foreach ($hit in $hits) {
            $result=$hit.SourceEventArgs.Result
            if ($null -ne $result -and $result.Confidence -ge 0.35) { $parts.Add($result.Text) }
        }
    }
    $stage='OUTPUT'
    if ($req.probe) { [Console]::Write('READY') }
    else { [Console]::Write([string]($parts -join ' ')) }
} catch {
    $ex=$_.Exception.GetBaseException()
    [Console]::Error.Write(('SF_{0} {1} 0x{2:X8}' -f $stage,$ex.GetType().Name,$ex.HResult))
    exit 3
} finally {
    if ($subscribed) {
        Unregister-Event -SourceIdentifier SFText -ErrorAction SilentlyContinue
        Unregister-Event -SourceIdentifier SFDone -ErrorAction SilentlyContinue
    }
    if ($rec) { $rec.Dispose() }
    if ($mem) { $mem.Dispose() }
}
