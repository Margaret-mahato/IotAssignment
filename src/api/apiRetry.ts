
import axios from "axios";

export type SanitizedErrorDetails = {
  status: number | "no response" | "not available";
  code: string;
  message: string;
};

export function getSanitizedErrorDetails(
  error: unknown
): SanitizedErrorDetails {
  if (!axios.isAxiosError(error)) {
    return {
      status: "not available",
      code: "NON_AXIOS_ERROR",
      message: "Non-Axios error"
    };
  }

  return {
    status: error.response?.status ?? "no response",
    code: error.code ?? "UNKNOWN_AXIOS_ERROR",
    message: "Axios request failed"
  };
}

export function isRetryableApiFailure(error: unknown): boolean {
  if (!axios.isAxiosError(error)) {
    return false;
  }

  const status = error.response?.status;

  // Retry temporary network failures, throttling and server errors.
  return (
    (status === undefined && error.code !== "ERR_CANCELED") ||
    status === 429 ||
    (status !== undefined && status >= 500)
  );
}

export function getRetryDelay(attempt: number): number {
  return 1000 * 2 ** (attempt - 1);
}

export function waitBeforeRetry(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}






















































// import axios from "axios";
// import { ApiFailureDetails, RetryDelay } from "../types";

// export function getApiFailureDetails(error: unknown): ApiFailureDetails {
//   if (!axios.isAxiosError(error)) {
//     return {
//       isAxiosError: false,
//       status: undefined,
//       code: undefined,
//       message: error instanceof Error ? error.message : String(error),
//       retryAfter: undefined
//     };
//   }

//   return {
//     isAxiosError: true,
//     status: error.response?.status,
//     code: error.code,
//     message: error.message,
//     retryAfter: error.response?.headers?.["retry-after"]
//   };
// }

// export function isRetryableApiFailure(details: ApiFailureDetails): boolean {
//   return details.isAxiosError && (
//     (details.status === undefined && details.code !== "ERR_CANCELED") ||
//     details.status === 408 ||
//     details.status === 429 ||
//     (details.status !== undefined &&
//       details.status >= 500 &&
//       details.status < 600)
//   );
// }

// export function getRetryDelay(
//   attempt: number,
//   retryAfter: unknown,
//   remainingRetryAfterBudgetMs: number
// ): RetryDelay | null {
//   if (typeof retryAfter === "string") {
//     const seconds = Number(retryAfter);
//     let requestedDelay: number | null = null;

//     if (Number.isFinite(seconds) && seconds >= 0) {
//       requestedDelay = seconds * 1000;
//     } else {
//       const retryAt = Date.parse(retryAfter);
//       if (Number.isFinite(retryAt)) {
//         requestedDelay = Math.max(retryAt - Date.now(), 0);
//       }
//     }

//     if (requestedDelay !== null) {
//       return requestedDelay <= remainingRetryAfterBudgetMs
//         ? { milliseconds: requestedDelay, fromRetryAfter: true }
//         : null;
//     }
//   }

//   return {
//     milliseconds: 1000 * 2 ** (attempt - 1),
//     fromRetryAfter: false
//   };
// }

// export function waitBeforeRetry(ms: number): Promise<void> {
//   return new Promise((resolve) => setTimeout(resolve, ms));
// }
