import { FULL_ACCESS } from "@/lib/voice-access";
import {describe,it,expect,vi} from "vitest";
import {createShopTools} from "@/lib/voice-tools.server";
function fixture(){
 const product={id:"p1",name:"ውሃ",unit:"piece",unit_price:50,unit_cost:40,stock:20};
 const saved={id:"sale-1",sale_date:"2026-12-12",sale_items:[{id:"item-1",product_id:"p1"}]};
 const rpc=vi.fn(async()=>({data:"sale-1",error:null}));
 const db={rpc,from:(table:string)=>{const c:Record<string,unknown>={};c["select"]=()=>c;c["eq"]=()=>c;c["in"]=async()=>({data:[product],error:null});c["maybeSingle"]=async()=>({data:{payment_methods:["cash","credit"]},error:null});c["single"]=async()=>({data:saved,error:null});return c;}};
 return {tools:createShopTools(db as never,()=>{},FULL_ACCESS),rpc};
}
const args={items:[{product_id:"p1",quantity:2,unit_price:50,line_total:null,amount_birr:null,units_per_bulk:1}],payment_method:"cash",customer_id:null};
describe("confirmed voice sale corrections",()=>{
 it("prepares an edit without saving and keeps the identified sale date and item id",async()=>{
  const {tools,rpc}=fixture();const op=await tools.run("propose_edit_sale",{...args,sale_id:"sale-1",account_id:null}) as {operation_id:string};expect(rpc).not.toHaveBeenCalled();
  await tools.run("confirm_operation",{operation_id:op.operation_id});
  expect(rpc).toHaveBeenCalledWith("save_sale",expect.objectContaining({p_sale_id:"sale-1",p_sale_date:"2026-12-12",p_items:expect.arrayContaining([expect.objectContaining({id:"item-1",product_id:"p1",quantity:2})])}));
 });
 it("a spoken correction after saving replaces that sale rather than appending another",async()=>{
  const {tools,rpc}=fixture();const first=await tools.run("propose_sale",args) as {operation_id:string};await tools.run("confirm_operation",{operation_id:first.operation_id});
  tools.setUserSpeech("አስተካክል");const edit=await tools.run("propose_sale",{...args,items:[{...args.items[0],quantity:3}]}) as {operation_id:string};
  expect(rpc).toHaveBeenCalledTimes(1);await tools.run("confirm_operation",{operation_id:edit.operation_id});await tools.run("confirm_operation",{operation_id:edit.operation_id});
  expect(rpc).toHaveBeenCalledTimes(2);expect(rpc.mock.calls[1]).toEqual(["save_sale",expect.objectContaining({p_sale_id:"sale-1"})]);
 });
});
