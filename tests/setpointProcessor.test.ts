
import { describe, expect, it } from "vitest";
import { setpointConverter } from "../src/setpoints/setpointConverter";

describe("Battered Batteries setpoint processing", () => {
  it("converts positive grid kW into negative battery watts", () => {
    const message = {
      device_id: "BB00001",
      setpoint: {
        value: 1,
        unit: "kW" as const,
        endTime: "2030-01-01T10:01:00.000Z"
      },
      eventTime: "2030-01-01T10:00:00.000Z"
    };

    const result = setpointConverter(message);

    expect(result.deviceId).toBe("BB00001");
    expect(result.valueWatts).toBe(-1000);
    expect(result.endTime).toBe(
      "2030-01-01T10:01:00.000Z"
    );
  });
});

// TODO: Add a test for setpointConverter when grid power is
// -2 kW; it should convert the value to +2000 battery watts.

// TODO: Add a test for setpointValidator when device_id
// is unknown; the message should be rejected.

// TODO: Add a test for setpointValidator when the unit
// is not "kW"; the message should be rejected.

// TODO: Add a test for setpointManager when two messages
// target the same device; the newer eventTime should win.

// TODO: Add a test for batchProcessor when eventTime is older
// than the last processed setpoint; the result should be skipped
// so the Service Bus trigger completes it instead of abandoning it.

// TODO: Add a test for batchProcessor when messages target
// different valid devices; each device should be processed.

// TODO: Add a test for batchProcessor when a setpoint
// has expired; it should not send the expired command.

// TODO: Add a test for batteryApiService when the API
// returns HTTP 204; the request should succeed.

// TODO: Add a test for batteryApiService when the API
// returns HTTP 429; it should retry after a delay.

// TODO: Add a test for batteryApiService when the API
// returns HTTP 500; it should retry up to the configured limit.

// TODO: Add a test for batteryApiService when the API
// returns HTTP 401; it should not retry indefinitely.

// TODO: Add a test for batteryApiService when a retry
// occurs; it should recalculate startTime to a future Unix second
// while preserving the requested endTime.

// TODO: Add a test for batteryApiService when rate limiting
// delays the request; the API payload should use a future startTime
// and preserve the original endTime.

// TODO: Add a test for clearBatterySetpoint; the API
// request should have endTime exactly one second after
// startTime and use the configured clearing value.

// TODO: Add a test for the Service Bus trigger when
// an unknown device is received; verify its settlement
// behavior against the abandonment requirement.

// TODO: Add a test for a newer setpoint arriving while
// an older API request is retrying; the outdated retry
// should not overwrite the newer command.
