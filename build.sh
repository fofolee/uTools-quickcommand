#!/bin/sh
set -eu

cd "$(dirname "$0")"

if [ ! -d node_modules ] || [ ! -d plugin/node_modules ]; then
  npm run setup
fi

exec npm run build
