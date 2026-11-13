// The contract between the Customer Questions screen and its action — see
// app.reviews.actionContract.test.ts for why these exist. Each intent is posted to the
// route's real `action` export with the question service replaced by spies.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/auth-dedupe.server", () => ({
  authenticateAdminDeduped: vi.fn(async () => ({ session: { shop: "store.myshopify.com" }, admin: {} })),
}));

vi.mock("../services/store.server", () => ({
  getOrCreateStore: vi.fn(async () => ({ id: "store_1" })),
}));

const questions = {
  answerQuestion: vi.fn(async () => ({})),
  publishQuestion: vi.fn(async () => ({})),
  hideQuestion: vi.fn(async () => ({})),
  deleteQuestion: vi.fn(async () => ({})),
  getStoreQuestions: vi.fn(),
  getQuestionStatusCounts: vi.fn(),
};
vi.mock("../services/question.server", async (importOriginal) => {
  // Keep every real export name present (the route imports more than the four mutations),
  // replacing only what the action calls.
  const original = await importOriginal<Record<string, unknown>>();
  const stubbed = Object.fromEntries(Object.keys(original).map((name) => [name, vi.fn()]));
  return { ...stubbed, ...questions };
});

const { action } = await import("./app.questions");

function post(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  const request = new Request("https://example.com/app/questions", { method: "POST", body: formData });
  return action({ request, params: {}, context: {} } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("app.questions action", () => {
  it("answer: reads questionId and answer", async () => {
    const result = await post({ _intent: "answer", questionId: "q_1", answer: "Yes, it is machine washable." });

    expect(questions.answerQuestion).toHaveBeenCalledWith("store_1", "q_1", "Yes, it is machine washable.");
    expect(result).toEqual({ ok: true, message: "Answer saved and published." });
  });

  it("publish: reads questionId", async () => {
    const result = await post({ _intent: "publish", questionId: "q_1" });

    expect(questions.publishQuestion).toHaveBeenCalledWith("store_1", "q_1");
    expect(result).toEqual({ ok: true, message: "Question published." });
  });

  it("hide: forwards hideReason to the service untouched, for the service to validate", async () => {
    const result = await post({ _intent: "hide", questionId: "q_1", hideReason: "spam" });

    expect(questions.hideQuestion).toHaveBeenCalledWith("store_1", "q_1", "spam");
    expect(result).toEqual({ ok: true, message: "Question hidden." });
  });

  it("delete: reads questionId", async () => {
    const result = await post({ _intent: "delete", questionId: "q_1" });

    expect(questions.deleteQuestion).toHaveBeenCalledWith("store_1", "q_1");
    expect(result).toEqual({ ok: true, message: "Question deleted." });
  });

  it.each(["answer", "publish", "hide", "delete"])("%s: refuses a request with no questionId and calls nothing", async (intent) => {
    expect(await post({ _intent: intent })).toEqual({ ok: false, error: "Missing question id." });
    for (const spy of Object.values(questions)) expect(spy).not.toHaveBeenCalled();
  });

  it("rejects an intent it does not know", async () => {
    expect(await post({ _intent: "pin", questionId: "q_1" })).toEqual({ ok: false, error: "Unknown action." });
  });

  it("turns a service error into a failed result carrying the service's own message", async () => {
    questions.answerQuestion.mockRejectedValueOnce(new Error("Question not found."));

    expect(await post({ _intent: "answer", questionId: "q_missing", answer: "x" })).toEqual({
      ok: false,
      error: "Question not found.",
    });
  });
});
