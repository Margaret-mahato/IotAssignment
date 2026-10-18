# Battered Batteries — Setpoint Processor

A TypeScript Azure Function that consumes batches of battery setpoints from Azure Service Bus and forwards the latest applicable setpoint per device to the Battered Batteries API.

Built with Azure Functions v4, Axios and Vitest.

## Prerequisites

- Node.js and npm (use a version supported by your installed Azure Functions Core Tools)
- Azure Functions Core Tools v4
- Access to the Azure Service Bus queue `sbq-batbat-spt`
- An Azure Storage connection or Azurite for local Functions host storage

## Install

```bash
npm ci
npm run build
```

## Configure

Create `local.settings.json` in the project root:

```json
{
  "IsEncrypted": false,
  "Values": {
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "CONNECTION-STRING-SBQ-BATBAT-SPT": "<service-bus-connection-string>",
    "BATTERY_API_KEY": "<api-key>",
    "BATTERY_API_BASE_URL": "http://127.0.0.1:3001"
  }
}
```

`AzureWebJobsStorage=UseDevelopmentStorage=true` requires Azurite to be running. The Service Bus setting must point to a real Service Bus namespace with access to the specified queue; Azurite does **not** emulate Azure Service Bus.

`BATTERY_API_BASE_URL` is optional. When omitted, the application uses its configured default API URL. Use the local mock during development to avoid sending test commands to the external API.

Never commit `local.settings.json`, API keys or connection strings.

## Run locally

1. Start Azurite if using local storage.
2. Start the included mock Battery API in a terminal:

   ```bash
   node mock-api/server.js
   ```

3. Start the Azure Function in a separate terminal:

   ```bash
   npm start
   ```

4. Send a test message to the configured Service Bus queue. The Function processes incoming batches and sends HTTP requests to the mock API.

The mock listens at `http://127.0.0.1:3001`, logs incoming setpoint requests, and waits 30 seconds before returning HTTP `204`. It does not validate the API key or simulate the external API's reliability issues. The Function's HTTP timeout is 45 seconds. See `mock-api/README.md` for details.

Example Service Bus message (use future timestamps when testing):

```json
{
  "device_id": "BB00001",
  "setpoint": {
    "value": 1,
    "unit": "kW",
    "endTime": "2030-01-01T10:01:00.000Z"
  },
  "eventTime": "2030-01-01T10:00:00.000Z"
}
```

## Send a batch of test setpoints

The standalone sender publishes each setpoint as a separate Service Bus
message, together in one `sendMessages` call. It reads the connection string
from the `CONNECTION-STRING-SBQ-BATBAT-SPT` environment variable, or from the
same setting in `local.settings.json`:

```bash
npm run send:setpoints
```

The script sends a batch containing an older then newer setpoint for
`BB00001`, valid setpoints for `BB00005` and `BB00006`, an unknown device ID,
and a setpoint with an invalid unit. When both `BB00001` messages are processed
in the same Function batch, the newer `eventTime` should be selected. The
current trigger abandons the unknown device (so it may be retried until the
queue's delivery limit) and dead-letters the invalid setpoint. End times are
calculated relative to the time the script runs. Sending to this queue
triggers the Function and can forward commands to the configured Battery API;
use only when it is safe to process these test setpoints.

## Test

```bash
npm test
```

The test file contains one conversion test and descriptive TODOs for additional scenarios. Currently, `npm test` cannot run that test because it imports the removed `setpointMapper`; the implementation now exports `setpointConverter`.

## Processing and design decisions

### Batch processing and device filtering

The Service Bus trigger receives batches from `sbq-batbat-spt`. Only these devices are accepted:

`BB00001`, `BB00005`, `BB00006`, `BB00007`, `BB00293`.

Unknown device IDs are abandoned so they can be redelivered, as required by the assignment. Malformed messages are handled separately. With manual settlement enabled, successful messages are completed and failed messages are abandoned for retry.

### Power conversion

Incoming values are expressed in **kW from the grid perspective**: negative means charging and positive means discharging. The Battery API uses the opposite sign convention and expects **integer watts**.

```text
batteryValueWatts = -gridValueKw × 1000
```

For example, `+1 kW` becomes `-1000 W` and `-2 kW` becomes `+2000 W`. Values that cannot be represented as safe integer watts are rejected rather than silently rounded.

### Setpoint ordering

A newer `eventTime` supersedes an older setpoint for the same device. The batch processor selects the latest applicable setpoint per device, and version checks prevent an older queued or retried request from being sent after a newer version is registered in the same Function process. Duplicate events with the same timestamp reuse the existing version.

Version tracking is held **in memory**. It is reset when the process restarts and is not shared across scaled-out Function instances. Consequently, this implementation does not guarantee cross-instance ordering or exactly-once delivery.

### Start times and expiration

The API uses Unix timestamps in seconds. Immediately before each API attempt, after rate-limit waiting, the implementation selects a future whole-second `startTime`. It skips a setpoint if its `endTime` is no longer later than that start time.

### Replacing and clearing setpoints

The assignment specifies that a new setpoint replaces the existing one. It also describes clearing an old setpoint by sending a command lasting **one second**.

The implementation uses **zero watts** for that one-second clearing command. This is an explicit assumption: the Swagger describes the request shape but does not define a dedicated clear operation or required clearing value.

### API calls, retries and rate limiting

The API client sends `POST /{device}/setpoint` with:

```json
{
  "data": {
    "startTime": 1893456000,
    "endTime": 1893456060,
    "value": -1000
  }
}
```

A `204` response indicates success. Client errors such as `400`, `401` and `404` are treated as non-retryable. HTTP `429`, server errors and relevant network failures are retried up to the configured attempt limit with exponential backoff. The implementation does not currently honor `Retry-After`.

Requests also pass through a rate limiter to avoid overwhelming the unreliable external API. The limiter is process-local, so it does not enforce a global request rate across multiple Function instances.

## Project structure

```text
src/
├── api/          # Axios client, retry helpers and rate limiter
├── services/     # Batch processing and battery API orchestration
├── setpoints/    # Validation, conversion, timing and version selection
├── triggers/     # Azure Service Bus trigger
├── config.ts
├── index.ts
└── types.ts
tests/            # Vitest test and descriptive TODOs
mock-api/         # Local HTTP mock for development
```

## Production considerations

This exercise focuses on the requested functionality rather than deployment infrastructure. A production deployment would require further consideration of cross-instance ordering, distributed rate limiting, observability, secret management, and operational handling of repeated Service Bus delivery. Docker, CI/CD and infrastructure-as-code are intentionally outside the scope of this submission.
