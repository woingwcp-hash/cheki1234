#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEYSTORE_PATH="${1:-$ROOT_DIR/chekipocket-upload.jks}"
KEY_ALIAS="${CHEKIPOCKET_KEY_ALIAS:-chekipocket-upload}"
PROPERTIES_FILE="$ROOT_DIR/keystore.properties"

if ! command -v keytool >/dev/null 2>&1; then
  echo "Error: keytool not found. Install OpenJDK 17 or 21 first." >&2
  exit 1
fi

if [[ -f "$KEYSTORE_PATH" ]]; then
  echo "Keystore already exists at: $KEYSTORE_PATH" >&2
  echo "Delete it manually or pass a different path as argument #1 if you intend to create a new one." >&2
  exit 1
fi

read -rsp "Enter new keystore password (min 6 chars): " STORE_PASS
echo
if [[ ${#STORE_PASS} -lt 6 ]]; then
  echo "Error: password must be at least 6 characters." >&2
  exit 1
fi

read -rsp "Confirm keystore password: " STORE_PASS_CONFIRM
echo
if [[ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ]]; then
  echo "Error: passwords do not match." >&2
  exit 1
fi

read -rsp "Enter key password (press Enter to reuse keystore password): " KEY_PASS
echo
if [[ -z "$KEY_PASS" ]]; then
  KEY_PASS="$STORE_PASS"
fi

DNAME="${CHEKIPOCKET_KEY_DNAME:-CN=ChekiPocket, OU=Mobile, O=ChekiPocket, L=Tokyo, S=Tokyo, C=JP}"

keytool -genkeypair -v \
  -keystore "$KEYSTORE_PATH" \
  -alias "$KEY_ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -storepass "$STORE_PASS" \
  -keypass "$KEY_PASS" \
  -dname "$DNAME"

chmod 600 "$KEYSTORE_PATH"

cat > "$PROPERTIES_FILE" <<EOF
storeFile=$KEYSTORE_PATH
storePassword=$STORE_PASS
keyAlias=$KEY_ALIAS
keyPassword=$KEY_PASS
EOF
chmod 600 "$PROPERTIES_FILE"

echo ""
echo "====================================================================="
echo " Upload keystore generated cleanly (ignored by .gitignore):"
echo "   Keystore:   $KEYSTORE_PATH"
echo "   Alias:      $KEY_ALIAS"
echo "   Properties: $PROPERTIES_FILE"
echo ""
echo " CRITICAL SECURITY REMINDER:"
echo "   1. Back up BOTH the .jks file and passwords in a password manager."
echo "   2. NEVER commit .jks, .keystore, or keystore.properties to GitHub!"
echo "   3. Use Google Play App Signing when uploading your first .aab."
echo "====================================================================="
