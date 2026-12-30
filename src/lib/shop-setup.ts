export const SETUP_STEPS = ["business", "shop", "accounts", "products", "staff"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SetupFacts = {
  profile: { business_type_chosen: boolean; store_name: string | null } | null;
  accounts: number;
  products: number;
  sampleProducts: number;
  staff: number;
};

/** A step is done when the shop holds what it asks for, wherever it was entered. Sample products don't count. */
export function setupProgress(f: SetupFacts): Record<SetupStep, boolean> {
  return {
    business: !!f.profile?.business_type_chosen,
    shop: !!f.profile?.store_name?.trim(),
    accounts: f.accounts > 0,
    products: f.products - f.sampleProducts > 0,
    staff: f.staff > 0,
  };
}

/** The guided setup opens by itself only for an owner who has neither finished nor skipped it. */
export function opensSetup(role: string, profile: { setup_finished_at: string | null } | null) {
  return role === "owner" && !profile?.setup_finished_at;
}

export function nextStep(step: SetupStep): SetupStep | "done" {
  return SETUP_STEPS[SETUP_STEPS.indexOf(step) + 1] ?? "done";
}
export function previousStep(step: SetupStep): SetupStep | null {
  return SETUP_STEPS[SETUP_STEPS.indexOf(step) - 1] ?? null;
}
