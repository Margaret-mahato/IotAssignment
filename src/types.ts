export type BatteryMessage = {
  device_id: string;
  setpoint: {
    value: number;
    unit: "kW";
    endTime: string;
  };
  eventTime: string;
};

export type ProcessedSetpoint = {
  deviceId: string;
  valueWatts: number;
  endTime: string;
  eventTime: string;
};

export type VersionedSetpoint = ProcessedSetpoint & {
  version: number;
};

// export type ApiFailureDetails = {
//   isAxiosError: boolean;
//   status: number | undefined;
//   code: string | undefined;
//   message: string;
//   retryAfter: unknown;
// };

// export type RetryDelay = {
//   milliseconds: number;
//   fromRetryAfter: boolean;
// };
