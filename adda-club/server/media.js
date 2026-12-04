// Uploaded images: accept only real JPEG / PNG / WEBP files, checked by their first bytes,
// not just by the type the browser claims. Anything else (SVG, HTML, scripts) is refused.
const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/gif': (b) => b.subarray(0, 4).toString('latin1') === 'GIF8',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};
function decodeImage(dataUrl, maxBytes, label = 'Photo', { gif = false } = {}) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || (m[1] === 'image/gif' && !gif)) throw Object.assign(new Error(`${label} must be a JPG, PNG or WEBP`), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > maxBytes) throw Object.assign(new Error(`${label} must be under ${Math.round(maxBytes / 1e6 * 10) / 10} MB`), { status: 400 });
  if (buf.length < 12 || !MAGIC[m[1]](buf)) throw Object.assign(new Error(`${label} is not a valid image`), { status: 400 });
  return { mime: m[1], buf };
}
module.exports = { decodeImage };
