#!/bin/sh
# Rebuild DangerousSteak/dist/: DangerousSteak-<version>.mcaddon (both packs) plus
# DangerousSteak_BP-<version>.mcpack and DangerousSteak_RP-<version>.mcpack.
# <version> is the manifests' header version (for example 1.1.0); BP and RP must match.
set -eu
cd "$(dirname "$0")/.."

header_version() {
	python3 -c 'import json, sys; print(".".join(map(str, json.load(open(sys.argv[1]))["header"]["version"])))' "$1"
}
VERSION=$(header_version DangerousSteak_BP/manifest.json)
RP_VERSION=$(header_version DangerousSteak_RP/manifest.json)
if [ "$VERSION" != "$RP_VERSION" ]; then
	echo "BP manifest is $VERSION but RP manifest is $RP_VERSION; bump both." >&2
	exit 1
fi

python3 tools/generate.py
python3 tools/make_placeholder_art.py >/dev/null
node tools/test.mjs >/dev/null || { echo "tests failed: run node DangerousSteak/tools/test.mjs" >&2; exit 1; }

mkdir -p dist
rm -f dist/*.mcpack dist/*.mcaddon
(cd DangerousSteak_BP && zip -qrX "../dist/DangerousSteak_BP-$VERSION.mcpack" . -x '*.DS_Store')
(cd DangerousSteak_RP && zip -qrX "../dist/DangerousSteak_RP-$VERSION.mcpack" . -x '*.DS_Store')
zip -qrX "dist/DangerousSteak-$VERSION.mcaddon" DangerousSteak_BP DangerousSteak_RP -x '*.DS_Store'
ls -l dist/*.mcpack dist/*.mcaddon
