# Organization logo — design

**Date:** 2026-12-17 · **Decisions:** BRAND-1, BRAND-2 (`docs/decisions.md`) · **Threats:** T151–T157, R8 (`docs/security/module-03-assets-threat-model.md`)

## Intent

A Super Admin can upload, replace and remove the organization's logo. The logo replaces the default mark next to "IT Asset Register" in the sidebar, and on the sign-in page. The requirements don't name a logo; it's a developer-requested addition under REQ §3.1 "Manage organization settings".

## Goals and non-goals

- **Goals:**
  - One current logo.
  - Only a Super Admin changes it; everyone sees it, signed in or not.
  - Uploads can't carry script, malware or decompression bombs.
  - Every change is attributable.
- **Non-goals:**
  - Several logos or themes.
  - Colour or name branding.
  - Resizing or re-encoding uploads.
- **Anti-goals:**
  - SVG.
  - Keeping an unscanned logo.
  - Exposing anything but the logo before sign-in.

## Decisions

| Topic          | Decision                                                                                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who changes it | `admin.settings.manage` (Super Admin) on `PUT` and `DELETE /settings/logo`                                                                                              |
| Who sees it    | Everyone. `GET /settings/branding` and `GET /settings/logo` are public, because the sign-in page shows it (developer decision; the first design kept it signed-in only) |
| Files          | PNG or JPEG judged by bytes; ≤ 512 KB; 16–2048 px per side from the header (BRAND-2); markup or trailing data refused                                                   |
| Malware        | ClamAV before storing; infected → 422 `FILE_REJECTED` and a failure audit row; no verdict → 503 `SCAN_UNAVAILABLE`, nothing stored                                      |
| Storage        | `organization_logos`, `bytea`; replace or remove marks the old row removed (history kept); a unique partial index allows one current row                                |
| Serving        | `nosniff`, `Content-Security-Policy: default-src 'none'`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: no-cache`; URL versioned by content hash         |
| Audit          | `settings.logo.upload` and `settings.logo.remove`, in the same transaction as the change                                                                                |
| UI             | Logo card on Settings for Super Admin: preview, file picker, upload or replace, remove with confirmation; sidebar and sign-in page show the logo or the default mark    |

## Approaches considered

1. **Database `bytea` with history rows (chosen).** Bytes and audit row commit together, and nothing goes on disk. Removal keeps history, matching the rule against hard deletes where history matters.
2. **File on disk via the document storage.** This reuses the existing storage, but adds orphan-file handling and a second place to back up.
3. **Singleton row overwritten in place.** Simpler, but loses the old logo.

## Left to the builder

- **Cache policy:** `no-cache` re-fetches the bytes on each view. The versioned URL would allow long-lived caching later.
- **No re-encoding:** uploads keep their metadata (such as EXIF), because there's no image library dependency.
