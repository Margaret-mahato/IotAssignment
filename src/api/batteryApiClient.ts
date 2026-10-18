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
  console.log(`[BatteryAPI] Sending request | device=${deviceId} | at=${new Date(requestStartedAt).toISOString()} | startTime=${startTime} | startTimeFutureAtSend=${startTime > requestStartedAt / 1000} | endTime=${endTime} | value=${valueWatts} W`);
  let response;
  try {
    // Request shape and API-key header follow the Battery API Swagger contract.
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
    const code = axios.isAxiosError(error) ? error.code ?? "unknown" : "NON_AXIOS_ERROR";
    console.error(`[BatteryAPI] Request error | device=${deviceId} | at=${new Date().toISOString()} | durationMs=${Date.now() - requestStartedAt} | status=${response?.status ?? "no response"} | code=${code} | responseData=omitted`);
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
