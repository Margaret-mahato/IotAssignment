# Erico

Azure Functions application that processes battery setpoint messages from
Azure Service Bus and sends the selected setpoints to the Battery API.

## Service Bus handling

The Service Bus trigger uses batch mode (`cardinality: "many"`). Messages with
an unrecognized `device_id` are skipped by validation; they do not fail the
batch. Since the Function invocation succeeds, the Functions host completes
those messages along with the successfully processed batch. They are not
individually abandoned or retried.

The Node.js batch-trigger handler in this project does not expose a per-message
settlement action. To abandon one unknown message while continuing to process
the rest of a batch, the trigger would need to be replaced with a receiver built
on the Azure Service Bus SDK. That receiver would need to manage message locks
and explicitly complete or abandon each message. This is a larger change than
using the Functions trigger; do not run a second receiver against the same
queue as a way to settle messages delivered to the Functions trigger.

If processing a message throws and fails the Function invocation, the host's
batch settlement and retry behavior applies to that invocation. This differs
from the current unknown-device behavior, which skips the message and allows
the batch to succeed.

## Setpoint ordering

The latest-setpoint versions are stored in process-local memory. This can
prevent stale work within one running Function worker, but it is not shared
between scaled-out Function instances and is lost when a worker restarts. It
does not guarantee ordering across instances.

Cross-instance ordering would require shared coordination, such as a
session-aware Service Bus queue with messages assigned a `SessionId` per device,
or durable shared state. Service Bus sessions require queue configuration and
publisher changes.
