// The shop invoice on paper, in the company's own invoice form (the A4 sheet of its accounting system): every
// position below is in points, measured from that sheet. Each page is one drawing, so it prints the same on any
// device: the whole head on every page, "Page n" from the second one, 24 lines a page, the total on the last.
import { Data } from './data.js';

const NS = 'http://www.w3.org/2000/svg';
const PAGE = { w: 595.28, h: 841.89 };
const FONT = "MoroInvoice, 'DejaVu Sans', Verdana, sans-serif";
const LINES = 24, FIRST = 353.51, STEP = 12;   // the lines of the table: how many, the first one's baseline, their height
const DESC_W = 165;                             // a longer description goes on to a second line
// fixed texts of the form
const FORM = { city: 'قطر - الدوحه', fax: '+974 4411 3111', country: 'qatar', days: 120,
  foot: ['Please quote Invoice no. when paying. All amounts stated in - QAR', 'Bank: Cash sales factory, Bank Account:'] };

const num = (n, max) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: max || 2 });
const dmy = (iso) => { const s = String(iso || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : s; };
export const addDays = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** The words of a text in lines no wider than max (a single longer word is cut). */
export function wrap(text, max, width) {
  const out = [];
  let line = '';
  String(text || '').trim().split(/\s+/).forEach((word) => {
    let w = word;
    if (line && width(line + ' ' + w) <= max) { line += ' ' + w; return; }
    if (line) out.push(line);
    while (width(w) > max && w.length > 1) { let n = w.length - 1; while (n > 1 && width(w.slice(0, n)) > max) n--; out.push(w.slice(0, n)); w = w.slice(n); }
    line = w;
  });
  if (line || !out.length) out.push(line);
  return out;
}

/** The rows on pages of 24 lines, an item never split; the last page keeps its 24th line free for the total. */
export function paginate(rows) {
  const pages = [[]];
  let used = 0;
  rows.forEach((r) => {
    if (used + r.desc.length > LINES) { pages.push([]); used = 0; }
    pages[pages.length - 1].push({ ...r, at: used });
    used += r.desc.length;
  });
  if (used > LINES - 1) pages.push([]);
  return pages;
}

let ctx = null;
const width9 = (s) => { ctx = ctx || document.createElement('canvas').getContext('2d'); ctx.font = '90px ' + FONT; ctx.fontKerning = 'none'; return ctx.measureText(s).width / 10; };

function el(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text !== undefined) e.textContent = text;
  return e;
}

