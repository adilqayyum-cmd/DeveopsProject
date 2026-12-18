param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"
$Project = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

docker image inspect stockflow-ansible:local *> $null
if ($LASTEXITCODE -ne 0) {
    docker build -t stockflow-ansible:local $PSScriptRoot
}

$runArgs = @(
    "run", "--rm",
    "-v", "${Project}:/work",
    "-w", "/work/ansible",
    "stockflow-ansible:local",
    "ansible-playbook", "-i", "inventory.ini", "site.yml"
)
if (Test-Path (Join-Path $Project ".tools\ansible-vars.yml")) {
    $runArgs += @("-e", "@/work/.tools/ansible-vars.yml")
}
if ($ExtraArgs) {
    $runArgs += $ExtraArgs
}
docker @runArgs
