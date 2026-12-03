// A plain PDF of the Markdown report. The built-in fonts only cover Latin-1.
import PDFDocument from 'pdfkit';

const REPLACE = {
  '‐': '-',
  '‑': '-',
  '–': '-',
  '—': '-',
  '≈': '~',
  '→': '->',
  '‹': '<',
  '›': '>',
  '“': '"',
  '”': '"',
  '’': "'",
  '‘': "'",
  '…': '...',
};

export const toPlain = (line) =>
  line
    .replace(/\\(.)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`/g, '')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, (c) => REPLACE[c] ?? '?');

export function renderPdf(markdown, stream) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(stream);
  for (const line of markdown.split('\n')) {
    if (/^\|( --- \|)+$/.test(line)) continue;
    const heading = line.match(/^(#{1,3}) (.*)$/);
    if (heading) {
      doc
        .moveDown(0.6)
        .font('Helvetica-Bold')
        .fontSize(heading[1].length === 1 ? 16 : 12);
      doc.text(toPlain(heading[2]));
      doc.moveDown(0.3);
    } else if (line.startsWith('| ')) {
      const cells = line.slice(2, -2).split(/(?<!\\) \| /);
      doc.font('Helvetica').fontSize(8).text(cells.map(toPlain).join('  |  '));
    } else if (line.trim()) {
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .text(toPlain(line.replace(/^> /, '').replace(/^_(.*)_$/, '$1')));
    } else {
      doc.moveDown(0.3);
    }
  }
  doc.end();
}
