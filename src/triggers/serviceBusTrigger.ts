
import "@azure/functions-extensions-servicebus";
import { app, type InvocationContext } from "@azure/functions";
import { type ServiceBusMessageContext, messageBodyAsJson} from "@azure/functions-extensions-servicebus";
import { batchProcessor } from "../services/batchProcessor";
import { setpointValidator } from "../setpoints/setpointValidator";



const ALLOWED_DEVICES = new Set([
  "BB00001", "BB00005", "BB00006", "BB00007", "BB00293"
]);


export async function serviceBusTrigger( serviceBusContext: ServiceBusMessageContext, context: InvocationContext): Promise<void> {
  const receivedAt = Date.now();
  const validMessages: unknown[] = [];
  const receivedDeviceIds: string[] = [];
  const messagesToComplete: typeof serviceBusContext.messages = [];





  // Reject malformed messages individually so one bad payload does not block valid messages in the batch.
  // 1. Parse and validate each incoming message
  for (const message of serviceBusContext.messages) {
    let body: unknown;
    try {
      body = messageBodyAsJson(message);
    } catch {
      context.warn(`[ServiceBus] Invalid JSON | id=${message.messageId}`);
      await serviceBusContext.actions.deadletter(message, {
        deadLetterReason: "InvalidJson"
      });
      continue;
    }
    const deviceId = typeof body === "object" && body !== null && "device_id" in body? body.device_id : undefined;
    receivedDeviceIds.push(typeof deviceId === "string" ? deviceId : "unknown");



    // Ignore unknown devices as required by the assignment
    if (typeof deviceId !== "string" || !ALLOWED_DEVICES.has(deviceId)) {
      context.warn(`[ServiceBus] Unknown device | id=${message.messageId}`);
      await serviceBusContext.actions.abandon(message);
      continue;
    }
    try {
      if (setpointValidator(body) === null) {
        // Unknown devices are abandoned per the assignment's settlement requirement.
        await serviceBusContext.actions.abandon(message);
        continue;
      }
    } catch {
      context.warn(`[Validation] Invalid payload | id=${message.messageId}`);
      await serviceBusContext.actions.deadletter(message, {deadLetterReason: "InvalidSetpoint"});
      continue;
    }
    validMessages.push(body);
    messagesToComplete.push(message);
  }
  const validDeviceIds = validMessages.map((message) => {
    if (typeof message === "object" && message !== null && "device_id" in message) {
      return String(message.device_id);
    }
    return "unknown";
  });
  console.log(`[ServiceBus] Received batch | messages=${serviceBusContext.messages.length} | devices=${receivedDeviceIds.join(", ") || "none"}`);
  console.log(`[ServiceBus] Validated batch | valid=${validMessages.length}/${serviceBusContext.messages.length} | devices=${validDeviceIds.join(", ") || "none"}`);
  if (validMessages.length === 0) {
    console.log("[ServiceBus] No valid messages to process");
    return;
  }



  // 2. Process all valid messages as a batch
  try {
    console.log(`[BatchProcessor] Starting batch processing | messages=${validMessages.length} | devices=${validDeviceIds.join(", ")}`);
    const results = await batchProcessor(validMessages, receivedAt);



    // Complete successful or intentionally skipped work; abandon failed work for redelivery.
    // Keep the accepted message and body arrays in the same order for settlement.
    const resultByDevice = new Map(
      results.map(result => [result.deviceId, result.status])
    );

    for (let i = 0; i < messagesToComplete.length; i++) {
      const message = messagesToComplete[i];
      const body = validMessages[i] as { device_id: string };
      const status = resultByDevice.get(body.device_id);

      if (status === "success" || status === "skipped") {
        await serviceBusContext.actions.complete(message);
        context.log(`[ServiceBus] Completed | id=${message.messageId} | status=${status}`);
      } else {
        await serviceBusContext.actions.abandon(message);
        context.warn(`[ServiceBus] Abandoned | id=${message.messageId} | status=${status ?? "no result"}`);
      }
    }


    console.log(`[ServiceBus] Batch completed successfully`);
  } catch (error) {
    context.error(
      `[ServiceBus] Batch processing failed | error=${error instanceof Error ? error.name : "UnknownError"}`
    );

    // Retry messages when processing fails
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
