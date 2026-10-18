const http = require("node:http");

const port = Number(process.env.MOCK_API_PORT ?? 3001);
const successResponseDelayMs = 5_000;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("MOCK_API_PORT must be a valid TCP port");
}

const server = http.createServer((request, response) => {
  const route = request.url?.match(/^\/([^/]+)\/setpoint$/);

  if (request.method !== "POST" || !route) {
    response.writeHead(404);
    response.end();
    return;
  }

  let body = "";
  request.setEncoding("utf8");
  request.on("data", (chunk) => {
    body += chunk;
  });

  request.on("end", () => {
    let parsedBody;

    try {
      parsedBody = JSON.parse(body);
    } catch {
      response.writeHead(400);
      response.end("Invalid JSON");
      return;
    }

    const startTime = parsedBody?.data?.startTime;
    const receivedAt = Date.now();
    console.log("Mock Battery API received:", JSON.stringify({
      deviceId: decodeURIComponent(route[1]),
      receivedAt: new Date(receivedAt).toISOString(),
      startTime,
      startTimeFutureOnReceipt:
        typeof startTime === "number" && startTime > receivedAt / 1000,
      apiKeyPresent: Boolean(request.headers["ocp-apim-subscription-key"]),
      body: parsedBody
    }));

    console.log(`Mock Battery API delaying success response by ${successResponseDelayMs} ms`);
    setTimeout(() => {
      response.writeHead(204);
      response.end();
    }, successResponseDelayMs);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Mock Battery API listening at http://127.0.0.1:${port}`);
});
