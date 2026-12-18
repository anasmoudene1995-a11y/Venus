import type { AttachmentItem } from '../shared/types.js';
import { readFileAsDataUrl } from './dom.js';

export interface AttachmentIngestOptions {
  idPrefix: string;
  classify: (lowerName: string, isPdf: boolean) => string;
}

/** Shared file ingestion: accepts PDF/images only and produces safe data URLs. */
export async function readAttachmentFiles(
  files: File[],
  options: AttachmentIngestOptions
): Promise<AttachmentItem[]> {
  const out: AttachmentItem[] = [];
  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isImage = file.type.startsWith('image/');
    if (!isPdf && !isImage) continue;
    out.push({
      id: `${options.idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      kind: options.classify(lower, isPdf),
      mime: file.type || (isPdf ? 'application/pdf' : 'image/png'),
      dataUrl: await readFileAsDataUrl(file)
    });
  }
  return out;
}
