const { Worker } = require('node:worker_threads');

const maxConcurrentPreviews = 2;
const maxPendingPreviews = 32;
const maxCachedPreviews = 48;

function renderFirstPage(pdf) {
  return new Promise((resolve, reject) => {
    // A slow PDF can be stopped without blocking search or other requests.
    const worker = new Worker(require.resolve('./pdf-preview-worker'), {
      workerData: pdf, transferList: [pdf.buffer]
    });
    const timeout = setTimeout(() => worker.terminate(), 8000);
    let image;
    worker.once('message', png => { image = png; });
    worker.once('error', reject);
    worker.once('exit', code => {
      clearTimeout(timeout);
      if (code === 0 && image) resolve(Buffer.from(image));
      else reject(new Error('The preview renderer did not return an image.'));
    });
  });
}

function createPdfPreviewLoader(storage, renderPdfPreview = renderFirstPage) {
  const cache = new Map();
  const pending = new Map();
  const waiting = [];
  let active = 0;

  async function generate(file, key) {
    if (active < maxConcurrentPreviews) active++;
    else await new Promise(resolve => waiting.push(resolve));
    try {
      const { data, error } = await storage.from(file.PDFBucket).download(file.PDFPath, {}, {
        signal: AbortSignal.timeout(10000)
      });
      if (error || !data || data.size > 10 * 1024 * 1024) throw new Error('PDF download failed.');
      const image = await renderPdfPreview(Buffer.from(await data.arrayBuffer()));
      if (cache.size >= maxCachedPreviews) cache.delete(cache.keys().next().value);
      cache.set(key, image);
      return image;
    } catch {
      throw Object.assign(new Error('The PDF preview is unavailable.'), { status: 502 });
    } finally {
      const next = waiting.shift();
      if (next) next(); // Hand the occupied slot directly to the next request.
      else active--;
    }
  }

  return function loadPreview(file) {
    // Uploads and replacements always use a new storage path.
    const key = JSON.stringify([file.PDFBucket, file.PDFPath]);
    if (cache.has(key)) return cache.get(key);
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= maxPendingPreviews) {
      throw Object.assign(new Error('PDF previews are busy. Please try again.'), { status: 503 });
    }
    const preview = generate(file, key).finally(() => pending.delete(key));
    pending.set(key, preview);
    return preview;
  };
}

module.exports = { createPdfPreviewLoader };
