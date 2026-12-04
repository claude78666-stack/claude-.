#!/bin/bash
# Double-click to run Playmate on this Mac (or run ./start.command on Linux), then open http://localhost:3000
cd "$(dirname "$0")" || exit 1
openurl() { if command -v open >/dev/null; then open "$1"; else xdg-open "$1" >/dev/null 2>&1; fi; }
if ! command -v node >/dev/null; then
  echo
  echo "Node.js is not installed. Install the LTS version from https://nodejs.org"
  echo "then double-click start.command again."
  openurl https://nodejs.org
  read -r -p "Press Enter to close."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Installing Playmate. This takes a minute the first time..."
  npm install || { read -r -p "Install failed. Check your internet connection, then press Enter."; exit 1; }
fi
echo
echo "  Playmate is starting at http://localhost:3000"
echo "  Keep this window open while you use it. Close it to stop Playmate."
echo
(sleep 4; openurl http://localhost:3000) &
npm run dev
