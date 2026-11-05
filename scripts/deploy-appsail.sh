#!/usr/bin/env bash
# Build OPS and deploy it to Zoho Catalyst AppSail (Project-Rainfall, India DC).
# Keeps the AppSail settings (deploy/catalyst/ops/app-config.json: env vars,
# memory, start command) and replaces only the app files.
# Needs: `catalyst login` done once on this machine (or CATALYST_TOKEN set).
# Usage: bash scripts/deploy-appsail.sh
set -euo pipefail
cd "$(dirname "$0")/.."

ORG=60094885204
D=deploy/catalyst/ops
CFG="$D/app-config.json"
[ -f "$CFG" ] || { echo "Missing $CFG (one-time AppSail setup not done on this machine)"; exit 1; }

echo "1/3 Building..."
npx next build

echo "2/3 Packaging..."
TMP=$(mktemp -d)
cp "$CFG" "$TMP/app-config.json"
rm -rf "$D"
mkdir -p "$D/.next"
cp -r .next/standalone/. "$D/"
cp -r .next/static "$D/.next/static"
cp -r public "$D/public"
cp "$TMP/app-config.json" "$CFG"
cat > "$D/start.cjs" <<'EOF'
// AppSail starter: AppSail gives the port in X_ZOHO_CATALYST_LISTEN_PORT;
// the Next.js standalone server reads PORT and HOSTNAME.
process.env.PORT = process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || '9000'
process.env.HOSTNAME = '0.0.0.0'
require('./server.js')
EOF
rm -rf "$TMP"

echo "3/3 Deploying to AppSail..."
cd deploy/catalyst
TOKEN_ARGS=()
[ -n "${CATALYST_TOKEN:-}" ] && TOKEN_ARGS=(--token "$CATALYST_TOKEN")
catalyst deploy --only appsail --org "$ORG" --project 88686000000013023 "${TOKEN_ARGS[@]}" < /dev/null
echo "Done: https://ops-50047457982.development.catalystappsail.in"
