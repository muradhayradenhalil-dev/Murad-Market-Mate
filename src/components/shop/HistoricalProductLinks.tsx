import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { explainError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { linkRankingProduct, rankingSuggestionsQuery, stockPageQuery, unlinkedProductSalesQuery } from "@/lib/shop-data";
import { Money } from "./Money";

type Line = { id: string; item_name: string; sale_date: string; revenue: number };
export function HistoricalProductLinks({ from, to }: { from: string; to: string }) {
  const { t } = useI18n();
  const { role } = getRouteApi("/_authenticated").useRouteContext();
  const [open, setOpen] = useState(false);
  if (role !== "owner") return null;
  return <><Button variant="outline" className="h-auto whitespace-normal text-left" onClick={() => setOpen(true)}>{t("rankLink")}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto p-4 sm:max-w-xl">
      <DialogHeader><DialogTitle>{t("rankLink")}</DialogTitle><DialogDescription>{t("rankLinkHelp")}</DialogDescription></DialogHeader>
      {open ? <LinkLines from={from} to={to} /> : null}
    </DialogContent></Dialog></>;
}
function LinkLines({ from, to }: { from: string; to: string }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [line, setLine] = useState<Line | null>(null);
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = useState("");
  const [productPage, setProductPage] = useState(0);
  const lines = useQuery(unlinkedProductSalesQuery(from, to, page));
  const suggestions = useQuery({ ...rankingSuggestionsQuery(line?.item_name ?? ""), enabled: !!line });
  const catalog = useQuery({ ...stockPageQuery(productPage, search, null), enabled: !!line });
  const save = useMutation({ mutationFn: ({ id, product }: { id: string; product: string }) => linkRankingProduct(id, product),
    onSuccess: async () => { setLine(null); setChosen(null); setPage(0); await qc.invalidateQueries({ queryKey: ["sales"] }); toast.success(t("rankLinked")); } });
  const error = lines.error ?? (line ? suggestions.error ?? catalog.error : null) ?? save.error;
  return <div className="space-y-3">
    {error ? <p role="alert" className="text-destructive">{explainError(error, t)}</p> : null}
    {line ? <>
      <Button variant="outline" disabled={save.isPending} onClick={() => { setLine(null); setChosen(null); save.reset(); }}>{t("back")}</Button>
      <p className="font-bold">{line.item_name} · <Money value={Number(line.revenue)} /></p>
      <h3 className="font-semibold">{t("rankChooseProduct")}</h3>
      {!!suggestions.data?.length && <div><p className="text-sm text-muted-foreground">{t("rankSuggestion")}</p><div className="mt-1 flex flex-wrap gap-2">{suggestions.data.map((p) => <Button key={p.id} variant={chosen?.id === p.id ? "default" : "outline"} disabled={save.isPending} className="h-auto whitespace-normal" onClick={() => setChosen({ id: p.id, name: p.name })}>{p.name}</Button>)}</div></div>}
      <Input aria-label={t("searchProducts")} placeholder={t("searchProducts")} value={search} disabled={save.isPending} onChange={(e) => { setSearch(e.target.value); setProductPage(0); }} />
      <div className="max-h-48 overflow-y-auto rounded-xl border">{catalog.isPending ? <p className="p-3">{t("loading")}</p> : !catalog.data?.rows.length ? <p className="p-3">{t("noMatchingProducts")}</p> : catalog.data.rows.map((p) => <Button key={p.id} variant="ghost" aria-pressed={chosen?.id === p.id} disabled={save.isPending} className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => setChosen({ id: p.id, name: p.name })}>{p.name}{chosen?.id === p.id ? " ✓" : ""}</Button>)}</div>
      <div className="flex justify-between gap-2"><Button size="sm" variant="outline" disabled={productPage === 0 || catalog.isFetching || save.isPending} onClick={() => setProductPage((p) => p - 1)}>{t("previousPage")}</Button><Button size="sm" variant="outline" disabled={catalog.isFetching || save.isPending || (productPage + 1) * 50 >= (catalog.data?.total ?? 0)} onClick={() => setProductPage((p) => p + 1)}>{t("nextPage")}</Button></div>
      {chosen ? <p className="font-semibold">{line.item_name} → {chosen.name}</p> : null}
      <Button className="h-auto w-full whitespace-normal" disabled={!chosen || save.isPending} onClick={() => { if (chosen) save.mutate({ id: line.id, product: chosen.id }); }}>{t(save.isPending ? "loading" : "rankConfirmLink")}</Button>
    </> : <>
      <p className="font-semibold">{t("rankChooseLine")}</p>
      {lines.isPending ? <p>{t("loading")}</p> : !lines.data?.length ? <p>{t("rankNoUnlinked")}</p> : <ul className="divide-y">{lines.data.map((p) => <li key={p.id}><Button variant="ghost" className="grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] gap-2 whitespace-normal py-3 text-left" onClick={() => { setLine(p); setChosen(null); setSearch(""); setProductPage(0); save.reset(); }}><span className="min-w-0 break-words">{p.item_name}<span className="block text-sm font-normal text-muted-foreground">{formatDate(p.sale_date, lang)}</span></span><Money value={Number(p.revenue)} /></Button></li>)}</ul>}
      <div className="flex justify-between gap-2"><Button variant="outline" disabled={page === 0 || lines.isFetching} onClick={() => setPage((p) => p - 1)}>{t("previousPage")}</Button><Button variant="outline" disabled={lines.isFetching || (page + 1) * 25 >= Number(lines.data?.[0]?.total_count ?? 0)} onClick={() => setPage((p) => p + 1)}>{t("nextPage")}</Button></div>
    </>}
  </div>;
}
