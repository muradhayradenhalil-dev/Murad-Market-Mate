const TABLES = ["customers","sales","sale_items","debt_payments","payment_allocations","payment_promises","expenses","products","stock_movements","money_accounts","account_transactions","suppliers","supplier_entries","personal_loans","loan_repayments","equb_groups","equb_entries","fixed_expenses","recurring_rules","recurring_payment_events","ventures","profit_box_entries","record_history","reorder_items","shop_role_permissions","shop_profile"] as const;
export type BackupPage = { table: string; path: string };
export type BackupPhoto = { path: string; source: string; zipName: string };
export async function backupOwners(day:string,after:string) {
 const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");
 let q=db.from("shop_profile").select("owner_id,backup_frequency,last_backup_at").neq("backup_frequency","off").order("owner_id").limit(100);
 if(after)q=q.gt("owner_id",after);
 const {data,error}=await q;if(error)throw error;
 const sunday=new Date(day+"T12:00:00Z").getUTCDay()===0;
 return {owners:(data??[]).filter((p)=>p.backup_frequency==="daily"||sunday).map((p)=>({id:p.owner_id,day})),after:(data?.length??0)===100?data?.[99]?.owner_id??"":""};
}
export async function beginBackup(owner:string,day:string) {
 const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server"); const folder=`${owner}/${day}`;
 const {error}=await db.from("shop_backups").upsert({user_id:owner,backup_date:day,folder,status:"running"},{onConflict:"user_id,backup_date"});if(error)throw error;
 return TABLES.map((table)=>({id:`${owner}-${table}`,table,owner,day,folder,page:0}));
}
export type BackupTask = Awaited<ReturnType<typeof beginBackup>>[number];
export async function copyBackupPage(task:BackupTask) {
 const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");
 const column=task.table==="shop_profile"||task.table==="shop_role_permissions"?"owner_id":"user_id";
 const sort=task.table==="shop_profile"?"owner_id":task.table==="shop_role_permissions"?"role":"id";
 const {data,error}=await db.from(task.table as "sales").select("*").eq(column as "user_id",task.owner).order(sort).range(task.page*500,task.page*500+499);if(error)throw error;
 const rows=(data??[]) as unknown as Record<string,unknown>[]; const path=`${task.folder}/records/${task.table}-${task.page}.json`;
 const upload=await db.storage.from("shop-backups").upload(path,new Blob([JSON.stringify(rows)],{type:"application/json"}),{upsert:true,contentType:"application/json"});if(upload.error)throw upload.error;
 const photos:BackupPhoto[]=task.table==="debt_payments"?rows.flatMap((r)=>{const source=typeof r["proof_path"]==="string"?r["proof_path"]:"";const id=String(r["id"]);const file=source.split("/").pop();return source.startsWith(`${task.owner}/${id}/`)&&file?[{source,path:`${task.folder}/receipt-photos/${id}/${file}`,zipName:`receipt-photos/${id}/${file}`}]:[];}):[];
 return {page:{table:task.table,path},photos,next:rows.length===500?{...task,id:`${task.owner}-${task.table}-${task.page+1}`,page:task.page+1}:null};
}
export async function copyBackupPhoto(photo:BackupPhoto) {
 const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");const {data,error}=await db.storage.from("payment-proofs").download(photo.source);if(error||!data)throw error??new Error("Receipt photo missing");
 const up=await db.storage.from("shop-backups").upload(photo.path,data,{upsert:true,contentType:data.type||"image/jpeg"});if(up.error)throw up.error;return {path:photo.path,zipName:photo.zipName};
}
export async function finishBackup(owner:string,day:string,pages:BackupPage[],photos:{path:string;zipName:string}[]) {
 const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server"); const path=`${owner}/${day}/manifest.json`; const completed=new Date().toISOString();
 const {error}=await db.storage.from("shop-backups").upload(path,new Blob([JSON.stringify({version:1,exported_at:completed,pages,photos})],{type:"application/json"}),{upsert:true,contentType:"application/json"});if(error)throw error;
 const done=await db.from("shop_backups").update({status:"completed",manifest_path:path,completed_at:completed}).eq("user_id",owner).eq("backup_date",day);if(done.error)throw done.error;
 const profile=await db.from("shop_profile").update({last_backup_at:completed}).eq("owner_id",owner);if(profile.error)throw profile.error;return path;
}
