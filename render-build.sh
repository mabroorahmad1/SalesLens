#!/usr/bin/env bash
# ==========================================
# Render Native Python Build Script
# ==========================================
set -o errexit

echo "=== 1. Upgrading Pip and Installing Backend Dependencies ==="
pip install --upgrade pip
pip install -r backend/requirements.txt

echo "=== 2. Building React/Vite Frontend ==="
if command -v npm >/dev/null 2>&1; then
  cd frontend
  npm ci || npm install
  npm run build
  cd ..
  echo "Frontend build completed successfully."
else
  echo "Notice: npm is not available in this environment. Skipping frontend build."
fi

echo "=== 3. Build Completed ==="

