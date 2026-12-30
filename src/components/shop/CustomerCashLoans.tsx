import { useQuery,useMutation,useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { loansQuery,loanRepaymentsQuery } from "@/lib/shop-data";
import { loanSummary } from "@/lib/finance";
import { todayISO } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Money } from "./Money";
export function CustomerCashLoans({customerId,name}:{customerId:string;name:string}){
 const {t}=useI18n();const {role}=getRouteApi("/_authenticated").useRouteContext();const qc=useQueryClient();const loans=useQuery(loansQuery());const pays=useQuery(loanRepaymentsQuery());const [amount,setAmount]=useState("");const [note,setNote]=useState("");const [paid,setPaid]=useState<Record<string,string>>({});
 const add=useMutation({mutationFn:async()=>{const {error}=await supabase.from("personal_loans").insert({customer_id:customerId,borrower_name:name,amount:Number(amount),lent_on:todayISO(),note:note.trim()||null});if(error)throw error;},onSuccess:()=>{setAmount("");setNote("");qc.invalidateQueries({queryKey:["personal_loans"]});toast.success(t(role==="owner"?"loanSaved":"loanSavedCheck"));},onError:(e)=>toast.error(e.message)});
 const repay=useMutation({mutationFn:async(id:string)=>{const {error}=await supabase.from("loan_repayments").insert({loan_id:id,amount:Number(paid[id]),paid_on:todayISO(),method:"cash"});if(error)throw error;},onSuccess:()=>{setPaid({});qc.invalidateQueries({queryKey:["loan_repayments"]});toast.success(t("paymentSaved"));},onError:(e)=>toast.error(e.message)});
 const mine=loans.data?.filter((l)=>l.customer_id===customerId)??[];
 return <section className="my-4 rounded-xl border bg-card p-4"><h2 className="font-bold">{t("loans")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("cashLoanHint")}</p>{role!=="viewer"&&<form className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e)=>{e.preventDefault();if(Number(amount)>0)add.mutate();}}><Input type="number" min="0.01" step="0.01" aria-label={t("totalLent")} placeholder={t("totalLent")} value={amount} onChange={(e)=>setAmount(e.target.value)} required/><Input aria-label={t("note")} placeholder={t("note")} value={note} onChange={(e)=>setNote(e.target.value)}/><Button disabled={add.isPending}>{t("addLoan")}</Button></form>}{loans.error||pays.error?<p role="alert">{t("somethingWrong")}</p>:mine.map((l)=>{const s=loanSummary(l,pays.data??[],todayISO());return <article key={l.id} className="mt-3 border-t pt-3"><p className="text-sm">{l.lent_on} · {l.note}</p><dl className="mt-2 grid grid-cols-3 gap-2 text-sm">{([["totalLent",s.lent],["paidBack",s.paid],["balance",s.balance]] as const).map(([k,v])=><div key={k}><dt>{t(k)}</dt><dd><Money value={v}/></dd></div>)}</dl>{l.needs_check?<p className="mt-2 inline-block rounded-full bg-credit/25 px-2.5 py-0.5 text-sm font-semibold">{t("checkWaiting")}</p>:null}{s.balance>0&&!l.needs_check&&role!=="viewer"&&<form className="mt-2 flex gap-2" onSubmit={(e)=>{e.preventDefault();repay.mutate(l.id);}}><Input type="number" min="0.01" max={s.balance} step="0.01" aria-label={t("recordPayment")} value={paid[l.id]??""} onChange={(e)=>setPaid({...paid,[l.id]:e.target.value})} required/><Button disabled={repay.isPending}>{t("recordPayment")}</Button></form>}</article>;})}</section>;
}
