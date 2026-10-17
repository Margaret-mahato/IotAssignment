
export function toEpochSeconds(timestamp: string): number {
  const milliseconds = Date.parse(timestamp);

  if (!Number.isFinite(milliseconds)) {
    throw new Error("Invalid setpoint endTime");
  }

  return Math.floor(milliseconds / 1000);
}

export function getInitialStartTimeSeconds(receivedAt: number): number {
  if (!Number.isFinite(receivedAt)) {
    throw new Error("Invalid setpoint arrival time");
  }

  return Math.floor(receivedAt / 1000) + 1;
}

export function getAttemptStartTimeSeconds(startTime: number): number {
  return Math.max(startTime, Math.floor(Date.now() / 1000) + 1);
}

// A one-second setpoint replaces the previous command.
// Zero watts is our clearing assumption; the Swagger does not specify
// a separate clearing value.
export function getClearEndTimeSeconds(startTime: number): number {
  return startTime + 1;
}
