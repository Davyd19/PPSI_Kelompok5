#!/usr/bin/env bash
set -euo pipefail

# Dijalankan oleh ubuntu di EC2 setelah dipasang sebagai sim-kesiswaan-release.
# Berkas ini tidak menyimpan kredensial atau mengubah database bila ada migrasi baru.
APP_DIR=/srv/sim-kesiswaan
DOMAIN=sim-kesiswaan.my.id
SERVICE=sim-kesiswaan
REPO=Davyd19/PPSI_Kelompok5
STAGE=
PREVIOUS_SHA=
TARGET_SHA=
OLD_DIST=
OLD_MODULES=
BACKEND_CHANGED=0
WEB_CHANGED=0
ROLLBACK_NEEDED=0

say() { printf '[rilis] %s\n' "$*"; }
die() { printf '[rilis] Gagal: %s\n' "$*" >&2; exit 1; }

clean_stage() {
  if [[ -n "$STAGE" && "$STAGE" == "$APP_DIR"/.release-stage.* && -d "$STAGE" ]]; then
    rm -rf -- "$STAGE"
  fi
}

healthy() {
  local url=$1
  curl --silent --show-error --fail --max-time 8 "$url" |
    node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{try{const d=JSON.parse(s).data;process.exit(d?.status==="ok"&&d?.database==="connected"?0:1)}catch{process.exit(1)}})'
}

wait_for_health() {
  local attempt
  for attempt in {1..15}; do
    if healthy http://127.0.0.1:3000/api/v1/health; then return 0; fi
    sleep 2
  done
  return 1
}

rollback() {
  local original_error=$?
  trap - ERR
  if [[ "$ROLLBACK_NEEDED" == 1 ]]; then
    say "Rilis gagal. Mengembalikan kode dan build sebelumnya ($PREVIOUS_SHA)."
    if [[ "$BACKEND_CHANGED" == 1 ]]; then sudo systemctl stop "$SERVICE" || true; fi
    git -C "$APP_DIR" checkout --detach "$PREVIOUS_SHA" || true
    if [[ -n "$OLD_MODULES" && -d "$OLD_MODULES" ]]; then
      if [[ -d "$APP_DIR/backend/node_modules" ]]; then
        mv "$APP_DIR/backend/node_modules" "$STAGE/failed-node_modules" || true
      fi
      mv "$OLD_MODULES" "$APP_DIR/backend/node_modules" || true
    fi
    if [[ -n "$OLD_DIST" && -d "$OLD_DIST" ]]; then
      if [[ -d "$APP_DIR/frontend_web/dist" ]]; then
        mv "$APP_DIR/frontend_web/dist" "$STAGE/failed-dist" || true
      fi
      mv "$OLD_DIST" "$APP_DIR/frontend_web/dist" || true
    fi
    if [[ "$BACKEND_CHANGED" == 1 ]]; then sudo systemctl start "$SERVICE" || true; fi
    if ! wait_for_health; then
      say "PERHATIAN: layanan lama belum sehat. Periksa journalctl -u $SERVICE."
    fi
  fi
  exit "$original_error"
}
trap clean_stage EXIT
trap rollback ERR

