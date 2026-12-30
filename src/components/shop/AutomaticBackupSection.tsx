import { backupIsOld } from "@/lib/settings-pages";
import { useEffect,useState } from "react";
import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { explainError } from "@/lib/errors";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { saveShopProfile,shopProfileQuery } from "@/lib/shop-data";
import { useI18n } from "@/lib/i18n";
import { SaveBar } from "./SaveBar";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from "@/components/ui/select";

export function AutomaticBackupSection() {
 const {t}=useI18n();const qc=useQueryClient();const profile=useQuery(shopProfileQuery());const [frequency,setFrequency]=useState("off");
 useEffect(()=>{setFrequency(profile.data?.profile?.backup_frequency??"off");},[profile.data?.profile]);
 const save=useMutation({mutationFn:()=>saveShopProfile({backup_frequency:frequency}),onSuccess:()=>{qc.invalidateQueries({queryKey:["shop_profile"]});toast.success(t("saved"));},onError:(e)=>toast.error(explainError(e,t))});
 const backups=useQuery({queryKey:["shop_backups"],queryFn:async()=>{const {data,error}=await supabase.from("shop_backups").select("id,backup_date,manifest_path,status").eq("status","completed").order("backup_date",{ascending:false}).limit(10);if(error)throw error;return data;}});
 const download=useMutation({mutationFn:async(path:string)=>{
  const manifest=await supabase.storage.from("shop-backups").download(path);if(manifest.error||!manifest.data)throw manifest.error??new Error("Backup unavailable");
  const doc=JSON.parse(await manifest.data.text()) as {exported_at:string;pages:{table:string;path:string}[];photos:{path:string;zipName:string}[]};
  const records:Record<string,unknown>={exported_at:doc.exported_at}; const files:Record<string,Uint8Array>={};
  for(const page of doc.pages){const r=await supabase.storage.from("shop-backups").download(page.path);if(r.error||!r.data)throw r.error??new Error("Backup page unavailable");const rows=JSON.parse(await r.data.text()) as unknown[];records[page.table]=[...((records[page.table]??[]) as unknown[]),...rows];}
  for(const photo of doc.photos){const r=await supabase.storage.from("shop-backups").download(photo.path);if(r.error||!r.data)throw r.error??new Error("Backup photo unavailable");files[photo.zipName]=new Uint8Array(await r.data.arrayBuffer());}
  const {zipSync,strToU8}=await import("fflate");files["records.json"]=strToU8(JSON.stringify(records));return new Blob([zipSync(files,{level:0}) as BlobPart],{type:"application/zip"});
 },onSuccess:(blob)=>{const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="murad-scheduled-backup.zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);},onError:(e)=>toast.error(e.message)});
 const last=profile.data?.profile?.last_backup_at;
 return <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-soft"><form className="space-y-4" onSubmit={(e)=>{e.preventDefault();save.mutate();}}><div><Label>{t("automaticBackup")}</Label><Select value={frequency} onValueChange={setFrequency}><SelectTrigger aria-label={t("automaticBackup")}><SelectValue/></SelectTrigger><SelectContent>{([['off','backupOff'],['daily','backupDaily'],['weekly','backupWeekly']] as const).map(([v,k])=><SelectItem value={v} key={v}>{t(k)}</SelectItem>)}</SelectContent></Select><p className="mt-1 text-xs text-muted-foreground">{t("backupScheduleHint")}</p></div><SaveBar dirty={!!profile.data&&frequency!==(profile.data.profile?.backup_frequency??"off")} busy={save.isPending}/></form><p className="text-sm">{t("lastBackup")}: {last?new Date(last).toLocaleString():"—"}</p>{backupIsOld(last)&&<p role="status" className="text-sm text-credit">{t("backupOverdue")}</p>}<h3 className="font-semibold">{t("savedBackups")}</h3>{backups.data?.map((b)=><div key={b.id} className="flex items-center justify-between gap-2"><span>{b.backup_date}</span><Button variant="outline" disabled={!b.manifest_path||download.isPending} onClick={()=>b.manifest_path&&download.mutate(b.manifest_path)}>{t("downloadBackup")}</Button></div>)}</section>;
}
