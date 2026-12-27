import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll, type Product } from "@/lib/shop-data";
import { useI18n } from "@/lib/i18n";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export function StockAdjustment({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { t } = useI18n(); const qc = useQueryClient();
  const [quantity, setQuantity] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { setQuantity(product ? String(product.stock) : ""); setNote(""); }, [product]);
  const save = useMutation({ mutationFn: async () => {
    if (!product || !note.trim() || !quantity.trim() || !Number.isFinite(Number(quantity)) || Number(quantity)<0) throw new Error(t("correctionNote"));
    const { error } = await supabase.rpc("adjust_product_stock", { p_product_id: product.id, p_stock: Number(quantity), p_note: note.trim() });
    if (error) throw error;
  }, onSuccess: () => { qc.invalidateQueries(); toast.success(t("productSaved")); onClose(); }, onError: (e) => toast.error(e.message) });
  return <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>{t("adjustStock")} · {product?.name}</DialogTitle></DialogHeader>
    <p className="text-sm">{t("inventory")}: {product?.stock} {product?.unit}</p>
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div><Label htmlFor="actual-stock">{t("actualStock")}</Label><Input id="actual-stock" type="number" min="0" step="0.001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
      <div><Label htmlFor="correction-note">{t("correctionNote")}</Label><Input id="correction-note" required value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <Button disabled={save.isPending} type="submit">{t("save")}</Button>
    </form>
  </DialogContent></Dialog>;
}
export function StockAudit({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const result = useQuery({ queryKey: ["stock_reconciliation"], enabled: open, queryFn: () => fetchAll<{ product_id: string; name: string; stock: number; expected_stock: number; sold_quantity: number; deducted_quantity: number; unlinked_lines: number }>((a,b) => supabase.rpc("stock_reconciliation").range(a,b)) });
  return <Dialog open={open} onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{t("stockAudit")}</DialogTitle></DialogHeader>
    <p className="text-sm text-muted-foreground">{t("stockAuditHint")}</p>
    {result.isPending ? <p>{t("loading")}</p> : result.error ? <p role="alert">{t("somethingWrong")}</p> : !result.data?.length ? <p>{t("noStockIssues")}</p> : <ul className="divide-y">{result.data.map((r) => <li key={r.product_id} className="py-3"><p className="font-semibold">{r.name}</p><dl className="grid grid-cols-2 gap-2 text-sm">{[[t("inventory"),r.stock],[t("expectedStock"),r.expected_stock],[t("quantity"),r.sold_quantity],[t("deductedQuantity"),r.deducted_quantity],[t("unlinkedSales"),r.unlinked_lines]].map(([k,v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl></li>)}</ul>}
  </DialogContent></Dialog>;
}
