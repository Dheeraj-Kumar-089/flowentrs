param(
  [string] $InstanceId,
  [string] $StackName = 'flowent-portfolio-wake',
  [string] $ArtifactBucket = 'flowent-frontend'
)

$ErrorActionPreference = 'Stop'
if ($InstanceId -notmatch '^i-[0-9a-f]{8,17}$') {
  throw 'Pass the dedicated demo EC2 instance ID with -InstanceId.'
}

$template = Join-Path $PSScriptRoot 'wake/template.yml'
$packaged = Join-Path $PSScriptRoot 'wake/packaged.yml'
aws cloudformation package --template-file $template --s3-bucket $ArtifactBucket --output-template-file $packaged --region ap-south-1
if ($LASTEXITCODE -ne 0) { throw 'Packaging the wake stack failed.' }

aws cloudformation deploy --template-file $packaged --stack-name $StackName --region ap-south-1 --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --parameter-overrides "InstanceId=$InstanceId" 'SiteOrigin=https://www.projectrs.me' --no-fail-on-empty-changeset
if ($LASTEXITCODE -ne 0) { throw 'Deploying the wake stack failed.' }

aws cloudformation describe-stacks --stack-name $StackName --region ap-south-1 --query 'Stacks[0].Outputs[?OutputKey==`WakeApiUrl`].OutputValue' --output text
