// The contract between the Requests screen and its action.
//
// Two renderings of this route share one action, so what must not change underneath them is
// the set of requests the server understands: which `_intent` values exist, which form fields
// each one reads, which service call it makes with which arguments, and what comes back.
//
// These post to the route's real `action` export exactly as a browser form would, with the
// services replaced by spies. They assert behaviour at the boundary and nothing about markup,
// so a rebuilt screen cannot quietly change what the server is asked to do.
//
// One of these caught a live defect while the rebuilt screen was being written: bulkSend and
// bulkCancel read their ids with `getAll`, and a screen that joined them into one
// comma-separated string would have posted a single request id of "req_1,req_2" and cancelled
// nothing, with a success message.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: { graphql: vi.fn() } })),
}));

vi.mock("../services/store.server", () => ({
  getOrCreateStore: vi.fn(async () => ({ id: "store_1" })),
}));

// The spies carry their real parameter types, so the assertions below read the arguments by
// name instead of casting an untyped tuple at every call site.
type Selection = Record<string, unknown>;

const reviewRequestService = {
  createRequest: vi.fn<(storeId: string, input: Selection) => Promise<{ id: string }>>(async () => ({ id: "req_new" })),
  createFromOrder: vi.fn<(storeId: string, input: Selection) => Promise<{ id: string }>>(async () => ({
    id: "req_order",
  })),
  createManyFromOrders: vi.fn<
    (storeId: string, selections: Selection[]) => Promise<{ created: number; skippedDuplicates: number; failed: number }>
  >(async () => ({ created: 2, skippedDuplicates: 0, failed: 0 })),
  updateRequest: vi.fn<(storeId: string, requestId: string, patch: Selection) => Promise<{ id: string }>>(async () => ({
    id: "req_1",
  })),
  rescheduleRequest: vi.fn<(storeId: string, requestId: string, delayDays: number) => Promise<{ id: string }>>(
    async () => ({ id: "req_1" }),
  ),
  resendRequest: vi.fn<(storeId: string, requestId: string) => Promise<{ id: string }>>(async () => ({ id: "req_1" })),
  cancelRequest: vi.fn<(storeId: string, requestId: string) => Promise<{ id: string }>>(async () => ({ id: "req_1" })),
  deleteRequest: vi.fn<(storeId: string, requestId: string) => Promise<{ id: string }>>(async () => ({ id: "req_1" })),
  listRequests: vi.fn(),
  listCustomers: vi.fn(),
  listProducts: vi.fn(),
};
vi.mock("../services/review-request.server", () => ({ reviewRequestService }));

const importReviewRequestsFromCsv = vi.fn<
  (
    storeId: string,
    fileContent: string,
    productId: string | null,
    delayDays: number,
  ) => Promise<{ created: number; skippedDuplicates: number; missingProducts: string[]; errors: string[] }>
>(async () => ({ created: 3, skippedDuplicates: 1, missingProducts: [], errors: [] }));
vi.mock("../services/reviewRequestCsvImport.server", () => ({ importReviewRequestsFromCsv }));

const { action } = await import("./app.requests");

type Fields = Record<string, string | string[]>;

function post(fields: Fields) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of Array.isArray(value) ? value : [value]) formData.append(key, entry);
  }
  const request = new Request("https://example.com/app/requests", { method: "POST", body: formData });
  return action({ request, params: {}, context: {} } as never);
}

