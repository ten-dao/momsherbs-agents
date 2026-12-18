#!/usr/bin/env bash
# Builds the pages from the content files, then copies only the public site into ./_site:
# the prototype (served at the main address), the case-study pages and the fonts.
set -euo pipefail
cd "$(dirname "$0")/.."
node site/build.mjs
rm -rf _site && mkdir -p _site/site
# The prototype opens at the main address; its font link moves up one folder.
sed 's|href="../fonts/fonts.css"|href="fonts/fonts.css"|' prototype/index.html > _site/index.html
grep -q 'href="fonts/fonts.css"' _site/index.html
cp -r fonts _site/fonts
cp site/case-studies.html _site/site/
cp -r site/projects site/assets _site/site/
find _site -name .DS_Store -delete
find _site -type f | sort
