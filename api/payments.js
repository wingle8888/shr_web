const { cors, sendJson } = require("./_lib/docs-store");
const { readPayments, publicMethod } = require("./_lib/payments-store");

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
    const methods = (await readPayments()).filter((item) => item.enabled && (item.image || item.note || item.noteEn));
    sendJson(res, 200, { ok: true, methods: methods.map(publicMethod) });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String(err.message || err) });
  }
};
