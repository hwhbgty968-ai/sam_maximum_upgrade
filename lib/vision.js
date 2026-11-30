// Ezer Vision Processing Middleware
// Allows the Creator to upload screenshots for AI analysis and troubleshooting.

async function processScreenshot(buffer, mimeType = 'image/png') {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw Object.assign(new Error('Invalid image buffer provided.'), { status: 400 });
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw Object.assign(new Error('Screenshot is too large. Max size is 5MB.'), { status: 400 });
  }
  const base64 = buffer.toString('base64');
  const cleanMime = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mimeType) ? mimeType : 'image/png';
  return `data:${cleanMime};base64,${base64}`;
}

module.exports = { processScreenshot };
