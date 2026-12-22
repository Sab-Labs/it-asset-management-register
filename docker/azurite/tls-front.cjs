'use strict';
// HTTPS in front of the local Azurite (STO-5). The containerized API runs in production mode,
// which accepts only an https Blob endpoint; Azurite itself speaks http to the dev servers. This
// ends TLS inside Azurite's own network namespace, so plain http never leaves loopback.
// Local development only.
const { readFileSync } = require('node:fs');
const net = require('node:net');
const tls = require('node:tls');

const server = tls.createServer(
  {
    key: readFileSync('/tls/key.pem'),
    cert: readFileSync('/tls/cert.pem'),
    minVersion: 'TLSv1.2',
  },
  (client) => {
    const azurite = net.connect(10000, '127.0.0.1');
    client.on('error', () => azurite.destroy());
    azurite.on('error', () => client.destroy());
    client.on('close', () => azurite.destroy());
    azurite.on('close', () => client.destroy());
    client.pipe(azurite).pipe(client);
  },
);
// A failed handshake ends that connection only.
server.on('tlsClientError', () => undefined);
server.listen(10443, '0.0.0.0');
process.on('SIGTERM', () => process.exit(0));
