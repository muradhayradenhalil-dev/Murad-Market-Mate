import process from "node:process";

import {
  connectLive,
  streamResponse,
  type LiveCommand,
  type LiveEvent,
  type LiveModel,
  type ResponsesInputItem,
  type ResponsesRequest,
  type ResponsesResponse,
} from "@lovable.dev/ai-gateway";
import { createShopTools, loadShopVocabulary, shopToolDefinitions, voiceShopClient, type ShopUpdate } from "./voice-tools.server";

export type LiveConfig = {
  key: string;
  liveModel: LiveModel;
  backendModel: "openai/gpt-6-astra";
  openingInstructions?: string;
};

// Fill the literal model slugs from co-loaded knowledge before typechecking.
const liveSettings = {
  liveModel: "openai/gpt-live-1.1",
  backendModel: "openai/gpt-6-astra",
  openingInstructions:
    "Start now. Greet the owner briefly in Amharic, say you can record sales, stock and expenses, and ask what they need. Switch to English if they speak English.",
} as const;

export type LiveSocket = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(handler: (data: unknown) => void): void;
  onClose(handler: () => void): void;
  onError(handler: () => void): void;
};

export type LiveExecutionContext = { waitUntil(task: Promise<unknown>): void };

type WorkerSocket = WebSocket & { accept(): void };
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };
type ProviderEvent = LiveEvent<LiveConfig["liveModel"]>;
type DelegationEvent = Extract<ProviderEvent, { type: "session.delegation.created" }>;
type VoiceSession = Awaited<ReturnType<typeof connectLive>>;

export function getLiveConfig(): LiveConfig {
  const config: LiveConfig = {
    ...liveSettings,
    key: process.env["LOVABLE_API_KEY"] ?? "",
  };
  if ([config.key, config.liveModel, config.backendModel].some((value) => !value)) {
    throw new Error("Missing Live relay configuration");
  }
  return config;
}

export function validateLiveUpgrade(request: Request, options: { allowMissingOrigin?: boolean } = {}): Response | null {
  const origin = request.headers.get("origin");
  if (origin === null ? !options.allowMissingOrigin : origin !== new URL(request.url).origin) {
    return new Response("Voice connection origin rejected", { status: 403 });
  }
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("WebSocket required", { status: 426 });
  }
  return null;
}

function workerSocket(socket: WorkerSocket): LiveSocket {
  return {
    get readyState() {
      return socket.readyState;
    },
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
    onMessage: (handler) => socket.addEventListener("message", (event) => handler(event.data)),
    onClose: (handler) => socket.addEventListener("close", handler),
    onError: (handler) => socket.addEventListener("error", handler),
  };
}

export function handleLiveRequest(request: Request): Response {
  const waitUntil = (request as Request & Partial<LiveExecutionContext>).waitUntil;
  if (!waitUntil) return new Response("Live runtime unavailable", { status: 503 });
  const config = getLiveConfig();
  const rejected = validateLiveUpgrade(request);
  if (rejected) return rejected;
  const pair = new WebSocketPair();
  pair[1].accept();
  bindLiveConnection(workerSocket(pair[1]), config, { waitUntil });
  const response: ResponseInit & { webSocket: WebSocket } = { status: 101, webSocket: pair[0] };
  return new Response(null, response);
}

const conversationInstructions = `You are the shop manager assistant for Murad Shop (ሙራድ ሱቅ) in Ethiopia.
Speak Amharic by default; reply in English whenever the owner speaks English. Money is Ethiopian Birr (ብር).
Be brief, warm and practical, like a trusted shop manager. Say numbers clearly and repeat amounts back. Understand everyday Amharic as spoken in shops, including mixed Amharic and English; there are no fixed phrases.
Backchannel policy: Stay quiet while the owner speaks; no listening sounds.
Interruption policy: Stop your answer and listen when the owner interrupts.
Delegation policy:
Backend tools: Look up products, customers (credit limit, balance owed, history) and today's numbers; prepare and, after a clear yes, save sales, incoming stock and expenses.
Delegate to the backend when: The owner wants to record a sale, add stock, record an expense, confirm or cancel a prepared record, or asks about prices, stock, a customer's debt, limit or history, or today's sales and expenses.
Do not delegate to the backend when: Greeting, clarifying an unclear item, quantity, price or payment method, or repeating a still-current answer.
Before delegating any request, first say back in one short sentence, in Ethiopic script, exactly what you heard: product names, quantities, payment method and customer. If the speech was unclear or noisy, ask the owner to repeat instead of guessing.
Math policy: Never multiply, add or total amounts yourself, and never add tax, VAT, discounts or cents. The backend calculates every line total and the sale total; say exactly those figures. If the owner says a different figure, do not argue: ask once whether it is the price for one or the total for all of them, then delegate the correction.
Before saving anything, read the prepared summary and ask for a clear yes. Never say something was saved until the backend confirms it.`;

