
import { batteryApiService } from "./batteryApiService";
import { setpointMapper } from "../setpoints/setpointMapper";
import { setpointManager } from "../setpoints/setpointManager";
import {
  getInitialStartTimeSeconds,
  toEpochSeconds
} from "../setpoints/setpointTiming";
import { setpointValidator } from "../setpoints/setpointValidator";
import { ProcessedSetpoint } from "../types";

export async function batchProcessor(
  messages: unknown[],
  receivedAt: number
): Promise<void> {
  const setpoints: ProcessedSetpoint[] = [];

  for (const message of messages) {
    const validated = setpointValidator(message);

    if (validated === null) {
      console.warn(
        "Unknown battery device. Message ignored:",
        (message as { device_id?: string })?.device_id
      );
      continue;
    }

    setpoints.push(setpointMapper(validated));
    console.log("setpoint current in list :", JSON.stringify(setpoints));
  }

  // A newer eventTime replaces an older setpoint for the same device.
  const latestSetpoints = setpointManager(setpoints);

  // API requires startTime to be a future Unix timestamp.
  const startTime = getInitialStartTimeSeconds(receivedAt);

  for (const setpoint of latestSetpoints) {
    // Do not send a setpoint whose endTime has already passed.
    if (toEpochSeconds(setpoint.endTime) <=
        Math.floor(Date.now() / 1000) + 1) {
      console.warn(
        `Expired setpoint skipped for ${setpoint.deviceId}`
      );
      continue;
    }

    await batteryApiService(
      setpoint.deviceId,
      setpoint.valueWatts,
      setpoint.endTime,
      startTime,
      setpoint.version
    );
  }
}
