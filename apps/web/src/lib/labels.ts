import JsBarcode from 'jsbarcode';
import dayjs from 'dayjs';
import type { SampleRow } from '../api/requests';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export interface LabelContext {
  requestNo: string;
  patientName: string;
  dateOfBirth?: string;
  sex?: string;
  urgent?: boolean;
}

/** One Code 128 barcode as SVG markup. */
function barcodeSvg(value: string): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, value, {
    format: 'CODE128',
    width: 1.6,
    height: 38,
    displayValue: false,
    margin: 0,
  });
  return svg.outerHTML;
}

/**
 * Prints 50 × 25 mm sample labels (one per page, the usual label-printer setup) through a hidden
 * iframe, so nothing else on the screen is printed.
 */
export function printLabels(
  samples: Pick<SampleRow, 'sampleId' | 'name' | 'collectedAt' | 'tests'>[],
  ctx: LabelContext,
) {
  const labels = samples
    .map(
      (s) => `<section class="label">
  <div class="top"><strong>${esc(ctx.patientName)}</strong>${ctx.urgent ? '<span class="urgent">URGENT</span>' : ''}</div>
  <div class="meta">${ctx.dateOfBirth ? `DOB ${esc(dayjs(ctx.dateOfBirth).format('DD/MM/YYYY'))} ` : ''}${ctx.sex ? esc(ctx.sex) : ''} · ${esc(ctx.requestNo)}</div>
  <div class="code">${barcodeSvg(s.sampleId)}</div>
  <div class="id">${esc(s.sampleId)}</div>
  <div class="meta">${esc(s.name)} · ${esc(s.tests.map((t) => t.code).join(', '))} · ${esc(dayjs(s.collectedAt).format('DD/MM HH:mm'))}</div>
</section>`,
    )
    .join('');

  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><title>Labels ${esc(ctx.requestNo)}</title><style>
@page { size: 50mm 25mm; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
.label { width: 50mm; height: 25mm; padding: 1.2mm 2mm; overflow: hidden; page-break-after: always; display: flex; flex-direction: column; justify-content: space-between; }
.top { font-size: 8pt; display: flex; justify-content: space-between; white-space: nowrap; overflow: hidden; }
.urgent { font-weight: bold; border: 1px solid #000; padding: 0 1mm; font-size: 6.5pt; }
.meta { font-size: 6pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.code svg { width: 100%; height: 8.5mm; display: block; }
.id { font-size: 8pt; font-weight: bold; text-align: center; letter-spacing: 0.4px; font-family: 'Courier New', monospace; }
</style></head><body>${labels}</body></html>`);
  doc.close();
  const win = frame.contentWindow!;
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  win.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    win.focus();
    win.print();
    // Safari doesn't always fire afterprint
    setTimeout(cleanup, 60_000);
  }, 100);
}
