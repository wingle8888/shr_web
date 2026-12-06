const path = require("path");
const { readJsonStore, writeJsonStore, blobPutFile, hasBlob, isHosted } = require("./blob-store");

const BLOB_PATH = "shr-admin/payments.json";
const LOCAL_PATH = path.join(process.cwd(), "data", "payments.json");

const PRESETS = [
  { id: "paypal", name: "PayPal", nameEn: "PayPal" },
  { id: "alipay", name: "支付宝", nameEn: "Alipay" },
  { id: "wechat", name: "微信支付", nameEn: "WeChat Pay" },
  { id: "apple", name: "Apple Pay", nameEn: "Apple Pay" },
  { id: "google", name: "Google Pay", nameEn: "Google Pay" },
  { id: "card", name: "Visa / Mastercard", nameEn: "Visa / Mastercard" },
  { id: "bank", name: "银行转账", nameEn: "Bank transfer" },
];

const PRESET_IDS = new Set(PRESETS.map((item) => item.id));

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function safeImage(value) {
  const key = String(value || "").trim();
  if (!/^payments\/[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp|gif)$/i.test(key)) return "";
  if (key.includes("..")) return "";
  return key;
}

function imageUrl(file) {
  const key = safeImage(file);
  if (!key) return "";
  return `/api/downloads?file=${encodeURIComponent(key)}`;
}

function normalizeMethod(raw, preset) {
  const src = raw && typeof raw === "object" ? raw : {};
  const id = preset ? preset.id : clean(src.id, 24);
  return {
    id,
    name: clean(src.name, 40) || (preset ? preset.name : id),
    nameEn: clean(src.nameEn, 40) || (preset ? preset.nameEn : clean(src.name, 40) || id),
    enabled: Boolean(src.enabled),
    note: clean(src.note, 200),
    noteEn: clean(src.noteEn, 200),
    image: safeImage(src.image),
    builtin: Boolean(preset),
  };
}

function normalizeList(raw) {
  const saved = Array.isArray(raw) ? raw : [];
  const byId = new Map();
  saved.forEach((item) => {
    if (item && item.id) byId.set(String(item.id), item);
  });
  const presets = PRESETS.map((preset) => {
    const old = byId.get(preset.id) || {};
    byId.delete(preset.id);
    return normalizeMethod(old, preset);
  });
  const custom = [];
  byId.forEach((old, id) => {
    if (!/^c\d{6,}$/.test(String(id))) return;
    custom.push(normalizeMethod({ ...old, id }, null));
  });
  return presets.concat(custom);
}

async function readPayments() {
  const data = await readJsonStore({
    blobPath: BLOB_PATH,
    localPaths: [LOCAL_PATH],
    empty: { methods: [] },
  });
  return normalizeList(data && data.methods);
}

async function writePayments(methods) {
  const list = normalizeList(methods);
  await writeJsonStore({
    blobPath: BLOB_PATH,
    localPaths: [LOCAL_PATH],
    data: { methods: list },
  });
  return list;
}

function publicMethod(method) {
  return {
    id: method.id,
    name: method.name,
    nameEn: method.nameEn,
    note: method.note,
    noteEn: method.noteEn,
    image: imageUrl(method.image),
  };
}

function adminMethod(method) {
  return { ...publicMethod(method), enabled: method.enabled, builtin: method.builtin, imageKey: method.image };
}

async function saveQrImage(id, buffer, ext) {
  const key = `payments/${id}${ext}`;
  if (!safeImage(key)) throw new Error("invalid image");
  if (!hasBlob() && isHosted()) {
    const err = new Error("数据未能保存到服务器，请重试");
    err.code = "BLOB_MISSING";
    throw err;
  }
  const type =
    ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
  if (hasBlob()) {
    const saved = await blobPutFile(key, buffer, type);
    if (!saved) {
      const err = new Error("数据未能保存到服务器，请重试");
      err.code = "BLOB_MISSING";
      throw err;
    }
  }
  return key;
}

module.exports = {
  PRESET_IDS,
  readPayments,
  writePayments,
  publicMethod,
  adminMethod,
  saveQrImage,
  safeImage,
};