function page(v, shop, rows, no, last) {
  const s = el('svg', { viewBox: '0 0 ' + PAGE.w + ' ' + PAGE.h, class: 'si-page', preserveAspectRatio: 'xMidYMin' });
  // align: start (x = left edge), end (x = right edge), middle; max: squeezed to this width when longer
  const text = (x, y, str, o = {}) => {
    if (str === '' || str === null || str === undefined) return;
    const a = { x, y, 'font-size': o.size || 9, 'font-family': FONT, fill: o.fill || '#000', 'text-anchor': o.align || 'start' };
    if (o.max && width9(String(str)) * (o.size || 9) / 9 > o.max) { a.textLength = o.max; a.lengthAdjust = 'spacingAndGlyphs'; }
    s.append(el('text', a, String(str)));
  };
  const line = (x1, y1, x2, y2, color, w) => s.append(el('line', { x1, y1, x2, y2, stroke: color || '#808080', 'stroke-width': w || 1 }));
  const band = (y) => s.append(el('rect', { x: 40, y, width: 525, height: 18, fill: '#dee7ec' }));

  // head
  s.append(el('image', { href: 'icons/invoice-logo.jpg', x: 48, y: 11.89, width: 60.07, height: 40 }));
  text(545, 51.1, 'INVOICE', { size: 19, fill: '#bebebe', align: 'end' });
  text(48, 63.51, FORM.city);
  text(48, 75.51, 'Fax'); text(108, 75.51, FORM.fax);
  text(405.5, 99.51, 'Date'); text(485.5, 99.51, dmy(v.date));
  text(405.5, 111.51, 'Invoice No.'); text(485.5, 111.51, v.invoice_no, { max: 79 });
  if (no > 1) text(485.5, 135.51, 'Page ' + no);
  line(40, 153.89, 565, 153.89, '#cdcdcd', 4); line(40, 153.89, 565, 153.89);
  text(48, 165.68, 'Charge To', { size: 5 }); text(305.5, 165.68, 'Delivered To', { size: 5 });
  text(48, 182.51, shop, { max: 245 }); text(305.5, 182.51, shop, { max: 255 }); text(305.5, 194.51, FORM.country);

  // the reference box
  band(249.89);
  [249.89, 267.89, 285.89].forEach((y) => line(40, y, 565, y));
  [40, 145, 250, 355, 460, 565].forEach((x) => line(x, 249.89, x, 285.89));
  // the sales person: who issued the invoice
  [["Customer's Reference", v.order_no], ['Sales Person', (Data.userNames || {})[v.created_by] || 'Sales Person'], ['Your VAT no.', ''], ['Date of Sale', dmy(v.date)], ['Due Date', dmy(addDays(v.date, FORM.days))]]
    .forEach(([head, val], i) => { text(92.5 + 105 * i, 262.51, head, { align: 'middle' }); text(92.5 + 105 * i, 280.51, val, { align: 'middle', max: 99 }); });
  text(48, 304.51, 'Payment Terms: Due in ' + FORM.days + ' Days');

  // the items
  band(321.89);
  [321.89, 339.89, 715.89].forEach((y) => line(40, y, 565, y));
  [40, 494, 565].forEach((x) => line(x, 321.89, x, 715.89));
  text(44, 334.51, 'Item Code'); text(100, 334.51, 'Item Description');
  text(338, 334.51, 'Quantity', { align: 'end' }); text(351.5, 334.51, 'Unit', { align: 'middle' });
  text(423, 334.51, 'Price', { align: 'end' }); text(488, 334.51, 'Discount %', { align: 'end' }); text(560, 334.51, 'Total', { align: 'end' });
  rows.forEach((r) => {
    const y = FIRST + STEP * r.at;
    text(44, y, r.code, { max: 54 });
    r.desc.forEach((d, i) => text(100, y + STEP * i, d));
    text(338, y, r.qty, { align: 'end' }); text(351.5, y, r.unit, { align: 'middle', max: 23 });
    text(423, y, r.price, { align: 'end' }); text(560, y, r.total, { align: 'end' });
  });
  if (last) {
    text(360, 631.51, 'Sub-total'); text(560, 631.51, num(v.total), { align: 'end' });
    text(360, 655.51, 'TOTAL INVOICE'); text(560, 655.51, num(v.total), { align: 'end' });
  }
  FORM.foot.forEach((f, i) => text(i ? 305 : 306.5, 733.51 + STEP * i, f, { align: 'middle' }));
  return s;
}

/** The code printed for a line: the item's code of the accounting system (its card), else its MORO id. */
export const itemCode = (x, it) => String((it && it.inv_code) || x.item_id || '');

/** The pages of an invoice (server/Invoices.gs view), as drawings. */
export function invoicePages(v) {
  const shop = (Data.parties.get(v.shop_party_id) || {}).name || '';
  const rows = v.items.map((x) => {
    const it = x.item_id ? Data.items.get(x.item_id) : null;
    // in the unit the storekeeper set for the item (BOX = 12 PC), as on the distribution invoice; the amount stays as issued
    const u = it && x.unit === it.unit ? Data.storeUnit(it) : { f: 1, u: x.unit };
    return { code: itemCode(x, it), desc: wrap(x.description || (it && it.name) || x.item_id, DESC_W, width9), unit: u.u,
      qty: num(Number(x.qty) / u.f, 3), price: num(Number(x.price) * u.f, 4), total: num(x.amount) };
  });
  const pages = paginate(rows);
  return pages.map((p, i) => page(v, shop, p, i + 1, i === pages.length - 1));
}

/** Opens the print window with the invoice. */
export async function printShopInvoice(v) {
  // the form's own letters and logo, loaded before measuring and printing
  const logo = new Image();
  logo.src = 'icons/invoice-logo.jpg';
  await Promise.all([document.fonts.load('9pt MoroInvoice', 'Aق').catch(() => {}), logo.decode().catch(() => {})]);
  const area = document.createElement('div');
  area.id = 'print-area';
  area.className = 'shop-invoice';
  area.dir = 'ltr';
  area.append(...invoicePages(v));
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}
