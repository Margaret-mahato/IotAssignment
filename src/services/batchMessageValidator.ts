
// import {
//   messageBodyAsJson,
//   type ServiceBusMessageContext
// } from "@azure/functions-extensions-servicebus";

// import { setpointValidator } from "../setpoints/setpointValidator";
// import type { BatteryMessage } from "../types";

// type ServiceBusMessage = ServiceBusMessageContext["messages"][number];

// export type ValidMessage = {
//   message: ServiceBusMessage;
//   body: BatteryMessage;
// };

// export type RejectedMessage = {
//   message: ServiceBusMessage;
//   action: "abandon" | "deadletter";
//   reason: string;
// };

// export function batchMessageValidator(
//   messages: ServiceBusMessage[]
// ): {
//   valid: ValidMessage[];
//   rejected: RejectedMessage[];
// } {
//   const valid: ValidMessage[] = [];
//   const rejected: RejectedMessage[] = [];

//   for (const message of messages) {
//     let body: unknown;

//     // 1. Parse incoming JSON
//     try {
//       body = messageBodyAsJson(message);
//     } catch {
//       rejected.push({
//         message,
//         action: "deadletter",
//         reason: "InvalidJson"
//       });
//       continue;
//     }

//     // 2. Validate payload and accepted device ID
//     try {
//       const validated = setpointValidator(body);

//       if (validated === null) {
//         rejected.push({
//           message,
//           action: "abandon",
//           reason: "UnknownDevice"
//         });
//         continue;
//       }

//       valid.push({ message, body: validated });
//     } catch {
//       rejected.push({
//         message,
//         action: "deadletter",
//         reason: "InvalidSetpoint"
//       });
//     }
//   }

//   return { valid, rejected };
// }
