#!/bin/zsh -l
# Double-click on a Mac to start DAWbot Sync.
cd "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null; then
  echo "DAWbot Sync needs Node.js 22.18 or newer. Install it from https://nodejs.org and open this again."
  read -k 1 "?Press any key to close."
  exit 1
fi
exec node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON sync.mjs
