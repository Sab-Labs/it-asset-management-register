# Asset image gallery — design

**Date:** 2026-12-18 · **Decision:** DOC-6 (`docs/decisions.md`) · **Threats:** T164, T165, R9 (`docs/security/module-03-assets-threat-model.md`)

## Intent

REQ Module 4 asks to upload asset images. Uploading already worked (kind `image`, PNG or JPEG up to 5 MB, scanned before release), but images were listed only as download links. This change shows clean images as pictures on the asset page.

## Goals and non-goals

- **Goals:**
  - Clean images of an asset appear as a gallery in its Documents card.
  - Anyone who can list the asset's documents sees them; nobody else does.
- **Non-goals:**
  - A main photo.
  - Thumbnails in the asset list.
  - Resizing or re-encoding.
  - Images for maintenance tickets.
  - Schema changes.
- **Anti-goals:**
  - Showing quarantined or infected bytes.
  - Rendering any non-image file inline.

## Decisions

| Topic          | Decision                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Route          | `GET /assets/:id/documents/:documentId/view`; `assets.read` or `assets.read.department`, plus the asset scope                              |
| What it serves | A current, clean document of kind `image` of the asset itself; any other kind, a ticket document or a removed one is 404; unscanned is 409 |
| Headers        | Inline disposition, stored type, `nosniff`, `default-src 'none'`, CORP `same-origin`, `private, no-store`                                  |
| Audit          | Views are not audited (developer decision); downloads still are                                                                            |
| UI             | `ImageGallery` in the design system; square tiles open the full image in a new tab; waiting images are counted, never shown                |

## Approaches considered

1. **A separate inline view route (chosen).** Downloads keep their meaning and their audit rows.
2. **The download URL in `<img>`.** No new code, but it writes an audit row per image on every visit. The developer rejected it.
3. **Server-made thumbnails.** These need an image library dependency and a security review; disproportionate.

## Left to the builder

- **Full-size images:** tiles load the full image. Large photos cost bandwidth, but uploads are capped at 5 MB.
