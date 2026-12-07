import { Router } from "express";
import { randomBytes } from "crypto";
import { writeFile, mkdir } from "fs/promises";
import { createWriteStream } from "fs";
import { join, extname } from "path";
import { pipeline } from "stream/promises";
import { authenticate, requireRoles } from "../services/authMiddleware.js";

const router = Router();

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const MIME_EXT = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-msvideo": ".avi",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/ogg": ".ogg",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp"
};

function guessExtension(dataUri, resourceType) {
  if (dataUri && dataUri.startsWith("data:")) {
    const mime = dataUri.split(";")[0].split(":").pop();
    if (MIME_EXT[mime]) return MIME_EXT[mime];
  }
  if (resourceType === "video") return ".mp4";
  if (resourceType === "image") return ".png";
  return ".bin";
}

function safeName(value) {
  return String(value || "").replace(/[^a-zA-Z0-9._-]/g, "_");
}

router.get("/config", authenticate, async (_req, res) => {
  res.json({
    ok: true,
    data: { configured: true, provider: "local", uploadDir: UPLOAD_DIR }
  });
});

router.post("/", authenticate, requireRoles("admin", "director", "video", "audio"), async (req, res) => {
  try {
    // Modalità stream: il file arriva come body binario (application/octet-stream).
    // Evita il base64/JSON e permette upload di file grandi salvandoli direttamente
    // sul filesystem (volume /app/uploads in Docker).
    const isStream =
      req.is("application/octet-stream") || Boolean(req.headers["x-filename"]);

    if (isStream) {
      const mediaType = safeName(req.headers["x-media-type"] || "");
      const gameId = safeName(req.headers["x-game-id"] || "");
      const resourceType = String(req.headers["x-resource-type"] || "auto");
      const original = decodeURIComponent(String(req.headers["x-filename"] || "upload.bin"));

      const dir = join(UPLOAD_DIR, ...[gameId, mediaType].filter(Boolean));
      await mkdir(dir, { recursive: true });

      const ext = extname(original).toLowerCase() || guessExtension("", resourceType);
      const name = `${Date.now()}_${randomBytes(6).toString("hex")}${ext}`;
      const dest = join(dir, name);

      await pipeline(req, createWriteStream(dest));

      const parts = [gameId, mediaType].filter(Boolean);
      const url = `/uploads/${parts.length ? parts.join("/") + "/" : ""}${name}`;
      return res.json({ ok: true, data: { url, filename: name } });
    }

    // Compatibilità: upload JSON base64 (file piccoli).
    const { file, resourceType = "auto", mediaType = "", gameId } = req.body || {};
    if (!file) {
      return res.status(400).json({ ok: false, message: "File mancante" });
    }

    const dir = join(UPLOAD_DIR, ...[gameId, mediaType].filter(Boolean));
    await mkdir(dir, { recursive: true });

    const raw = file.includes(",") ? file.split(",").pop() : file;
    const buf = Buffer.from(raw, "base64");

    const ext = guessExtension(file, resourceType);
    const name = `${Date.now()}_${randomBytes(6).toString("hex")}${ext}`;
    await writeFile(join(dir, name), buf);

    const parts = [gameId, mediaType].filter(Boolean);
    const url = `/uploads/${parts.length ? parts.join("/") + "/" : ""}${name}`;
    res.json({ ok: true, data: { url, filename: name } });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

export default router;
