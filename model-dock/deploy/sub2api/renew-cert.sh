#!/bin/sh
set -eu
cd /opt/modeldock-sub2api
docker compose --env-file .env -f compose.yaml run --rm --no-deps certbot renew --quiet
docker compose --env-file .env -f compose.yaml exec -T proxy nginx -t
docker compose --env-file .env -f compose.yaml exec -T proxy nginx -s reload
