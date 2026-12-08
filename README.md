[Deutsch](README.de.md) | **English**

# TiLe Desktop

<p>
  <img src="data/icons/hicolor/scalable/apps/io.github.doctorxch.TiLeDesktop.svg" width="84" alt="TiLe Desktop Logo" />
</p>

**TiLe Desktop** is a cross-platform desktop email, calendar, task, contact, and AI productivity suite for **Linux (Fedora Workstation / GNOME Wayland)** and **Windows 10/11**, ported from the TiLe Android project into an Electron + React + TypeScript architecture.

---

## Features

- **Multi-Account Mail (`IMAP / SMTP` & `Microsoft Outlook OAuth2 PKCE`):**
  - Automatic server presets for GMX, Web.de, Telekom / T-Online, Gmail, iCloud, Yahoo, Outlook/Hotmail, Posteo, Mailbox.org, Strato, IONOS, Fastmail, Proton Mail Bridge, and custom IMAP/SMTP servers.
  - Background `IMAP IDLE` push sync + configurable polling interval.
  - Smart Conversation Threading, 3-pane desktop split view, multi-select bulk actions, right-click context menu, Undo-Send timer, and optional auto-sorting into `INBOX`, `OFFERS`, `NEWSLETTER`, and `SPAM`.
- **Rich HTML Composer & AI Assistants (BYOK):**
  - Bring Your Own Key support for **Google Gemini**, **OpenRouter**, and **OpenAI-compatible / local Ollama** endpoints.
  - One-click email summarization, smart replies, AI draft composition, proofreading with clarity score, AI task extraction, AI Daily Digest, and Vision AI screenshot credential scanning.
- **Calendar, Tasks & Contacts:**
  - Month & Agenda views with **CalDAV**, **ICS / Webcal** feeds, **Microsoft Outlook** sync, and automatic `.ics` email invite parsing with RSVP actions.
  - Task organizer with natural-language quick-add (`parseQuickTaskCommand`), subtasks, recurrence, and Calendar linking.
  - Local contact book with VIP priority flags and `.vcf` vCard import/export.
- **Desktop Security & Privacy:**
  - Passwords, OAuth tokens, and AI keys encrypted via the OS keychain (`safeStorage`: GNOME Keyring / KWallet / Windows DPAPI).
  - Remote tracking-pixel blocker, sanitized HTML rendering (`DOMPurify`), and optional **RSA-2048 OAEP + AES-256-GCM** end-to-end encryption.
- **Bilingual & Theme-Aware:**
  - Full **German / English** UI with an instant flag switcher (`🇩🇪 DE` / `🇬🇧 EN`) in the header bar.
  - Native **Light**, **Dark**, and **System** themes matching GNOME Wayland and Windows 10/11.

---

## Installation

### Fedora / Linux (Local User Installation without `sudo`)

Requires **Node.js (>= 20)** and **npm**:

```bash
git clone https://github.com/DoctorxCH/TiLe-Desktop.git
cd TiLe-Desktop
./install.sh
```

This installs TiLe Desktop cleanly into `~/.local/share/tile-desktop/app`, places the `tile-desktop` command in `~/.local/bin/tile-desktop`, and registers the desktop entry (`StartupWMClass=io.github.doctorxch.TiLeDesktop`) and SVG icon for crisp GNOME Wayland taskbar rendering.

To uninstall:

```bash
./uninstall.sh
```

### Fedora `.rpm` / Linux `.AppImage` Packaging

```bash
npm install
npm run pack:rpm       # Generates release/*.rpm
npm run pack:appimage  # Generates release/*.AppImage
```

### Windows 10/11 (`.exe` / `.msi`)

```powershell
npm install
npm run pack:win
```

Prebuilt Linux (`.rpm`, `.AppImage`) and Windows (`.exe`, `.msi`) artifacts are also built via GitHub Actions (`.github/workflows/build.yml`).

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + N` | Compose new email |
| `Ctrl + R` | Sync all accounts |
| `Ctrl + F` | Focus inbox search |
| `Ctrl + 1..7` | Switch main workspace views |
| `R` | Reply to selected email |
| `E` | Archive selected email |
| `Delete` | Delete selected email |
| `Esc` | Close active dialog or clear selection |

---

## Support This Project

If TiLe Desktop saves you time in your daily workflow, feel free to support ongoing development:

<p>
  <a href="https://buymeacoffee.com/doctorxch">
    <img src="assets/buymeacoffee_qr.png" width="130" alt="Buy Me a Coffee QR Code" style="background:#ffffff;border-radius:14px;padding:10px;" />
  </a>
</p>

☕ **Buy Me a Coffee:** [https://buymeacoffee.com/doctorxch](https://buymeacoffee.com/doctorxch)

---

## Author & License

- **Author:** Martin Kurka (DoctorxCH)
- **License:** [MIT License](LICENSE) — `Copyright (c) 2026 Martin Kurka (DoctorxCH)`
- **Bug Reports & Feature Requests:** [GitHub Issues](https://github.com/DoctorxCH/TiLe-Desktop/issues)
