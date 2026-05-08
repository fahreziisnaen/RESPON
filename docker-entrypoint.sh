#!/bin/sh
set -e

PLN_USERNAME="${PLN_USERNAME:-admin}"

# Use PLN_PASSWORD_HASH directly if provided, otherwise hash PLN_PASSWORD
if [ -n "${PLN_PASSWORD_HASH}" ]; then
  HASH="${PLN_PASSWORD_HASH}"
else
  RAW="${PLN_PASSWORD:-admin123}"
  HASH=$(printf '%s' "${RAW}" | sha256sum | cut -d' ' -f1)
fi

# Inject runtime config into the static bundle
cat > /usr/share/nginx/html/runtime-config.js << EOF
window.__PLN_CONFIG__ = {
  username: "${PLN_USERNAME}",
  passwordHash: "${HASH}"
};
EOF

echo "[PLN] Auth configured for user: ${PLN_USERNAME}"
exec nginx -g "daemon off;"
