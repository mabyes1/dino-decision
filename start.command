#!/bin/bash
cd "$(dirname "$0")"
echo "🦖 Starting Dino Decision Server on http://127.0.0.1:3000 ..."
(sleep 1 && open -a "Google Chrome" "http://127.0.0.1:3000") &
exec node server.js
