import { test } from "node:test";
import assert from "node:assert/strict";
import { HighLevelClient, GhlError, type FetchLike } from "../src/index.ts";

function fakeFetch(responses: { status: number; body?: unknown; headers?: Record<string, string> }[]) {
  const calls: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    const r = responses.shift()!;
    return {
      status: r.status,
      headers: { get: (n: string) => r.headers?.[n.toLowerCase()] ?? null },
      text: async () => (r.body === undefined ? "" : JSON.stringify(r.body)),
    };
  };
  return { fn, calls };
}

test("sends auth + version headers and locationId", async () => {
  const { fn, calls } = fakeFetch([{ status: 201, body: { contact: { id: "c1", locationId: "loc" } } }]);
  const ghl = new HighLevelClient({ token: "pit-123", locationId: "loc", fetch: fn });
  const c = await ghl.createContact({ email: "a@b.com", tags: ["lead"] });
  assert.equal(c.id, "c1");
  assert.equal(calls[0].url, "https://services.leadconnectorhq.com/contacts/");
  assert.equal(calls[0].headers.Authorization, "Bearer pit-123");
  assert.equal(calls[0].headers.Version, "2021-07-28");
  assert.deepEqual(calls[0].body, { email: "a@b.com", tags: ["lead"], locationId: "loc" });
});

test("retries 429 using retry-after", async () => {
  const waits: number[] = [];
  const { fn } = fakeFetch([{ status: 429, headers: { "retry-after": "2" } }, { status: 200, body: { tags: ["vip"] } }]);
  const ghl = new HighLevelClient({ token: "t", locationId: "l", fetch: fn, sleep: async (ms) => { waits.push(ms); } });
  assert.deepEqual(await ghl.addTags("c1", ["vip"]), ["vip"]);
  assert.deepEqual(waits, [2000]);
});

test("throws GhlError with message", async () => {
  const { fn } = fakeFetch([{ status: 422, body: { message: "email is invalid" } }]);
  const ghl = new HighLevelClient({ token: "t", locationId: "l", fetch: fn });
  await assert.rejects(ghl.upsertContact({ email: "x" }), (e: unknown) => e instanceof GhlError && e.status === 422 && /email is invalid/.test(e.message));
});

test("search builds query string", async () => {
  const { fn, calls } = fakeFetch([{ status: 200, body: { opportunities: [] } }]);
  await new HighLevelClient({ token: "t", locationId: "loc9", fetch: fn }).searchOpportunities({ pipeline_id: "p1", limit: 20 });
  const u = new URL(calls[0].url);
  assert.equal(u.searchParams.get("location_id"), "loc9");
  assert.equal(u.searchParams.get("limit"), "20");
});
