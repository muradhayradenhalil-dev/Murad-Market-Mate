import { ClipboardList, HandCoins, Mic, PackageOpen, PiggyBank, ScanLine, Sparkles, Truck, type LucideIcon } from "lucide-react";
import type { AppPath } from "./roles";

export const MODULES = ["suppliers", "equb", "loans", "ventures", "advisor", "voice", "scan", "reorder"] as const;
export type ModuleKey = (typeof MODULES)[number];
export type ModuleState = Record<ModuleKey, boolean>;

/** Modules a business type starts without. Everything else starts on. */
const OFF_BY_DEFAULT: Record<string, ModuleKey[]> = {
  retail: [],
  pharmacy: ["equb", "ventures"],
  cafe: ["scan", "ventures"],
  restaurant: ["scan", "ventures"],
};

/** The page each module opens; the voice assistant is a button, not a page. */
const PAGE: Partial<Record<ModuleKey, AppPath>> = { suppliers: "/suppliers", equb: "/equb", loans: "/loans", ventures: "/ventures", advisor: "/advisor", scan: "/scan", reorder: "/reorder" };

export const MODULE_ICON: Record<ModuleKey, LucideIcon> = { suppliers: Truck, equb: PiggyBank, loans: HandCoins, ventures: PackageOpen, advisor: Sparkles, voice: Mic, scan: ScanLine, reorder: ClipboardList };

export function moduleDefaults(businessType: string | null | undefined): ModuleState {
  const off = OFF_BY_DEFAULT[businessType ?? "retail"] ?? [];
  return Object.fromEntries(MODULES.map((m) => [m, !off.includes(m)])) as ModuleState;
}

/** What is on for a shop: the owner's own choices, and the business type's defaults for the rest. */
export function moduleState(p: { business_type?: string | null; modules?: unknown } | null | undefined): ModuleState {
  const own = (p?.modules && typeof p.modules === "object" ? p.modules : {}) as Record<string, unknown>;
  const start = moduleDefaults(p?.business_type);
  return Object.fromEntries(MODULES.map((m) => [m, typeof own[m] === "boolean" ? own[m] : start[m]])) as ModuleState;
}

/** Only choices that differ from the defaults are stored, so a later change of business type still brings its own defaults. */
export function moduleChoices(state: ModuleState, businessType: string | null | undefined): Partial<ModuleState> {
  const start = moduleDefaults(businessType);
  return Object.fromEntries(MODULES.filter((m) => state[m] !== start[m]).map((m) => [m, state[m]]));
}

/** False only for the page of a module that is switched off. */
export function moduleAllows(modules: ModuleState | undefined, path: string) {
  if (!modules) return true;
  return !MODULES.some((m) => !modules[m] && PAGE[m] && (path === PAGE[m] || path.startsWith(`${PAGE[m]}/`)));
}