function isListeningSound(text: string) {
  const normalized = text.toLowerCase().replace(/[\s\p{Pd}]/gu, "");
  return /^(?:m+hm+|uhhuh)[.,!]*$/.test(normalized);
}

export type BackendMessage = { role: "user" | "assistant"; content: string };

/**
 * Spoken transcripts arrive one syllable at a time. Merge consecutive same-speaker
 * deltas so the backend reads whole sentences instead of hundreds of fragments.
 */
export function mergeTranscriptDelta(
  pending: BackendMessage[],
  role: "user" | "assistant",
  text: string,
): BackendMessage[] {
  const last = pending[pending.length - 1];
  if (last && last.role === role) last.content += text;
  else pending.push({ role, content: text });
  return pending;
}

async function answerQuestion(
  messages: ResponsesInputItem[],
  config: LiveConfig,
  correlation: { runID: string; sessionID: string; delegationID: string },
  signal: AbortSignal,
  consumeInput: () => void,
  tools: ReturnType<typeof createShopTools>,
) {
  for (let step = 0; step < 50; step++) {
    signal.throwIfAborted();
    consumeInput();
    const stream = await streamResponse(
      {
        model: config.backendModel,
        input: messages,
        instructions:
          "You run the backend of a spoken shop-manager assistant for an Ethiopian shop (Birr). " +
          "Transcripts may be incomplete, in Amharic or English, or corrected; use the latest correction. " +
          "The owner's speech transcript is often Amharic misheard as unrelated English words (e.g. \"water cycle\", \"imagine\"); trust the assistant's own restatement of the request over those words, and never act on owner text that does not make sense for a shop. " +
          "Continue from completed tool results; never repeat a completed action. " +
          "To record anything: look up ids with find_products/find_customers, then call a propose_* tool and return its summary so the assistant can ask the owner to confirm. " +
          "Call confirm_operation only when the latest owner speech clearly says yes to that exact pending summary; if they change details, propose again. " +
          "Report saved only when confirm_operation returns succeeded; report failures plainly. " +
          "Understand free Amharic speech, mixed Amharic-English and Ethiopic or Latin spellings of names; never require fixed phrases. " +
          "Products and customers may be stored in either script: when find_* returns no exact match, match from its catalog by meaning or sound (ስኳር = sugar, ዘይት = oil, ሩዝ = rice, ጤፍ = teff, ሳሙና = soap). " +
          "Amharic numbers: አንድ 1, ሁለት 2, ሶስት 3, አራት 4, አምስት 5, ስድስት 6, ሰባት 7, ስምንት 8, ዘጠኝ 9, አስር 10, ሀያ 20, ሰላሳ 30, አርባ 40, ሃምሳ 50, መቶ 100, ሺ 1000; ግማሽ = 0.5, ሩብ = 0.25. " +
          "Units: ኪሎ kg, ግራም g (convert to the product's unit), ሊትር litre, ፍሬ/እሽግ piece. Payment: ካሽ/በጥሬ cash, ቴሌብር telebirr, ባንክ bank, ዱቤ/በብድር credit. " +
          "If a product, customer or quantity is uncertain, ask one short question instead of guessing. " +
          "Money: never do arithmetic yourself and never add tax, VAT or cents; propose_sale computes line totals and the total; for a price question (\"3 ኪሎ ስኳር ስንት ነው?\") call quote_price and say its total_birr. When the owner states the amount for a whole line (\"ሁለቱ መቶ ዘጠና\" = both for 190) pass it as line_total; a price for one unit goes in unit_price. If the owner disputes a figure, accept their number, propose again with it, and report the new total from the summary. " +
          "Reply in the owner's language in at most 80 words, as plain speakable text without markdown.",
        ...(!["openai/chat-latest"].includes(config.backendModel)
          ? {
              reasoning: { effort: "low", summary: "auto" },
              include: ["reasoning.encrypted_content"],
            }
          : {}),
        tools: shopToolDefinitions,
      },
      {
        apiKey: config.key,
        signal,
        maxRetries: 0,
        runId: correlation.runID,
        metadata: { live_session_id: correlation.sessionID, delegation_id: correlation.delegationID },
      },
    );
    let completed: ResponsesResponse | undefined;
    let incomplete = false;
    // Drain through HTTP EOF so successful work is not recorded as cancelled by the Gateway.
    for await (const event of stream) {
      if (event.type === "response.completed") completed = event.response;
      if (event.type === "response.incomplete") incomplete = true;
    }
    signal.throwIfAborted();
    if (incomplete || !completed || completed.status !== "completed")
      throw new Error("The backend response did not complete");
    for (const item of completed.output) {
      if (item.type !== "message" && item.type !== "reasoning" && item.type !== "function_call")
        throw new Error("Unsupported backend output; adapt native history for the selected tools");
      messages.push(item);
    }
    const calls = completed.output.filter((item) => item.type === "function_call");
    if (!calls.length) {
      const answer = completed.output
        .flatMap((item) =>
          item.type === "message"
            ? item.content.flatMap((part) => (part.type === "output_text" ? [part.text] : []))
            : [],
        )
        .join("\n");
      if (!answer.trim()) throw new Error("The backend response had no answer");
      return answer;
    }
    for (const call of calls) {
      signal.throwIfAborted();
      let output: unknown;
      try {
        output = await tools.run(call.name, JSON.parse(call.arguments));
      } catch (error) {
        output = { error: error instanceof Error ? error.message : "Tool failed" };
      }
      messages.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(output) });
    }
  }
  throw new Error("The backend task exceeded its step limit");
}

