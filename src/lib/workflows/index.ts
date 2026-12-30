import { daily, defineSchedule, registerWorkflows } from "@lovable.dev/workflows-sdk";
import { closingReminders } from "./closing-reminders";
import { shopBackups } from "./shop-backups";

const backupSchedule = defineSchedule({ id: "shop-backups-daily", workflow: shopBackups, cadence: daily({ at: [21] }), timeZone: "Africa/Addis_Ababa", input: {}, overlapPolicy: "skip" });
// The same hours the owner can choose (REMINDER_HOURS in day-closing.ts).
const closingSchedule = defineSchedule({ id: "closing-reminders-hourly", workflow: closingReminders, cadence: daily({ at: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] }), timeZone: "Africa/Addis_Ababa", input: {}, overlapPolicy: "skip" });
export default registerWorkflows({ workflows: [shopBackups, closingReminders], triggers: [backupSchedule, closingSchedule] });
