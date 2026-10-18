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
  const requestStartedAt = Date.now();
  console.log(`[BatteryAPI] Sending request | device=${deviceId} | at=${new Date(requestStartedAt).toISOString()} | startTime=${startTime} | endTime=${endTime} | value=${valueWatts} W`);
  let response;
  try {
    response = await axios.post(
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
  } catch (error) {
    const response = axios.isAxiosError(error) ? error.response : undefined;
    console.error(`[BatteryAPI] Request error | device=${deviceId} | at=${new Date().toISOString()} | durationMs=${Date.now() - requestStartedAt} | status=${response?.status ?? "no response"} | data=`, response?.data ?? "none");
    throw error;
  }
  const responseData = response.data === "" || response.data === null || response.data === undefined
    ? "none"
    : response.data;
  console.log(`[BatteryAPI] Response received | device=${deviceId} | at=${new Date().toISOString()} | durationMs=${Date.now() - requestStartedAt} | status=${response.status} | statusText=${response.statusText} | data=`, responseData);

  if (response.status !== 204) {
    throw new Error(`Unexpected Battery API status: ${response.status}`);
  }
}
