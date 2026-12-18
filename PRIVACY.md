# Privacy Policy

**Last updated:** December 18, 2026

This Privacy Policy explains how **ESP32 Service Uptime Monitor** (`https://esp32-service-uptime-monitor.com/`, maintained by Gyengus) handles information when you visit this website or use the firmware.

---

## 1. Data Controller & Contact

This website is operated by **Gyengus** as the independent maintainer of the ESP32 Service Uptime Monitor project.

If you have any privacy questions or wish to exercise your GDPR data protection rights (access, rectification, erasure, restriction, or objection), please reach out using our [Contact Form](./?contact=privacy).

---

## 2. Website Hosting (GitHub Pages)

This static documentation website is hosted on **GitHub Pages** (GitHub, Inc.). When you access the site, GitHub may automatically process technical connection data (such as your IP address, browser user agent, requested URL, and timestamp) in server logs to deliver the site securely and prevent abuse. For details, see the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

---

## 3. Cookies, Local Storage & Analytics (Google Consent Mode v2)

We use **Google Tag Manager (`GTM-PGXR4C43`)** and **Google Analytics 4 (GA4)** with **Google Consent Mode v2** configured to **default denied**:

- **Before you consent (default state):** `analytics_storage`, `ad_storage`, `ad_user_data`, and `ad_personalization` are all set to `denied` with `ads_data_redaction` enabled. No `_ga` or other analytics cookies are stored on your device. Only cookieless, anonymized pings may be sent.
- **If you click "Accept":** `analytics_storage` is updated to `granted`, allowing GA4 to set analytics cookies (`_ga`, `_ga_*`) to help us understand page visits, board selections, documentation usage, and Web Flasher interactions. Advertising storage and personalization remain `denied`.
- **If you click "Essential only" or withdraw consent:** Analytics cookies are not set, and any previously stored `_ga`, `_ga_*`, or `_gid` cookies are cleared from your browser.

### Changing or Withdrawing Consent

You can review, change, or withdraw your consent at any time by clicking **Cookie Settings** in the website footer.

### Local Storage (Strictly Necessary / Functional)

To remember your interface preferences without using tracking cookies, the website stores two keys in your browser's `localStorage`:

| Key | Purpose | Values |
|---|---|---|
| `uptime-docs-consent` | Remembers your analytics consent choice so the banner is not shown repeatedly | `granted` / `denied` |
| `uptime-docs-theme` | Remembers your preferred light or dark color theme | `light` / `dark` |

You can clear these entries at any time through your browser's site data settings.

---

## 4. Contact & Commercial Licensing Form

When you submit a message through the [Contact Form](./?contact=privacy) on the homepage, we process the information you provide:

- Inquiry type
- Your name
- Your contact email address
- Your message

The form is transmitted over HTTPS to a Google Cloud Function hosted in the European Union (`europe-west1`) solely to deliver your inquiry and allow us to respond. We do not sell your contact details, add you to marketing mailing lists, or share your message with third parties beyond the infrastructure required to deliver the correspondence.

**Legal basis (GDPR Art. 6(1)):** Performance of pre-contractual steps or legitimate interest in responding to your inquiry (Art. 6(1)(b) and Art. 6(1)(f)).

**Retention:** Messages are kept only for as long as necessary to handle your inquiry or fulfill applicable commercial/legal obligations. You may request deletion at any time via the [Contact Form](./?contact=privacy).

---

## 5. Third-Party Resources & Web Flasher

- **CDN Scripts (`unpkg.com`):** The overview page loads `esp-web-tools` and the API documentation page loads `swagger-ui-dist` from `unpkg.com`. Requesting these scripts exposes standard HTTP request metadata (such as IP address and user agent) to the CDN provider.
- **Browser Web Flasher & Improv Wi-Fi:** Flashing firmware via Web Serial and provisioning Wi-Fi credentials via Improv Wi-Fi happen **100% locally** between your browser and your ESP32 over USB. Your Wi-Fi credentials and device data are never transmitted to our servers.

---

## 6. ESP32 Firmware Privacy

The **ESP32 Service Uptime Monitor** firmware runs entirely locally on your own hardware and network. It contains **no telemetry, no analytics, and no cloud account requirements**. Outbound network requests are made exclusively to the HTTP/HTTPS services you configure to monitor and, if enabled, to your own Discord webhook URL.

---

## 7. Your Rights Under GDPR

If you are located in the European Economic Area (EEA), the UK, or Switzerland, you have the right to:

- Request access to personal data we hold about you
- Request rectification or erasure of your personal data
- Request restriction of or object to processing
- Withdraw your analytics consent at any time via **Cookie Settings** in the footer (without affecting the lawfulness of processing prior to withdrawal)
- Lodge a complaint with your local data protection supervisory authority

To exercise any of these rights, please submit a **Privacy / GDPR Request** via the [Contact Form](./?contact=privacy).

---

## 8. Changes to This Policy

We may update this Privacy Policy from time to time to reflect technical or legal changes. The "Last updated" date at the top of this page indicates when the latest revision took effect.
