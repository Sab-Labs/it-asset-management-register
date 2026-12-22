# M3 — Asset documents: test cases

REQ Module 4 (invoices, documents, images), FUN-15, BR-11, US-31; plan A.1, A.5, C.7; decisions DOC-1 to DOC-4; threats T40, T49–T52, T59, T75–T78. Tests are written first and run red before the code.

## Design under test

- **Table `asset_documents`:** asset, kind (`invoice`, `document`, `image`), display name (sanitised, ≤ 200 characters), storage name (UUID, unique), content type, size in bytes, SHA-256, scan status (`quarantined`, `clean`), uploader, upload time, and removal time and remover (soft removal).
- **Accepted files (DOC-1):** recognised by their first bytes, never by the declared type or extension. PDF (`%PDF-`, `%%EOF` in its last 1 KB) up to 10 MB; PNG (signature, ends with the `IEND` chunk) and JPEG (`FF D8 FF`, ends with `FF D9`) up to 5 MB. Kind `image` takes PNG or JPEG only. Empty files, other types, data appended after the image end, and HTML, SVG, XML or script markup in the first 1 KB are refused (`UNSUPPORTED_FILE`).
- **Limits:** one file per request (`file` field) plus `kind`; at most 50 current documents per asset (`TOO_MANY_DOCUMENTS`); over 10 MB is 413; uploads use the strict rate limit.
- **Storage:** bytes are written to `UPLOAD_DIR/<uuid>`; the resolved path must stay inside `UPLOAD_DIR`. `UPLOAD_DIR` is required in production; elsewhere it defaults to `./var/uploads` (DOC-2). A failed database write removes the file.
- **Scanning (SEC-12, DOC-3):** a `FileScanner` gives `clean`, `infected` or `unavailable`. Until Security chooses a scanner, production has none, so every file stays `quarantined`. `infected` is refused with 422 `FILE_REJECTED` and nothing is stored.
- **Endpoints:**
  - `POST /assets/:id/documents` (`assets.manage`, multipart) → 201 document.
  - `GET /assets/:id/documents` (asset read scope) → current documents, newest first.
  - `GET /assets/:id/documents/:documentId/download` (asset read scope) → the bytes, only when `clean`; otherwise 409 `DOCUMENT_NOT_AVAILABLE`.
  - `DELETE /assets/:id/documents/:documentId` (`assets.manage`) → 204; soft removal, bytes kept (DOC-4).
- **Download headers:** stored content type, `Content-Disposition: attachment` with an ASCII `filename` and an RFC 5987 `filename*`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, `Cache-Control: no-store`.
- **Audit:** `asset.document.upload` (kind, type, size; never the name), `asset.document.download`, `asset.document.remove`; a refused upload writes `asset.document.upload FAILURE` with the reason code only.

## 1. Database

| Id      | Case                                                                                                    | Kind     |
| ------- | ------------------------------------------------------------------------------------------------------- | -------- |
| DOC-D01 | A document needs an existing asset (`fk_asset_documents_asset_id`) and uploader                         | negative |
| DOC-D02 | Storage names are unique (`uq_asset_documents_storage_name`)                                            | negative |
| DOC-D03 | Size must be 1 byte to 10 MB (`ck_asset_documents_size_bytes`)                                          | boundary |
| DOC-D04 | Content type must be `application/pdf`, `image/png` or `image/jpeg` (`ck_asset_documents_content_type`) | negative |
| DOC-D05 | Kind `image` cannot hold a PDF (`ck_asset_documents_image_kind`)                                        | negative |
| DOC-D06 | Display name not blank, SHA-256 is 64 hex characters                                                    | negative |
| DOC-D07 | Removal time and remover are both set or both empty (`ck_asset_documents_removal`)                      | negative |

## 2. Unit

| Id      | Case                                                                                                              | Kind               |
| ------- | ----------------------------------------------------------------------------------------------------------------- | ------------------ |
| DOC-U01 | Signatures: real PDF, PNG and JPEG samples are recognised                                                         | positive           |
| DOC-U02 | Spoofed content (text named `.pdf`, a GIF, an SVG, HTML) is refused                                               | security           |
| DOC-U03 | Polyglots: a PNG or JPEG with bytes after its end, a PDF without `%%EOF`, markup in the first 1 KB                | security           |
| DOC-U04 | Size limits: PDF 10 MB allowed, 10 MB + 1 refused; image 5 MB allowed, 5 MB + 1 refused; empty refused            | boundary           |
| DOC-U05 | Kind `image` with a PDF is refused                                                                                | negative           |
| DOC-U06 | Display names: path parts, control characters and bidi marks are removed; length capped; empty becomes `document` | security           |
| DOC-U07 | `Content-Disposition`: quotes, CR/LF and non-ASCII are made safe in `filename`, kept encoded in `filename*`       | security           |
| DOC-U08 | Storage path: a UUID name resolves inside `UPLOAD_DIR`; anything else is refused                                  | security           |
| DOC-U09 | Config: `UPLOAD_DIR` required and absolute in production; defaulted elsewhere                                     | positive, negative |

