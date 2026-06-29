#!/usr/bin/env bash
set -euo pipefail

# Combines all .ts files in this folder and all subfolders into one text file.
# Run this from your TypeScript source/root folder.
# Output format:
# ===== src/main.ts =====
# code here

OUTPUT="combined-typescript-source.txt"
ROOT="$(pwd)"

# Delete old output file if it already exists.
rm -f "$OUTPUT"

# Find all .ts files recursively, excluding common generated/dependency folders.
# The sort makes the output order stable.
find . \
  -type d \( -name node_modules -o -name dist -o -name build -o -name .git \) -prune -o \
  -type f -name '*.ts' -print | sort | while IFS= read -r file; do
    # Remove leading ./ for cleaner headers.
    rel="${file#./}"

    printf '===== %s =====\n' "$rel" >> "$OUTPUT"
    cat "$file" >> "$OUTPUT"
    printf '\n\n' >> "$OUTPUT"
  done

echo "Done. All .ts files were combined into: $OUTPUT"
