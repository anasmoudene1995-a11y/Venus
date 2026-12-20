import * as pdfjsLib from 'pdfjs-dist';

let configured = false;

interface PdfDocProxy {
  numPages: number;
  getPage(pageNum: number): Promise<{
    getViewport(opts: { scale: number }): { width: number; height: number };
    render(opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): { promise: Promise<void> };
  }>;
}

function ensurePdfConfig(): void {
  if (configured) return;
  // Use the locally served pdfjs-dist v4 worker (no CDN, no external requests).
  (pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
  configured = true;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return base64ToUint8Array(base64);
}

async function fetchPdfBytes(src: string): Promise<ArrayBuffer | Uint8Array> {
  if (src.startsWith('data:')) {
    return dataUrlToUint8Array(src);
  }
  const res = await fetch(src, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (src.includes('format=json') || contentType.includes('application/json')) {
    const payload = (await res.json()) as { base64?: string };
    if (!payload?.base64) {
      throw new Error('Missing base64 PDF payload');
    }
    return base64ToUint8Array(payload.base64);
  }
  return res.arrayBuffer();
}

function updatePageIndicator(root: HTMLElement, indicator: HTMLElement | null, totalPages: number): void {
  if (!indicator) return;
  if (totalPages === 0) {
    indicator.textContent = 'Page 0 / 0';
    return;
  }
  const canvases = Array.from(root.querySelectorAll<HTMLCanvasElement>('canvas[data-page-num]'));
  if (canvases.length === 0) {
    indicator.textContent = `Page 1 / ${totalPages}`;
    return;
  }
  const containerTop = root.getBoundingClientRect().top;
  const anchorY = containerTop + Math.min(120, root.clientHeight * 0.25);
  let activePage = 1;
  for (const canvas of canvases) {
    const rect = canvas.getBoundingClientRect();
    if (rect.top <= anchorY) {
      activePage = Number(canvas.dataset.pageNum) || activePage;
    } else {
      break;
    }
  }
  indicator.textContent = `Page ${activePage} / ${totalPages}`;
}

async function renderAllPages(root: HTMLElement, pdf: PdfDocProxy, zoomFactor: number): Promise<void> {
  const fragment = document.createDocumentFragment();
  const baseWidth = Math.max(320, (root.clientWidth || 840) - 28);

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const naturalViewport = page.getViewport({ scale: 1 });
    const fitScale = baseWidth / naturalViewport.width;
    const renderScale = Math.min(3.5, Math.max(0.4, fitScale * zoomFactor));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) continue;

    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.dataset.pageNum = String(pageNum);
    canvas.className = 'block mx-auto mb-3 rounded shadow-sm bg-white';
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    fragment.appendChild(canvas);
    await page.render({ canvasContext: context, viewport }).promise;
  }

  root.replaceChildren(fragment);
  if (pdf.numPages === 0) {
    root.textContent = 'PDF vide.';
  }
}

export async function mountPdfViewerIfNeeded(): Promise<void> {
  const root = document.getElementById('venus-pdf-viewer');
  if (!root) return;
  const src = root.getAttribute('data-pdf-src');
  if (!src) return;
  if (root.getAttribute('data-pdf-mounted') === '1') return;
  root.setAttribute('data-pdf-mounted', '1');

  const indicator = document.getElementById('venus-pdf-page-indicator');
  const zoomLabel = document.getElementById('venus-pdf-zoom-label');
  const toolbar = document.getElementById('venus-pdf-toolbar');

  try {
    ensurePdfConfig();
    const data = await fetchPdfBytes(src);
    const loadingTask = (pdfjsLib as unknown as {
      getDocument(opts: { data: ArrayBuffer | Uint8Array }): { promise: Promise<PdfDocProxy> };
    }).getDocument({ data });
    const pdf = await loadingTask.promise;

    let zoomFactor = 1;
    let renderToken = 0;

    const doRender = async (): Promise<void> => {
      const token = ++renderToken;
      if (zoomLabel) zoomLabel.textContent = `${Math.round(zoomFactor * 100)}%`;
      await renderAllPages(root, pdf, zoomFactor);
      if (token !== renderToken) return;
      updatePageIndicator(root, indicator, pdf.numPages);
    };

    root.addEventListener('scroll', () => {
      updatePageIndicator(root, indicator, pdf.numPages);
    });

    if (toolbar) {
      toolbar.addEventListener('click', (ev) => {
        const target = ev.target instanceof Element ? ev.target.closest<HTMLButtonElement>('[data-pdf-action]') : null;
        if (!target) return;
        const action = target.dataset.pdfAction;
        if (action === 'zoom-in') {
          zoomFactor = Math.min(2.5, Number((zoomFactor + 0.25).toFixed(2)));
          void doRender();
        } else if (action === 'zoom-out') {
          zoomFactor = Math.max(0.5, Number((zoomFactor - 0.25).toFixed(2)));
          void doRender();
        } else if (action === 'zoom-reset') {
          zoomFactor = 1;
          void doRender();
        }
      });
    }

    await doRender();
  } catch (err) {
    console.error('PDF render error', err);
    root.textContent = '';
    const msg = document.createElement('div');
    msg.className = 'p-6 text-center text-xs font-semibold';
    msg.style.color = '#991B1B';
    msg.textContent = 'Impossible d’afficher le PDF dans Venus.';
    root.appendChild(msg);
  }
}
