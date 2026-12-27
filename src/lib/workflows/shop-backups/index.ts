import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { backupOwners,beginBackup,copyBackupPage,copyBackupPhoto,finishBackup,type BackupPage,type BackupTask,type BackupPhoto } from "./helpers.server";
export const shopBackups=createWorkflow({id:"shop-backups",version:"v1",description:"Saves private shop records and payment receipt photos daily, or on Sundays for weekly backups, according to the owner's setting."}).handler(async(ctx)=>{
 const now=await ctx.now({id:"backup-time",meta:{title:"Choose backup date",description:"Uses today's date in Ethiopia for this backup."}});
 const day=new Date(new Date(now).getTime()+3*3600_000).toISOString().slice(0,10);
 let cursor={id:"first",after:""};
 do {
  const batch=await ctx.step(`owners-${cursor.id}`,()=>backupOwners(day,cursor.after),{meta:{title:"Find enabled shops",description:"Reads shops with daily backups, plus weekly backups on Sunday. Shops with backups off are skipped.",group:{id:"shop-batches",label:"Shop batches"}}});
  for(const owner of batch.owners){
   const tasks=await ctx.step(`begin-${owner.id}`,()=>beginBackup(owner.id,day),{meta:{title:"Start private backup",description:"Starts a private backup for this shop and day. Existing files for the same day are replaced only by this shop's backup.",group:{id:"start-shops",label:"Shop backups"}}});
   const pages:BackupPage[]=[];const photos:BackupPhoto[]=[];
   for(const base of tasks){
    let task:BackupTask|null=base;
    while(task){
     const current:BackupTask=task;
     const part=await ctx.step(`records-${owner.id}-${current.id}`,()=>copyBackupPage(current),{meta:{title:"Copy shop records",description:"Copies this shop's records into private storage, including sales, customer debt, stock, cash loans, recurring-payment history and shop settings. Other shops are excluded.",group:{id:"record-pages",label:"Record pages"}}});
     pages.push(part.page);photos.push(...part.photos);task=part.next;
    }
   }
   const copied:{path:string;zipName:string}[]=[];
   for(const photo of photos){
    const result=await ctx.step(`photo-${photo.path}`,()=>copyBackupPhoto(photo),{meta:{title:"Copy receipt photo",description:"Copies one linked payment receipt photo to the same shop's private backup. A missing photo fails the backup rather than marking it complete.",group:{id:"receipt-photos",label:"Receipt photos"}}});copied.push(result);
   }
   await ctx.step(`finish-${owner.id}`,()=>finishBackup(owner.id,day,pages,copied),{meta:{title:"Complete backup",description:"Marks this shop's backup complete only after its records and linked receipt photos are copied. Updates the last successful backup date.",group:{id:"complete-shops",label:"Completed backups"}}});
  }
  cursor={id:batch.after,after:batch.after};
 } while(cursor.after);
 return {day};
});
