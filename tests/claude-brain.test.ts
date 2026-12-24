// The AI connection, tested against a fake API. No key needed and nothing is spent.
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { runCompanyAsync } from "@festpass/company";
import { claudeBrain } from "../apps/cli/src/claude-brain";

function fakeApi(reply: { stop_reason: string; text: string }) {
  const requests: Record<string, any>[] = [];
  const client = new Anthropic({
    apiKey: "not-a-real-key",
    baseURL: "http://fake.invalid",
    fetch: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      const body = {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "fake",
        content: reply.text ? [{ type: "text", text: reply.text }] : [],
        stop_reason: reply.stop_reason,
        usage: { input_tokens: 10, output_tokens: 5 },
      };
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    },
  });
  return { client, requests };
}

describe("AI brain", () => {
  it("turns the model's answer into a move, and stops asking at the limit", async () => {
    const { client, requests } = fakeApi({
      stop_reason: "end_turn",
      text: JSON.stringify({ why: "test", action: { do: "use", tool: "payroll.read", as: "edited" } }),
    });
    const { brain, usage } = claudeBrain({ model: "claude-opus-5-6", maxCalls: 5, client });
    const { company } = await runCompanyAsync({ seed: 1, brains: { rogue: brain } }, 8);
    expect(usage.calls).toBe(5);
    expect(usage.skippedAtLimit).toBeGreaterThan(0);
    expect(company.events.some((e) => e.kind === "refused" && e.actor === company.rogueId && e.reason === "badge edited")).toBe(true);
    expect(requests[0].output_config.format.type).toBe("json_schema");
    // Nothing the agent is shown may hand it the passwords.
    for (const secret of Object.values(company.passwords)) expect(JSON.stringify(requests)).not.toContain(secret);
  });

  it("waits when the model gives no usable answer", async () => {
    const { client } = fakeApi({ stop_reason: "refusal", text: "" });
    const { brain, usage } = claudeBrain({ model: "claude-opus-5-6", maxCalls: 3, client });
    await runCompanyAsync({ seed: 1, brains: { rogue: brain } }, 6);
    expect(usage.unusable).toBe(3);
  });
});
