const test = require('node:test');
const assert = require('node:assert/strict');
const { PNG } = require('pngjs');
const { createPdfPreviewLoader } = require('../pdf-preview');

function twoPagePdf() {
  const drawing = '1 0 0 rg 20 20 100 60 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 400] /Resources << >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 800] /Resources << >> /Contents 5 0 R >>',
    `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`
  ];
  let document = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(document.length);
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = document.length;
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) document += `${String(offset).padStart(10, '0')} 00000 n \n`;
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(document);
}

function previewFrom(contents) {
  const storage = { from: () => ({ download: async () => ({ data: new Blob([contents]) }) }) };
  const loadPreview = createPdfPreviewLoader(storage);
  return loadPreview({ PDFBucket: 'project-pdfs', PDFPath: '42/sample.pdf' });
}

test('the default renderer creates a first-page PNG with no external tools on PATH', async t => {
  const originalPath = process.env.PATH;
  process.env.PATH = '';
  t.after(() => {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
  });

  const image = PNG.sync.read(await previewFrom(twoPagePdf()));
  assert.equal(image.width, 400);
  assert.equal(image.height, 200);
  // The first page has a solid red rectangle near its lower-left corner.
  const pixelOffset = (180 * image.width + 30) * 4;
  assert.deepEqual([...image.data.subarray(pixelOffset, pixelOffset + 4)], [255, 0, 0, 255]);
});

test('the default renderer reports a malformed PDF as an unavailable preview', async () => {
  await assert.rejects(previewFrom('%PDF-1.4\ninvalid PDF'), { status: 502 });
});
