// CC-06: every signed-in page answers its real HTTP status. Pages have no loading.tsx or
// Suspense boundary, so a record page decides 404 before anything streams; a streaming
// boundary added later would turn these into 200 and fail here.

const LIST_PAGES = [
  '/',
  '/departments',
  '/locations',
  '/asset-categories',
  '/employees',
  '/users',
  '/assets',
  '/assignments',
  '/returns',
  '/transfers',
  '/warranty',
  '/maintenance',
  '/my-assets',
  '/notifications',
  '/profile',
  '/settings',
  '/reports',
  '/audit-log',
  '/departments/new',
  '/locations/new',
  '/asset-categories/new',
  '/employees/new',
  '/users/new',
  '/assets/new',
];

const RECORD_PAGES = [
  '/departments',
  '/locations',
  '/asset-categories',
  '/employees',
  '/users',
  '/assets',
  '/assignments',
  '/returns',
  '/transfers',
  '/maintenance',
  '/audit-log',
];

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

export async function runPageStatus({ results, admin }) {
  results.start('Page HTTP status (no streamed 200 for a missing record)');
  for (const path of LIST_PAGES) {
    const response = await admin.page(path);
    results.check(`page ${path} answers 200`, response.status === 200, String(response.status));
  }
  for (const base of RECORD_PAGES) {
    const unknown = await admin.page(`${base}/${UNKNOWN_ID}`);
    results.check(
      `unknown record under ${base} answers HTTP 404`,
      unknown.status === 404,
      String(unknown.status),
    );
    const malformed = await admin.page(`${base}/not-a-uuid`);
    results.check(
      `malformed id under ${base} answers HTTP 404`,
      malformed.status === 404,
      String(malformed.status),
    );
  }
}
