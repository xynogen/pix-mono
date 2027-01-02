#!/usr/bin/env bash
# SAST with Opengrep (Linux x86_64). Prints WARNING and ERROR findings; fails on ERROR only.
set -euo pipefail

# ponytail: binary and rules are pinned. Bump VERSION and SHA256 together. A new rules commit
# can add findings. Mark an intended one with `// nosemgrep: <rule id>` and the reason.
VERSION=2.3.0
SHA256=d4bbf1f13eb9d56aca7b4d61a1976fa81008bfe948745852c9d42f93053e9f07
RULES_COMMIT=f1d2b562b414783763fd02a6ed2736eaed622efa

# Upstream rules that fit a CLI on Bun/Node and match our `node:` imports. The rest of the
# javascript/ and typescript/ folders is for web frameworks, packages we do not use, or style.
# Opengrep stops with an error when a listed path does not exist.
RULES=(
	generic/secrets/security
	javascript/lang/security/audit/detect-non-literal-regexp.yaml
	javascript/lang/security/audit/detect-non-literal-require.yaml
	javascript/lang/security/audit/detect-redos.yaml
	javascript/lang/security/audit/hardcoded-hmac-key.yaml
	javascript/lang/security/audit/incomplete-sanitization.yaml
	javascript/lang/security/audit/prototype-pollution
	javascript/lang/security/audit/spawn-shell-true.yaml
	javascript/lang/security/audit/unsafe-dynamic-method.yaml
	javascript/lang/security/detect-child-process.yaml
	javascript/lang/security/detect-insecure-websocket.yaml
	javascript/lang/security/insecure-object-assign.yaml
	javascript/lang/security/spawn-git-clone.yaml
	typescript/react/security/react-insecure-request.yaml # any fetch("http://..."), not only React
)

cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

curl -fsSL --retry 3 -o "$tmp/opengrep" "https://github.com/opengrep/opengrep/releases/download/v${VERSION}/opengrep_linux_x86"
echo "${SHA256}  $tmp/opengrep" | sha256sum -c -
chmod +x "$tmp/opengrep"

git init -q "$tmp/rules"
# Check out only the rule files in RULES. The repository also holds deliberately vulnerable example
# code in many languages, which antivirus agents report as malware.
patterns=()
for rule in "${RULES[@]}"; do
	case $rule in
	*.yaml) patterns+=("/$rule") ;;
	*) patterns+=("/$rule/**/*.yaml") ;;
	esac
done
git -C "$tmp/rules" sparse-checkout set --no-cone "${patterns[@]}"
git -C "$tmp/rules" fetch -q --depth 1 https://github.com/opengrep/opengrep-rules "$RULES_COMMIT"
git -C "$tmp/rules" checkout -q FETCH_HEAD

# Our own rules must match their bad samples and skip the good ones. `opengrep test` passes a
# rule that has no sample, so check for the samples first.
while read -r id; do
	for mark in ruleid ok; do
		grep -q "// $mark: $id\$" .opengrep/pix.ts || {
			echo "No '$mark' sample for $id in .opengrep/pix.ts" >&2
			exit 1
		}
	done
done < <(sed -n 's/^  - id: //p' .opengrep/pix.yaml)
"$tmp/opengrep" test --enable-interfile .opengrep

configs=(--config .opengrep/pix.yaml)
for rule in "${RULES[@]}"; do configs+=(--config "$tmp/rules/$rule"); done

"$tmp/opengrep" scan "${configs[@]}" --enable-interfile \
	--severity=WARNING --severity=ERROR \
	--exclude tests --exclude '*.test.ts' --exclude '*.bundle.js' \
	--json-output="$tmp/result.json" \
	packages/*/src packages/*/*.ts scripts

errors=$(jq '[.results[] | select(.extra.severity == "ERROR")] | length' "$tmp/result.json")
echo "ERROR findings: $errors"
[ "$errors" -eq 0 ]