const SELECTION = {
  productId: "prod_1",
  shopifyOrderId: "gid://shopify/Order/1",
  shopifyLineItemId: "gid://shopify/LineItem/1",
  orderNumber: "#1091",
  email: "amelia@example.com",
  name: "Amelia Hartley",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("creating from real Shopify orders", () => {
  it("passes every selection through, with the store id and the delay", async () => {
    const result = await post({
      _intent: "create-from-orders",
      selections: JSON.stringify([SELECTION, { ...SELECTION, shopifyLineItemId: "gid://shopify/LineItem/2" }]),
      delayDays: "7",
    });

    expect(result).toMatchObject({ ok: true });
    const [storeId, forwarded] = reviewRequestService.createManyFromOrders.mock.calls[0];
    expect(storeId).toBe("store_1");
    expect(forwarded).toHaveLength(2);
    expect(forwarded[0]).toMatchObject({
      productId: "prod_1",
      shopifyOrderId: "gid://shopify/Order/1",
      shopifyLineItemId: "gid://shopify/LineItem/1",
      delayDays: 7,
    });
  });

  it("refuses an empty selection rather than reporting that nothing was sent", async () => {
    const result = await post({ _intent: "create-from-orders", selections: "[]", delayDays: "3" });

    expect(result).toMatchObject({ ok: false });
    expect(reviewRequestService.createManyFromOrders).not.toHaveBeenCalled();
  });

  it("refuses a negative delay", async () => {
    const result = await post({
      _intent: "create-from-orders",
      selections: JSON.stringify([SELECTION]),
      delayDays: "-1",
    });

    expect(result).toMatchObject({ ok: false });
    expect(reviewRequestService.createManyFromOrders).not.toHaveBeenCalled();
  });

  // The free-text customer+product pairing this route once accepted had no server-side check
  // that the customer had ever bought the product; it was removed in September 2026 and
  // app.requests.test.ts pins that removal.
  //
  // What this pins is where the remaining check lives. The action does not inspect the
  // identifiers itself — it forwards each selection verbatim, and createManyFromOrders is the
  // enforcement point. Worth stating, because a future refactor that "tidied up" the service
  // call into something more permissive would move the trust boundary without touching this
  // file, and the screen would look unchanged.
  it("forwards each selection verbatim, leaving the order check to the service", async () => {
    await post({
      _intent: "create-from-orders",
      selections: JSON.stringify([{ ...SELECTION, shopifyOrderId: "", shopifyLineItemId: "" }]),
      delayDays: "3",
    });

    const [, forwarded] = reviewRequestService.createManyFromOrders.mock.calls[0];
    expect(forwarded[0]).toMatchObject({ shopifyOrderId: "", shopifyLineItemId: "" });
  });
});

describe("creating from a CSV", () => {
  it("hands the file contents and the default delay to the importer", async () => {
    const result = await post({
      _intent: "create-from-csv",
      fileContent: "email,name,product\na@example.com,A,Plate\n",
      delayDays: "3",
    });

    expect(result).toMatchObject({ ok: true });
    // (storeId, fileContent, productId, delayDays) — the third argument is a product to force
    // every row onto, which neither screen sets.
    const [storeId, content, productId, delayDays] = importReviewRequestsFromCsv.mock.calls[0];
    expect(storeId).toBe("store_1");
    expect(productId).toBeNull();
    expect(delayDays).toBe(3);
    expect(content).toContain("a@example.com,A,Plate");
  });

  // Worth stating because it is not obvious and the importer has to cope with it: a file read
  // in the browser keeps whatever line endings it had, but posting it through multipart form
  // data rewrites every bare newline as CRLF. So the importer never sees the file's own
  // endings, and a parser that split on "\n" alone would leave a stray \r on every field.
  it("arrives with CRLF line endings, whatever the file had", async () => {
    await post({
      _intent: "create-from-csv",
      fileContent: "email,name,product\na@example.com,A,Plate\n",
      delayDays: "0",
    });

    const [, content] = importReviewRequestsFromCsv.mock.calls[0];
    expect(content).toContain("\r\n");
  });

  it("refuses an empty file", async () => {
    const result = await post({ _intent: "create-from-csv", fileContent: "", delayDays: "3" });

    expect(result).toMatchObject({ ok: false });
    expect(importReviewRequestsFromCsv).not.toHaveBeenCalled();
  });

  it("returns the import result so the screen can report what happened per row", async () => {
    const result = (await post({
      _intent: "create-from-csv",
      fileContent: "email,name,product\na@example.com,A,Plate\n",
      delayDays: "0",
    })) as { csvResult?: { created: number; skippedDuplicates: number } };

    expect(result.csvResult).toMatchObject({ created: 3, skippedDuplicates: 1 });
  });
});

describe("editing one request", () => {
  it("passes the customer, product, order number, delay and message", async () => {
    const result = await post({
      _intent: "edit",
      requestId: "req_1",
      customer: "Amelia Hartley||amelia@example.com",
      productId: "prod_1",
      orderNumber: "1091",
      delayDays: "7",
      customMessage: "Hope the plates arrived safely.",
    });

    expect(result).toMatchObject({ ok: true });
    const [storeId, requestId, patch] = reviewRequestService.updateRequest.mock.calls[0];
    expect(storeId).toBe("store_1");
    expect(requestId).toBe("req_1");
    expect(patch).toMatchObject({
      name: "Amelia Hartley",
      email: "amelia@example.com",
      productId: "prod_1",
      delayDays: 7,
      customMessage: "Hope the plates arrived safely.",
    });
  });

  it("refuses an edit with no customer", async () => {
    const result = await post({
      _intent: "edit",
      requestId: "req_1",
      customer: "||",
      productId: "prod_1",
      delayDays: "7",
    });

    expect(result).toMatchObject({ ok: false });
    expect(reviewRequestService.updateRequest).not.toHaveBeenCalled();
  });
});

describe("the single-request lifecycle actions", () => {
  it("reschedules with the store id, the request id and the delay", async () => {
    const result = await post({ _intent: "reschedule", requestId: "req_1", delayDays: "14" });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.rescheduleRequest).toHaveBeenCalledWith("store_1", "req_1", 14);
  });

  it("resends", async () => {
    const result = await post({ _intent: "resend", requestId: "req_1" });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.resendRequest).toHaveBeenCalledWith("store_1", "req_1");
  });

  it("cancels", async () => {
    const result = await post({ _intent: "cancel", requestId: "req_1" });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.cancelRequest).toHaveBeenCalledWith("store_1", "req_1");
  });

  it("deletes", async () => {
    const result = await post({ _intent: "delete", requestId: "req_1" });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.deleteRequest).toHaveBeenCalledWith("store_1", "req_1");
  });

  it.each(["reschedule", "resend", "cancel", "delete"])("refuses %s with no request id", async (intent) => {
    const result = await post({ _intent: intent, requestId: "", delayDays: "3" });

    expect(result).toMatchObject({ ok: false });
  });

  // Every one of these is scoped by store id on the way in, so a request id from another
  // store cannot be acted on by guessing it.
  it.each([
    ["reschedule", () => reviewRequestService.rescheduleRequest],
    ["resend", () => reviewRequestService.resendRequest],
    ["cancel", () => reviewRequestService.cancelRequest],
    ["delete", () => reviewRequestService.deleteRequest],
  ])("scopes %s to the session's own store", async (intent, spy) => {
    await post({ _intent: intent, requestId: "req_1", delayDays: "3" });

    expect(spy().mock.calls[0][0]).toBe("store_1");
  });
});

