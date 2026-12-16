#!/bin/bash
# فقط دادهٔ ساختگی، شبکهٔ موقت و پورت‌های محلی.
set -eu
umask 077
export VERSION=${VERSION:?}
export BOOMELK_ENV_DIR
BOOMELK_ENV_DIR=$(mktemp -d)
project=boomelkcheck$(basename "$BOOMELK_ENV_DIR" | tr -dc 'a-z0-9')
db="${project}-pg"
seed="${project}-seed"
export SITE_PORT=28580 WEB_PORT=28581 ADMIN_PORT=28582 CORE_PORT=28583 AI_PORT=28584
compose() { docker compose -p "$project" -f deploy/containers/compose.yaml "$@"; }
finish() {
  docker rm -fv "$seed" "$db" >/dev/null 2>&1 || true
  compose down -v --timeout 5 >/dev/null 2>&1 || true
  node -e "require('node:fs').rmSync(process.env.BOOMELK_ENV_DIR,{recursive:true,force:true})"
}
trap finish EXIT
node --input-type=module <<'JS'
import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {initialSettings} from './apps/server/dist/launch.js';
const write=(k,s)=>writeFileSync(process.env.BOOMELK_ENV_DIR+'/'+k,s,{flag:'wx',mode:0o600});
write('postgres.env','POSTGRES_PASSWORD='+randomBytes(32).toString('hex')+'\n');
write('source.env',initialSettings('service.invalid').replace(/^DATABASE_URL=.+$/m,'DATABASE_URL=postgres://kelid_app:kelid_app@fixturedb/kelid')
  .replace(/^FARAZ_PATTERN_CODE=$/m,'FARAZ_PATTERN_CODE=fixture').replace(/^FARAZ_API_KEY=$/m,'FARAZ_API_KEY='+randomBytes(32).toString('hex'))
  .replace('STT_PROVIDER=avanegar','STT_PROVIDER=ai'));
write('migrate.env','MIGRATION_DATABASE_URL=postgres://kelid_owner:kelid_owner@fixturedb/kelid\nBOOMELK_RUNTIME_ONLY=0\n');
JS
node deploy/split-env.mjs "$BOOMELK_ENV_DIR/source.env" "$BOOMELK_ENV_DIR"
compose create --pull never >/dev/null
docker run --name "$db" --network "${project}_backend" --network-alias fixturedb --env-file "$BOOMELK_ENV_DIR/postgres.env" -d --rm postgres:16-alpine@sha256:0cefaabd882e42bcb2a2f3dc56d3ce4770560ba62fd7f197f1a2e008fd5731ab >/dev/null
for i in {1..30}; do docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break; sleep 1; done
docker exec -i "$db" psql -q -U postgres -v ON_ERROR_STOP=1 < apps/server/db/init.sql
docker run --name "$seed" --network "${project}_backend" --env-file "$BOOMELK_ENV_DIR/core.env" --env-file "$BOOMELK_ENV_DIR/migrate.env" -d "boomelk-core:$VERSION" >/dev/null
for i in {1..25}; do
  if docker exec "$seed" node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1))" >/dev/null 2>&1;then break; fi
  if [ "$i" = 25 ]; then docker logs "$seed" 2>&1 | tail -6;exit 1;fi
  sleep 1
done
docker stop "$seed" >/dev/null
compose up --pull never --wait --wait-timeout 70
sample() {
  python3 -B - <<'PYMON'
import json, os, sys
from pathlib import Path
sys.path.insert(0, 'deploy')
import monitor
ports = {name:int(os.environ[name.upper()+'_PORT']) for name in monitor.TARGETS}
point = monitor.collect('drill', local=ports)
file = Path(os.environ['BOOMELK_ENV_DIR'])/'samples.json'
rows = json.loads(file.read_text()) if file.exists() else []
rows.append(point)
file.write_text(json.dumps(rows))
Path('release/drill.html').write_text(monitor.dashboard(rows))
PYMON
}
sample
probe() { curl --noproxy '*' -fsS --max-time 4 "http://127.0.0.1:$1$2" >/dev/null; }
probe "$CORE_PORT" /plans
probe "$AI_PORT" /health
probe "$WEB_PORT" /clients/new
probe "$ADMIN_PORT" /payments
for agent in Googlebot OAI-SearchBot GPTBot;do
  curl --noproxy '*' -fsS -A "$agent" "http://127.0.0.1:$SITE_PORT/" -o "$BOOMELK_ENV_DIR/html" -D "$BOOMELK_ENV_DIR/headers"
  cmp "$BOOMELK_ENV_DIR/html" release/delivery/site/index.html
  grep -iq 'cache-control: max-age=60' "$BOOMELK_ENV_DIR/headers"
  curl --noproxy '*' -fsS -A "$agent" "http://127.0.0.1:$SITE_PORT/robots.txt" | grep -q '^Allow: /'
done
probe "$SITE_PORT" /sitemap.xml
echo 'Three crawler simulations passed, public HTML TTL 60s'
curl --noproxy '*' -fsS -D - "http://127.0.0.1:$CORE_PORT/health" -o /dev/null | grep -iq 'cache-control: no-store'
for service in ai site;do
  sample
  compose stop -t 4 "$service"
  sample
  probe "$CORE_PORT" /plans
  probe "$WEB_PORT" /files
  probe "$ADMIN_PORT" /payments
  compose start "$service"
  sleep 1
  sample
done
sleep 2
id=$(compose ps -q ai)
old=$(docker inspect -f '{{.RestartCount}}' "$id")
docker exec "$id" node -e "process.kill(1, 'SIGTERM')" || true
for i in {1..35};do
  probe "$CORE_PORT" /health
  if [ "$(docker inspect -f '{{.RestartCount}}' "$id")" -gt "$old" ] && probe "$AI_PORT" /health 2>/dev/null; then
    sample
    echo 'Isolated services and restart after AI exit verified'
    exit 0
  fi
  sleep 1
done
exit 1
