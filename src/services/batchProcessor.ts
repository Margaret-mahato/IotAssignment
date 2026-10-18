import { batteryApiService } from "./batteryApiService";
import { setpointConverter } from "../setpoints/setpointConverter";
import { setpointManager } from "../setpoints/setpointManager";
import { getInitialStartTimeSeconds,toEpochSeconds} from "../setpoints/setpointTiming";
import { setpointValidator } from "../setpoints/setpointValidator";
import { ProcessedSetpoint } from "../types";




// NEW: Result for each processed device
export type BatchResult = {
  deviceId: string;
  status: "success" | "failed" | "skipped";
};


export async function batchProcessor(messages: unknown[], receivedAt: number): Promise<BatchResult[]> { // CHANGED

  const setpoints: ProcessedSetpoint[] = [];
  const results: BatchResult[] = []; // NEW


  for (const message of messages) {
    const validated = setpointValidator(message);
    if (validated === null) {
      console.warn("Unknown battery device. Message ignored:", (message as { device_id?: string })?.device_id );
      continue;
    }

    setpoints.push(setpointConverter(validated));
    console.log(`[Setpoint] Converted | device=${validated.device_id} | grid=${validated.setpoint.value} ${validated.setpoint.unit} | battery API value=${setpoints[setpoints.length - 1].valueWatts} W`);
  }

  // A newer eventTime replaces an older setpoint for the same device.
  const latestSetpoints = setpointManager(setpoints);
  const selectedDeviceIds = new Set(latestSetpoints.map((setpoint) => setpoint.deviceId));
  const staleDeviceIds = new Set<string>();

  for (const setpoint of setpoints) {
    if (
      !selectedDeviceIds.has(setpoint.deviceId) &&
      !staleDeviceIds.has(setpoint.deviceId)
    ) {
      staleDeviceIds.add(setpoint.deviceId);
      results.push({
        deviceId: setpoint.deviceId,
        status: "skipped"
      });
    }
  }

  // Use the invocation arrival time so API queueing does not shift activation.
  const startTime = getInitialStartTimeSeconds(receivedAt);

  for (const setpoint of latestSetpoints) {
    // Skip expired setpoints
    const endTime = toEpochSeconds(setpoint.endTime);
    if (
      endTime <= startTime ||
      endTime <= Math.floor(Date.now() / 1000)
    ) {
      console.warn(
        `Expired setpoint skipped for ${setpoint.deviceId}`
      );

      results.push({
        deviceId: setpoint.deviceId,
        status: "skipped"
      });

      continue;
    }

    // NEW: Handle API failures per device
    try {
      const outcome = await batteryApiService(
        setpoint.deviceId,
        setpoint.valueWatts,
        setpoint.endTime,
        startTime,
        setpoint.version
      );

      results.push({
        deviceId: setpoint.deviceId,
        status: outcome === "expired" ? "skipped" : "success"
      });

      console.log(
        `[BatchProcessor] Success | device=${setpoint.deviceId}`
      );

    } catch (error) {
      results.push({
        deviceId: setpoint.deviceId,
        status: "failed"
      });

      console.error(
        `[BatchProcessor] Failed | device=${setpoint.deviceId}`,
        error
      );
    }
  }

  return results; // NEW
}
