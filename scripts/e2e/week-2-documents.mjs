// Week 2, M3: asset documents through the built web app (DOC-E01). Uploads stay quarantined
// because no malware scanner is configured (DOC-1, SEC-12), so downloads must be refused.

/** A small, well-formed PDF built in memory: synthetic content only. */
function samplePdf() {
  const body = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n';
  return new Blob([body], { type: 'application/pdf' });
}

export async function runDocuments({ results, roleClients }) {
  results.start('Asset documents');
  const manager = roleClients.asset_manager?.client;
  const employee = roleClients.employee?.client;

  const assets = await manager?.api('GET', '/assets?search=E2E%20monitor');
  const asset = assets?.json?.items?.find((item) => item.name === 'E2E monitor');
  results.check('the e2e asset is available for documents', asset !== undefined);
  const base = `/assets/${asset?.id ?? 'missing'}/documents`;

  const form = new FormData();
  form.set('kind', 'invoice');
  form.set('file', samplePdf(), 'e2e-invoice.pdf');
  const uploaded = await manager?.upload(base, form);
  results.check(
    'an Asset Manager uploads a PDF and it is quarantined',
    uploaded?.status === 201 && uploaded.json?.scanStatus === 'quarantined',
    `status ${uploaded?.status} ${uploaded?.json?.code ?? uploaded?.json?.scanStatus ?? ''}`,
  );

  const listed = await manager?.api('GET', base);
  results.check(
    'the document is listed on the asset',
    listed?.status === 200 && listed.json?.some((item) => item.id === uploaded?.json?.id) === true,
    `status ${listed?.status}`,
  );

  const download = await manager?.api('GET', `${base}/${uploaded?.json?.id ?? 'missing'}/download`);
  results.check(
    'a quarantined document cannot be downloaded',
    download?.status === 409 && download.json?.code === 'DOCUMENT_NOT_AVAILABLE',
    `status ${download?.status} ${download?.json?.code ?? ''}`,
  );

  const spoofed = new FormData();
  spoofed.set('kind', 'document');
  spoofed.set(
    'file',
    new Blob(['<html><script>x</script></html>'], { type: 'application/pdf' }),
    'x.pdf',
  );
  const refusedFile = await manager?.upload(base, spoofed);
  results.check(
    'a file pretending to be a PDF is refused',
    refusedFile?.status === 400 && refusedFile.json?.code === 'UNSUPPORTED_FILE',
    `status ${refusedFile?.status} ${refusedFile?.json?.code ?? ''}`,
  );

  const denied = await employee?.api('GET', base);
  results.check(
    'an Employee cannot list asset documents',
    denied?.status === 403,
    `status ${denied?.status}`,
  );

  const page = await manager?.page(`/assets/${asset?.id ?? 'missing'}`);
  results.check(
    'the asset page shows the document awaiting scan',
    page?.status === 200 &&
      page.html.includes('e2e-invoice.pdf') &&
      page.html.includes('Awaiting scan'),
    `status ${page?.status}`,
  );
}
