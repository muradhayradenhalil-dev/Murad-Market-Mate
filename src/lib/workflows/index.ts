import { daily,defineSchedule,registerWorkflows } from "@lovable.dev/workflows-sdk";
import { shopBackups } from "./shop-backups";
const backupSchedule=defineSchedule({id:"shop-backups-daily",workflow:shopBackups,cadence:daily({at:[21]}),timeZone:"Africa/Addis_Ababa",input:{},overlapPolicy:"skip"});
export default registerWorkflows({workflows:[shopBackups],triggers:[backupSchedule]});
