import axios from "axios";
import { ApiFailureDetails, RetryDelay } from "../types";

export function getApiFailureDetails(error: unknown): ApiFailureDetails {
  if (!axios.isAxiosError(error)) {
    return {
      isAxiosError: false,
      status: undefined,
      code: undefined,
      message: error instanceof Error ? error.message : String(error),
      retryAfter: undefined
    };
  }

  return {
    isAxiosError: true,
    status: error.response?.status,
    code: error.code,
    message: error.message,
    retryAfter: error.response?.headers?.["retry-after"]
  };
}

export function isRetryableApiFailure(details: ApiFailureDetails): boolean {
  return details.isAxiosError && (
    (details.status === undefined && details.code !== "ERR_CANCELED") ||
    details.status === 408 ||
    details.status === 429 ||
    (details.status !== undefined &&
      details.status >= 500 &&
      details.status < 600)
  );
}

export function getRetryDelay(
  attempt: number,
  retryAfter: unknown,
  remainingRetryAfterBudgetMs: number
): RetryDelay | null {
  if (typeof retryAfter === "string") {
    const seconds = Number(retryAfter);
    let requestedDelay: number | null = null;

    if (Number.isFinite(seconds) && seconds >= 0) {
      requestedDelay = seconds * 1000;
    } else {
      const retryAt = Date.parse(retryAfter);
      if (Number.isFinite(retryAt)) {
        requestedDelay = Math.max(retryAt - Date.now(), 0);
      }
    }

    if (requestedDelay !== null) {
      return requestedDelay <= remainingRetryAfterBudgetMs
        ? { milliseconds: requestedDelay, fromRetryAfter: true }
        : null;
    }
  }

  return {
    milliseconds: 1000 * 2 ** (attempt - 1),
    fromRetryAfter: false
  };
}

export function waitBeforeRetry(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
