// A saved file that carries the PDFs its pages come from (the backup of all notebooks, a .teachly file): a short first
// line, the JSON, then the PDFs exactly as they are. Nothing is turned into text, so books of hundreds of MB go in and
// out without filling the memory. A file without PDFs is plain JSON, as it always was.

/** A PDF kept on the device: its key there (`src:…`) and the file. */
export interface KeptPdf {
  key: string;
  file: Blob;
}
/** In the JSON, as `pdfs`: the PDFs that follow it, in order. */
export type PdfList = [key: string, bytes: number, name: string][];
export const listOf = (pdfs: KeptPdf[]): PdfList => pdfs.map((p) => [p.key, p.file.size, (p.file as File).name ?? '']);

const MARK = 'PNPDF1 ';
/** The first line: the mark, the length of the JSON (12 digits) and a line end. */
const HEAD = MARK.length + 13;

/** `json` has to hold `pdfs: listOf(pdfs)`. */
export function pack(json: Blob, pdfs: KeptPdf[]): Blob {
  const head = pdfs.length ? [`${MARK}${String(json.size).padStart(12, '0')}\n`] : [];
  return new Blob([...head, json, ...pdfs.map((p) => p.file)], { type: 'application/octet-stream' });
}

/** The JSON of a saved file, and its PDFs (left in the file until they are stored). A file cut short gives what is whole. */
export async function unpack(file: Blob): Promise<{ raw: unknown; pdfs: KeptPdf[] }> {
  const head = await file.slice(0, HEAD).text();
  if (!head.startsWith(MARK)) return { raw: JSON.parse(await file.text()), pdfs: [] };
  let at = HEAD + Number(head.slice(MARK.length));
  const raw = JSON.parse(await file.slice(HEAD, at).text()) as { pdfs?: PdfList };
  const pdfs: KeptPdf[] = [];
  for (const [key, bytes, name] of raw.pdfs ?? []) {
    const end = at + bytes;
    // (only a PDF's own kind of key: nothing else kept on the device can be written over by a file)
    if (end <= file.size && /^src:\w+:\w+$/.test(key)) pdfs.push({ key, file: new File([file.slice(at, end)], name || 'file.pdf', { type: 'application/pdf' }) });
    at = end;
  }
  return { raw, pdfs };
}
