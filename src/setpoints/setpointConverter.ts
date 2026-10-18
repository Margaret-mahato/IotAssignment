import { BatteryMessage, ProcessedSetpoint } from "../types";

export function setpointConverter(
  message: BatteryMessage
): ProcessedSetpoint {
  // Convert kW to watts and reverse the sign to match the battery API convention.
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
