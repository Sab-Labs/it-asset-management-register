// Shared helpers for the end-to-end checks: a cookie-keeping HTTP client and a result recorder.
import { randomBytes } from 'node:crypto';

export const WEB_ORIGIN = 'http://localhost:3000';

/** A strong synthetic password, new on every call. */
export function strongPassword() {
  return `E2e-${randomBytes(12).toString('base64url')}!7b`;
}

export class Results {
  constructor() {
    this.items = [];
    this.section = '';
  }

  start(section) {
    this.section = section;
    console.log(`\n## ${section}`);
  }

  check(name, ok, detail = '') {
    this.items.push({ section: this.section, name, ok: Boolean(ok) });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `  -> ${detail}`}`);
  }

  get passed() {
    return this.items.filter((item) => item.ok).length;
  }

  get failed() {
    return this.items.filter((item) => !item.ok);
  }
}

/** Talks to the web app the way a browser does: same origin, cookies kept between calls. */
export class Client {
  constructor(base = WEB_ORIGIN) {
    this.base = base;
    this.jar = new Map();
  }

  cookieHeader() {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  absorb(response) {
    for (const raw of response.headers.getSetCookie()) {
      const [pair = ''] = raw.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(raw)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }

  async api(method, path, body) {
    const response = await fetch(`${this.base}/api/v1${path}`, {
      method,
      redirect: 'manual',
      headers: {
        Origin: WEB_ORIGIN,
        Cookie: this.cookieHeader(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.absorb(response);
    const text = await response.text();
    let json = null;
    try {
      json = text === '' ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, json, headers: response.headers, text };
  }

  /** Multipart upload, as the browser sends it: fetch sets the boundary header itself. */
  async upload(path, form) {
    const response = await fetch(`${this.base}/api/v1${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { Origin: WEB_ORIGIN, Cookie: this.cookieHeader() },
      body: form,
    });
    this.absorb(response);
    const text = await response.text();
    let json = null;
    try {
      json = text === '' ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, json, headers: response.headers, text };
  }

  async page(path) {
    const response = await fetch(`${this.base}${path}`, {
      redirect: 'manual',
      headers: { Cookie: this.cookieHeader() },
    });
    this.absorb(response);
    return {
      status: response.status,
      location: response.headers.get('location'),
      html: await response.text(),
    };
  }

  signIn(email, password) {
    return this.api('POST', '/auth/login', { email, password });
  }
}

/** Full employee body: nullable fields are required keys in the API. */
export function employeeBody(fields) {
  return {
    contactNumber: null,
    designation: null,
    departmentId: null,
    locationId: null,
    reportingManagerId: null,
    userId: null,
    ...fields,
  };
}
