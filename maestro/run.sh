#!/usr/bin/env bash
# Multichess Android end to end on emulators with Maestro (no phone, no clicking by hand).
#   maestro/run.sh                     all flows on every running emulator (boots $AVDS first)
#   maestro/run.sh screens.yaml        one flow
#   AVDS="Android_13" maestro/run.sh   only these emulators (default: Android_13 Android_9)
#   APK=path maestro/run.sh            install this APK (default: the newest arm64 APK Gradle built)
#   NO_INSTALL=1 maestro/run.sh        test what is already installed
# Screenshots, logs and the report land in build_app/maestro-out/<time>/ (gitignored).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"
SDK="$HOME/Library/Android/sdk"
export JAVA_HOME=/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home
export PATH="/opt/homebrew/bin:$SDK/platform-tools:$SDK/emulator:$PATH" MAESTRO_CLI_NO_ANALYTICS=1
AVDS="${AVDS:-Android_13 Android_9}"

running_avds() { for s in $(adb devices | awk '/^emulator-/{print $1}'); do adb -s "$s" emu avd name 2>/dev/null | head -1 | tr -d '\r'; done; }
up="$(running_avds)"
for a in $AVDS; do
  grep -qx "$a" <<<"$up" && continue
  echo "booting $a"; nohup emulator -avd "$a" -no-snapshot-save -no-boot-anim >/dev/null 2>&1 &
done
serials() { adb devices | awk '/^emulator-.*device$/{print $1}'; }
for i in $(seq 1 90); do
  n=0; for s in $(serials); do [ "$(adb -s "$s" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && n=$((n+1)); done
  [ "$n" -ge "$(wc -w <<<"$AVDS")" ] && break; sleep 2
done
DEVS=$(serials); N=$(wc -w <<<"$DEVS" | tr -d ' ')
echo "devices: $(echo $DEVS)"

if [ -z "${NO_INSTALL:-}" ]; then
  APK="${APK:-$(ls -t "$ROOT"/android/app/build/outputs/apk/*/app-arm64-v8a-*.apk | head -1)}"
  echo "apk: ${APK#$ROOT/}"
  for s in $DEVS; do
    # a debug and a release APK are signed differently: replace instead of failing
    adb -s "$s" install -r "$APK" >/dev/null 2>&1 || { adb -s "$s" uninstall app.multichess.android >/dev/null 2>&1 || true; adb -s "$s" install "$APK" >/dev/null; }
  done
fi

OUT="$ROOT/build_app/maestro-out/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$OUT"
cd "$HERE"
# one maestro per emulator, all at once: every device runs every flow in config.yaml's order
# (maestro's own --shard-all refuses an ordered run)
TARGETS=("$@"); [ "${#TARGETS[@]}" -gt 0 ] || TARGETS=(.)
pids=()
for s in $DEVS; do
  name="$(adb -s "$s" emu avd name 2>/dev/null | head -1 | tr -d '\r')"; d="$OUT/$name"; mkdir -p "$d"
  maestro --device "$s" test --test-output-dir "$d" --format junit --output "$d/report.xml" "${TARGETS[@]}" >"$d/console.log" 2>&1 &
  pids+=("$!:$name")
done
rc=0
for p in "${pids[@]}"; do
  if wait "${p%%:*}"; then echo "PASS  ${p#*:}"; else echo "FAIL  ${p#*:}  (see ${p#*:}/console.log)"; rc=1; fi
done
grep -h -E "^\s*(║|>|\[)|Flow|FAILED|Passed|Failed" "$OUT"/*/console.log 2>/dev/null | grep -v WARNING | tail -40 || true
echo "output: $OUT"; exit $rc
