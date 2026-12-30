import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/shop/AppShell";
import { loadAccess } from "@/lib/access";
import { startOfflineLists } from "@/lib/offline-cache";
import { setRegion } from "@/lib/format";
import { moduleAllows, moduleState } from "@/lib/modules";
import { opensSetup } from "@/lib/shop-setup";
import { canOpen, homeFor } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    const access = await loadAccess();
    if (!access) throw redirect({ to: "/auth" });
    const { user, role, permissions, shop, shopKnown } = access;
    await startOfflineLists(context.queryClient, user.id);
    // A failed read keeps the last known currency and date format, and hides nothing.
    if (shopKnown) setRegion(shop);
    // A new shop starts with the guided setup; a failed check never blocks the Dashboard.
    if (shopKnown && role === "owner" && location.pathname === "/dashboard" && opensSetup(role, shop)) throw redirect({ to: "/setup" });
    if (!canOpen(role, location.pathname, permissions)) throw redirect({ to: homeFor(role) });
    // A switched-off module hides its page; its records stay saved.
    if (shopKnown && !moduleAllows(moduleState(shop), location.pathname)) throw redirect({ to: homeFor(role) });
    return { user, role, permissions };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, role, permissions } = Route.useRouteContext();
  return (
    <AppShell userId={user.id} role={role} permissions={permissions}>
      <Outlet />
    </AppShell>
  );
}
