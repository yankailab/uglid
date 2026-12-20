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
mkdir -p -- "$out"/{guide,specifications,explorer}
cp -- "$site"/{index,globe,mro,landscape}.html "$out/"
# Remove retired pages, entry points, styles and the old mark on incremental builds.
rm -f -- "$out"/{airport,hangar,explorer,hero}.html \
  "$out"/js/{airport,hangar,home}.js "$out/css/airport.css" "$out/assets/images/mark.svg"
cp -R -- "$site"/{assets,css,js} "$out/"
cp -- "$root"/guide/{uglid-overview.svg,*.pdf} "$out/guide/"
cp -- "$root"/specifications/*.pdf "$out/specifications/"
# Keep the directory URL used by the Draft 1.3 guide and earlier bookmarks.
cat > "$out/explorer/index.html" <<'HTML'
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Globe explorer · UGLID · Universal Geolocation ID</title>
<link rel="icon" type="image/png" sizes="32x32" href="../assets/logo/favicon-sizes/favicon-32x32.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="../assets/logo/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="../assets/logo/favicon-sizes/favicon-180x180.png">
<script>location.replace("../globe.html" + location.search + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0; url=../globe.html"></noscript>
<a href="../globe.html">Open the UGLID voxel explorer</a>
</html>
HTML
: > "$out/.nojekyll"
