import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { backupOwners,beginBackup,copyBackupPage,copyBackupPhoto,finishBackup } from "./helpers.server";
export const shopBackups=createWorkflow({id:"shop-backups",version:"v1",description:"Saves private shop records and payment receipt photos daily, or on Sundays for weekly backups, according to the owner's setting."}).handler(async(ctx)=>{
 const now=await ctx.now({id:"backup-time",meta:{title:"Choose backup date",description:"Uses today's date in Ethiopia for this backup."}});
 const day=new Date(new Date(now).getTime()+3*3600_000).toISOString().slice(0,10);
 const batch=await ctx.step("find-shops",()=>backupOwners(day),{meta:{title:"Find enabled shops",description:"Reads shops with daily backups, plus weekly backups on Sunday. Shops with backups off are skipped; more than 100 enabled shops stops the run rather than omitting shops."}});
 const plans=await Promise.all(batch.owners.map((owner)=>ctx.step(`begin-${owner.id}`,()=>beginBackup(owner.id,day),{meta:{title:"Plan private backup",description:"Plans this shop's private record backup in bounded pages. Existing files for this shop and day may be replaced.",group:{id:"start-shops",label:"Shop backups"}}})));
 const jobs=plans.flatMap((p)=>p.jobs);
 const pages=await Promise.all(jobs.map((job)=>ctx.step(`records-${job.id}`,()=>copyBackupPage(job),{meta:{title:"Copy shop records",description:"Copies this shop's sales, credit, stock, cash loans, recurring-payment history and settings into private storage. Other shops are excluded.",group:{id:"record-pages",label:"Record pages"}}})));
 const photoJobs=pages.flatMap((p)=>p.photos).map((p)=>({...p,id:p.path}));
 const photos=await Promise.all(photoJobs.map((photo)=>ctx.step(`photo-${photo.id}`,()=>copyBackupPhoto(photo),{meta:{title:"Copy receipt photo",description:"Copies one linked payment receipt photo to the same shop's private backup. A missing photo fails the backup rather than marking it complete.",group:{id:"receipt-photos",label:"Receipt photos"}}})));
 await Promise.all(plans.map((plan)=>ctx.step(`finish-${plan.id}`,()=>finishBackup(plan.owner,day,pages.map((p)=>p.page).filter((p)=>p.path.startsWith(plan.folder+"/")),photos.filter((p)=>p.path.startsWith(plan.folder+"/"))),{meta:{title:"Complete backup",description:"Marks this shop's backup complete only after its records and linked receipt photos are copied. Updates the last successful backup date.",group:{id:"complete-shops",label:"Completed backups"}}})));
 return {day};
});
