import { allowedBatteryDevices } from "../config";
import { BatteryMessage } from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function setpointValidator(message: unknown): BatteryMessage | null {
  if (!isRecord(message) || typeof message.device_id !== "string") {
    throw new Error("Invalid battery message or device_id");
  }

  if (!allowedBatteryDevices.has(message.device_id)) {
    return null;
  }

  if (!isRecord(message.setpoint)) {
    throw new Error("Invalid battery setpoint");
  }

  const { value, unit, endTime } = message.setpoint;
  const eventTime = message.eventTime;

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    unit !== "kW" ||
    typeof endTime !== "string" ||
    !Number.isFinite(Date.parse(endTime)) ||
    typeof eventTime !== "string" ||
    !Number.isFinite(Date.parse(eventTime))
  ) {
    throw new Error("Invalid battery setpoint");
  }

  return {
    device_id: message.device_id,
    setpoint: { value, unit, endTime },
    eventTime
  };
}
