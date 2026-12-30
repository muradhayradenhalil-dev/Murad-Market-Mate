import { supabase } from "@/integrations/supabase/client";
import { PROOF_BUCKET } from "@/lib/payment-proof";
import { exportAllData, fetchAll } from "@/lib/shop-data";

export const PHOTO_FOLDER = "receipt-photos";
export const EXPENSE_PHOTO_FOLDER = "expense-photos";
export const RECORDS_FILE = "records.json";

type PaymentRef = { id: string; user_id: string; proof_path: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE = /^[\w-]+\.(jpe?g|png|webp)$/i;

/** Where each linked receipt photo goes inside the backup file: receipt-photos/<payment id>/<file>. */
export function backupPhotoEntries(payments: PaymentRef[], folder = PHOTO_FOLDER) {
  const out: { paymentId: string; path: string; zipName: string }[] = [];
  for (const p of payments) {
    const file = p.proof_path?.split("/").pop();
    if (!p.proof_path || !file || !FILE.test(file)) continue;
    out.push({ paymentId: p.id, path: p.proof_path, zipName: `${folder}/${p.id}/${file}` });
  }
  return out;
}

export type PhotoRestoreStep = { zipName: string; paymentId: string; path: string; link: boolean };

/**
 * Decides what to do with each photo found in a backup file. A photo is only ever put back
 * under its own payment in this shop; a payment that already has another photo keeps it.
 */
export function planPhotoRestore(zipNames: string[], payments: PaymentRef[], wanted = PHOTO_FOLDER) {
  const byId = new Map(payments.map((p) => [p.id, p]));
  const steps: PhotoRestoreStep[] = [];
  let noPayment = 0;
  let keptCurrent = 0;
  // Newest file name last, so a payment with several photos in the file gets its latest one.
  for (const zipName of [...zipNames].sort()) {
    const parts = zipName.split("/");
    const [folder, paymentId, file] = parts;
    if (parts.length !== 3 || folder !== wanted || !paymentId || !file || !UUID.test(paymentId) || !FILE.test(file)) continue;
    const payment = byId.get(paymentId);
    if (!payment) {
      noPayment += 1;
      continue;
    }
    const path = `${payment.user_id}/${wanted === EXPENSE_PHOTO_FOLDER ? "expenses/" : ""}${payment.id}/${file}`;
    if (payment.proof_path && payment.proof_path !== path) {
      keptCurrent += 1;
      continue;
    }
    const earlier = steps.findIndex((s) => s.paymentId === paymentId);
    if (earlier >= 0) steps.splice(earlier, 1);
    steps.push({ zipName, paymentId, path, link: !payment.proof_path });
  }
  return { steps, noPayment, keptCurrent };
}

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(run));
}

/** One private file for the owner's device: every record plus the receipt photos linked to payments. */
export async function buildBackupZip() {
  const { zipSync, strToU8 } = await import("fflate");
  const records = await exportAllData();
  const payments = ((records as Record<string, unknown>)["debt_payments"] ?? []) as PaymentRef[];
  const expenses = ((records as Record<string, unknown>)["expenses"] ?? []) as PaymentRef[];
  const files: Record<string, Uint8Array> = { [RECORDS_FILE]: strToU8(JSON.stringify(records, null, 2)) };
  const missing: string[] = [];
  await inBatches([...backupPhotoEntries(payments), ...backupPhotoEntries(expenses, EXPENSE_PHOTO_FOLDER)], 4, async (entry) => {
    const { data, error } = await supabase.storage.from(PROOF_BUCKET).download(entry.path);
    if (error || !data) missing.push(entry.paymentId);
    else files[entry.zipName] = new Uint8Array(await data.arrayBuffer());
  });
  // Photos are already compressed; storing them as they are keeps the download fast.
  const zip = zipSync(files, { level: 0 });
  const photos = Object.keys(files).length - 1;
  return { blob: new Blob([zip as BlobPart], { type: "application/zip" }), photos, missing: missing.length };
}

/** Puts receipt photos from a backup file back into the shop's private storage and re-links them. */
export async function restorePhotosFromBackup(file: File) {
  const { unzipSync } = await import("fflate");
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name.startsWith(`${PHOTO_FOLDER}/`) || f.name.startsWith(`${EXPENSE_PHOTO_FOLDER}/`) });
  } catch {
    throw new Error("not_a_backup");
  }
  const names = Object.keys(entries).filter((n) => !n.endsWith("/"));
  // Paged in a fixed order: a shop can have more payments than one response returns.
  const refs = (table: "debt_payments" | "expenses", folder: string) => names.some((n) => n.startsWith(`${folder}/`))
    ? fetchAll<PaymentRef>((from, to) => supabase.from(table).select("id, user_id, proof_path").order("id").range(from, to))
    : Promise.resolve([]);
  const [payments, expenses] = await Promise.all([refs("debt_payments", PHOTO_FOLDER), refs("expenses", EXPENSE_PHOTO_FOLDER)]);
  const a = planPhotoRestore(names, payments);
  const b = planPhotoRestore(names, expenses, EXPENSE_PHOTO_FOLDER);
  const plan = { steps: [...a.steps, ...b.steps], noPayment: a.noPayment + b.noPayment, keptCurrent: a.keptCurrent + b.keptCurrent };
  let restored = 0;
  let alreadyThere = 0;
  let failed = 0;
  await inBatches(plan.steps, 3, async (step) => {
    const bytes = entries[step.zipName];
    if (!bytes) return;
    const type = /\.png$/i.test(step.path) ? "image/png" : /\.webp$/i.test(step.path) ? "image/webp" : "image/jpeg";
    const up = await supabase.storage.from(PROOF_BUCKET).upload(step.path, new Blob([bytes as BlobPart], { type }), { contentType: type });
    const exists = !!up.error && /exist|duplicate/i.test(up.error.message);
    if (up.error && !exists) {
      failed += 1;
      return;
    }
    if (step.link) {
      const { error: linkErr } = await supabase.from(step.zipName.startsWith(`${EXPENSE_PHOTO_FOLDER}/`) ? "expenses" : "debt_payments").update({ proof_path: step.path }).eq("id", step.paymentId).is("proof_path", null);
      if (linkErr) {
        failed += 1;
        return;
      }
    }
    if (exists && !step.link) alreadyThere += 1;
    else restored += 1;
  });
  return { found: names.length, restored, alreadyThere, failed, noPayment: plan.noPayment, keptCurrent: plan.keptCurrent };
}
