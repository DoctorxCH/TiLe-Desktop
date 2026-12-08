#!/usr/bin/env bash
# User-local (sudo-free) installation script for TiLe Desktop on Fedora / Linux.
set -euo pipefail

APP_ID="io.github.doctorxch.TiLeDesktop"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"
BIN_DIR="${HOME}/.local/bin"
INSTALL_APP_DIR="${DATA_HOME}/tile-desktop/app"
APPLICATIONS_DIR="${DATA_HOME}/applications"
METAINFO_DIR="${DATA_HOME}/metainfo"
ICON_SVG_DIR="${DATA_HOME}/icons/hicolor/scalable/apps"
ICON_PNG_DIR="${DATA_HOME}/icons/hicolor/512x512/apps"

echo "==> Installing TiLe Desktop (${APP_ID}) into ${DATA_HOME}..."

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js and npm are required to build and install TiLe Desktop." >&2
  exit 1
fi

cd "${REPO_DIR}"

if [ ! -d "node_modules" ]; then
  echo "==> Installing npm dependencies..."
  npm install
fi

echo "==> Building renderer and Electron main process..."
npm run build

echo "==> Copying application bundle to ${INSTALL_APP_DIR}..."
rm -rf "${INSTALL_APP_DIR}"
mkdir -p "${INSTALL_APP_DIR}" "${BIN_DIR}" "${APPLICATIONS_DIR}" "${METAINFO_DIR}" "${ICON_SVG_DIR}" "${ICON_PNG_DIR}"

cp -a "${REPO_DIR}/package.json" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/dist" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/dist-electron" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/assets" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/locales" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/build" "${INSTALL_APP_DIR}/"
cp -a "${REPO_DIR}/node_modules" "${INSTALL_APP_DIR}/"

LAUNCHER="${BIN_DIR}/tile-desktop"
cat > "${LAUNCHER}" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
unset ELECTRON_RUN_AS_NODE
APP_DIR="${XDG_DATA_HOME:-${HOME}/.local/share}/tile-desktop/app"
ELECTRON_BIN="${APP_DIR}/node_modules/.bin/electron"
if [ ! -x "${ELECTRON_BIN}" ]; then
  echo "Error: TiLe Desktop Electron runtime not found in ${APP_DIR}" >&2
  exit 1
fi
exec "${ELECTRON_BIN}" "${APP_DIR}" \
  --ozone-platform-hint=auto \
  --enable-wayland-ime \
  --class=io.github.doctorxch.TiLeDesktop \
  "$@"
EOF
chmod +x "${LAUNCHER}"

echo "==> Installing icons and desktop integration..."
install -Dm644 "${REPO_DIR}/data/icons/hicolor/scalable/apps/${APP_ID}.svg" \
  "${ICON_SVG_DIR}/${APP_ID}.svg"
if [ -f "${REPO_DIR}/build/icon.png" ]; then
  install -Dm644 "${REPO_DIR}/build/icon.png" "${ICON_PNG_DIR}/${APP_ID}.png"
fi

sed "s|^Exec=tile-desktop|Exec=${LAUNCHER}|" \
  "${REPO_DIR}/data/${APP_ID}.desktop" > "${APPLICATIONS_DIR}/${APP_ID}.desktop"
chmod 644 "${APPLICATIONS_DIR}/${APP_ID}.desktop"

install -Dm644 "${REPO_DIR}/data/${APP_ID}.metainfo.xml" \
  "${METAINFO_DIR}/${APP_ID}.metainfo.xml"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APPLICATIONS_DIR}" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${DATA_HOME}/icons/hicolor" || true
fi

echo ""
echo "Installation complete!"
echo "  Launcher: ${LAUNCHER}"
echo "  Desktop file: ${APPLICATIONS_DIR}/${APP_ID}.desktop"
echo "  Run 'tile-desktop' or launch 'TiLe Desktop' from GNOME Overview."
