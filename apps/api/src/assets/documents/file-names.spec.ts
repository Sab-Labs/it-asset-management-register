import { contentDisposition, displayName, inlineDisposition } from './file-names';

describe('displayName', () => {
  it('keeps an ordinary name', () => {
    expect(displayName('Invoice 2026-11.pdf')).toBe('Invoice 2026-11.pdf');
  });

  it.each([
    ['../../etc/passwd', 'passwd'],
    ['C:\\Windows\\system32\\evil.pdf', 'evil.pdf'],
    ['bad\u0000name\r\n.pdf', 'badname.pdf'],
    ['invoice\u202Efdp.exe', 'invoicefdp.exe'],
    ['   ', 'document'],
    ['', 'document'],
    ['..', 'document'],
  ])('makes %j safe as %j', (raw, expected) => {
    expect(displayName(raw)).toBe(expected);
  });

  it('keeps at most 200 characters', () => {
    expect(displayName(`${'a'.repeat(250)}.pdf`)).toHaveLength(200);
  });
});

describe('contentDisposition', () => {
  it('sends an attachment with a plain name', () => {
    expect(contentDisposition('Invoice.pdf')).toBe(
      `attachment; filename="Invoice.pdf"; filename*=UTF-8''Invoice.pdf`,
    );
  });

  it('cannot be broken out of with quotes or line breaks', () => {
    const header = contentDisposition('a";\r\nSet-Cookie: x=1.pdf');
    expect(header).not.toMatch(/[\r\n]/);
    expect(header.startsWith('attachment; filename="a____Set-Cookie: x=1.pdf"; ')).toBe(true);
  });

  it('keeps non-ASCII names in the encoded form and replaces them in the plain one', () => {
    expect(contentDisposition('Rechnung März.pdf')).toBe(
      `attachment; filename="Rechnung M_rz.pdf"; filename*=UTF-8''Rechnung%20M%C3%A4rz.pdf`,
    );
  });

  it('percent-encodes the characters RFC 5987 does not allow bare', () => {
    expect(contentDisposition("it's (1)*.pdf")).toBe(
      `attachment; filename="it's (1)*.pdf"; filename*=UTF-8''it%27s%20%281%29%2A.pdf`,
    );
  });
});

describe('inlineDisposition', () => {
  it('shows the file in place, escaped the same way as a download', () => {
    expect(inlineDisposition('Laptop "front";.png')).toBe(
      `inline; filename="Laptop _front__.png"; filename*=UTF-8''Laptop%20%22front%22%3B.png`,
    );
  });

  it('cannot be broken out of with line breaks', () => {
    expect(inlineDisposition('a\r\nSet-Cookie: x=1.png')).not.toMatch(/[\r\n]/);
  });
});
