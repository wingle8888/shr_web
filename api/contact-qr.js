const { cors, sendJson } = require("./_lib/docs-store");
const { readContactQr, publicContact } = require("./_lib/contact-qr-store");

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "GET") {
    sendJson(res, 405, { ok: false, error: "method not allowed" });
    return;
  }
  try {
    const qr = publicContact(await readContactQr());
    sendJson(res, 200, { ok: true, image: qr.image, note: qr.note, noteEn: qr.noteEn });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String(err.message || err) });
  }
};
