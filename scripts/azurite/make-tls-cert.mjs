// Creates the certificate for HTTPS between the containerized API and the local Azurite (STO-5):
//
//   node scripts/azurite/make-tls-cert.mjs
//
// Self-signed, for the host name `azurite` only, and trusted by nothing but the API container.
// The key stays in .azurite-tls/, which Git and the image builds ignore. An existing pair is kept.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const folder = join(root, '.azurite-tls');
const key = join(folder, 'key.pem');
const cert = join(folder, 'cert.pem');

if (existsSync(key) && existsSync(cert)) {
  console.log('Kept the existing certificate in .azurite-tls/. Delete the folder to replace it.');
} else {
  mkdirSync(folder, { recursive: true });
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-sha256', '-days', '365'],
      ...['-subj', '/CN=azurite', '-addext', 'subjectAltName=DNS:azurite'],
      ...['-keyout', key, '-out', cert],
    ],
    // Git for Windows rewrites arguments that look like paths, such as /CN=azurite.
    { stdio: 'pipe', env: { ...process.env, MSYS2_ARG_CONV_EXCL: '*' } },
  );
  console.log('Created .azurite-tls/key.pem and cert.pem, valid for 365 days.');
}
