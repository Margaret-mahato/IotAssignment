
import { sendBatterySetpoint } from "../api/batteryApiClient";
import { getRetryDelay, getSanitizedErrorDetails, isRetryableApiFailure, waitBeforeRetry} from "../api/apiRetry";
import { makeRateLimitedRequest } from "../api/apiRateLimiter";
import { batteryApiMaxAttempts } from "../config";
import { isLatestSetpointVersion } from "../setpoints/setpointManager";
import {getAttemptStartTimeSeconds, getClearEndTimeSeconds, toEpochSeconds} from "../setpoints/setpointTiming";


// "sent" means the API returned HTTP 204.
// "superseded" and "expired" mean no request was sent.
export type DeliveryOutcome = "sent" | "superseded" | "expired";

async function sendWithRetry(
  deviceId: string,
  valueWatts: number,
  startTime: number,
  getEndTime: (attemptStartTime: number) => number,
  version: number
): Promise<DeliveryOutcome> {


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


  for (let attempt = 1; attempt <= batteryApiMaxAttempts; attempt++) {
    // A newer command has arrived. Do not send this older command.
    if (!isLatestSetpointVersion(deviceId, version)) {
      return "superseded";
    }

    try {
      const response = await makeRateLimitedRequest(async () => {
        // Check again after waiting in the rate limiter queue.
        if (!isLatestSetpointVersion(deviceId, version)) {
          return "superseded" as const;
        }

        // Calculate after rate limiting so each attempt uses a future Unix second.
        const requestStartTime = getAttemptStartTimeSeconds(startTime);
        const endTimeSeconds = getEndTime(requestStartTime);

        // Do not send a command whose requested end has passed or is not after its start.
        if (
          endTimeSeconds <= requestStartTime ||
          endTimeSeconds <= Math.floor(Date.now() / 1000)
        ) {
          return "expired" as const;
        }

        await sendBatterySetpoint( deviceId, valueWatts, requestStartTime, endTimeSeconds, apiKey );
        return "sent" as const;
      });
      return response;
    } catch (error) {
      const details = getSanitizedErrorDetails(error);
      console.error(`[BatteryAPI] Request failed | device=${deviceId} | attempt=${attempt}/${batteryApiMaxAttempts} | status=${details.status} | code=${details.code} | message=${details.message}`);
      if ( !isRetryableApiFailure(error) || attempt === batteryApiMaxAttempts ) {
        throw error;
      }

      // Bounded exponential backoff; each subsequent attempt recalculates its start time.
      const delay = getRetryDelay(attempt);

      console.warn(  `Battery API request failed for ${deviceId}; ` + `retrying in ${delay} ms.` );
      await waitBeforeRetry(delay);
    }

  }

  throw new Error(`Retry attempts exhausted for ${deviceId}`);
}

// Send a normal setpoint, preserving its requested endTime.
export async function batteryApiService(
  deviceId: string,
  valueWatts: number,
  endTime: string,
  startTime: number,
  version: number
): Promise<DeliveryOutcome> {
  const endTimeSeconds = toEpochSeconds(endTime);

  return sendWithRetry(
    deviceId,
    valueWatts,
    startTime,
    () => endTimeSeconds,
    version
  );
}


// Replace an existing setpoint with a one-second command.
// Zero watts is an assumption: Swagger does not specify the clear value.
export async function clearBatterySetpoint(
  deviceId: string,
  startTime: number,
  version: number
): Promise<DeliveryOutcome> {
  return sendWithRetry(
    deviceId,
    0,
    startTime,
    getClearEndTimeSeconds,
    version
  );
}
