import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { remindShop, shopsToRemind } from "./helpers.server";

export const closingReminders = createWorkflow({ id: "closing-reminders", version: "v1", description: "Reminds a shop on the phone to close the day, from the hour its owner chose, when today is not closed yet." }).handler(async (ctx) => {
  const now = await ctx.now({ id: "reminder-time", meta: { title: "Read the time", description: "Uses today's date and hour in Ethiopia." } });
  const local = new Date(new Date(now).getTime() + 3 * 3600_000).toISOString();
  const day = local.slice(0, 10);
  const hour = Number(local.slice(11, 13));
  const shops = await ctx.step("find-open-shops", () => shopsToRemind(day, hour), { meta: { title: "Find shops still open", description: `Reads the shops that still have to close today.
- Takes shops whose owner chose a reminder hour that has come.
- Skips shops that closed today and shops already reminded today.
- Stops with an error above 500 shops.` } });
  await Promise.all(shops.map((shop) => ctx.step(`remind-${shop.id}`, () => remindShop(shop.id, day), { meta: { title: "Send the closing reminder", description: "Alerts the phones of the owner, managers and cashiers of one shop that turned on alerts, at most once a day. When no alert could be sent, the next hour tries again.", group: { id: "shops", label: "Shops to remind" } } })));
  return { day, shops: shops.length };
});
