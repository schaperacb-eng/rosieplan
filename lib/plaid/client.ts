import "server-only";

import { PlaidClient, PlaidEnvironment } from "plaid";
import { getPlaidConfig, type PlaidConfig } from "@/lib/plaid/config";

/** Server-only Plaid API client. Logging is silenced so tokens are not written to stdout. */
export function createPlaidClient(config: PlaidConfig = getPlaidConfig()): PlaidClient {
  return new PlaidClient({
    clientId: config.clientId,
    secret: config.secret,
    environment:
      config.env === "production" ? PlaidEnvironment.Production : PlaidEnvironment.Sandbox,
    logging: { silent: true },
  });
}
