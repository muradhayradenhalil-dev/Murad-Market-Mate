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
    const role = asRole(r);
    if (!canOpen(role, location.pathname)) throw redirect({ to: homeFor(role) });
    return { user: data.user, role };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { role } = Route.useRouteContext();
  return (
    <AppShell role={role}>
      <Outlet />
    </AppShell>
  );
}
