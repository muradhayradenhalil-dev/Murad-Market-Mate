import { createSale } from "@/lib/shop-data";
export type PendingSale = { id: string; userId: string; input: Parameters<typeof createSale>[0]; createdAt: string; error?: string };
const STORE = "sales";
async function store() {
  return new Promise<IDBDatabase>((resolve,reject) => {
    const req=indexedDB.open("murad-pending-sales",1);
    req.onupgradeneeded=()=>{req.result.createObjectStore(STORE,{keyPath:"id"});};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function write(action:(s:IDBObjectStore)=>void){const db=await store();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");action(tx.objectStore(STORE));tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}finally{db.close();}window.dispatchEvent(new Event("pending-sales-changed"));}
export async function queueSale(sale:PendingSale){await write((s)=>s.put(sale));}
export async function removePendingSale(id:string){await write((s)=>s.delete(id));}
export async function pendingSales(userId:string){const db=await store();try{return await new Promise<PendingSale[]>((resolve,reject)=>{const req=db.transaction(STORE).objectStore(STORE).getAll();req.onsuccess=()=>resolve((req.result as PendingSale[]).filter((s)=>s.userId===userId));req.onerror=()=>reject(req.error);});}finally{db.close();}}
