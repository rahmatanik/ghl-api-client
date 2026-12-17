# ghl-api-client

[![CI](https://github.com/rahmatanik/ghl-api-client/actions/workflows/ci.yml/badge.svg)](https://github.com/rahmatanik/ghl-api-client/actions/workflows/ci.yml) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white) ![Node](https://img.shields.io/badge/node-%3E%3D22.6-339933?logo=node.js&logoColor=white) ![Zero deps](https://img.shields.io/badge/dependencies-0-brightgreen) ![License](https://img.shields.io/badge/license-MIT-blue)

A small, typed client for the **HighLevel (GoHighLevel / LeadConnector) API v2** — for syncing leads
from forms, WooCommerce, Knack or custom apps into GHL without pulling in a heavy SDK.

- Correct base URL and `Version` header handled for you
- Contacts: get, create, update, **upsert**, delete, add/remove tags
- Opportunities: create, update status, search
- Automatic retry on `429` (honors `Retry-After`) and `5xx` with backoff
- Generic `request()` for any endpoint not wrapped yet
- Bring-your-own `fetch` → testable and works in Node, Bun, Deno and edge runtimes

## Usage

```ts
import { HighLevelClient } from "ghl-api-client";

const ghl = new HighLevelClient({
  token: process.env.GHL_PRIVATE_TOKEN!,   // Private Integration token (sub-account)
  locationId: process.env.GHL_LOCATION_ID!,
});

const { contact } = await ghl.upsertContact({
  email: "jane@example.com",
  firstName: "Jane",
  phone: "+8801712345678",
  source: "Website form",
});
await ghl.addTags(contact.id, ["website-lead", "newsletter"]);

await ghl.createOpportunity({
  pipelineId: "PIPELINE_ID",
  pipelineStageId: "STAGE_ID",
  contactId: contact.id,
  name: "Jane — Website redesign",
  monetaryValue: 1500,
});

// Anything else:
await ghl.request("GET", "/calendars/", { query: { locationId: ghl.locationId } });
```

> Keep tokens server-side. Check the scopes on your Private Integration (contacts.write, opportunities.write…).
> Endpoint coverage follows the public API v2 docs; use `request()` for newer endpoints.

## Development

```bash
npm install
npm test        # node:test, runs the TypeScript sources directly
npm run build   # compiles to dist/ with .d.ts files
```

## License

MIT © Rahmat Ullah — not affiliated with HighLevel.
