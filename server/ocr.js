const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');

async function extractTextFromFile(filePath, mimeType = '', tessdataDir = '') {
  const ext = path.extname(filePath).toLowerCase();
  const isPdf = mimeType === 'application/pdf' || ext === '.pdf';

  if (isPdf) {
    const buffer = fs.readFileSync(filePath);
    const parsed = await pdfParse(buffer);
    return {
      fileType: 'PDF',
      method: 'pdf-parse',
      rawText: (parsed.text || '').trim()
    };
  }

  // Image OCR local (tesseract.js)
  let worker = null;
  try {
    const { createWorker } = require('tesseract.js');
    const options = tessdataDir ? { cachePath: tessdataDir } : {};
    try {
      worker = await createWorker('fra', 1, options);
    } catch {
      worker = await createWorker('eng', 1, options);
    }
    const result = await worker.recognize(filePath);
    return {
      fileType: 'Image',
      method: 'tesseract.js',
      rawText: (result?.data?.text || '').trim()
    };
  } catch (err) {
    return {
      fileType: 'Image',
      method: 'tesseract-error',
      rawText: `[OCR local indisponible : ${err.message}]`
    };
  } finally {
    if (worker) {
      try { await worker.terminate(); } catch {}
    }
  }
}

module.exports = { extractTextFromFile };
