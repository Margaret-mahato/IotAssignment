import { batteryApiMinimumRequestIntervalMs } from "../config";

let requestQueue: Promise<void> = Promise.resolve();
let lastRequestStartedAt = 0;

export async function makeRateLimitedRequest<T>(
  request: () => Promise<T>
): Promise<T> {
  const previousRequest = requestQueue;
  let releaseRequest: () => void = () => {};

  requestQueue = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  await previousRequest;

  try {
    const waitMs = lastRequestStartedAt + batteryApiMinimumRequestIntervalMs - Date.now();
    if (waitMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    }

    lastRequestStartedAt = Date.now();
    return await request();
  } finally {
    releaseRequest();
  }
}
