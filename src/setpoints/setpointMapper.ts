import { BatteryMessage, ProcessedSetpoint } from "../types";

export function setpointMapper(
  message: BatteryMessage
): ProcessedSetpoint {
  const valueWatts = -message.setpoint.value * 1000;

  if (!Number.isSafeInteger(valueWatts)) {
    throw new Error("Battery setpoint must convert to integer watts");
  }

  return {
    deviceId: message.device_id,
    valueWatts,
    endTime: message.setpoint.endTime,
    eventTime: message.eventTime
  };
}
