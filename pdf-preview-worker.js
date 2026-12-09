const { parentPort, workerData } = require('node:worker_threads');
const { PDFiumLibrary } = require('@hyzyla/pdfium');
const { PNG } = require('pngjs');

async function renderFirstPage(pdf) {
  const library = await PDFiumLibrary.init();
  let document;
  try {
    document = await library.loadDocument(pdf);
    if (!document.getPageCount()) throw new Error('The PDF has no pages.');
    const page = document.getPage(0);
    const { originalWidth, originalHeight } = page.getOriginalSize();
    const longestSide = Math.max(originalWidth, originalHeight);
    if (!Number.isFinite(longestSide) || Math.min(originalWidth, originalHeight) <= 0) {
      throw new Error('Invalid PDF page size.');
    }
    const bitmap = await page.render({
      width: Math.max(1, Math.round(400 * (originalWidth / longestSide))),
      height: Math.max(1, Math.round(400 * (originalHeight / longestSide)))
    });
    return PNG.sync.write(bitmap);
  } finally {
    document?.destroy();
    library.destroy();
  }
}

renderFirstPage(workerData).then(png => parentPort.postMessage(png));
