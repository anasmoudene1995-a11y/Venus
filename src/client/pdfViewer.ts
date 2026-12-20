import * as pdfjsLib from 'pdfjs-dist';

let configured = false;

function ensurePdfConfig() {
  if (configured) return;
  // Disable worker to avoid bundling/worker-path issues in this local app.
  (pdfjsLib as any).GlobalWorkerOptions.workerSrc = '';
  configured = true;
}

export async function mountPdfViewerIfNeeded(): Promise<void> {
  const root = document.getElementById('venus-pdf-viewer');
  if (!root) return;
  const src = root.getAttribute('data-pdf-src');
  if (!src) return;
  if (root.getAttribute('data-pdf-mounted') === '1') return;
  root.setAttribute('data-pdf-mounted', '1');

  try {
    ensurePdfConfig();
    const loadingTask = (pdfjsLib as any).getDocument({ url: src, disableWorker: true });
    const pdf = await loadingTask.promise;
    root.innerHTML = '';
    root.style.color = '';

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const naturalViewport = page.getViewport({ scale: 1 });
      const width = root.clientWidth - 16 || 800;
      const scale = Math.min(2, Math.max(0.6, width / naturalViewport.width));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) continue;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = 'block mx-auto mb-3 rounded shadow-sm bg-white';
      canvas.style.maxWidth = '100%';
      canvas.style.height = 'auto';
      root.appendChild(canvas);
      await page.render({ canvasContext: context, viewport }).promise;
    }

    if (pdf.numPages === 0) {
      root.textContent = 'PDF vide.';
    }
  } catch (err) {
    console.error('PDF render error', err);
    root.innerHTML = `<div class="p-6 text-center text-xs" style="color:#991B1B;">Impossible d’afficher le PDF dans Venus.</div>`;
  }
}
