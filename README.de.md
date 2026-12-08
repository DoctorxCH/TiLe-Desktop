**Deutsch** | [English](README.md)

# TiLe Desktop

<p>
  <img src="data/icons/hicolor/scalable/apps/io.github.doctorxch.TiLeDesktop.svg" width="84" alt="TiLe Desktop Logo" />
</p>

**TiLe Desktop** ist eine plattformübergreifende E-Mail-, Kalender-, Aufgaben-, Kontakt- und KI-Produktivitäts-Suite für **Linux (Fedora Workstation / GNOME Wayland)** und **Windows 10/11** — portiert aus dem TiLe-Android-Projekt auf Basis von Electron, React und TypeScript.

---

## Funktionen

- **Multi-Account-Mail (`IMAP / SMTP` & `Microsoft Outlook OAuth2 PKCE`):**
  - Automatische Server-Erkennung für GMX, Web.de, Telekom / T-Online, Gmail, iCloud, Yahoo, Outlook/Hotmail, Posteo, Mailbox.org, Strato, IONOS, Fastmail, Proton Mail Bridge und eigene IMAP/SMTP-Server.
  - `IMAP IDLE` Push-Synchronisation im Hintergrund + einstellbares Abrufintervall.
  - Intelligente Konversations-Threads, 3-Spalten-Desktop-Layout, Mehrfachauswahl, Rechtsklick-Kontextmenü, Rückgängig-Timer beim Senden sowie automatische Sortierung (`Posteingang`, `Angebote`, `Newsletter`, `Spam`).
- **Rich-HTML-Editor & KI-Assistenten (BYOK):**
  - Nutzung eigener API-Schlüssel für **Google Gemini**, **OpenRouter** sowie **OpenAI-kompatible / lokale Ollama**-Endpunkte.
  - Zusammenfassungen, Smart-Replies, KI-Entwürfe, Korrekturlesen inkl. Klarheits-Score, automatische Aufgaben-Extraktion, KI-Tagesbericht (Daily Digest) und Vision-KI-Screenshot-Erkennung für Zugangsdaten.
- **Kalender, Aufgaben & Kontakte:**
  - Monats- und Agenda-Ansicht mit **CalDAV**, **ICS / Webcal**-Feeds, **Microsoft Outlook** sowie direkter Verarbeitung von `.ics`-Termineinladungen in E-Mails.
  - Aufgabenverwaltung mit natürlicher Spracheingabe (`„Zahnarzt anrufen morgen 14:30 dringend“`), Unteraufgaben, Wiederholung und Kalender-Verknüpfung.
  - Lokales Kontaktbuch mit VIP-Priorität sowie `.vcf`-vCard-Import/-Export.
- **Desktop-Sicherheit & Datenschutz:**
  - Passwörter, OAuth-Tokens und KI-Schlüssel werden über den System-Schlüsselbund (`safeStorage`: GNOME Keyring / KWallet / Windows DPAPI) geschützt.
  - Tracking-Pixel-Blocker, bereinigtes HTML-Rendering (`DOMPurify`) und optionale Ende-zu-Ende-Verschlüsselung (**RSA-2048 OAEP + AES-256-GCM**).
- **Zweisprachig & Design-Modi:**
  - Komplett auf **Deutsch & Englisch** mit direktem Flaggen-Umschalter (`🇩🇪 DE` / `🇬🇧 EN`) in der Kopfleiste.
  - Sauberes **Hell-, Dunkel- und System-Design** für GNOME Wayland und Windows 10/11.

---

## Installation

### Fedora / Linux (lokale Benutzerinstallation ohne `sudo`)

Voraussetzung: **Node.js (>= 20)** und **npm**

```bash
git clone https://github.com/DoctorxCH/TiLe-Desktop.git
cd TiLe-Desktop
./install.sh
```

Das Skript installiert TiLe Desktop sauber unter `~/.local/share/tile-desktop/app`, legt das Kommando `~/.local/bin/tile-desktop` an und registriert den Desktop-Starter (`StartupWMClass=io.github.doctorxch.TiLeDesktop`) samt SVG-Icon für GNOME Wayland.

Deinstallation:

```bash
./uninstall.sh
```

### Fedora `.rpm` / Linux `.AppImage` erstellen

```bash
npm install
npm run pack:rpm       # Erzeugt release/*.rpm
npm run pack:appimage  # Erzeugt release/*.AppImage
```

### Windows 10/11 (`.exe` / `.msi`)

```powershell
npm install
npm run pack:win
```

Automatisierte Linux- und Windows-Builds sind zusätzlich über GitHub Actions (`.github/workflows/build.yml`) eingerichtet.

---

## Tastaturkürzel

| Kürzel | Aktion |
| --- | --- |
| `Strg + N` | Neue E-Mail verfassen |
| `Strg + R` | Alle Konten synchronisieren |
| `Strg + F` | Postfach durchsuchen |
| `Strg + 1..7` | Zwischen Hauptbereichen wechseln |
| `R` | Auf ausgewählte E-Mail antworten |
| `E` | Ausgewählte E-Mail archivieren |
| `Entf` | Ausgewählte E-Mail löschen |
| `Esc` | Dialog schließen oder Auswahl aufheben |

---

## Projekt unterstützen

Wenn dir TiLe Desktop im Alltag hilft, freue ich mich über jede Unterstützung:

<p>
  <a href="https://buymeacoffee.com/doctorxch">
    <img src="assets/buymeacoffee_qr.png" width="130" alt="Buy Me a Coffee QR-Code" style="background:#ffffff;border-radius:14px;padding:10px;" />
  </a>
</p>

☕ **Buy Me a Coffee:** [https://buymeacoffee.com/doctorxch](https://buymeacoffee.com/doctorxch)

---

## Autor & Lizenz

- **Autor:** Martin Kurka (DoctorxCH)
- **Lizenz:** [MIT-Lizenz](LICENSE) — `Copyright (c) 2026 Martin Kurka (DoctorxCH)`
- **Fehler melden & Ideen:** [GitHub Issues](https://github.com/DoctorxCH/TiLe-Desktop/issues)
