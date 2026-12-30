import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { customersQuery, deleteRow, updateCustomer, type Customer } from "@/lib/shop-data";

export function CustomersTableSection() {
  const { t } = useI18n();
  const { data: customers = [], isLoading } = useQuery(customersQuery());
  return (
      <section>
        <h2 className="mb-3 text-lg font-bold">
          {t("customersTable")}
        </h2>
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-soft">
          {customers.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {isLoading ? t("loading") : t("noCustomers")}
            </p>
          ) : (
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">{t("name")}</th>
                  <th className="p-3">{t("phone")}</th>
                  <th className="p-3">{t("limitLabel")}</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.map((c) => (
                  <CustomerEditRow key={c.id} c={c} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
  );
}

function CustomerEditRow({ c }: { c: Customer }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(c.phone ?? "");
  const [limit, setLimit] = useState(c.credit_limit ? String(c.credit_limit) : "");
  useEffect(() => {
    setName(c.name);
    setPhone(c.phone ?? "");
    setLimit(c.credit_limit ? String(c.credit_limit) : "");
  }, [c]);
  const dirty =
    name !== c.name ||
    phone !== (c.phone ?? "") ||
    limit !== (c.credit_limit ? String(c.credit_limit) : "");

  const save = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error(t("nameRequired"));
      return updateCustomer(c.id, {
        name: name.trim(),
        phone: phone.trim() || null,
        credit_limit: Number(limit) > 0 ? Number(limit) : null,
      });
    },
    onSuccess: () => {
      toast.success(t("customerSaved"));
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : t("somethingWrong")),
  });
  const del = useMutation({
    mutationFn: () => deleteRow("customers", c.id),
    onSuccess: () => {
      toast.success(t("deleted"));
      qc.invalidateQueries();
    },
    onError: () => toast.error(t("cannotDeleteCustomer")),
  });

  return (
    <tr>
      <td className="p-2">
        <Input aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} />
      </td>
      <td className="p-2">
        <Input
          aria-label={t("phone")}
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </td>
      <td className="p-2">
        <Input
          aria-label={t("limitLabel")}
          type="number"
          min="0"
          step="any"
          className="num"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
        />
      </td>
      <td className="whitespace-nowrap p-2 text-right">
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("save")}
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate()}
        >
          <Save />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("delete")}
          onClick={() => window.confirm(t("confirmDelete")) && del.mutate()}
        >
          <Trash2 />
        </Button>
      </td>
    </tr>
  );
}
