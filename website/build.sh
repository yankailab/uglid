#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || -z $1 ]]; then
  echo "Usage: $0 DESTINATION" >&2
  exit 2
fi

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
site="$root/website"
mkdir -p -- "$1"
out=$(cd -- "$1" && pwd -P)
if [[ "$out" -ef "$site" || "$out" -ef "$root" || "$out/assets" -ef "$site/assets" ]]; then
  echo "Build into a separate output directory." >&2
  exit 2
fi

# Refresh only published files, preserving unrelated destination content.
mkdir -p -- "$out"/{guide,specifications,explorer,assets/logo/{web,favicon-sizes}}
cp -- "$site"/{index,globe,mro,landscape}.html "$out/"
cp -R -- "$site"/{css,js} "$out/"
cp -R -- "$site"/assets/{fonts,images,iss,journey,landscape} "$out/assets/"

# Keep the full-size and stacked artwork in the source tree. The masthead
# and aircraft decals need SVGs, screen-size PNG fallbacks and three icons.
logo=assets/logo
cp -- "$site/$logo"/{favicon,UGLID-logo-black,UGLID-logo-white}.svg "$out/$logo/"
cp -- "$site/$logo"/web/UGLID-logo-{black,white}.png "$out/$logo/web/"
cp -- "$site/$logo"/favicon-sizes/favicon-{32x32,180x180,256x256}.png "$out/$logo/favicon-sizes/"

# Clean only known retired paths when refreshing an existing build.
rm -f -- "$out"/{airport,hangar,explorer,hero}.html \
  "$out"/js/{airport,hangar,hero,home,landscape/voxel}.js "$out"/css/{airport,explorer,portal}.css \
  "$out"/js/journey/{airfield,flyby,ground,maintenance,repair,route,space,stud,terrain-cells,terrain,warp}.js \
  "$out"/assets/journey/{delta.webp,hong-kong.webp,lantau.webp,region.webp,relief.bin} \
  "$out"/assets/fonts/{geist-sans.woff2,Geist-OFL.txt} \
  "$out/assets/images/mark.svg" "$out/$logo"/{favicon,UGLID-logo-black,UGLID-logo-white}.png \
  "$out/$logo"/stacked/UGLID-stacked-{black,white}.{svg,png} \
  "$out/$logo"/favicon-sizes/favicon-{16x16,48x48,64x64,96x96,128x128,192x192}.png
# Leave this directory intact if it also contains local files.
rmdir -- "$out/$logo/stacked" 2>/dev/null || true

cp -- "$root"/guide/{uglid-overview.svg,UGLID_Illustrated_Guide_Draft_1.3.pdf} "$out/guide/"
cp -- "$root"/specifications/UGLID_{Coordinate_System,Protocol_Encoding_API,Spatial_Topology_Query}_Specification_Draft_1.3.pdf "$out/specifications/"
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
