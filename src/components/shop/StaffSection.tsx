import { explainError } from "@/lib/errors";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { permissionLocked, STAFF_ROLES, type StaffRole } from "@/lib/roles";
import { deleteRow, staffQuery } from "@/lib/shop-data";

/** `brief` is the guided-setup version: adding people only, without the permission switches. */
export function StaffSection({ brief = false }: { brief?: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: staff = [] } = useQuery(staffQuery());
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("cashier");
  const refresh = () => qc.invalidateQueries({ queryKey: ["shop_members"] });

  const add = useMutation({
    mutationFn: async () => {
      const e = email.trim().toLowerCase();
      if (!e.includes("@")) throw new Error(t("email"));
      const { error } = await supabase.from("shop_members").insert({ email: e, display_name: name.trim() || null, role });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("staffSaved"));
      setEmail("");
      setName("");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  const change = useMutation({
    mutationFn: async (a: { id: string; role: StaffRole }) => {
      const { error } = await supabase.from("shop_members").update({ role: a.role }).eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("staffSaved"));
      refresh();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteRow("shop_members", id),
    onSuccess: () => {
      toast.success(t("deleted"));
      refresh();
    },
    onError: (e) => toast.error(explainError(e, t)),
  });

  const RolePick = ({ value, onChange, label }: { value: string; onChange: (r: StaffRole) => void; label: string }) => (
    <Select value={value} onValueChange={(v) => onChange(v as StaffRole)}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STAFF_ROLES.map((r) => (
          <SelectItem key={r} value={r}>
            {t(`role_${r}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-soft">
      {brief ? null : <h2 className="text-lg font-bold">{t("staff")}</h2>}
      <p className="mt-1 text-sm text-muted-foreground">{t("staffHint")}</p>
      <form
        className="mt-3 grid gap-2 md:grid-cols-[1.3fr_1fr_1.3fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Input type="email" aria-label={t("email")} placeholder={t("email")} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input aria-label={t("name")} placeholder={t("name")} value={name} onChange={(e) => setName(e.target.value)} />
        <RolePick value={role} onChange={setRole} label={t("role")} />
        <Button type="submit" variant="hero" disabled={add.isPending}>
          <UserPlus /> {t("addStaff")}
        </Button>
      </form>
      <ul className="mt-4 divide-y rounded-xl border">
        {staff.length === 0 ? (
          <li className="p-4 text-center text-sm text-muted-foreground">{t("noStaff")}</li>
        ) : (
          staff.map((m) => (
            <li key={m.id} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_16rem_auto] sm:items-center">
              <div className="min-w-0">
                <p className="truncate font-semibold">{m.display_name || m.email}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.email} · {m.member_id ? t("staffJoined") : t("staffWaiting")}
                </p>
              </div>
              <RolePick value={m.role} onChange={(r) => change.mutate({ id: m.id, role: r })} label={t("role")} />
              <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() => window.confirm(t("confirmDelete")) && del.mutate(m.id)}>
                <Trash2 />
              </Button>
            </li>
          ))
        )}
      </ul>
      {brief ? null : <RolePermissionSettings />}
    </section>
  );
}

function RolePermissionSettings() {
 const {t}=useI18n(); const qc=useQueryClient();
 const rows=useQuery({queryKey:["shop_role_permissions"],queryFn:async()=>{const {data,error}=await supabase.from("shop_role_permissions").select("*");if(error)throw error;return data;}});
 const change=useMutation({mutationFn:async(p:{role:StaffRole;see_profit:boolean;see_credit:boolean;edit_stock:boolean;delete_records:boolean})=>{const u=await supabase.auth.getUser();if(!u.data.user)throw new Error("Sign in");const {error}=await supabase.from("shop_role_permissions").upsert({...p,owner_id:u.data.user.id});if(error)throw error;},onSuccess:()=>qc.invalidateQueries({queryKey:["shop_role_permissions"]}),onError:(e)=>toast.error(e.message)});
 return <div className="mt-5 border-t pt-4"><h3 className="font-bold">{t("rolePermissions")}</h3><p className="mt-1 text-sm text-muted-foreground">{t("viewerReadOnly")}</p>{STAFF_ROLES.map((role)=>{const stored=rows.data?.find((r)=>r.role===role);const values={role,see_profit:!permissionLocked(role,"see_profit")&&(stored?.see_profit??false),see_credit:stored?.see_credit??(role!=="stock"),edit_stock:!permissionLocked(role,"edit_stock")&&(stored?.edit_stock??(role==="manager"||role==="stock")),delete_records:stored?.delete_records??(role!=="viewer")};return <div key={role} className="mt-3 rounded-lg border p-3"><p className="font-semibold">{t(`role_${role}`)}</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{([['see_profit','seeProfit'],['see_credit','seeCredit'],['edit_stock','editStockPrices'],['delete_records','deleteRecords']] as const).map(([key,label])=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values[key]} disabled={change.isPending||rows.isPending||permissionLocked(role,key)} onChange={(e)=>change.mutate({...values,[key]:e.target.checked})}/>{t(label)}</label>)}</div></div>;})}</div>;
}
