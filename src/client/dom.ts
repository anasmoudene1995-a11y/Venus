import type { LabFlag, PatientStatus } from '../shared/types.js';

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatStaffRichMessage(text: string): string {
  return escapeHtml(text || '').replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>');
}

function stripDangerousAttrs(doc: Document): void {
  doc.body.querySelectorAll('script, style, iframe, object, embed').forEach((el) => el.remove());
  doc.body.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    }
  });
}

/** Sanitizes user-authored HTML fragments before storing or rendering in the clinical journal. */
export function sanitizeRichHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return rawHtml
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
      .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  stripDangerousAttrs(doc);
  return doc.body.innerHTML;
}

/** Safely mounts rendered HTML into a container without direct innerHTML assignment. */
export function mountHtml(target: Element, html: string): void {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = Array.from(doc.body.childNodes).map((node) => target.ownerDocument.importNode(node, true));
  target.replaceChildren(...nodes);
}

/** Populates a select element cleanly using Option nodes and safe textContent. */
export function setSelectOptions(
  select: HTMLSelectElement,
  options: Array<{ value: string; label: string }>,
  selectedValue?: string
): void {
  const nodes = options.map((opt) => {
    const el = select.ownerDocument.createElement('option');
    el.value = opt.value;
    el.textContent = opt.label;
    return el;
  });
  select.replaceChildren(...nodes);
  if (selectedValue !== undefined) {
    select.value = selectedValue;
  }
}

export function statusDotHtml(status: PatientStatus): string {
  if (status === 'critique') return '<span class="w-2 h-2 rounded-full bg-red-500 shrink-0"></span>';
  if (status === 'vigilance') return '<span class="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>';
  return '<span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>';
}

export function statusLabel(status: PatientStatus): string {
  if (status === 'critique') return 'Critique';
  if (status === 'vigilance') return 'Vigilance';
  return 'Stable';
}

export function statusPillClasses(status: PatientStatus): string {
  if (status === 'critique') return 'bg-red-600/12 text-red-700 border-red-600/25';
  if (status === 'vigilance') return 'bg-amber-500/15 text-amber-800 border-amber-500/30';
  return 'bg-emerald-600/12 text-emerald-800 border-emerald-600/25';
}

export function flagBadgeHtml(flag: LabFlag): string {
  if (flag === 'critical_high' || flag === 'critical_low') {
    return `<span class="rounded px-1.5 py-0.5 text-xs font-bold bg-red-600 text-white">${flag === 'critical_high' ? 'CRITIQUE ↑↑' : 'CRITIQUE ↓↓'}</span>`;
  }
  if (flag === 'high' || flag === 'low') {
    return `<span class="rounded px-1.5 py-0.5 text-xs font-semibold bg-amber-500/20 text-amber-900">${flag === 'high' ? 'Haut ↑' : 'Bas ↓'}</span>`;
  }
  return `<span class="rounded px-1.5 py-0.5 text-xs font-medium" style="background-color: var(--card-subtle); color: var(--ink-muted);">Normal</span>`;
}

export function renderBackHomeButton(): string {
  return `
    <button
      type="button"
      data-action="go-home"
      class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-sm cursor-pointer transition-opacity hover:opacity-90"
      style="background-color: #3C5C37; color: #F4EFE6;"
    >
      <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
        <path d="M19 12H5"/>
        <path d="m12 19-7-7 7-7"/>
      </svg>
      <svg class="w-3.5 h-3.5 shrink-0 opacity-90" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
        <path d="M3 10.5 12 3l9 7.5"/>
        <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-5.5h3V21H18a1 1 0 0 0 1-1V9.5"/>
      </svg>
      <span>Retour à l’accueil</span>
    </button>
  `;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}
