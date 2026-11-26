import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl as unknown as string;

/** A line of PDF text with the dominant font size and bold-ish flag. */
export interface PdfLine { text: string; size: number; bold: boolean; page: number }

export interface PdfExtraction {
  text: string;
  /** Lines in reading order with rough typography metrics (used for chapter heuristics). */
  lines: PdfLine[];
}

export async function extractPdf(file: File | ArrayBuffer): Promise<PdfExtraction> {
  const data = file instanceof File ? await file.arrayBuffer() : file;
  const pdf = await pdfjs.getDocument({ data }).promise;
  const parts: string[] = [];
  const lines: PdfLine[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    // Group items into lines by Y coordinate
    const byY = new Map<number, any[]>();
    for (const it of tc.items as any[]) {
      if (!('str' in it)) continue;
      const y = Math.round((it.transform?.[5] ?? 0));
      if (!byY.has(y)) byY.set(y, []);
      byY.get(y)!.push(it);
    }
    const ys = [...byY.keys()].sort((a, b) => b - a); // top-to-bottom
    const pageWords: string[] = [];
    for (const y of ys) {
      const items = byY.get(y)!;
      const text = items.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const sizes = items.map(it => it.height ?? Math.abs(it.transform?.[3] ?? 10));
      const avgSize = sizes.reduce((s, v) => s + v, 0) / sizes.length;
      const fontName = String(items[0].fontName ?? '');
      const bold = /bold|black|heavy/i.test(fontName);
      lines.push({ text, size: avgSize, bold, page: i });
      pageWords.push(text);
    }
    // One line per text row so rule-based cleaning can drop page numbers and running headers.
    if (pageWords.length) parts.push(pageWords.join('\n'));
  }
  return { text: parts.join('\n\n'), lines };
}

/** Backwards-compatible thin wrapper. */
export async function extractPdfText(file: File | ArrayBuffer): Promise<string> {
  return (await extractPdf(file)).text;
}
