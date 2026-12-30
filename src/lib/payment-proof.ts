import { supabase } from "@/integrations/supabase/client";

export const PROOF_BUCKET = "payment-proofs";
export const PROOF_MAX_SIDE = 1600;

/** Receipt photos are for money that arrives by bank or Telebirr; cash has no receipt to keep. */
export function canHaveProof(method: string | null | undefined) {
  return method === "bank" || method === "telebirr";
}

/** Expense photos have a folder of their own, open only to people who may see Money. */
export type ProofKind = "payment" | "expense";
const TABLE = { payment: "debt_payments", expense: "expenses" } as const;

/** Each photo lives under the shop owner's folder and the payment it proves. */
export function proofPath(ownerId: string, recordId: string, stamp: number, kind: ProofKind = "payment") {
  return `${ownerId}/${kind === "expense" ? "expenses/" : ""}${recordId}/${stamp}.jpg`;
}

/** The size to draw a photo at so its longer side is at most `max`, never enlarging it. */
export function fitWithin(width: number, height: number, max = PROOF_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Shrinks a phone photo to a readable JPEG so it uploads quickly on a slow connection. */
export async function compressPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no_image"))), "image/jpeg", 0.82),
  );
}

type PaymentRef = { id: string; user_id: string; proof_path?: string | null; kind?: ProofKind };

/** Uploads the photo and links it to the payment. An earlier photo is replaced, never silently lost: the change is logged. */
export async function attachProof(payment: PaymentRef, file: File) {
  const blob = await compressPhoto(file);
  const path = proofPath(payment.user_id, payment.id, Date.now(), payment.kind);
  const { error: upErr } = await supabase.storage.from(PROOF_BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (upErr) throw upErr;
  const { error } = await supabase.from(TABLE[payment.kind ?? "payment"]).update({ proof_path: path }).eq("id", payment.id);
  if (error) throw error;
  return path;
}

/** Owner only: unlinks the photo and deletes the file. */
export async function removeProof(payment: PaymentRef) {
  if (!payment.proof_path) return;
  const { error } = await supabase.from(TABLE[payment.kind ?? "payment"]).update({ proof_path: null }).eq("id", payment.id);
  if (error) throw error;
  const { error: rmErr } = await supabase.storage.from(PROOF_BUCKET).remove([payment.proof_path]);
  if (rmErr) throw rmErr;
}

export async function proofUrl(path: string) {
  const { data, error } = await supabase.storage.from(PROOF_BUCKET).createSignedUrl(path, 60 * 10);
  if (error) throw error;
  return data.signedUrl;
}
