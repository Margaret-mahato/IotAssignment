
import { sendBatterySetpoint } from "../api/batteryApiClient";
import {
  getApiFailureDetails,
  getRetryDelay,
  isRetryableApiFailure,
  waitBeforeRetry
} from "../api/apiRetry";
import { makeRateLimitedRequest } from "../api/apiRateLimiter";
import {
  batteryApiMaxAttempts,
  batteryApiMaxRetryAfterBudgetMs
} from "../config";
import { isLatestSetpointVersion } from "../setpoints/setpointManager";
import {
  getAttemptStartTimeSeconds,
  getClearEndTimeSeconds,
  toEpochSeconds
} from "../setpoints/setpointTiming";

async function sendWithRetry(
  deviceId: string,
  valueWatts: number,
  startTime: number,
  getEndTime: (attemptStartTime: number) => number,
  version: number
): Promise<void> {
  const apiKey = process.env.BATTERY_API_KEY;

  if (!apiKey) {
    throw new Error("BATTERY_API_KEY is missing");
  }

  if (!Number.isSafeInteger(valueWatts)) {
    throw new Error("Battery setpoint must be an integer number of watts");
  }

  if (!Number.isSafeInteger(startTime)) {
    throw new Error("Setpoint startTime must be an integer epoch timestamp");
  }

  let remainingRetryAfterBudgetMs = batteryApiMaxRetryAfterBudgetMs;

  for (let attempt = 1; attempt <= batteryApiMaxAttempts; attempt++) {
    if (!isLatestSetpointVersion(deviceId, version)) {
      return;
    }

    try {
      const response = await makeRateLimitedRequest(async () => {
        if (!isLatestSetpointVersion(deviceId, version)) {
          return null;
        }

        const attemptStartTime = getAttemptStartTimeSeconds(startTime);
        const endTimeSeconds = getEndTime(attemptStartTime);

        if (endTimeSeconds <= attemptStartTime) {
          throw new Error(
            `Setpoint expired before delivery for device ${deviceId}`
          );
        }

        await sendBatterySetpoint(
          deviceId,
          valueWatts,
          attemptStartTime,
          endTimeSeconds,
          apiKey
        );

        return true;
      });

      if (response === null) {
        return;
      }

      return;
    } catch (error) {
      const details = getApiFailureDetails(error);
      const retryable = isRetryableApiFailure(details);

      const delay = retryable ? getRetryDelay( attempt, details.retryAfter, remainingRetryAfterBudgetMs )
        : null;

      if (delay === null || attempt === batteryApiMaxAttempts) {
        console.error(
          `Battery API request failed for device ${deviceId} ` +
          `(status: ${details.status ?? "network error"}, ` +
          `attempt ${attempt}/${batteryApiMaxAttempts}): ${details.message}`
        );
        throw error;
      }

      if (delay.fromRetryAfter) {
        remainingRetryAfterBudgetMs -= delay.milliseconds;
      }

      console.warn(
        `Battery API request failed for ${deviceId}; ` +
        `retrying in ${delay.milliseconds} ms.`
      );

      await waitBeforeRetry(delay.milliseconds);
    }
  }
}

// Send a normal setpoint, preserving its requested endTime.
export async function batteryApiService(
  deviceId: string,
  valueWatts: number,
  endTime: string,
  startTime: number,
  version: number
): Promise<void> {
  const endTimeSeconds = toEpochSeconds(endTime);

  await sendWithRetry(
    deviceId,
    valueWatts,
    startTime,
    () => endTimeSeconds,
    version
  );
}

// Replace an existing setpoint with a one-second command.
// Zero watts is an assumption: the Swagger does not specify
// which power value should be used to clear a setpoint.
export async function clearBatterySetpoint(
  deviceId: string,
  startTime: number,
  version: number
): Promise<void> {
  await sendWithRetry(
    deviceId,
    0,
    startTime,
    getClearEndTimeSeconds,
    version
  );
}
