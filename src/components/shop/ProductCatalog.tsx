import { useCallback, useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Package, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n, type DictKey } from "@/lib/i18n";
import { categoryLabel } from "@/lib/business-presets";
import { salePickQuery, stockOverviewQuery, STOCK_PAGE_SIZE, type Product } from "@/lib/shop-data";
import { Money } from "./Money";

export function ProductFilters({ search, onSearch, category, onCategory, categories }: {
  search: string; onSearch: (value: string) => void;
  category: string | null; onCategory: (value: string | null) => void; categories: string[];
}) {
  const { t, lang } = useI18n();
  // Typing stays local so the page around the box does not re-render per keystroke;
  // the committed search reaches the parent once typing pauses.
  const [text, setText] = useState(search);
  useEffect(() => { setText(search); }, [search]);
  useEffect(() => {
    if (text === search) return;
    const timer = setTimeout(() => onSearch(text), 200);
    return () => clearTimeout(timer);
  }, [text, search, onSearch]);
  return <div className="flex flex-col gap-2 sm:flex-row">
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
      <Input className="bg-card pl-9 pr-10" aria-label={t("searchProducts")} placeholder={t("searchProducts")} value={text} onChange={(e) => setText(e.target.value)} />
      {text && <Button type="button" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={t("clearSearch")} onClick={() => { setText(""); onSearch(""); }}><X /></Button>}
    </div>
    <Select value={category === null ? "all" : `cat:${category}`} onValueChange={(v) => onCategory(v === "all" ? null : v.slice(4))}>
      <SelectTrigger className="w-full bg-card sm:w-48" aria-label={t("productCategory")}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{t("allCategories")}</SelectItem>{categories.map((c) => <SelectItem key={c} value={`cat:${c}`}>{categoryLabel(c, lang) || t("uncategorized")}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

export function SaleProductPicker({ onPick, picked }: { onPick: (product: Product) => void; picked: Record<string, string> }) {
  const { t } = useI18n();
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const onSearch = useCallback((v: string) => { setTerm(v); setPage(0); }, []);
  const { data: overview = [] } = useQuery(stockOverviewQuery());
  const { data, isFetching, isError, refetch } = useQuery({ ...salePickQuery(page, term, category), placeholderData: keepPreviousData });
  const categories = [...new Set(overview.map((p) => p.category?.trim() || ""))].sort();
  const pending = isFetching;
  return <section className="space-y-3" aria-label={t("products")}>
    <ProductFilters search={term} onSearch={onSearch} category={category} onCategory={(v) => { setCategory(v); setPage(0); }} categories={categories} />
    <div aria-busy={pending} className="max-h-72 overflow-y-auto">
      {isError ? <Button type="button" variant="outline" onClick={() => refetch()}>{t("somethingWrong")}</Button> : !data?.rows.length ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">{pending ? t("loading") : t("noMatchingProducts")}</p> :
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {data.rows.map((p) => <Button key={p.id} type="button" variant="outline" disabled={pending} aria-label={`${t("addItem")}: ${p.name}`} aria-pressed={p.id in picked} onClick={() => onPick(p)} className={`h-auto min-h-28 min-w-0 flex-col items-start gap-1 whitespace-normal p-3 text-left ${p.id in picked ? "border-primary bg-primary/5" : ""}`}>
            <span className="flex w-full items-center justify-between gap-2"><Package className="text-primary" />{p.id in picked ? <span className="num rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{picked[p.id]}</span> : null}</span>
            <span className="line-clamp-2 break-words font-semibold">{p.name}</span>
            <span className="text-xs text-muted-foreground"><Money value={Number(p.unit_price)} /> / {t(`unit_${p.unit}` as DictKey)}</span>
            <span className={`text-xs ${Number(p.stock) <= 0 ? "text-loss" : "text-muted-foreground"}`}>{t("inStock")}: {Number(p.stock)} {t(`unit_${p.unit}` as DictKey)}</span>
          </Button>)}
        </div>}
    </div>
    <div className="flex items-center justify-between gap-2">
      <span role="status" className="text-xs text-muted-foreground">{pending ? t("loading") : `${data?.total ?? 0} ${t("products")} · ${t("page")} ${page + 1} / ${Math.max(1, Math.ceil((data?.total ?? 0) / STOCK_PAGE_SIZE))}`}</span>
      <div className="flex gap-1"><Button type="button" variant="outline" size="icon" aria-label={t("previousPage")} disabled={pending || page === 0} onClick={() => setPage((v) => v - 1)}><ChevronLeft /></Button><Button type="button" variant="outline" size="icon" aria-label={t("nextPage")} disabled={pending || (page + 1) * STOCK_PAGE_SIZE >= (data?.total ?? 0)} onClick={() => setPage((v) => v + 1)}><ChevronRight /></Button></div>
    </div>
  </section>;
}