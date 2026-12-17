#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || -z $1 ]]; then
  echo "Usage: $0 DESTINATION" >&2
  exit 2
fi

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
site="$root/website"
out=$1

# Refresh only the published files, preserving unrelated destination content.
mkdir -p -- "$out"/{assets,guide,specifications,explorer}
cp -- "$site"/{index.html,*.js,*.css} "$out/"
cp -R -- "$site/assets/." "$out/assets/"
cp -- "$root"/guide/{uglid-overview.svg,*.pdf} "$out/guide/"
cp -- "$root"/specifications/*.pdf "$out/specifications/"
# Keep the URL used by the Draft 1.3 guide and earlier bookmarks.
cp -- "$site/explorer.html" "$out/explorer/index.html"
: > "$out/.nojekyll"
