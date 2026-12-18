import { clientState } from '../state.js';

let savedEditorRange: Range | null = null;

export function saveEditorSelection(): void {
  const ed = document.getElementById('new-update-editor');
  const sel = window.getSelection();
  if (!ed || !sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (ed.contains(range.commonAncestorContainer)) {
    savedEditorRange = range.cloneRange();
  }
}

function resolveRichValue(button: HTMLElement): string | null {
  const swatchVar = button.dataset.richSwatch;
  if (swatchVar) {
    const resolved = getComputedStyle(document.documentElement).getPropertyValue(swatchVar).trim();
    return resolved || null;
  }
  return button.dataset.richVal ?? null;
}

export function execRichCommand(cmd: string, value: string | null = null): void {
  const ed = document.getElementById('new-update-editor');
  if (!ed) return;
  ed.focus();
  if (savedEditorRange) {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(savedEditorRange);
  }
  try {
    document.execCommand('styleWithCSS', false, 'true');
  } catch {
    // Ignore unsupported styleWithCSS command in older browsers.
  }
  document.execCommand(cmd, false, value ?? undefined);
  clientState.clinical.draftNoteHtml = ed.innerHTML;
  saveEditorSelection();
}

export function handleRichToolbarMouseDown(button: HTMLElement): void {
  const cmd = button.dataset.richCmd;
  if (!cmd) return;
  execRichCommand(cmd, resolveRichValue(button));
}
