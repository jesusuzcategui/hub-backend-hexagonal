#!/usr/bin/env bash
set -euo pipefail
# Install Radicale in .deck/venv first; this server only listens on loopback.
test_dir=$(mktemp -d .deck/radicale-test.XXXXXX)
server_pid=
cleanup() {
  if [[ -n "$server_pid" ]]; then kill "$server_pid" 2>/dev/null || true; wait "$server_pid" 2>/dev/null || true; fi
  rm -rf "$test_dir"
}
trap cleanup EXIT
printf 'test:test\n' > "$test_dir/users"
cat > "$test_dir/config" <<CONFIG
[server]
hosts = 127.0.0.1:15328
[auth]
type = htpasswd
htpasswd_filename = $PWD/$test_dir/users
htpasswd_encryption = plain
[rights]
type = owner_only
[storage]
filesystem_folder = $PWD/$test_dir/data
CONFIG
.deck/venv/bin/radicale --config "$test_dir/config" > "$test_dir/server.log" 2>&1 &
server_pid=$!
for attempt in {1..50}; do
  if curl -s -o /dev/null http://127.0.0.1:15328/; then break; fi
  if ! kill -0 "$server_pid" 2>/dev/null; then cat "$test_dir/server.log"; exit 1; fi
  sleep 0.2
done
status=$(curl -sS -u test:test -X MKCALENDAR -o /dev/null -w '%{http_code}' http://127.0.0.1:15328/test/calendar/)
[[ "$status" == 201 ]] || { echo "MKCALENDAR: HTTP $status"; exit 1; }
RADICALE_TEST_URL=http://127.0.0.1:15328/test/calendar/ pnpm exec vitest run src/modules/calendar-sync/__tests__/radicale.integration.test.ts
