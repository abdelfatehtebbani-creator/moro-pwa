// The items' pictures (shown behind or above an item's name): fetched once, kept on the device.
// paintPics(box) gives every element of the box with data-pic="<photo id>" its picture as --pic.
import { call } from './api.js';
import { kv } from './db.js';

const pics = {};

export async function paintPics(box) {
  const els = [...box.querySelectorAll('[data-pic]')].filter((e) => e.dataset.pic);
  const want = [];
  for (const e of els) {
    const id = e.dataset.pic;
    if (pics[id] === undefined) { const got = await kv.get('pic:' + id).catch(() => null); if (got) pics[id] = got; }
    if (pics[id]) e.style.setProperty('--pic', 'url("' + pics[id] + '")'); else if (!want.includes(id)) want.push(id);
  }
  for (let i = 0; i < want.length; i += 60) {
    try {
      const got = await call('items.photos', { ids: want.slice(i, i + 60) });
      for (const [id, data] of Object.entries(got || {})) { pics[id] = data; kv.set('pic:' + id, data).catch(() => {}); }
    } catch { return; }
  }
  if (want.length) els.forEach((e) => { if (pics[e.dataset.pic]) e.style.setProperty('--pic', 'url("' + pics[e.dataset.pic] + '")'); });
}
