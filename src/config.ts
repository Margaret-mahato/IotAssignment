export const allowedBatteryDevices = new Set([
  "BB00001",
  "BB00005",
  "BB00006",
  "BB00007",
  "BB00293"
]);

export const batteryApiBaseUrl = (
  process.env.BATTERY_API_BASE_URL || "https://BatB.azure-api.net"
).replace(/\/+$/, "");
export const batteryApiRequestTimeoutMs = 10000;
export const batteryApiMinimumRequestIntervalMs = 1000;
export const batteryApiMaxAttempts = 3;
// export const batteryApiMaxRetryAfterBudgetMs = 120000;
