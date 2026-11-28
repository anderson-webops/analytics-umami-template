#!/bin/bash
set -euo pipefail
umask 077
export PATH=/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
export GIT_TERMINAL_PROMPT=0

sites='/Volumes/Storage/General Storage/Sites'
installed="$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-builder-v1"
signer="$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-v1"
program=$(cd "$(dirname "$0")" && pwd -P)
node=/opt/homebrew/opt/node@26/bin/node
[[ "$program" = "$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-release-v1" ]]
[[ "$(realpath "$HOME/Sites")" = "$sites" ]]
site="${1:?Site directory required}"
tag="${2:?Annotated release tag required}"
[[ "$site" =~ ^[a-z0-9][a-z0-9.-]+$ && "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
repo="$sites/$site"
[[ "$(git -C "$repo" rev-parse --show-toplevel)" = "$repo" ]]
github="anderson-webops/$site"
[[ "$(git -C "$repo" remote get-url origin)" = "git@github.com:$github.git" ]]

source "$installed/deploy/mac-build/storage-env.sh"
if [[ "$#" = 2 ]]; then
  exec /usr/bin/lockf -k -t 0 "$ANDERSON_BUILDER_EXCHANGE/locks/release.lock" /bin/bash "$0" "$site" "$tag" --locked
fi
[[ "$#" = 3 && "$3" = --locked ]]
[[ "$(df -Pk "$sites" | awk 'NR==2 {print $4}')" -ge 24641536 ]]
main=$(gh api "repos/$github/git/ref/heads/main" --jq .object.sha)
tag_info=$(gh api "repos/$github/git/ref/tags/$tag")
tag_object=$(jq -er '.object | select(.type == "tag") | .sha' <<<"$tag_info")
[[ "$main" =~ ^[a-f0-9]{40}$ && "$tag_object" =~ ^[a-f0-9]{40}$ ]]
gh api "repos/$github/git/tags/$tag_object" | jq -e --arg main "$main" --arg tag "$tag" \
  '.tag == $tag and .object.type == "commit" and .object.sha == $main' >/dev/null
[[ ! -e "$signer/releases/$site/$tag" && ! -e "$signer/approvals/$site-$main.json" ]]
gh api --paginate --slurp "repos/$github/releases?per_page=100" | jq -e --arg tag "$tag" \
  'flatten | map(select(.tag_name == $tag)) | length == 0 or (length == 1 and .[0].draft and (.[0].assets|length)==0)' >/dev/null
git -C "$repo" -c credential.helper= \
  -c 'credential.helper=!/opt/homebrew/bin/gh auth git-credential' \
  -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=60 \
  fetch --no-tags "https://github.com/$github.git" refs/heads/main:refs/remotes/origin/main "refs/tags/$tag:refs/tags/$tag"
[[ "$(git -C "$repo" rev-parse "refs/tags/$tag")" = "$tag_object" ]]
[[ "$(git -C "$repo" rev-parse refs/remotes/origin/main)" = "$main" ]]
work_rel=".ai-work/worktrees/signed-draft-$tag-${main:0:12}"
run_rel=".ai-work/runs/signed-draft-$tag-${main:0:12}"
git -C "$repo" check-ignore -- "$work_rel" >/dev/null
git -C "$repo" check-ignore -- "$run_rel" >/dev/null
[[ ! -e "$repo/$run_rel" && ! -e "$repo/$work_rel" ]]
mkdir -m 700 "$repo/$run_rel"
git -C "$repo" -c core.hooksPath=/dev/null worktree add --detach "$repo/$work_rel" "$main"
work="$repo/$work_rel"
run="$repo/$run_rel"
configuration="$work/deploy/mac-build/public-template.json"
identity=$("$node" "$installed/deploy/mac-build/public-environment.mjs" "$configuration" release-identity "$tag")
[[ "$identity" = "$site"$'\n'"$github" ]]
[[ "$(jq -er .version "$work/package.json")" = "${tag#v}" ]]
[[ "$(jq -er .deployment.applicationId "$work/deploy/runtime-artifact.json")" = "$site" ]]
{
  printf '%s\t%s\t%s\n' "$site" "$main" "$tag_object"
  printf 'Logs: %s\n' "$run"
} >"$run/source-identity.tsv"

(
  started=false
  docker context show >"$run/context-before.txt"
  colima list --json >"$run/profiles-before.jsonl"
  cleanup() {
    result=$?
    set +e
    if [[ "$started" = true ]]; then colima --profile default stop >"$run/stop.log" 2>&1 || result=1; fi
    docker context show >"$run/context-after.txt"
    colima list --json >"$run/profiles-after.jsonl"
    cmp "$run/context-before.txt" "$run/context-after.txt" || result=1
    cmp "$run/profiles-before.jsonl" "$run/profiles-after.jsonl" || result=1
    printf '%s\n' "$result" >"$run/cleanup.exit"
    exit "$result"
  }
  trap cleanup EXIT
  if ! colima --profile default status >/dev/null 2>&1; then
    colima --profile default start --save-config=false --activate=false --ssh-config=false >"$run/start.log" 2>&1
    started=true
  fi
  [[ -z "$(docker --context colima ps --format '{{.ID}}')" ]]
  env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin LANG=en_US.UTF-8 \
    ANDERSON_UNSIGNED_LOCK_HELD=1 /bin/bash "$installed/build-unsigned.sh" build \
    "$work" "$tag" "$configuration" "$run/unsigned" >"$run/builder.log" 2>&1
)
printf '0\n' >"$run/controller.exit"
if [[ "$site" = analytics.avasan.org ]]; then
  printf 'Avasan unsigned bundle: %s/unsigned/assets\n' "$run"
  printf 'Classroom acceptance is required before signing or attaching the bundle.\n'
  exit 0
fi
"$node" "$program/stage-signed-draft.mjs" "$work" "$tag" "$run"
