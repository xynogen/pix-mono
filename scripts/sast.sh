#!/usr/bin/env bash
# SAST with Opengrep (Linux x86_64). Prints WARNING and ERROR findings; fails on ERROR only.
set -euo pipefail

# ponytail: binary and rules are pinned. Bump VERSION and SHA256 together. A new rules commit
# can add findings. Mark an intended one with `// nosemgrep: <rule id>` and the reason.
VERSION=2.3.0
SHA256=d4bbf1f13eb9d56aca7b4d61a1976fa81008bfe948745852c9d42f93053e9f07
RULES_COMMIT=f1d2b562b414783763fd02a6ed2736eaed622efa

cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

curl -fsSL -o "$tmp/opengrep" "https://github.com/opengrep/opengrep/releases/download/v${VERSION}/opengrep_linux_x86"
echo "${SHA256}  $tmp/opengrep" | sha256sum -c -
chmod +x "$tmp/opengrep"

git init -q "$tmp/rules"
git -C "$tmp/rules" fetch -q --depth 1 https://github.com/opengrep/opengrep-rules "$RULES_COMMIT"
git -C "$tmp/rules" checkout -q FETCH_HEAD

"$tmp/opengrep" scan \
	--config "$tmp/rules/javascript" --config "$tmp/rules/typescript" \
	--severity=WARNING --severity=ERROR \
	--exclude tests --exclude '*.test.ts' --exclude '*.bundle.js' \
	--json-output="$tmp/result.json" \
	packages/*/src scripts

errors=$(jq '[.results[] | select(.extra.severity == "ERROR")] | length' "$tmp/result.json")
echo "ERROR findings: $errors"
[ "$errors" -eq 0 ]
