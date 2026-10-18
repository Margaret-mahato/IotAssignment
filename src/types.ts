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

