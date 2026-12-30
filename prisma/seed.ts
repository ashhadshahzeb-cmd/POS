import { withDatabase } from "../scripts/env";
import { setupData } from "./setup-data";

await withDatabase(async () => {
  await setupData();
  console.log("Setup data is in place: roles, permissions, payment methods, menu, tables, register and expense categories.");
  console.log("No sales or staff were created. Next: npm run admin:create");
});
