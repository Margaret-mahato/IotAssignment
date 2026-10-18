import { batteryApiService } from "./batteryApiService";
import { getSanitizedErrorDetails } from "../api/apiRetry";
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


  // Validate and convert grid kW values into the Battery API's signed watt values.
  for (const message of messages) {
    const validated = setpointValidator(message);
    if (validated === null) {
      console.warn("Unknown battery device. Message ignored:", (message as { device_id?: string })?.device_id );
      continue;
    }

    setpoints.push(setpointConverter(validated));
    console.log(`[Setpoint] Converted | device=${validated.device_id} | grid=${validated.setpoint.value} ${validated.setpoint.unit} | battery API value=${setpoints[setpoints.length - 1].valueWatts} W`);
  }

  // Keep only the newest eventTime per device in this batch and worker.
  const latestSetpoints = setpointManager(setpoints);
  const selectedDeviceIds = new Set(latestSetpoints.map((setpoint) => setpoint.deviceId));
  const staleDeviceIds = new Set<string>();

  for (const setpoint of setpoints) {
    // Mark superseded inputs as skipped so the trigger can complete rather than retry them.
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

  // Pass the invocation time as a lower bound; the API service advances it to the next
  // future second immediately before each request attempt.
  const startTime = getInitialStartTimeSeconds(receivedAt);

  // Await each selected device request so results are available before message settlement.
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

      const details = getSanitizedErrorDetails(error);
      console.error(
        `[BatchProcessor] Failed | device=${setpoint.deviceId} | status=${details.status} | code=${details.code} | message=${details.message}`
      );
    }
  }

  return results; // NEW
}
