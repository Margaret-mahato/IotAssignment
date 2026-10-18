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

The mock listens at `http://127.0.0.1:3001`, logs incoming setpoint requests, and waits 5 seconds before returning HTTP `204`. It does not validate the API key or simulate the external API's reliability issues. The Function's HTTP timeout is 10 seconds. See `mock-api/README.md` for details.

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

The test file contains one implemented conversion test and descriptive TODO comments for additional scenarios, as requested by the assignment.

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

The `clearBatterySetpoint()` helper supports sending a one-second clearing command through the existing POST endpoint. It is not invoked automatically because a new setpoint already overrides the previous one, and the incoming message contract does not define a separate cancellation event.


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


## Example execution logs

To test the Function locally, I sent multiple Service Bus messages containing setpoints for different battery devices, including repeated device IDs with different event timestamps. I also included an unknown device and an invalid setpoint to test validation and message handling.

The mock Battery API was configured with a five-second response delay to simulate a slow external API and observe how requests are handled through the rate limiter.

The logs below show batch validation, selection of the latest setpoint per device, power conversion, successful HTTP `204` responses, and Service Bus message settlement.

The following is a selected excerpt from the local execution logs.



-  The logs below demonstrate that the Function:
-  Receives and validates batches of Service Bus messages.
-  Selects the latest setpoint for each device and ignores older setpoints.
-  Converts power values from grid-perspective kW to battery API watts.
-  Sends requests to the mock API and receives successful HTTP 204 responses despite the delay.
-  Completes successfully processed messages and handles invalid or unknown devices separately.


