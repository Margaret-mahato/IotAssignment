const fs = require("node:fs");
const path = require("node:path");
const { ServiceBusClient } = require("@azure/service-bus");

const queueName = "sbq-batbat-spt";
const connectionSettingName = "CONNECTION-STRING-SBQ-BATBAT-SPT";

function getConnectionString() {
  const environmentValue = process.env[connectionSettingName];
  if (environmentValue) {
    console.log("[ServiceBusSender] Using connection setting from environment");
    return environmentValue;
  }

  const settingsPath = path.join(process.cwd(), "local.settings.json");
  if (fs.existsSync(settingsPath)) {
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    const localValue = settings.Values?.[connectionSettingName];
    if (typeof localValue === "string" && localValue.length > 0) {
      console.log("[ServiceBusSender] Using connection setting from local.settings.json");
      return localValue;
    }
    console.warn(`[ServiceBusSender] Setting ${connectionSettingName} is missing or empty in local.settings.json`);
  } else {
    console.warn(`[ServiceBusSender] local.settings.json not found at ${settingsPath}`);
  }

  throw new Error(
    `Set ${connectionSettingName} in the environment or local.settings.json`
  );
}

async function sendSetpoints() {
  console.log(`[ServiceBusSender] Starting bulk send to queue ${queueName}`);
  const connectionString = getConnectionString();
  console.log("[ServiceBusSender] Creating Service Bus client and sender");
  const client = new ServiceBusClient(connectionString);
  const sender = client.createSender(queueName);

  const eventTime = new Date();
  const endTimeFor = (minutes) =>
    new Date(Date.now() + minutes * 60 * 1000).toISOString();
  const olderEventTime = new Date(eventTime.getTime() - 60 * 1000);
  const newerSetpoint = {
    value: 1.5,
    unit: "kW",
    endTime: endTimeFor(40)
  };

  const messages = [
    {
      body: {
        device_id: "BB00001",
        setpoint: { value: 0.5, unit: "kW", endTime: endTimeFor(30) },
        eventTime: olderEventTime.toISOString()
      }
    },
    {
      body: {
        device_id: "BB00001",
        setpoint: newerSetpoint,
        eventTime: eventTime.toISOString()
      }
    },
    {
      body: {
        device_id: "BB00005",
        setpoint: { value: -2, unit: "kW", endTime: endTimeFor(45) },
        eventTime: eventTime.toISOString()
      }
    },
    {
      body: {
        device_id: "BB00006",
        setpoint: { value: 3, unit: "kW", endTime: endTimeFor(20) },
        eventTime: eventTime.toISOString()
      }
    },
    {
      body: {
        device_id: "BB99999",
        setpoint: { value: 1, unit: "kW", endTime: endTimeFor(30) },
        eventTime: eventTime.toISOString()
      }
    },
    {
      body: {
        device_id: "BB00007",
        setpoint: { value: 1, unit: "MW", endTime: endTimeFor(30) },
        eventTime: eventTime.toISOString()
      }
    }
  ];

  try {
    console.log(
      `[ServiceBusSender] Duplicate-order demo | device=BB00001 | ` +
      `message 1 is older: eventTime=${olderEventTime.toISOString()} value=0.5 kW | ` +
      `message 2 is newer: eventTime=${eventTime.toISOString()} value=${newerSetpoint.value} kW`
    );
    console.log(
      "[ServiceBusSender] Expected behavior: when both BB00001 messages are " +
      "processed in the same batch, the newer eventTime replaces the older " +
      "setpoint and only 1.5 kW is sent to the Battery API"
    );
    console.log(
      "[ServiceBusSender] Validation demos | BB99999 has an unknown device ID " +
      "(current trigger abandons it for retry) | BB00007 uses invalid unit MW " +
      "(current trigger dead-letters it as InvalidSetpoint)"
    );
    console.log(
      `[ServiceBusSender] Sending ${messages.length} messages in this order: ` +
      messages.map((message, index) => `${index + 1}:${message.body.device_id}`).join(", ")
    );
    await sender.sendMessages(messages);
    console.log(
      `[ServiceBusSender] Sent ${messages.length} messages to ${queueName}: ` +
      messages.map((message, index) => `${index + 1}:${message.body.device_id}`).join(", ")
    );
  } finally {
    console.log("[ServiceBusSender] Closing sender and client");
    await sender.close();
    await client.close();
    console.log("[ServiceBusSender] Sender and client closed");
  }
}

sendSetpoints().catch((error) => {
  console.error("[ServiceBusSender] Failed to send messages", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error && typeof error === "object" && "code" in error
      ? error.code
      : undefined,
    message: error instanceof Error ? error.message : String(error)
  });
  process.exitCode = 1;
});