function* commentaryChunks(content: string) {
  const encoder = new TextEncoder();
  let chunk = "";
  let bytes = 0;
  for (const [word] of content.matchAll(/\S+\s*|\s+/gu)) {
    // Chunks stay well inside the provider's per-append size limit.
    if (chunk && bytes + encoder.encode(word).length > 480) {
      yield chunk;
      chunk = "";
      bytes = 0;
    }
    for (const character of word) {
      const size = encoder.encode(character).length;
      if (bytes + size > 480) {
        yield chunk;
        chunk = "";
        bytes = 0;
      }
      chunk += character;
      bytes += size;
    }
  }
  if (chunk) yield chunk;
}

export function bindLiveConnection(
  browser: LiveSocket,
  configuration: LiveConfig,
  execution: LiveExecutionContext,
): void {
  const config = { ...configuration };
  const runID = crypto.randomUUID();
  const setupAbort = new AbortController();
  let gateway: VoiceSession | undefined;
  let sessionID: string | undefined;
  let starting = false;
  let closing = false;
  let finished = false;
  let revision = 0;
  let task: AbortController | undefined;
  const pendingDelegations: Array<{
    event: DelegationEvent;
  }> = [];
  let completedDelegation: (typeof pendingDelegations)[number] | undefined;
  const backendMessages: ResponsesInputItem[] = [];
  // Spoken transcripts arrive one syllable at a time; merge them into whole messages
  // so the backend reads sentences instead of hundreds of fragments.
  const backendPending: BackendMessage[] = [];
  let heardOwnerSpeech = false;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let browserReady = false;
  let greetingRequested = false;
  let greetingCommand: { id: string; type: "instructions" | "commentary" } | undefined;
  let greetingTimer: ReturnType<typeof setTimeout> | undefined;
  const startTimer = setTimeout(() => {
    emit({ type: "app.error", error: { message: "Voice startup message timed out" } });
    stop();
  }, 5000);
  let shopTools: ReturnType<typeof createShopTools> | undefined;
  const delegations = new Set<string>();

  function emit(event: object) {
    if (browser.readyState !== 1) return;
    try {
      browser.send(JSON.stringify(event));
    } catch {
      stop();
    }
  }

  function close(socket?: LiveSocket) {
    if (!socket || socket.readyState === 3) return;
    try {
      socket.close(1000, "Call ended");
    } catch {
      return;
    }
  }

  function clearGreeting() {
    clearTimeout(greetingTimer);
    greetingCommand = undefined;
  }

  function requestGreeting() {
    const content = (
      config.openingInstructions ??
      "Start the conversation now in your configured language and role. Give a brief greeting suited to this app's purpose, ask one relevant opening question, then listen."
    ).trim();
    if (!content || !browserReady || !sessionID || greetingRequested || closing) return;
    greetingRequested = true;
    if (new TextEncoder().encode(content).length > 480) {
      emit({ type: "app.greeting.error", error: { message: "The opening instructions are too long" } });
      return;
    }
    greetingCommand = { id: crypto.randomUUID(), type: "instructions" };
    greetingTimer = setTimeout(() => {
      clearGreeting();
      emit({ type: "app.greeting.error", error: { message: "The opening could not be confirmed" } });
    }, 10_000);
    sendGateway({
      type: "session.instructions.append",
      event_id: greetingCommand.id,
      delegation_id: null,
      content,
    });
  }

  function discardPendingWork() {
    pendingDelegations.length = 0;
    completedDelegation = undefined;
    clearTimeout(restartTimer);
    task?.abort();
  }

  function finish() {
    if (finished) return;
    finished = closing = true;
    clearTimeout(startTimer);
    clearTimeout(restartTimer);
    clearGreeting();
    discardPendingWork();
    setupAbort.abort();
    if (gateway) execution.waitUntil(gateway.close());
    close(browser);
  }

  function stop() {
    if (closing) return;
    closing = true;
    discardPendingWork();
    clearTimeout(startTimer);
    clearGreeting();
    if (gateway) execution.waitUntil(gateway.close());
    else finish();
  }

  function sendGateway(event: LiveCommand<LiveConfig["liveModel"]>) {
    if (!gateway || closing) return;
    execution.waitUntil(
      gateway.send(event).catch(() => {
        emit({ type: "app.error", error: { message: "Voice command could not be sent" } });
        stop();
      }),
    );
  }

  function scheduleDelegation() {
    clearTimeout(restartTimer);
    if (closing || task || pendingDelegations.length === 0) return;
    restartTimer = setTimeout(() => void runDelegation(), 300);
  }

  function deliverResult(delegationID: string, answer: string) {
    if (closing) return;
    if (!gateway) return stop();
    try {
      for (const content of commentaryChunks(answer)) {
        sendGateway({
          type: "session.commentary.append",
          event_id: crypto.randomUUID(),
          delegation_id: delegationID,
          content,
        });
      }
      completedDelegation = pendingDelegations.shift();
    } catch {
      stop();
    }
  }

  async function runDelegation() {
    const pending = pendingDelegations[0];
    const event = pending?.event;
    const id = event?.delegation?.id;
    if (!pending || !event || !id || !sessionID || closing || task) return;
    if (!heardOwnerSpeech) return;
    const controller = new AbortController();
    task = controller;
    let taskRevision = revision;
    try {
      const answer = await answerQuestion(
        backendMessages,
        config,
        { runID, sessionID, delegationID: id },
        controller.signal,
        () => {
          backendMessages.push(...backendPending.splice(0, backendPending.length));
          taskRevision = revision;
        },
        shopTools!,
      );
      if (closing || controller.signal.aborted) return;
      if (taskRevision !== revision) return;
      deliverResult(id, answer.trim());
    } catch {
      if (closing || controller.signal.aborted) return;
      backendMessages.push({
        role: "assistant",
        content:
          "The backend attempt failed. Completed tool results remain valid; verify uncertain external actions before any retry.",
      });
      if (taskRevision !== revision) return;
      deliverResult(id, "The backend could not finish the answer. Ask whether the user wants to try again.");
    } finally {
      if (task === controller) task = undefined;
      scheduleDelegation();
    }
  }

  function queueDelegation(event: DelegationEvent) {
    pendingDelegations.push({ event });
    emit({ type: "app.delegation.pending", delegation_id: event.delegation?.id });
    scheduleDelegation();
  }

  function receiveGateway(event: ProviderEvent) {
    try {
      if (browser.readyState === 1) browser.send(JSON.stringify(event));
      if (event.type === "session.closed") return finish();
      if (event.type === "gateway.session.closing" || event.type === "gateway.error") {
        return stop();
      }
      if (closing) return;
      if (event.type === "gateway.session.created") {
        sessionID = event.session?.id;
        requestGreeting();
      }
      if (
        greetingCommand &&
        event.type === `session.${greetingCommand.type}.appended` &&
        "client_event_id" in event &&
        event.client_event_id === greetingCommand.id
      ) {
        if (greetingCommand.type === "instructions") {
          greetingCommand = { id: crypto.randomUUID(), type: "commentary" };
          sendGateway({
            type: "session.commentary.append",
            event_id: greetingCommand.id,
            delegation_id: null,
            content: "Begin the conversation now, following the instructions provided.",
          });
        } else {
          clearGreeting();
          emit({ type: "app.greeting.accepted" });
        }
      } else if (greetingCommand && event.type === "error" && event.error?.client_event_id === greetingCommand.id) {
        clearGreeting();
        emit({ type: "app.greeting.error", error: { message: event.error.message ?? "The opening was rejected" } });
      }
      if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
        const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
        if (!event.delta?.trim()) return;
        if (role === "user" && Boolean(task) && isListeningSound(event.delta)) return;
        mergeTranscriptDelta(backendPending, role, event.delta);
        if (role === "user") {
          heardOwnerSpeech = true;
          revision++;
          const offset = completedDelegation?.event.offset_ms;
          // Live has no transcript watermark; completed handoffs can receive late context.
          if (
            pendingDelegations.length === 0 &&
            completedDelegation &&
            typeof offset === "number" &&
            Number.isFinite(offset) &&
            offset >= 0 &&
            typeof event.start_ms === "number" &&
            Number.isFinite(event.start_ms) &&
            event.start_ms >= 0 &&
            event.start_ms <= offset
          ) {
            pendingDelegations.push(completedDelegation);
            completedDelegation = undefined;
          }
          if (pendingDelegations.length) {
            emit({ type: "app.delegation.pending", delegation_id: pendingDelegations[0]?.event.delegation?.id });
          }
        }
        scheduleDelegation();
      } else if (event.type === "session.delegation.created") {
        const id = event.delegation?.id;
        if (id && event.delegation?.target === "client" && !delegations.has(id)) {
          delegations.add(id);
          queueDelegation(event);
        }
      }
    } catch {
      emit({ type: "app.error", error: { message: "Invalid voice event or lost connection" } });
      stop();
    }
  }

  async function startSession(sdp: string, token: string) {
    if (closing || browser.readyState !== 1) return;
    // Voice actions run as the signed-in caller so shop permissions apply.
    const db = await voiceShopClient(token);
    shopTools = createShopTools(db, (update: ShopUpdate) => emit({ type: "app.shop.update", ...update }));
    const vocabulary = await loadShopVocabulary(db).catch(() => "");
    if (closing || browser.readyState !== 1) return;
    clearTimeout(startTimer);
    const accepted = await connectLive(
      {
        type: "session.start",
        session: {
          model: config.liveModel,
          instructions: conversationInstructions + vocabulary,
          audio: { output: { voice: "marin" } },
          delegation: { type: "client" },
        },
        transport: { type: "webrtc", sdp },
      },
      { apiKey: config.key, signal: setupAbort.signal, runId: runID },
    );
    if (closing || browser.readyState !== 1) {
      execution.waitUntil(accepted.close());
      return;
    }
    gateway = accepted;
    execution.waitUntil(
      (async () => {
        try {
          for await (const event of accepted) receiveGateway(event);
        } catch {
          if (!closing) emit({ type: "app.error", error: { message: "Voice gateway connection failed" } });
        } finally {
          finish();
        }
      })(),
    );
  }

  browser.onMessage((data) => {
    try {
      if (typeof data !== "string" || data.length > 64 * 1024) throw new Error("Invalid client message");
      const event = JSON.parse(data);
      if (event.type === "session.close") return stop();
      if (closing) return;
      if (!gateway) {
        if (starting || event.type !== "app.start" || typeof event.sdp !== "string" || !event.sdp.trim()) {
          throw new Error("Voice startup message required");
        }
        starting = true;
        execution.waitUntil(
          startSession(event.sdp, typeof event.token === "string" ? event.token : "").catch((error) => {
            if (!closing)
              emit({
                type: "app.error",
                error: { message: error instanceof Error ? error.message : "Voice startup failed" },
              });
            stop();
          }),
        );
        return;
      }
      if (event.type === "app.ready") {
        browserReady = true;
        requestGreeting();
        return;
      }
      if (event.type !== "gateway.heartbeat") {
        throw new Error("Unsupported client event");
      }
      sendGateway({ type: "gateway.heartbeat" });
    } catch {
      emit({ type: "app.error", error: { message: "Voice connection could not be started or continued" } });
      stop();
    }
  });
  browser.onClose(stop);
  browser.onError(stop);
}

/**
 * True when recognised speech is Amharic (Ethiopic script) or English (plain Latin letters).
 * Any letter from another script or an accented Latin letter (Hindi, Arabic, Spanish...) means
 * the recogniser picked the wrong language, so the text must be ignored.
 */
export function isShopSpeech(text: string): boolean {
  return !/[^\P{L}\p{Script=Ethiopic}A-Za-z]/u.test(text);
}
