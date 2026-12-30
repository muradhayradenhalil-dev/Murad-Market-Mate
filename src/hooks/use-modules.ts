import { useQuery } from "@tanstack/react-query";
import { moduleState } from "@/lib/modules";
import { shopProfileQuery } from "@/lib/shop-data";

/** Modules of this shop; everything counts as on until the shop details have loaded. */
export function useModules() {
  const { data } = useQuery(shopProfileQuery());
  return moduleState(data?.profile);
}
