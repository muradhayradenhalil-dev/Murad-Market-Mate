import { describe, expect, it } from "vitest";
import { backupPhotoEntries, planPhotoRestore } from "@/lib/shop-backup";
import { backupSortColumn } from "@/lib/shop-data";

const OWNER = "11111111-1111-4111-8111-111111111111";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("receipt photos in the shop backup", () => {
  it("backs up only payments that have a photo, filed under the payment", () => {
    expect(
      backupPhotoEntries([
        { id: P1, user_id: OWNER, proof_path: `${OWNER}/${P1}/1700.jpg` },
        { id: P2, user_id: OWNER, proof_path: null },
      ]),
    ).toEqual([{ paymentId: P1, path: `${OWNER}/${P1}/1700.jpg`, zipName: `receipt-photos/${P1}/1700.jpg` }]);
  });

  it("restores a photo only under its own payment in this shop", () => {
    const plan = planPhotoRestore(
      [
        `receipt-photos/${P1}/1700.jpg`, // payment lost its link: upload and link again
        `receipt-photos/${P2}/1800.jpg`, // still linked to the same photo: re-upload if the file is gone
        `receipt-photos/${P3}/1900.jpg`, // payment no longer exists
        `receipt-photos/../../other-shop/x.jpg`, // not a photo of a payment
        "records.json",
      ],
      [
        { id: P1, user_id: OWNER, proof_path: null },
        { id: P2, user_id: OWNER, proof_path: `${OWNER}/${P2}/1800.jpg` },
      ],
    );
    expect(plan.steps).toEqual([
      { zipName: `receipt-photos/${P1}/1700.jpg`, paymentId: P1, path: `${OWNER}/${P1}/1700.jpg`, link: true },
      { zipName: `receipt-photos/${P2}/1800.jpg`, paymentId: P2, path: `${OWNER}/${P2}/1800.jpg`, link: false },
    ]);
    expect(plan.noPayment).toBe(1);
  });

  it("keeps expense photos in their own folder, there and back", () => {
    const path = `${OWNER}/expenses/${P1}/1700.jpg`;
    const [entry] = backupPhotoEntries([{ id: P1, user_id: OWNER, proof_path: path }], "expense-photos");
    expect(entry?.zipName).toBe(`expense-photos/${P1}/1700.jpg`);
    expect(planPhotoRestore([entry!.zipName], [{ id: P1, user_id: OWNER, proof_path: null }], "expense-photos").steps[0]?.path).toBe(path);
    expect(planPhotoRestore([entry!.zipName], [{ id: P1, user_id: OWNER, proof_path: null }]).steps).toEqual([]);
  });

  it("never replaces a newer photo already on the payment", () => {
    const plan = planPhotoRestore(
      [`receipt-photos/${P1}/1700.jpg`],
      [{ id: P1, user_id: OWNER, proof_path: `${OWNER}/${P1}/2500.jpg` }],
    );
    expect(plan.steps).toEqual([]);
    expect(plan.keptCurrent).toBe(1);
  });
});

describe("backup export ordering", () => {
  it("does not request an id column for staff permissions", () => {
    expect(backupSortColumn("shop_role_permissions")).toBe("role");
    expect(backupSortColumn("customers")).toBe("id");
  });
});
