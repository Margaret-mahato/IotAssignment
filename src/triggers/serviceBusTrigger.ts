
import "@azure/functions-extensions-servicebus";

import { app, type InvocationContext } from "@azure/functions";
import {
  type ServiceBusMessageContext,
  messageBodyAsJson
} from "@azure/functions-extensions-servicebus";

import { batchProcessor } from "../services/batchProcessor";
import { setpointValidator } from "../setpoints/setpointValidator";

export async function serviceBusTrigger(
  serviceBusContext: ServiceBusMessageContext,
  context: InvocationContext
): Promise<void> {
  const validMessages: unknown[] = [];
  const messagesToComplete: typeof serviceBusContext.messages = [];

  for (const message of serviceBusContext.messages) {
    let body: unknown;

    try {
      body = messageBodyAsJson(message);
    } catch (error) {
      context.warn(`Invalid JSON in message ${message.messageId}`);
      await serviceBusContext.actions.abandon(message);
      continue;
    }

    const deviceId =
      typeof body === "object" && body !== null &&
      "device_id" in body
        ? body.device_id
        : undefined;
console.log("============================>>>body", JSON.stringify(body));
    const allowedDevices = [
      "BB00001",
      "BB00005",
      "BB00006",
      "BB00007",
      "BB00293"
    ];

    if (
      typeof deviceId !== "string" ||
      !allowedDevices.includes(deviceId)
    ) {
      context.warn(`Unknown battery ID: ${String(deviceId)}`);
      await serviceBusContext.actions.abandon(message);
      continue;
    }

    if (setpointValidator(body) === null) {
      context.warn(`Invalid setpoint for ${deviceId}`);
      await serviceBusContext.actions.abandon(message);
      continue;
    }

    validMessages.push(body);
    messagesToComplete.push(message);
  }

  if (validMessages.length === 0) {
    return;
  }

  try {
    await batchProcessor(validMessages, Date.now());

    for (const message of messagesToComplete) {
      await serviceBusContext.actions.complete(message);
    }
  } catch (error) {
    context.error("Batch processing failed", error);

    for (const message of messagesToComplete) {
      await serviceBusContext.actions.abandon(message);
    }
  }
}

app.serviceBusQueue("serviceBusTrigger", {
  connection: "CONNECTION-STRING-SBQ-BATBAT-SPT",
  queueName: "sbq-batbat-spt",
  cardinality: "many",
  sdkBinding: true,
  autoCompleteMessages: false,
  handler: serviceBusTrigger
});