[[ $# == 0 ]] || die 'Jalankan tanpa argumen: sim-kesiswaan-release'
[[ $(id -un) == ubuntu ]] || die 'Jalankan sebagai pengguna ubuntu, tanpa sudo di depan perintah.'
[[ -d "$APP_DIR/.git" ]] || die "Repositori tidak ditemukan di $APP_DIR."
for command in git curl node npm tar df sudo; do
  command -v "$command" >/dev/null || die "Perintah $command belum terpasang."
done
sudo -n true || die 'sudo tanpa prompt sandi diperlukan untuk mengelola layanan.'
[[ -f "$APP_DIR/backend/.env" ]] || die 'backend/.env tidak ditemukan.'
[[ -f "$APP_DIR/frontend_web/.env.production" ]] || die 'frontend_web/.env.production tidak ditemukan.'
[[ -d "$APP_DIR/frontend_web/dist" ]] || die 'Build web yang sedang berjalan tidak ditemukan.'
[[ -d "$APP_DIR/backend/node_modules" ]] || die 'Dependensi backend yang sedang berjalan tidak ditemukan.'
wait_for_health || die 'API lokal sudah tidak sehat sebelum rilis. Perbaiki layanan dahulu.'
[[ -z $(git -C "$APP_DIR" status --porcelain --untracked-files=no) ]] ||
  die 'Ada perubahan pada berkas yang dilacak Git di server. Periksa sebelum rilis.'
[[ $(git -C "$APP_DIR" remote get-url origin) == "https://github.com/$REPO.git" ]] ||
  die 'Remote origin tidak sesuai repositori yang diharapkan.'

free_mb=$(df -Pm "$APP_DIR" | awk 'NR==2 {print $4}')
[[ "$free_mb" =~ ^[0-9]+$ && "$free_mb" -ge 2048 ]] ||
  die 'Ruang kosong di volume aplikasi kurang dari 2 GB; bersihkan build lama lebih dahulu.'

say 'Mengambil main dari GitHub.'
git -C "$APP_DIR" fetch --quiet origin main
PREVIOUS_SHA=$(git -C "$APP_DIR" rev-parse HEAD)
TARGET_SHA=$(git -C "$APP_DIR" rev-parse refs/remotes/origin/main)
git -C "$APP_DIR" merge-base --is-ancestor "$PREVIOUS_SHA" "$TARGET_SHA" ||
  die 'Commit server bukan leluhur main. Rilis otomatis dibatalkan.'

if [[ "$PREVIOUS_SHA" == "$TARGET_SHA" ]]; then
  say "Server sudah berada di commit $TARGET_SHA."
  wait_for_health || die 'API lokal tidak sehat.'
  exit 0
fi

check_ci() {
  local workflow=$1 json url
  url="https://api.github.com/repos/$REPO/actions/workflows/$workflow/runs?head_sha=$TARGET_SHA&event=push&per_page=10"
  json=$(curl --silent --show-error --fail --location --max-time 20 \
    -H 'Accept: application/vnd.github+json' \
    -H 'User-Agent: sim-kesiswaan-release' "$url") ||
    die "Status CI $workflow tidak dapat dibaca. Tidak ada perubahan pada server."
  printf '%s' "$json" | CI_SHA="$TARGET_SHA" node -e '
    let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{
      try{const runs=JSON.parse(s).workflow_runs||[];
        const latest=runs.find(r=>r.head_sha===process.env.CI_SHA);
        process.exit(latest?.status==="completed"&&latest?.conclusion==="success"?0:1)
      }catch{process.exit(1)}
    })' || die "CI $workflow belum lulus untuk commit $TARGET_SHA."
}

say "Memeriksa CI untuk $TARGET_SHA."
check_ci checks.yml
check_ci admin-database.yml

if ! git -C "$APP_DIR" diff --quiet "$PREVIOUS_SHA" "$TARGET_SHA" -- \
    deploy/sim-kesiswaan.service deploy/sim-kesiswaan.nginx.conf; then
  die 'Konfigurasi systemd/Nginx berubah dan memerlukan penerapan manual.'
fi
if ! git -C "$APP_DIR" diff --quiet "$PREVIOUS_SHA" "$TARGET_SHA" -- \
    backend/database/migrations backend/.sequelizerc; then
  die 'Ada perubahan migrasi database. Tanpa backup DB, rilis ini perlu keputusan tersendiri.'
fi
if ! git -C "$APP_DIR" diff --quiet "$PREVIOUS_SHA" "$TARGET_SHA" -- \
    backend/src backend/database backend/package.json backend/package-lock.json; then
  BACKEND_CHANGED=1
fi
if ! git -C "$APP_DIR" diff --quiet "$PREVIOUS_SHA" "$TARGET_SHA" -- \
    frontend_web/src frontend_web/public frontend_web/index.html \
    frontend_web/vite.config.js frontend_web/package.json frontend_web/package-lock.json; then
  WEB_CHANGED=1
fi
if [[ "$BACKEND_CHANGED" == 0 && "$WEB_CHANGED" == 0 ]]; then
  say 'Perubahan tidak menyentuh web/API (misalnya hanya mobile atau pengujian). EC2 tidak diperbarui.'
  wait_for_health || die 'API lokal tidak sehat.'
  exit 0
fi

STAGE=$(mktemp -d "$APP_DIR/.release-stage.XXXXXXXX")
say 'Menyiapkan rilis di direktori terpisah.'
git -C "$APP_DIR" archive "$TARGET_SHA" backend frontend_web | tar -x -C "$STAGE"
if [[ "$BACKEND_CHANGED" == 1 ]]; then
  (cd "$STAGE/backend" && npm ci --omit=dev)
fi
if [[ "$WEB_CHANGED" == 1 ]]; then
  cp "$APP_DIR/frontend_web/.env.production" "$STAGE/frontend_web/.env.production"
  (cd "$STAGE/frontend_web" && npm ci && npm run lint && npm run build)
  [[ -f "$STAGE/frontend_web/dist/index.html" ]] || die 'Build web tidak menghasilkan index.html.'
fi

suffix="$(date +%Y%m%d%H%M%S)-${PREVIOUS_SHA:0:7}"
OLD_DIST="$APP_DIR/frontend_web/dist-prev-$suffix"
OLD_MODULES="$APP_DIR/backend/node_modules-prev-$suffix"
[[ ! -e "$OLD_DIST" && ! -e "$OLD_MODULES" ]] || die 'Nama arsip build lama sudah terpakai.'

ROLLBACK_NEEDED=1
if [[ "$BACKEND_CHANGED" == 1 ]]; then sudo systemctl stop "$SERVICE"; fi
git -C "$APP_DIR" checkout --detach "$TARGET_SHA"
if [[ "$BACKEND_CHANGED" == 1 ]]; then
  mv "$APP_DIR/backend/node_modules" "$OLD_MODULES"
  mv "$STAGE/backend/node_modules" "$APP_DIR/backend/node_modules"
  (cd "$APP_DIR/backend" && npm run db:check)
fi
if [[ "$WEB_CHANGED" == 1 ]]; then
  mv "$APP_DIR/frontend_web/dist" "$OLD_DIST"
  mv "$STAGE/frontend_web/dist" "$APP_DIR/frontend_web/dist"
fi
if [[ "$BACKEND_CHANGED" == 1 ]]; then sudo systemctl start "$SERVICE"; fi
if ! wait_for_health; then
  say 'API lokal tidak sehat setelah rilis.'
  false
fi
if ! curl --silent --show-error --fail --max-time 8 \
  --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" -o /dev/null; then
  say 'Nginx/HTTPS lokal tidak sehat setelah rilis.'
  false
fi

ROLLBACK_NEEDED=0
say "Rilis berhasil: $TARGET_SHA"
say "Commit sebelumnya: $PREVIOUS_SHA"
[[ "$WEB_CHANGED" == 0 ]] || say "Build web lama: $OLD_DIST"
[[ "$BACKEND_CHANGED" == 0 ]] || say "Dependensi backend lama: $OLD_MODULES"
say "Periksa dari luar EC2: https://$DOMAIN/"