describe("the bulk actions", () => {
  // The field is read with getAll. A screen that joined the ids into one string would post a
  // single request id of "req_1,req_2" and silently do nothing, so this pins the repeated form.
  it("cancels every id posted as a repeated field", async () => {
    const result = await post({ _intent: "bulkCancel", requestIds: ["req_1", "req_2", "req_3"] });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.cancelRequest).toHaveBeenCalledTimes(3);
    expect(reviewRequestService.cancelRequest.mock.calls.map((call) => call[1])).toEqual([
      "req_1",
      "req_2",
      "req_3",
    ]);
  });

  it("sends every id posted as a repeated field", async () => {
    const result = await post({ _intent: "bulkSend", requestIds: ["req_1", "req_2"] });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.resendRequest).toHaveBeenCalledTimes(2);
  });

  it("refuses an empty selection", async () => {
    const result = await post({ _intent: "bulkCancel", requestIds: [] });

    expect(result).toMatchObject({ ok: false });
    expect(reviewRequestService.cancelRequest).not.toHaveBeenCalled();
  });

  // One row failing its own guard — an already-completed request in the selection — must not
  // abort the rest of the batch. The action loops the single-row call for exactly this reason.
  it("carries on past a row the service rejects, and reports the split", async () => {
    reviewRequestService.cancelRequest
      .mockRejectedValueOnce(new Error("Already completed"))
      .mockResolvedValueOnce({ id: "req_2" });

    const result = await post({ _intent: "bulkCancel", requestIds: ["req_1", "req_2"] });

    expect(result).toMatchObject({ ok: true });
    expect(reviewRequestService.cancelRequest).toHaveBeenCalledTimes(2);
  });

  it("reports failure when every row was rejected", async () => {
    reviewRequestService.cancelRequest.mockRejectedValue(new Error("Already completed"));

    const result = await post({ _intent: "bulkCancel", requestIds: ["req_1", "req_2"] });

    expect(result).toMatchObject({ ok: false });
  });
});

describe("the action's own edges", () => {
  it("rejects an intent it does not handle rather than doing something arbitrary", async () => {
    const result = await post({ _intent: "definitely-not-an-intent", requestId: "req_1" });

    expect(result).toMatchObject({ ok: false });
  });

  it("turns a thrown service error into a reported failure, not a crash", async () => {
    reviewRequestService.resendRequest.mockRejectedValueOnce(new Error("Resend already queued"));

    const result = await post({ _intent: "resend", requestId: "req_1" });

    expect(result).toMatchObject({ ok: false, error: "Resend already queued" });
  });

  it("carries the intent back on every reply, so a screen can tell which action answered", async () => {
    const ok = (await post({ _intent: "resend", requestId: "req_1" })) as { intent?: string };
    const bad = (await post({ _intent: "resend", requestId: "" })) as { intent?: string };

    expect(ok.intent).toBe("resend");
    expect(bad.intent).toBe("resend");
  });
});
