#!/bin/bash
set -u
curl -s "https://raw.githubusercontent.com/manzilsystem/Manzil/main/index.html" -o /tmp/main_idx2.html
echo "bytes: $(wc -c < /tmp/main_idx2.html)"
echo "style blocks: $(grep -c '<style>' /tmp/main_idx2.html || true)"
grep -o 'href="css/style.css[^>]*' /tmp/main_idx2.html | head -1
grep -o 'style-critical[^"]*' /tmp/main_idx2.html | head -2
