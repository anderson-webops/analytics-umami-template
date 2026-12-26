#!/bin/bash
set -euo pipefail
umask 077
export PATH=/opt/homebrew/bin:/usr/bin:/bin

sites='/Volumes/Storage/General Storage/Sites'
program=$(cd "$(dirname "$0")" && pwd -P)
[[ "$program" = "$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-release-v1" ]]
[[ -d "$sites" && "$(realpath "$HOME/Sites")" = "$sites" ]] || exit 0
if [[ "$#" = 1 && "$1" = --check ]]; then
  gh api user --jq .login
  exit
fi
[[ "$#" = 0 ]]

for site in analytics.agroindustriatorca.com analytics.ballotclarity.jacobdanderson.net \
    analytics.ballotclarity.org analytics.cofoundry.jacobdanderson.net analytics.dvanderson.net \
    analytics.isthereconsensus.org analytics.jacobdanderson.net analytics.mariettaviolinwithcarla.com \
    analytics.np-servicerequest.org analytics.powellsartforhumans.net analytics.retrozetrocomics.com; do
  repo="$sites/$site"
  github="anderson-webops/$site"
  [[ -d "$repo/.ai-work" ]] || continue
  main=$(gh api "repos/$github/git/ref/heads/main" --jq .object.sha) || exit
  [[ "$main" =~ ^[a-f0-9]{40}$ ]] || exit 1
  tag=$(gh api "repos/$github/contents/package.json?ref=$main" -H 'Accept: application/vnd.github.raw+json' | jq -er '"v"+.version') || exit
  [[ "$tag" =~ ^v4\.[0-9]+\.[0-9]+$ ]] || continue
  [[ ! -e "$repo/.ai-work/runs/signed-draft-$tag-${main:0:12}" ]] || continue
  [[ ! -e "$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-v1/releases/$site/$tag" ]] || continue
  tag_readback=$(gh api --include "repos/$github/git/ref/tags/$tag" 2>&1) || {
    if grep -q '^HTTP/[^ ]* 404 ' <<<"$tag_readback"; then continue; fi
    printf '%s\n' "Could not verify release tag for $site." >&2
    exit 1
  }
  tag_object=$(tail -n 1 <<<"$tag_readback" | jq -er '.object | select(.type=="tag") | .sha') || continue
  tagged=$(gh api "repos/$github/git/tags/$tag_object") || exit
  jq -e --arg main "$main" --arg tag "$tag" \
    '.tag==$tag and .object.type=="commit" and .object.sha==$main' <<<"$tagged" >/dev/null || continue
  released=$(gh api --paginate "repos/$github/releases?per_page=100" --jq \
    '.[] | select(.draft == false or (.assets|length) > 0) | .tag_name') || exit
  if grep -Fxq "$tag" <<<"$released"; then
    continue
  fi
  # Hand off exactly one release per poll. The launcher takes over this process.
  # shellcheck disable=SC2093
  exec /bin/bash "$program/build-tag-draft.sh" "$site" "$tag"
done
