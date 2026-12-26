import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/shop-data";
import { useI18n } from "@/lib/i18n";
import { PageHeader } from "@/components/shop/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/_authenticated/reorder")({ head: () => ({ meta: [{ title: "Out-of-stock register — Murad Shop" },{ name: "description", content: "Keep a private list of items to reorder." },{property:"og:title",content:"Out-of-stock register — Murad Shop"},{property:"og:description",content:"Keep a private list of items to reorder."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}] }), component: ReorderPage });
function ReorderPage() {
 const {t} = useI18n(); const {permissions}=getRouteApi("/_authenticated").useRouteContext(); const qc=useQueryClient(); const [name,setName]=useState("");
 const rows=useQuery({queryKey:["reorder_items"],queryFn:()=>fetchAll<{id:string;name:string;created_at:string}>((a,b)=>supabase.from("reorder_items").select("id,name,created_at").order("created_at",{ascending:false}).order("id").range(a,b))});
 const add=useMutation({mutationFn:async()=>{if(!name.trim())throw new Error(t("nameRequired"));const {error}=await supabase.from("reorder_items").insert({name:name.trim()});if(error)throw error;},onSuccess:()=>{setName("");qc.invalidateQueries({queryKey:["reorder_items"]});},onError:(e)=>toast.error(e.message)});
 const remove=useMutation({mutationFn:async(id:string)=>{const {error}=await supabase.from("reorder_items").delete().eq("id",id);if(error)throw error;},onSuccess:()=>qc.invalidateQueries({queryKey:["reorder_items"]}),onError:(e)=>toast.error(e.message)});
 return <div className="space-y-4"><PageHeader title={t("reorderList")} /><p>{t("reorderHint")}</p>{permissions.edit_stock&&<form className="flex gap-2" onSubmit={(e)=>{e.preventDefault();add.mutate();}}><Input aria-label={t("itemName")} placeholder={t("itemName")} value={name} onChange={(e)=>setName(e.target.value)} required/><Button disabled={add.isPending}>{t("addItem")}</Button></form>}{rows.error?<p role="alert">{t("somethingWrong")}</p>:<ul className="divide-y rounded-xl border bg-card">{rows.data?.map((r)=><li key={r.id} className="flex items-center justify-between gap-3 p-3"><span className="min-w-0 break-words font-semibold">{r.name}</span>{permissions.edit_stock&&permissions.delete_records&&<Button variant="outline" disabled={remove.isPending} onClick={()=>remove.mutate(r.id)}>{t("delete")}</Button>}</li>)}</ul>}</div>;
}
