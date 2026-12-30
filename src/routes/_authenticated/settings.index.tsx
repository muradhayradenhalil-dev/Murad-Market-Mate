import { createFileRoute } from "@tanstack/react-router";
import { SettingsPageBody } from "@/components/shop/SettingsPageBody";

export const Route = createFileRoute("/_authenticated/settings/")({
  head: () => ({
    meta: [
      { title: "Settings — Murad Market Mate" },
      { name: "description", content: "Shop profile, payments, customers, messages, staff and backups." },
      { property: "og:title", content: "Settings — Murad Market Mate" },
      { property: "og:description", content: "Shop profile, payments, customers, messages, staff and backups." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // On a phone the list alone is the page; larger screens open the first section beside it.
  component: () => <div className="hidden md:block"><SettingsPageBody page="shop" /></div>,
});