## 3. API integration

| Id      | Case                                                                                                                                  | Kind         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| DOC-I01 | Upload a PDF: 201, quarantined with no scanner, file on disk under a UUID name, SHA-256 stored                                        | positive     |
| DOC-I02 | With a scanner saying clean: status `clean`, download returns the exact bytes and safe headers                                        | positive     |
| DOC-I03 | Scanner says infected: 422 `FILE_REJECTED`, no row, no file, a FAILURE audit row                                                      | security     |
| DOC-I04 | Download of a quarantined document: 409 `DOCUMENT_NOT_AVAILABLE`                                                                      | security     |
| DOC-I05 | List shows current documents newest first; removed ones are hidden                                                                    | positive     |
| DOC-I06 | Remove: 204, hidden from the list, download 404, bytes kept, audit row                                                                | positive     |
| DOC-I07 | Spoofed type, polyglot, empty file, missing file, two files, unknown field, bad kind → 400                                            | negative     |
| DOC-I08 | 10 MB + 1 → 413 `PAYLOAD_TOO_LARGE`                                                                                                   | boundary     |
| DOC-I09 | The 51st current document → 409 `TOO_MANY_DOCUMENTS`                                                                                  | boundary     |
| DOC-I10 | A document id from another asset, or a random id → 404                                                                                | security     |
| DOC-I11 | A path-traversal file name is stored as a plain display name                                                                          | security     |
| DOC-I12 | A failed database write leaves no file behind                                                                                         | failure mode |
| DOC-I13 | View a clean image: exact bytes, inline disposition, `nosniff`, CSP, CORP `same-origin`, `private, no-store`; no audit row (DOC-6)    | positive     |
| DOC-I14 | View a clean PDF document: 404; view a quarantined image: 409 `DOCUMENT_NOT_AVAILABLE`                                                | security     |
| DOC-I15 | View a removed image, one through another asset, or a random id: 404; a malformed id: 400                                             | security     |
| DOC-I16 | The photo of an asset is its newest clean image, the same on the page and in the list; removing it brings back the one before (DOC-7) | positive     |
| DOC-I17 | An unscanned or infected image, a PDF, or an image filed as another kind is never the photo                                           | negative     |

## 4. Security

| Id      | Case                                                                                            | Expected                                                          |
| ------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| DOC-S01 | Upload and remove by each role                                                                  | 201/204 for Super Admin and Asset Manager; 403 for the others     |
| DOC-S02 | List and download by each role                                                                  | allowed with asset read scope; Employee 403                       |
| DOC-S03 | Department Manager on another department's asset                                                | 404 and `authz.denied`                                            |
| DOC-S04 | Anonymous, pending password, deactivated                                                        | 401, 403, 401                                                     |
| DOC-S05 | Upload from a foreign origin                                                                    | 403 `ORIGIN_NOT_ALLOWED`                                          |
| DOC-S06 | Audit rows never hold the file name or bytes                                                    | contract                                                          |
| DOC-S07 | View an image by each role; Department Manager on another department's asset; anonymous         | allowed with asset read scope, Employee 403; 404; 401             |
| DOC-S08 | Photo id for an employee who only holds the asset; for a Department Manager in their department | null, and the view route is 403; given, and the view route is 200 |

## 5. Frontend

| Id      | Case                                                                                                                             | Kind     |
| ------- | -------------------------------------------------------------------------------------------------------------------------------- | -------- |
| DOC-F01 | Documents list: name, kind, size, status; download link only for clean ones; "Awaiting scan" otherwise                           | positive |
| DOC-F02 | Upload form: labelled file and kind controls, sends multipart to the API, refreshes                                              | positive |
| DOC-F03 | Upload form refuses an empty choice and a file over 10 MB before sending                                                         | negative |
| DOC-F04 | API errors (`UNSUPPORTED_FILE`, `TOO_MANY_DOCUMENTS`, 413) are explained                                                         | negative |
| DOC-F05 | Remove asks for confirmation and sends DELETE                                                                                    | positive |
| DOC-F06 | Upload and remove are shown only with `assets.manage`                                                                            | security |
| DOC-F07 | Clean images appear as a gallery from the view address; PDFs are not in it; no gallery for a ticket                              | positive |
| DOC-F08 | Quarantined and infected images are never shown; waiting ones are counted ("1 image is…", "2 images are…")                       | security |
| DOC-F09 | Asset page and list show the photo, else the category icon; a photo that fails to load falls back to the icon                    | positive |
| DOC-F10 | Photo upload: sent as kind `image`; no file, a wrong type or over 5 MB is refused before sending; hidden without `assets.manage` | negative |

## 6. E2E

DOC-E01: the Asset Manager uploads a small PDF through the web origin; it is listed as awaiting scan, and its download is refused with 409. The Employee cannot list documents. Audit: `asset.document.upload SUCCESS` = 1.

## 7. Regression

All API, web, CI-script and e2e suites from Week 1, M1, M2a and M2b.

## 8. Coverage

API ≥ 80% lines and 70% branches overall; `src/assets` keeps its 90% floor, which covers the file checks.
