-- H-02, SEC-12: a quarantined upload that a later rescan finds infected. Its bytes are deleted and
-- the row is kept for history; like a quarantined file it can never be downloaded.
ALTER TYPE "document_scan_status" ADD VALUE 'infected';
