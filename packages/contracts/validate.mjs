import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import YAML from "yaml";

const openapi = YAML.parse(readFileSync(new URL("./openapi.yaml", import.meta.url), "utf8"));
assert.equal(openapi.openapi, "3.1.0");
assert.equal(openapi.servers?.[0]?.url, "/v1");
assert(openapi.paths?.["/health"]?.get?.responses?.["200"]);
assert(openapi.components?.schemas?.ErrorResponse);
assert(openapi.components?.schemas?.ResponseMeta);

const eventSchema = JSON.parse(readFileSync(new URL("./task-event.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: true });
addFormats(ajv);
const validate = ajv.compile(eventSchema);
assert(validate({
  version: 1,
  eventId: "00000000-0000-4000-8000-000000000001",
  taskId: "00000000-0000-4000-8000-000000000002",
  requestId: "check-1",
  sequence: 1,
  occurredAt: "2026-12-29T00:00:00Z",
  type: "TASK_CREATED",
  payload: {}
}));
assert.equal(validate({ version: 1 }), false);
process.stdout.write("Contract validation passed\n");
