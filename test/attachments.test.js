import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { TEST_TOKEN, clientFor, withServer } from './helpers/scripted-server.js';

const PDF_BYTES = Buffer.from('%PDF-1.4 packing slip for order 1001');
const ATTACHMENT = {
  id: 913,
  filename: 'ORD-48213_Acme_packing-slip_20261208_102242.pdf',
  kind: 'packing_slip',
  size: PDF_BYTES.length,
  created_at: '2026-12-08T10:22:42.512000-08:00',
};

// The multipart part carrying the upload: its headers and its bytes.
function filePart(request) {
  const contentType = request.headers['content-type'];
  assert.match(contentType, /^multipart\/form-data; boundary=/);
  const boundary = contentType.split('boundary=')[1];
  const parts = request.body.toString('latin1').split(`--${boundary}`).slice(1, -1);
  assert.equal(parts.length, 1);
  const [head, ...rest] = parts[0].split('\r\n\r\n');
  return { head, bytes: Buffer.from(rest.join('\r\n\r\n').replace(/\r\n$/, ''), 'latin1') };
}

const uploadCases = [
  {
    id: 'Buffer with a filename',
    file: () => PDF_BYTES,
    options: { filename: 'note-1001.pdf' },
    filename: 'note-1001.pdf',
    partType: 'application/pdf',
  },
  {
    id: 'Uint8Array with a filename',
    file: () => new Uint8Array(PDF_BYTES),
    options: { filename: 'note-1001.pdf' },
    filename: 'note-1001.pdf',
    partType: 'application/pdf',
  },
  {
    id: 'Blob with its own type',
    file: () => new Blob([PDF_BYTES], { type: 'application/pdf' }),
    options: { filename: 'slip.pdf' },
    filename: 'slip.pdf',
    partType: 'application/pdf',
  },
  {
    id: 'Blob without a type',
    file: () => new Blob([PDF_BYTES]),
    options: { filename: 'slip.bin' },
    filename: 'slip.bin',
    partType: 'application/octet-stream',
  },
];

for (const { id, file, options, filename, partType } of uploadCases) {
  test(`uploadAttachment sends a ${id} in the "file" field`, async () => {
    await withServer([{ status: 201, json: ATTACHMENT }], async (server) => {
      const attachment = await clientFor(server).orders.uploadAttachment(48213, file(), options);
      assert.deepEqual(attachment, ATTACHMENT);
      const request = server.requests[0];
      assert.equal(request.method, 'POST');
      assert.equal(request.path, '/v1/orders/48213/attachments/');
      assert.equal(request.headers.authorization, `Token ${TEST_TOKEN}`);
      const { head, bytes } = filePart(request);
      assert.match(head, new RegExp(`Content-Disposition: form-data; name="file"; filename="${filename}"`));
      assert.match(head, new RegExp(`Content-Type: ${partType}`));
      assert.deepEqual(bytes, PDF_BYTES);
    });
  });
}

test('uploadAttachment reads a file path and names the part after the file', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'cytronic-node-test-'));
  try {
    const path = join(folder, 'note-1001.pdf');
    await writeFile(path, PDF_BYTES);
    await withServer([{ status: 201, json: ATTACHMENT }], async (server) => {
      await clientFor(server).orders.uploadAttachment(48213, path);
      const { head, bytes } = filePart(server.requests[0]);
      assert.match(head, /name="file"; filename="note-1001.pdf"/);
      assert.match(head, /Content-Type: application\/pdf/);
      assert.deepEqual(bytes, PDF_BYTES);
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('uploadAttachment uses a File name', { skip: typeof File === 'undefined' && 'File is not global before Node 20' }, async () => {
  await withServer([{ status: 201, json: ATTACHMENT }], async (server) => {
    await clientFor(server).orders.uploadAttachment(48213, new File([PDF_BYTES], 'from-file.pdf', { type: 'application/pdf' }));
    assert.match(filePart(server.requests[0]).head, /name="file"; filename="from-file.pdf"/);
  });
});

const missingFilenameCases = [
  { id: 'Buffer', file: PDF_BYTES },
  { id: 'Blob', file: new Blob([PDF_BYTES]) },
];

for (const { id, file } of missingFilenameCases) {
  test(`uploadAttachment needs a filename for a ${id}`, async () => {
    await withServer([], async (server) => {
      await assert.rejects(clientFor(server).orders.uploadAttachment(48213, file), /filename is required/);
      assert.equal(server.requests.length, 0);
    });
  });
}

test('uploadAttachment rejects other values', async () => {
  await withServer([], async (server) => {
    await assert.rejects(clientFor(server).orders.uploadAttachment(48213, { name: 'x.pdf' }), TypeError);
    assert.equal(server.requests.length, 0);
  });
});
