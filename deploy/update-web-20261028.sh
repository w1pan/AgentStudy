#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
archive=/root/qingheng-ecs-20261028-135304-277.tar.gz
expected=29941642b5e538a336cbfd63866764fd74d342b933384a3d9dcb2378d55437ef
root=/root/qingheng
cd "$root/deploy/ecs"
printf '%s  %s\n' "$expected" "$archive" | sha256sum --check -
docker compose config --quiet
stamp=$(date +%Y%m%d-%H%M%S)-$$
backup="/root/qingheng-backups/web-$stamp"
mkdir -p "$backup"
trap 'echo "Update failed; backup: $backup. Do not delete database volumes." >&2' ERR
container=$(docker compose ps -q web)
test -n "$container"
old_image=$(docker inspect --format '{{.Image}}' "$container")
docker image tag "$old_image" "qingheng-web:before-$stamp"
cat > "$backup/rollback.yaml" <<EOF
services:
  web:
    image: qingheng-web:before-$stamp
EOF
tar -czf "$backup/web-source.tar.gz" -C "$root" Agent/dist deploy/ecs
echo "Backup: $backup"
echo "Rollback command (run from $root/deploy/ecs):"
echo "docker compose -f compose.yaml -f $backup/rollback.yaml up -d --no-deps --no-build --force-recreate web"

# Keep server Compose, public port 80, Nginx and credentials unchanged.
tar -xzf "$archive" -C "$root" Agent/dist deploy/ecs/Dockerfile.web deploy/ecs/Dockerfile.web.dockerignore
docker compose --progress plain build web
docker compose run --rm --no-deps web nginx -t
docker compose up -d --no-deps --no-build --force-recreate web
ready=0
for attempt in $(seq 1 15); do
    if curl --noproxy '*' --max-time 5 -fsS http://127.0.0.1:8080/api/v1/health > "$backup/health.json"; then
        ready=1
        break
    fi
    sleep 2
done
test "$ready" -eq 1
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:8080/ > "$backup/home.html"
grep -q 'index-DazpfO2g.js' "$backup/home.html"
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:8080/assets/index-DazpfO2g.js -o /dev/null
curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:8080/assets/index-tr6IbdmE.css -o /dev/null
curl --noproxy '*' --max-time 10 -fsS -H 'Host: panuvw.xyz' http://127.0.0.1/ > "$backup/public-home.html"
grep -q 'index-DazpfO2g.js' "$backup/public-home.html"
docker compose ps
cat "$backup/health.json"
echo
echo 'Release verified: index-DazpfO2g.js'
