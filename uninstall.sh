#!/usr/bin/env bash
# User-local uninstallation script for TiLe Desktop.
set -euo pipefail

APP_ID="io.github.doctorxch.TiLeDesktop"
DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"
BIN_DIR="${HOME}/.local/bin"

echo "==> Removing TiLe Desktop (${APP_ID})..."

rm -f "${BIN_DIR}/tile-desktop"
rm -rf "${DATA_HOME}/tile-desktop"
rm -f "${DATA_HOME}/applications/${APP_ID}.desktop"
rm -f "${DATA_HOME}/metainfo/${APP_ID}.metainfo.xml"
rm -f "${DATA_HOME}/icons/hicolor/scalable/apps/${APP_ID}.svg"
rm -f "${DATA_HOME}/icons/hicolor/512x512/apps/${APP_ID}.png"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${DATA_HOME}/applications" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${DATA_HOME}/icons/hicolor" || true
fi

echo "==> TiLe Desktop uninstalled."
echo "    Note: Local database & configuration in ${XDG_CONFIG_HOME:-${HOME}/.config}/TiLe Desktop were kept."
