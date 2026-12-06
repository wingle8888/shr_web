const { cors, sendJson, checkAdmin, parseBody } = require("../_lib/docs-store");
const { PRESET_IDS, readPayments, writePayments, adminMethod, saveQrImage, safeImage } = require("../_lib/payments-store");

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
      const methods = await readPayments();
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, error: "method not allowed" });
      return;
    }

    const body = parseBody(req) || {};
    const action = String(body.action || "save");
    let methods = await readPayments();

    if (action === "add") {
      const name = String(body.name || "").trim();
      if (!name) {
        sendJson(res, 400, { ok: false, error: "请填写收款方式名称" });
        return;
      }
      methods.push({
        id: `c${Date.now()}`,
        name: name.slice(0, 40),
        nameEn: String(body.nameEn || name).trim().slice(0, 40),
        enabled: false,
        note: "",
        noteEn: "",
        image: "",
      });
      methods = await writePayments(methods);
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }

    if (action === "remove") {
      const id = String(body.id || "");
      if (PRESET_IDS.has(id)) {
        sendJson(res, 400, { ok: false, error: "常用收款方式不能删除" });
        return;
      }
      methods = await writePayments(methods.filter((item) => item.id !== id));
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }

    const id = String(body.id || "");
    const current = methods.find((item) => item.id === id);
    if (action !== "save" && !current) {
      sendJson(res, 404, { ok: false, error: "没有这个收款方式" });
      return;
    }

    if (action === "upload") {
      const ext = extOf(body.fileName);
      if (!EXT[ext]) {
        sendJson(res, 400, { ok: false, error: "请上传 png、jpg、webp 或 gif 图片" });
        return;
      }
      let buffer;
      try {
        buffer = Buffer.from(String(body.contentBase64 || ""), "base64");
      } catch {
        sendJson(res, 400, { ok: false, error: "图片内容无效" });
        return;
      }
      if (!buffer.length || buffer.length > 1.5 * 1024 * 1024) {
        sendJson(res, 400, { ok: false, error: "图片请小于 1.5MB" });
        return;
      }
      current.image = await saveQrImage(id, buffer, ext);
      current.enabled = true;
      methods = await writePayments(methods);
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }

    if (action === "clear-image") {
      current.image = "";
      methods = await writePayments(methods);
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }

    if (action === "save") {
      const incoming = Array.isArray(body.methods) ? body.methods : [];
      const byId = new Map(incoming.filter((item) => item && item.id).map((item) => [String(item.id), item]));
      methods = methods.map((item) => {
        const next = byId.get(item.id);
        if (!next) return item;
        return {
          ...item,
          name: next.name != null ? next.name : item.name,
          nameEn: next.nameEn != null ? next.nameEn : item.nameEn,
          enabled: Boolean(next.enabled),
          note: next.note != null ? next.note : item.note,
          noteEn: next.noteEn != null ? next.noteEn : item.noteEn,
          image: safeImage(item.image),
        };
      });
      methods = await writePayments(methods);
      sendJson(res, 200, { ok: true, methods: methods.map(adminMethod) });
      return;
    }

    sendJson(res, 400, { ok: false, error: "unknown action" });
  } catch (err) {
    const missing = err && err.code === "BLOB_MISSING";
    sendJson(res, missing ? 503 : 500, { ok: false, error: String(err.message || err) });
  }
};
