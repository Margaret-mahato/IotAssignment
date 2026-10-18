# Local Battery API mock

This standalone mock imitates the Battery API setpoint endpoint. The Function
can be pointed at it through `BATTERY_API_BASE_URL`; if that setting is absent,
the Function continues using the real Battery API URL.

Start it from the repository root:

```powershell
node mock-api/server.js
```

The default URL is `http://127.0.0.1:3001`. To use another local port:

```powershell
$env:MOCK_API_PORT = "3002"
node mock-api/server.js
```

It accepts `POST /{deviceId}/setpoint`, logs the device ID, whether the API key
header was supplied, and the request body, then waits 30 seconds before
responding with HTTP 204. Invalid JSON receives HTTP 400 immediately; other
routes receive HTTP 404. The Function's current HTTP request timeout is also
30 seconds, so it may time out and retry before the mock response arrives.

## Connect the Function locally

Add these entries under the `Values` object in the git-ignored
`local.settings.json` file:

```json
{
  "BATTERY_API_BASE_URL": "http://127.0.0.1:3001",
  "BATTERY_API_KEY": "local-mock-key"
}
```

Merge the entries into the existing `Values` object; do not replace the other
Function settings. The mock does not validate the API key, but the application
requires `BATTERY_API_KEY` to be present before it sends a request. The
`BATTERY_API_KEY is missing` error means this setting is absent or was not
loaded by the Functions host. Use only the placeholder above with the local
mock, never with the real Battery API.

Start the mock in one terminal, then start the Function host in another
terminal with `npm start`. The Function will send its HTTP requests to the
local mock. Without `BATTERY_API_BASE_URL`, requests continue to target the
configured production endpoint.
