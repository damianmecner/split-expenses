// Validation of receipt photos sent by the browser as a "data URL":
//   data:image/jpeg;base64,/9j/4AAQ...
// We never trust the declared type: the real type is detected from the first bytes.

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function detectImageType(buffer) {
  if (buffer.length > 12 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length > 12 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (
    buffer.length > 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

// Returns { buffer, type } for a valid image, or null for anything else.
function parseReceipt(value) {
  if (typeof value !== 'string') return null;

  const prefix = /^data:image\/(?:jpeg|png|webp);base64,/.exec(value.slice(0, 40));
  if (!prefix) return null;

  const buffer = Buffer.from(value.slice(prefix[0].length), 'base64');
  if (buffer.length === 0 || buffer.length > MAX_RECEIPT_BYTES) return null;

  const type = detectImageType(buffer);
  return type ? { buffer, type } : null;
}

module.exports = { parseReceipt, detectImageType, MAX_RECEIPT_BYTES };