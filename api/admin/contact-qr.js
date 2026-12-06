const { cors, sendJson, checkAdmin, parseBody } = require("../_lib/docs-store");
const { readContactQr, writeContactQr, publicContact, saveContactImage } = require("../_lib/contact-qr-store");

const EXT = {
  ".png": true,
  ".jpg": true,
  ".jpeg": true,
  ".webp": true,
  ".gif": true,
};

function extOf(name) {
  const match = String(name || "").toLowerCase().match(/\.(png|jpe?g|webp|gif)$/);
  if (!match) return "";
  return match[0] === ".jpeg" ? ".jpg" : match[0];
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!(await checkAdmin(req))) {
    sendJson(res, 401, { ok: false, error: "unauthorized" });
    return;
  }

  try {
    if (req.method === "GET") {
      sendJson(res, 200, { ok: true, qr: publicContact(await readContactQr()) });
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "method not allowed" });
      return;
    }

    const body = parseBody(req) || {};
    const action = String(body.action || "save");
    let current = await readContactQr();

    if (action === "upload") {
      const ext = extOf(body.fileName);
      if (!EXT[ext]) {
        sendJson(res, 400, { ok: false, error: "请上传 png、jpg、webp 或 gif 图片" });
        return;
      }
      const buffer = Buffer.from(String(body.contentBase64 || ""), "base64");
      if (!buffer.length || buffer.length > 1.5 * 1024 * 1024) {
        sendJson(res, 400, { ok: false, error: "图片请小于 1.5MB" });
        return;
      }
      current = await writeContactQr({
        image: await saveContactImage(buffer, ext),
        note: body.note != null ? body.note : current.note,
        noteEn: body.noteEn != null ? body.noteEn : current.noteEn,
        updatedAt: Date.now(),
      });
      sendJson(res, 200, { ok: true, qr: publicContact(current) });
      return;
    }

    if (action === "clear") {
      current = await writeContactQr({
        image: "",
        note: current.note,
        noteEn: current.noteEn,
        updatedAt: Date.now(),
      });
      sendJson(res, 200, { ok: true, qr: publicContact(current) });
      return;
    }

    if (action === "save") {
      current = await writeContactQr({
        image: current.image,
        note: body.note != null ? body.note : current.note,
        noteEn: body.noteEn != null ? body.noteEn : current.noteEn,
        updatedAt: current.updatedAt || Date.now(),
      });
      sendJson(res, 200, { ok: true, qr: publicContact(current) });
      return;
    }

    sendJson(res, 400, { ok: false, error: "未知操作" });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String(err.message || err) });
  }
};
