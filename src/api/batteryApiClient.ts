import axios from "axios";
import {
  batteryApiBaseUrl,
  batteryApiRequestTimeoutMs
} from "../config";

export async function sendBatterySetpoint(
  deviceId: string,
  valueWatts: number,
  startTime: number,
  endTime: number,
  apiKey: string
): Promise<void> {
  const url = `${batteryApiBaseUrl}/${encodeURIComponent(deviceId)}/setpoint`;
  const response = await axios.post(
    url,
    {
      data: {
        startTime,
        endTime,
        value: valueWatts
      }
    },
    {
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
        "Content-Type": "application/json"
      },
      timeout: batteryApiRequestTimeoutMs
    }
  );

  if (response.status !== 204) {
    throw new Error(`Unexpected Battery API status: ${response.status}`);
  }
}