```text
The following is a selected excerpt from the local execution logs.



For detailed output, run func with --verbose flag.
[2026-10-18T14:05:51.729Z] Executing 'Functions.serviceBusTrigger' (Reason='(null)', Id=2fedc1ec-92d8-42f0-b9f3-844dbff2e3d1)
[2026-10-18T14:05:51.731Z] Trigger Details: MessageIdArray: 64b4c7ccb925430292b569fabe13ff4e,704e56d57a15450881aff0bb267a6d35,ba7f35ea780a428b956d316c610060ee,0ffc4a2107dc45999403ee2eac364e81,943e8f28ffad4276852b6e27207e5769,9b72bde658244e23baec2bd05454bab0,beb50303cede46d29e7a2c1bb5244dac,4e04d075f4594e6188bf1bc184c5d104,f3dc1ab5a0044b88bbd2eef32912fe11,0477052327bf4945ac56c050a930cbd7, SequenceNumberArray: 113,114,115,116,117,119,120,121,122,123, DeliveryCountArray: 2,2,2,2,2,1,1,1,1,1, EnqueuedTimeUtcArray: 2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:05:38.1880000+00:00,2026-10-18T14:05:38.1880000+00:00,2026-10-18T14:05:38.1880000+00:00,2026-10-18T14:05:38.1880000+00:00,2026-10-18T14:05:38.1880000+00:00, LockedUntilArray: 2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00,2026-10-18T14:06:51.0900000+00:00, SessionId: (null)
[2026-10-18T14:05:51.812Z] [ServiceBus] Unknown device | id=943e8f28ffad4276852b6e27207e5769
[2026-10-18T14:05:52.025Z] [ServiceBus] Unknown device | id=0477052327bf4945ac56c050a930cbd7
[2026-10-18T14:05:52.241Z] [ServiceBus] Received batch | messages=10 | devices=BB00001, BB00001, BB00005, BB00006, BB99999, BB00001, BB00001, BB00005, BB00006, BB99999
[2026-10-18T14:05:52.242Z] [ServiceBus] Validated batch | valid=8/10 | devices=BB00001, BB00001, BB00005, BB00006, BB00001, BB00001, BB00005, BB00006
[2026-10-18T14:05:52.242Z] [BatchProcessor] Starting batch processing | messages=8 | devices=BB00001, BB00001, BB00005, BB00006, BB00001, BB00001, BB00005, BB00006
[2026-10-18T14:05:52.243Z] [Setpoint] Converted | device=BB00001 | grid=0.5 kW | battery API value=-500 W
[2026-10-18T14:05:52.244Z] [Setpoint] Converted | device=BB00001 | grid=1.5 kW | battery API value=-1500 W
[2026-10-18T14:05:52.244Z] [Setpoint] Converted | device=BB00005 | grid=-2 kW | battery API value=2000 W
[2026-10-18T14:05:52.245Z] [Setpoint] Converted | device=BB00006 | grid=3 kW | battery API value=-3000 W
[2026-10-18T14:05:52.245Z] [Setpoint] Converted | device=BB00001 | grid=0.5 kW | battery API value=-500 W
[2026-10-18T14:05:52.246Z] [Setpoint] Converted | device=BB00001 | grid=1.5 kW | battery API value=-1500 W
[2026-10-18T14:05:52.247Z] [Setpoint] Converted | device=BB00005 | grid=-2 kW | battery API value=2000 W
[2026-10-18T14:05:52.247Z] [Setpoint] Converted | device=BB00006 | grid=3 kW | battery API value=-3000 W
[2026-10-18T14:05:52.248Z] [SetpointManager] Replacing older setpoint | device=BB00001 | oldEventTime=2026-10-18T14:03:40.706Z oldValue=-500 W | newEventTime=2026-10-18T14:04:40.706Z newValue=-1500 W
[2026-10-18T14:05:52.249Z] [SetpointManager] Ignoring stale setpoint | device=BB00001 | eventTime=2026-10-18T14:04:37.010Z
[2026-10-18T14:05:52.250Z] [SetpointManager] Replacing older setpoint | device=BB00001 | oldEventTime=2026-10-18T14:04:40.706Z oldValue=-1500 W | newEventTime=2026-10-18T14:05:37.010Z newValue=-1500 W
[2026-10-18T14:05:52.250Z] [SetpointManager] Replacing older setpoint | device=BB00005 | oldEventTime=2026-10-18T14:04:40.706Z oldValue=2000 W | newEventTime=2026-10-18T14:05:37.010Z newValue=2000 W
[2026-10-18T14:05:52.251Z] [SetpointManager] Replacing older setpoint | device=BB00006 | oldEventTime=2026-10-18T14:04:40.706Z oldValue=-3000 W | newEventTime=2026-10-18T14:05:37.010Z newValue=-3000 W
[2026-10-18T14:05:52.252Z] [BatteryAPI] Sending request | device=BB00001 | at=2026-10-18T14:05:52.241Z | startTime=1792332353 | startTimeFutureAtSend=true | endTime=1792334737 | value=-1500 W
[2026-10-18T14:05:57.264Z] [BatteryAPI] Response received | device=BB00001 | at=2026-10-18T14:05:57.263Z | durationMs=5022 | status=204 | statusText=No Content | data= none
[2026-10-18T14:05:57.265Z] [BatchProcessor] Success | device=BB00001
[2026-10-18T14:05:57.266Z] [BatteryAPI] Sending request | device=BB00005 | at=2026-10-18T14:05:57.263Z | startTime=1792332358 | startTimeFutureAtSend=true | endTime=1792335037 | value=2000 W
[2026-10-18T14:06:02.273Z] [BatteryAPI] Response received | device=BB00005 | at=2026-10-18T14:06:02.273Z | durationMs=5010 | status=204 | statusText=No Content | data= none
[2026-10-18T14:06:02.274Z] [BatchProcessor] Success | device=BB00005
[2026-10-18T14:06:02.275Z] [BatteryAPI] Sending request | device=BB00006 | at=2026-10-18T14:06:02.273Z | startTime=1792332363 | startTimeFutureAtSend=true | endTime=1792333537 | value=-3000 W
[2026-10-18T14:06:05.070Z] [Tag=''] Process reporting unhealthy: Unhealthy. Health check entries are {"azure.functions.web_host.lifecycle":{"status":"Healthy","description":null},"azure.functions.script_host.lifecycle":{"status":"Healthy","description":null},"azure.functions.webjobs.storage":{"status":"Unhealthy","description":"A timeout occurred while running check."}}
[2026-10-18T14:06:07.284Z] [BatteryAPI] Response received | device=BB00006 | at=2026-10-18T14:06:07.283Z | durationMs=5010 | status=204 | statusText=No Content | data= none
[2026-10-18T14:06:07.285Z] [BatchProcessor] Success | device=BB00006
[2026-10-18T14:06:07.439Z] [ServiceBus] Completed | id=64b4c7ccb925430292b569fabe13ff4e | status=success
[2026-10-18T14:06:07.540Z] [ServiceBus] Completed | id=704e56d57a15450881aff0bb267a6d35 | status=success
[2026-10-18T14:06:07.715Z] [ServiceBus] Completed | id=ba7f35ea780a428b956d316c610060ee | status=success
[2026-10-18T14:06:07.948Z] [ServiceBus] Completed | id=0ffc4a2107dc45999403ee2eac364e81 | status=success
[2026-10-18T14:06:08.054Z] [ServiceBus] Completed | id=9b72bde658244e23baec2bd05454bab0 | status=success
[2026-10-18T14:06:08.135Z] [ServiceBus] Completed | id=beb50303cede46d29e7a2c1bb5244dac | status=success
[2026-10-18T14:06:08.358Z] [ServiceBus] Completed | id=4e04d075f4594e6188bf1bc184c5d104 | status=success
[2026-10-18T14:06:08.480Z] [ServiceBus] Batch completed successfully
[2026-10-18T14:06:08.482Z] [ServiceBus] Completed | id=f3dc1ab5a0044b88bbd2eef32912fe11 | status=success
[2026-10-18T14:06:08.499Z] Executed 'Functions.serviceBusTrigger' (Succeeded, Id=2fedc1ec-92d8-42f0-b9f3-844dbff2e3d1, Duration=16798ms)
[2026-10-18T14:06:08.588Z] Executing 'Functions.serviceBusTrigger' (Reason='(null)', Id=09679745-1a38-46c5-972c-cd4c56f156ad)
[2026-10-18T14:06:08.589Z] Trigger Details: MessageIdArray: 943e8f28ffad4276852b6e27207e5769,0477052327bf4945ac56c050a930cbd7,20bda81660da4a3287073cc0929cc109, SequenceNumberArray: 117,123,124, DeliveryCountArray: 3,2,1, EnqueuedTimeUtcArray: 2026-10-18T14:04:42.0980000+00:00,2026-10-18T14:05:38.1880000+00:00,2026-10-18T14:05:38.1880000+00:00, LockedUntilArray: 2026-10-18T14:07:08.0550000+00:00,2026-10-18T14:07:08.0550000+00:00,2026-10-18T14:07:08.0550000+00:00, SessionId: (null)
[2026-10-18T14:06:08.594Z] [ServiceBus] Unknown device | id=943e8f28ffad4276852b6e27207e5769
[2026-10-18T14:06:08.665Z] [ServiceBus] Unknown device | id=0477052327bf4945ac56c050a930cbd7
[2026-10-18T14:06:08.773Z] [Validation] Invalid payload | id=20bda81660da4a3287073cc0929cc109
[2026-10-18T14:06:08.872Z] [ServiceBus] Received batch | messages=3 | devices=BB99999, BB99999, BB00007
[2026-10-18T14:06:08.873Z] Executed 'Functions.serviceBusTrigger' (Succeeded, Id=09679745-1a38-46c5-972c-cd4c56f156ad, Duration=286ms)
[2026-10-18T14:06:08.873Z] [ServiceBus] Validated batch | valid=0/3 | devices=none
[2026-10-18T14:06:08.875Z] [ServiceBus] No valid messages to process
[2026-10-18T14:06:08.913Z] Executing 'Functions.serviceBusTrigger' (Reason='(null)', Id=cb053757-9dd5-4951-b1d7-3a2324aab32c)
[2026-10-18T14:06:08.914Z] Trigger Details: MessageIdArray: 0477052327bf4945ac56c050a930cbd7, SequenceNumberArray: 123, DeliveryCountArray: 3, EnqueuedTimeUtcArray: 2026-10-18T14:05:38.1880000+00:00, LockedUntilArray: 2026-10-18T14:07:08.3980000+00:00, SessionId: (null)
[2026-10-18T14:06:08.917Z] [ServiceBus] Unknown device | id=0477052327bf4945ac56c050a930cbd7
[2026-10-18T14:06:09.075Z] [ServiceBus] Received batch | messages=1 | devices=BB99999
[2026-10-18T14:06:09.076Z] Executed 'Functions.serviceBusTrigger' (Succeeded, Id=cb053757-9dd5-4951-b1d7-3a2324aab32c, Duration=163ms)
[2026-10-18T14:06:09.077Z] [ServiceBus] Validated batch | valid=0/1 | devices=none
[2026-10-18T14:06:09.078Z] [ServiceBus] No valid messages to process
```
