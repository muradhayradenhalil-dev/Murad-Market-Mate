import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect,useRef } from "react";
import { toast } from "sonner";
import { createSale } from "@/lib/shop-data";
import { pendingSales, queueSale, removePendingSale, type PendingSale } from "@/lib/pending-sales";
import { isTransientSaleError, saleErrorKey, saleErrorText } from "@/lib/sale-save-errors";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
export function PendingSales() {
 const {user}=getRouteApi("/_authenticated").useRouteContext(); const {t}=useI18n(); const qc=useQueryClient(); const running=useRef(false);
 const queued=useQuery({queryKey:["pending_sales",user.id],queryFn:()=>pendingSales(user.id)});
 const retry=useMutation({onMutate:(s:PendingSale)=>window.dispatchEvent(new CustomEvent("pending-sale-attempt",{detail:{id:s.id,active:true}})),onSettled:(_,__,s)=>window.dispatchEvent(new CustomEvent("pending-sale-attempt",{detail:{id:s.id,active:false}})),mutationFn:async(s:PendingSale)=>{const session=await supabase.auth.getSession();if(session.data.session?.user.id!==s.userId)throw new Error("Sign in with the account that queued this sale");return createSale(s.input);},retry:(n,e)=>n<3&&isTransientSaleError(e),retryDelay:(n)=>Math.min(1000*2**n,8000),onSuccess:async(_,s)=>{await removePendingSale(s.id);window.dispatchEvent(new CustomEvent("pending-sale-saved",{detail:s.id}));qc.invalidateQueries();toast.success(t("saleSaved"));},onError:async(e,s)=>{await queueSale({...s,error:saleErrorText(e)});toast.error(t("pendingSaleFailed")+": "+saleErrorText(e));}});
 useEffect(()=>{const changed=()=>qc.invalidateQueries({queryKey:["pending_sales",user.id]});window.addEventListener("pending-sales-changed",changed);return()=>window.removeEventListener("pending-sales-changed",changed);},[qc,user.id]);
 useEffect(()=>{const resume=async()=>{if(!navigator.onLine||running.current)return;running.current=true;try{const rows=await pendingSales(user.id);for(const s of rows)if(!s.error||isTransientSaleError(s.error)){try{await retry.mutateAsync(s);}catch{break;}}}finally{running.current=false;}};void resume();window.addEventListener("online",resume);window.addEventListener("focus",resume);return()=>{window.removeEventListener("online",resume);window.removeEventListener("focus",resume);};},[user.id,queued.data?.length]);
 if(!queued.data?.length)return null;
 return <section role="status" className="mb-4 rounded-xl border border-credit bg-credit/10 p-3"><p className="font-semibold">{t("pendingSales")} ({queued.data.length})</p><p className="text-sm">{t("pendingSalesHint")}</p>{queued.data.map((s)=><div key={s.id} className="mt-2 space-y-1"><p className="text-sm">{s.input.sale_date} · {s.input.items.map((i)=>i.item_name).join(", ")}</p>{s.error&&<p className="text-sm text-destructive">{saleErrorKey(s.error)?t(saleErrorKey(s.error)!):s.error}</p>}<div className="flex gap-2"><Button size="sm" disabled={retry.isPending} onClick={()=>retry.mutate(s)}>{t("retrySale")}</Button><Button size="sm" variant="outline" disabled={retry.isPending} onClick={()=>removePendingSale(s.id)}>{t("cancel")}</Button></div></div>)}</section>;
}
