#!/bin/sh
set -eu
: "${VERSION:?}"
node deploy/containers/prepare.mjs
for part in core ai site web admin; do
  docker build --target "$part" -f deploy/containers/Dockerfile -t "boomelk-$part:$VERSION" release/images
done
