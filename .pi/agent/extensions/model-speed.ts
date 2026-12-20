import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";

type Model = { provider: string; id: string };
type Speed = "off" | "on" | "ultra";
const labels = { off: "Standard", on: "⚡ Fast", ultra: "⚡⚡ Ultra" };
const fastModels = new Set([
  "gpt-5.4", "gpt-5.5", "gpt-5.6", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna",
  "gpt-6-astra", "gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol",
]);

function supported(model: Model | undefined): model is Model {
  return !!model && (model.provider === "openai-codex" || model.provider === "openai") && fastModels.has(model.id);
}

function supportsUltra(model: Model) {
  return model.id === "gpt-6.2-astra" || model.id === "gpt-6.2-sol";
}

export default function modelSpeed(pi: ExtensionAPI) {
  const directory = join(getAgentDir(), "model-speed");
  const pathFor = (model: Model) => join(directory, `${model.provider}-${model.id}.txt`);
  const speeds = new Map<string, Speed>();

  function current(model: Model): Speed {
    const path = pathFor(model);
    const cached = speeds.get(path);
    if (cached) return cached;
    // Preserve the previous Codex defaults without opting API-key users into Ultrafast.
    const fallback = supportsUltra(model) ? (model.provider === "openai-codex" ? "ultra" : "off") : "on";
    const value = existsSync(path) ? readFileSync(path, "utf8").trim() : fallback;
    const speed = value === "ultra" && supportsUltra(model) ? "ultra" : value === "on" ? "on" : "off";
    speeds.set(path, speed);
    return speed;
  }

  function save(model: Model, speed: Speed) {
    mkdirSync(directory, { recursive: true });
    const path = pathFor(model);
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, `${speed}\n`, { mode: 0o600 });
    renameSync(temp, path);
    speeds.set(path, speed);
  }

  function refresh(ctx: ExtensionContext, model = ctx.model) {
    if (ctx.hasUI) ctx.ui.setStatus("model-speed", supported(model) ? labels[current(model)] : undefined);
  }

  pi.registerFlag("fast", { type: "boolean", description: "Select Fast for the starting model" });
  pi.registerCommand("fast", {
    description: "Cycle speed for this model or choose /fast off, on, ultra",
    getArgumentCompletions: prefix => ["off", "on", "ultra", "toggle"]
      .filter(value => value.startsWith(prefix.trim().toLowerCase()))
      .map(value => ({ value, label: value })),
    async handler(args, ctx) {
      const model = ctx.model;
      if (!supported(model)) return ctx.ui.notify("Speed controls are unavailable for this model.", "warning");
      const input = args.trim().toLowerCase();
      const previous = current(model);
      let speed: Speed;
      if (!input) speed = previous === "off" ? "on" : previous === "on" && supportsUltra(model) ? "ultra" : "off";
      else if (input === "toggle") speed = previous === "off" ? "on" : "off";
      else if (input === "ultra" && !supportsUltra(model)) {
        speed = "on";
        ctx.ui.notify(`${model.id} does not support Ultra. Using Fast.`, "warning");
      } else if (input === "off" || input === "on" || input === "ultra") speed = input;
      else return ctx.ui.notify("Usage: /fast [off|on|ultra|toggle]", "warning");
      save(model, speed);
      refresh(ctx);
      ctx.ui.notify(`${model.id}: ${labels[speed]}`, "info");
    },
  });

  pi.on("session_start", async (_, ctx) => {
    if (pi.getFlag("fast") === true && supported(ctx.model)) save(ctx.model, "on");
    refresh(ctx);
  });
  pi.on("model_select", async (event, ctx) => refresh(ctx, event.model));
  pi.on("session_shutdown", async (_, ctx) => {
    if (ctx.hasUI) ctx.ui.setStatus("model-speed", undefined);
  });
  pi.on("before_provider_request", ({ payload }, ctx) => {
    if (!supported(ctx.model) || !payload || typeof payload !== "object" || Array.isArray(payload)) return;
    if ("model" in payload && payload.model !== ctx.model.id) return;
    const speed = current(ctx.model);
    if (speed === "off") return;
    return { ...payload, service_tier: speed === "ultra" ? "ultrafast" : "priority" };
  });
}
