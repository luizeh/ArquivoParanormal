import fs from "node:fs";
import path from "node:path";
import { get, newId, now, run } from "./db";
import { invalid, notFound } from "./errors";
import { roleIn } from "./campaigns";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const uploadDir = () => process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "uploads");

export type UploadRow = { id: string; campaign_id: string | null; uploader_id: string; mime: string; size: number; file_name: string; created_at: string };

/** Detecta o tipo real pelo conteúdo (não confia na extensão nem no Content-Type enviado). */
export function sniffImage(bytes: Uint8Array): { mime: string; ext: string } | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png" };
  if (starts([0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (starts([0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return { mime: "image/gif", ext: "gif" };
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return { mime: "image/webp", ext: "webp" };
  return null;
}

export function storeImage(uploaderId: string, campaignId: string, bytes: Uint8Array): UploadRow {
  if (bytes.byteLength === 0) throw invalid("Arquivo vazio.");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw invalid("A imagem deve ter no máximo 5 MB.");
  const kind = sniffImage(bytes);
  if (!kind) throw invalid("Formato não suportado. Envie PNG, JPG, WEBP ou GIF.");
  const id = newId();
  const fileName = `${id}.${kind.ext}`;
  const dir = uploadDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(/*turbopackIgnore: true*/ dir, fileName), bytes, { flag: "wx" });
  const row: UploadRow = { id, campaign_id: campaignId, uploader_id: uploaderId, mime: kind.mime, size: bytes.byteLength, file_name: fileName, created_at: now() };
  run(
    "INSERT INTO uploads (id, campaign_id, uploader_id, mime, size, file_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    row.id, row.campaign_id, row.uploader_id, row.mime, row.size, row.file_name, row.created_at,
  );
  return row;
}

/** Remove o registro e o arquivo. Chame depois de desvincular a imagem da entidade. */
export function deleteUpload(id: string | null | undefined) {
  if (!id) return;
  const row = get<UploadRow>("SELECT * FROM uploads WHERE id = ?", id);
  if (!row) return;
  run("DELETE FROM uploads WHERE id = ?", id);
  removeFiles([row.file_name]);
}

export function removeFiles(fileNames: string[]) {
  for (const f of fileNames) {
    const safe = path.basename(f);
    fs.rmSync(path.join(/*turbopackIgnore: true*/ uploadDir(), safe), { force: true });
  }
}

/**
 * Regra de leitura: o usuário precisa participar da campanha da imagem.
 * Imagens de ficha seguem a visibilidade da ficha; imagens de verbetes privados, só o mestre.
 */
export function readUpload(userId: string, id: string): { row: UploadRow; data: Buffer } {
  const row = get<UploadRow>("SELECT * FROM uploads WHERE id = ?", id);
  if (!row || !row.campaign_id) throw notFound();
  const role = roleIn(userId, row.campaign_id);
  if (!role) throw notFound();
  if (role !== "master") {
    const privateLore = get("SELECT 1 FROM lore_entries WHERE upload_id = ? AND visibility = 'private'", id);
    if (privateLore) throw notFound();
    const ch = get<{ owner_id: string; status: string; settings: string }>(
      `SELECT c.owner_id, c.status, cp.settings FROM characters c JOIN campaigns cp ON cp.id = c.campaign_id WHERE c.image_upload_id = ?`,
      id,
    );
    if (ch && ch.owner_id !== userId) {
      const seeOthers = JSON.parse(ch.settings || "{}").playersSeeApprovedSheets === true;
      if (!(seeOthers && ch.status === "approved")) throw notFound();
    }
  }
  const file = path.join(/*turbopackIgnore: true*/ uploadDir(), path.basename(row.file_name));
  if (!fs.existsSync(file)) throw notFound();
  return { row, data: fs.readFileSync(file) };
}
