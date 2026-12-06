import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  auth: false,
  branch: (branch) => (branch.isDefault || branch.exists ? {} : { ttl: "7d" }),
});
