#!/bin/sh
# فقط تصاویر محلی. اسکنر به سوکت داکر یا اطلاعات برنامه دسترسی ندارد.
set -eu
: "${VERSION:?}"
umask 077
cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT
scanner=aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36
scan() {
  network=$1
  shift
  docker run --rm --user "$(id -u):$(id -g)" --cap-drop=ALL --security-opt no-new-privileges -v "$cache:/data" "$network" "$scanner" image --cache-dir /data --no-progress "$@"
}
scan --network=bridge --download-db-only --db-repository ghcr.io/aquasecurity/trivy-db:2
for part in core ai site web admin;do
  docker save "boomelk-$part:$VERSION" > "$cache/image.tar"
  scan --network=none --offline-scan --skip-db-update --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --input /data/image.tar
done
