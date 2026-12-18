import { now, run } from "./db";
import { requireMaster } from "./campaigns";
import { deleteUpload, storeImage } from "./uploads";

export function setCampaignCover(userId: string, campaignId: string, bytes: Uint8Array | null) {
  const c = requireMaster(userId, campaignId);
  const up = bytes ? storeImage(userId, campaignId, bytes) : null;
  run("UPDATE campaigns SET cover_upload_id = ?, updated_at = ? WHERE id = ?", up?.id ?? null, now(), campaignId);
  deleteUpload(c.cover_upload_id);
}
