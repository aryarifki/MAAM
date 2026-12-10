<p align="center">
  <img src="assets/banner.webp" alt="MAAM — Multi-Agent Account Manager" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Android%2010%2B%20%7C%20Desktop-E05A2B?style=flat-square&logo=rust&logoColor=white" alt="Platform: Android 10+ | Desktop" />
  <img src="https://img.shields.io/badge/Core-Rust-11161D?style=flat-square&logo=rust&logoColor=white" alt="Core: Rust" />
  <img src="https://img.shields.io/github/license/aryarifki/MAAM?style=flat-square" alt="License" />
  <img src="https://img.shields.io/github/stars/aryarifki/MAAM?style=flat-square" alt="GitHub Stars" />
</p>

# Muse Account Manager (MAAM)

**Muse Account Manager (MAAM)** is an Android-focused (**Android 10+ / API 29**, `arm64-v8a`) multi-account AI assistant manager built with **Tauri 2 + Rust + TypeScript**. It provides **full session isolation**, **fast account switching**, **real-time quota tracking**, **native protocol channels**, **multi-AI collaboration groups**, and **per-account proxy routing**.

> This repository ([`aryarifki/MAAM`](https://github.com/aryarifki/MAAM)) is a maintained fork of [`ldjx7/multi-agent-account-manager`](https://github.com/ldjx7/multi-agent-account-manager) (Apache-2.0, synced upstream baseline `v0.5.1`).

---

## Table of Contents

- [Key Additions & Differences vs. Upstream](#key-additions--differences-vs-upstream)
- [Core Features](#core-features)
- [Documentation](#documentation)
- [Building](#building)
- [License & Attribution](#license--attribution)

## Key Additions & Differences vs. Upstream

| Area | Upstream (`ldjx7/multi-agent-account-manager`) | This Fork (`aryarifki/MAAM`) |
| :--- | :--- | :--- |
| **App Identity & Android Target** | Upstream desktop/mobile package defaults | Dedicated Android package `id.aryarifki.musemanager`, `account-session` plugin namespace `id.aryarifki.musemanager.session`, `minSdkVersion 29` (Android 10+), stripped ARM64 binaries |
| **Localization & Language** | Chinese-first UI | **Bahasa Indonesia** as the default language (`src/i18n.ts`, `src/locales/id.ts`) with full English parity (`src/locales/en.ts`), translated backend/updater messages, and zero-CJK-leakage coverage |
| **Group Knowledge Markdown Import** | Manual copy-paste across 4 separate tabs | **Import Markdown** & **Download Template** buttons in the Group Knowledge dialog (`src/groupKnowledgeMarkdown.ts`): parses 1 `.md` file into all 4 sections with an editable preview, character counters, parser warnings, and round-trip template generation |
| **Member Role Limit & Site Rules Routing** | 120-char member role limit; Site Rules tab only accepts `site_adapters.json` JSON arrays | Raised `member_roles.role` limit to **500 characters** across frontend & Rust; **smart routing** for `# Site Rules` so AI policy prose is automatically added as an `"Aturan Situs"` shared skill (sent to AI members) while valid JSON arrays still update `site_adapters.json` |
| **Realtime Proxy Pool Preset** | Manual proxy entry | Built-in **Realtime SOCKS5 Preset** (`proxifly/free-proxy-list`) using WebView native fetch with 60s caching, Rust fallback, and country filters (SG, US, All Countries) |
| **Mobile UX & Theme** | Standard upstream styling | **Lazytrader MD3 theme**, group long-press/delete actions, instant mobile quota sync, Android back-button handling, and disabled startup auto-open webview |
| **Android Reliability Hardening** | Standard OAuth & storage handling | Foregrounding Android before Dot OAuth token exchange, DoH-by-IP fallback, backup recovery + `fsync` directory durability in `storage.rs`, and state refresh on app resume |
| **In-App Updater & Changelogs** | Points to upstream releases | Points to `aryarifki/MAAM` GitHub Releases (`ci-latest` & tagged releases) with **new-commit-only changelogs** (`before..HEAD`) and an auto-update prompt |
| **CI/CD & Upstream Tracking** | Upstream workflows | Automated **Build Android ARM64 APK** workflow (`.github/workflows/release.yml` with Gradle cache & GCS Maven mirror) + daily **Upstream Watch** workflow (`.github/workflows/upstream-watch.yml`) |

---

## Core Features

- **Multi-Provider Support:**
  - **Muse · Meta:** Native Noise/Protobuf protocol (including media attachments), email detection, quota & extra-quota sync, and Space preview.
  - **Hark:** PKCE login via system browser, daily & monthly limit sync.
  - **Cue (`cue.im`):** RPC + Socket.IO streaming, Google OAuth, official Agent sync, and isolated local custom roles.
  - **ChatGPT · Dot:** OpenAI OAuth PKCE, `aeon` protocol, 5-hour/weekly limits & Credits balance sync.
  - **Xiaodou:** Phone/verification-code, QR, or Cookie login.
  - **External APIs / Custom Sites:** OpenAI-compatible endpoints, local CLI agents, and isolated custom HTTPS web providers.
- **Multi-AI Collaboration Groups:**
  - Combine multiple accounts/providers in a single group chat with 3 workflow modes: **Parallel**, **Sequential Review**, and **A2A Relay**.
  - Supports `@member` / `@all` mentions, *Shared Context*, *Shared Skills*, *Member Roles* (up to 500 chars), **Markdown Knowledge Import / Template Download**, and conversation export to Markdown.
- **Per-Account Proxy Routing (HTTP / SOCKS5 Upstream):**
  - Route each account through a different HTTP or SOCKS5 proxy (e.g., local Clash/NekoBox/v2rayNG, external proxy servers, or the built-in `proxifly` SOCKS5 preset).
  - See **[docs/PANDUAN_PROXY_ANDROID.md](docs/PANDUAN_PROXY_ANDROID.md)** for setup details.
- **Local Storage & Encrypted Sync Bundle:**
  - All data is stored privately on-device (no external server required).
  - Manual cross-device export/import (Desktop ↔ Android) via AES-256-GCM encrypted `.maam` bundles.

---

## Documentation

- **[Android Proxy Setup Guide](docs/PANDUAN_PROXY_ANDROID.md)** — Step-by-step instructions for connecting per-account proxies via Clash, NekoBox, v2rayNG, or external proxies.
- **[Application Blueprint](docs/BLUEPRINT.md)** — Tauri 2 Mobile architecture, module design, and development roadmap.

---

## Building

### Build Android ARM64 APK via GitHub Actions

1. Open the **Actions** tab in [`aryarifki/MAAM`](https://github.com/aryarifki/MAAM/actions).
2. Select **Build Android ARM64 APK** (`.github/workflows/release.yml`) and click **Run workflow** (or push to `main` / push a `v*` tag).
3. Choose `android_variant`:
   - **`debug`** *(default)* — builds an unsigned/debug-signed test APK without requiring keystore secrets.
   - **`release`** — builds a signed release APK (requires `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` secrets).
4. Download the `.apk` directly from **Releases** (`ci-latest`, `debug-latest`, or `v*`) or from the workflow run **Summary**.

### Local Frontend Verification & Parser Tests

```bash
npm ci
npm run build
node scripts/test-group-knowledge-markdown.mjs
```

---

## License & Attribution

Licensed under the **Apache License 2.0** (see [LICENSE](LICENSE)), adapted from [`ldjx7/multi-agent-account-manager`](https://github.com/ldjx7/multi-agent-account-manager).

---

<p align="center">Maintained by <a href="https://github.com/aryarifki">Arya Rifki</a> · <a href="https://avenia.my.id">avenia.my.id</a></p>
