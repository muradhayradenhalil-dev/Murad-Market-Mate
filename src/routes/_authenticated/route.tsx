import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/shop/AppShell";
import { asRole, canOpen, homeFor } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({ to: "/auth" });
    }
    // Joins the owner's shop if the owner added this email as staff; returns the role.
    const { data: r } = await supabase.rpc("claim_staff_invite");
    if (r == null) throw new Error("Could not check shop access");
    const role = asRole(r);
    const [profit, credit, stock, deletion] = await Promise.all([supabase.rpc("shop_can", { area: "profit" }), supabase.rpc("shop_can", { area: "credit" }), supabase.rpc("shop_can", { area: "stock" }), supabase.rpc("shop_can_delete")]);
    if (profit.error || credit.error || stock.error || deletion.error) throw new Error("Could not check shop permissions");
    const permissions = { see_profit: !!profit.data, see_credit: !!credit.data, edit_stock: !!stock.data, delete_records: !!deletion.data };
    if (!canOpen(role, location.pathname, permissions)) throw redirect({ to: homeFor(role) });
    return { user: data.user, role, permissions };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { role, permissions } = Route.useRouteContext();
  return (
    <AppShell role={role} permissions={permissions}>
      <Outlet />
    </AppShell>
  );
}
