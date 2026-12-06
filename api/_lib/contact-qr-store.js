const path = require("path");
const { readJsonStore, writeJsonStore, blobPutFile, hasBlob, isHosted } = require("./blob-store");

const BLOB_PATH = "shr-admin/contact-qr.json";
const LOCAL_PATH = path.join(process.cwd(), "data", "contact-qr.json");

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function safeImage(value) {
  const key = String(value || "").trim();
  if (!/^contact\/wechat\.(png|jpe?g|webp|gif)$/i.test(key)) return "";
  if (key.includes("..")) return "";
  return key;
}

function imageUrl(file, version) {
  const key = safeImage(file);
  if (!key) return "";
  const v = Number(version) || 0;
  return `/api/downloads?file=${encodeURIComponent(key)}${v ? `&v=${v}` : ""}`;
}

function normalize(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    image: safeImage(src.image),
    note: clean(src.note, 200),
    noteEn: clean(src.noteEn, 200),
    updatedAt: Number(src.updatedAt) || 0,
  };
}

async function readContactQr() {
  const data = await readJsonStore({
    blobPath: BLOB_PATH,
    localPaths: [LOCAL_PATH],
    empty: {},
  });
  return normalize(data);
}

async function writeContactQr(next) {
  const data = normalize(next);
  await writeJsonStore({
    blobPath: BLOB_PATH,
    localPaths: [LOCAL_PATH],
    data,
  });
  return data;
}

function publicContact(data) {
  const item = normalize(data);
  return {
    image: imageUrl(item.image, item.updatedAt),
    note: item.note,
    noteEn: item.noteEn,
  };
}

async function saveContactImage(buffer, ext) {
  const key = `contact/wechat${ext}`;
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
  readContactQr,
  writeContactQr,
  publicContact,
  saveContactImage,
};
