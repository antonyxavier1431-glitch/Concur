#!/bin/sh
set -eu

secret_name=$1
shift
secret_value=$(node -e '
  const { createHash } = require("node:crypto");
  const key = process.env[process.argv[1]];
  if (!key || key.length < 32) {
    console.error("A strong runtime secret must be configured.");
    process.exit(1);
  }
  process.stdout.write(/^[0-9a-f]{64}$/i.test(key)
    ? key
    : createHash("sha256").update(key).digest("hex"));
' "$secret_name")
export "$secret_name=$secret_value"
exec "$@"
