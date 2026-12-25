import { expect, test } from 'vitest';
import { listOf, pack, unpack, type KeptPdf } from '../src/io/bundle';

// The saved file with PDFs in it: what goes in comes out, byte for byte; old plain files still open; a damaged file
// gives what is whole and can never write over anything else kept on the device.
const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255);
const pdf = (key: string, n: number, name = `${n}.pdf`): KeptPdf => ({ key, file: new File([bytes(n, n)], name, { type: 'application/pdf' }) });
const file = (pdfs: KeptPdf[], extra = {}) => pack(new Blob([JSON.stringify({ app: 'physica-notes', title: 'प्रकाश ½ 😀', ...extra, pdfs: listOf(pdfs) })]), pdfs);
const raw = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

test('PDFs come out byte for byte, with their names', async () => {
  const put = [pdf('src:mabc1:x1', 70_001, 'Optics अध्याय 1.pdf'), pdf('src:mabc2:x2', 1), pdf('src:mabc3:x3', 4096)];
  const got = await unpack(file(put));
  expect((got.raw as { title: string }).title).toBe('प्रकाश ½ 😀');
  expect(got.pdfs.map((p) => p.key)).toEqual(put.map((p) => p.key));
  expect(got.pdfs.map((p) => (p.file as File).name)).toEqual(['Optics अध्याय 1.pdf', '1.pdf', '4096.pdf']);
  for (let i = 0; i < put.length; i++) expect(await raw(got.pdfs[i].file)).toEqual(await raw(put[i].file));
  expect(got.pdfs[0].file.type).toBe('application/pdf');
});

test('without PDFs it is plain JSON, and old files open as before', async () => {
  const b = file([]);
  expect(JSON.parse(await b.text())).toMatchObject({ app: 'physica-notes', pdfs: [] });
  expect((await unpack(b)).pdfs).toEqual([]);
  expect(await unpack(new Blob(['{"pages":[1]}']))).toEqual({ raw: { pages: [1] }, pdfs: [] });
  await expect(unpack(new Blob(['not json']))).rejects.toThrow(SyntaxError);
  await expect(unpack(new Blob([]))).rejects.toThrow(SyntaxError);
});

test('a file cut short gives the notebooks and the PDFs that are whole', async () => {
  const b = file([pdf('src:a:1', 500), pdf('src:b:2', 500), pdf('src:c:3', 500)]);
  expect((await unpack(b.slice(0, b.size - 600))).pdfs.map((p) => p.key)).toEqual(['src:a:1']);
  expect((await unpack(b.slice(0, b.size - 1))).pdfs.map((p) => p.key)).toEqual(['src:a:1', 'src:b:2']);
  await expect(unpack(b.slice(0, 40))).rejects.toThrow(SyntaxError);
});

test('only PDF keys are taken from a file (never the notebook list or a notebook)', async () => {
  const got = await unpack(file([pdf('library', 10), pdf('nb:abc', 10), pdf('src:ok:1', 10), pdf('src:x:y:z', 10), pdf('src:../a:1', 10)]));
  expect(got.pdfs.map((p) => p.key)).toEqual(['src:ok:1']);
  expect(await raw(got.pdfs[0].file)).toEqual(bytes(10, 10));
});
