
import { ProcessedSetpoint, VersionedSetpoint } from "../types";

type DeviceVersion = {
  eventTime: number;
  version: number;
};

const latestVersions = new Map<string, DeviceVersion>();
let nextVersion = 0;

export function registerSetpointVersion(
  deviceId: string,
  eventTime: string
): number {
  const parsedEventTime = Date.parse(eventTime);

  if (!Number.isFinite(parsedEventTime)) {
    throw new Error("Invalid eventTime");
  }

  const current = latestVersions.get(deviceId);

  // An older event must never replace a newer setpoint.
  if (current && parsedEventTime < current.eventTime) {
    return -1;
  }

  // The same event may be delivered again after a Service Bus retry.
  // Reuse its version instead of treating it as a new command.
  if (current && parsedEventTime === current.eventTime) {
    return current.version;
  }

  const version = ++nextVersion;

  latestVersions.set(deviceId, {
    eventTime: parsedEventTime,
    version
  });

  return version;
}

export function isLatestSetpointVersion(
  deviceId: string,
  version: number
): boolean {
  return latestVersions.get(deviceId)?.version === version;
}

export function setpointManager(
  setpoints: ProcessedSetpoint[]
): VersionedSetpoint[] {
  const latestByDevice = new Map<string, VersionedSetpoint>();

  for (const setpoint of setpoints) {
    const version = registerSetpointVersion(
      setpoint.deviceId,
      setpoint.eventTime
    );

    // Ignore older events.
    if (version === -1) {
      continue;
    }

    const previous = latestByDevice.get(setpoint.deviceId);

    if (
      !previous ||
      Date.parse(setpoint.eventTime) >= Date.parse(previous.eventTime)
    ) {
      latestByDevice.set(setpoint.deviceId, {
        ...setpoint,
        version
      });
    }
  }

  return Array.from(latestByDevice.values());
}
