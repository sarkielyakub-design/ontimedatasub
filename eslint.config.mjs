import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  // These screens hydrate browser-only state or start data loads whose first
  // synchronous action is setting the loading state.
  {
    files: [
      "app/register/success/page.tsx",
      "app/wallet/deposit/callback/page.tsx",
      "components/AdminBigisubReconciliation.tsx",
      "components/AdminCommissions.tsx",
      "components/AdminDataPricing.tsx",
      "components/AdminPlatformWallet.tsx",
      "components/AdminSessions.tsx",
      "components/CustomerAuth.tsx",
      "components/CustomerPortal.tsx",
      "components/CustomerServices.tsx",
      "components/Dashboard.tsx",
    ],
    rules: { "react-hooks/set-state-in-effect": "off" },
  },
  globalIgnores([
    ".next/**",
    ".next-phase3/**",
    ".next-release-check/**",
    ".next*/**",
    "**/.next*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);
