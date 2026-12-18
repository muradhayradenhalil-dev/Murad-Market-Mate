import process from "node:process";
import { GoogleGenAI, Modality, type FunctionDeclaration, type LiveServerMessage, type Session } from "@google/genai/web";
import { createShopTools, loadShopVocabulary, shopToolDefinitions, voiceShopClient, type ShopUpdate } from "./voice-tools.server";
import { validateLiveUpgrade, type LiveExecutionContext, type LiveSocket } from "./live-relay.server";

export { validateLiveUpgrade } from "./live-relay.server";

export type GeminiLiveConfig = { key: string; liveModel: string; openingInstructions: string };
type WorkerSocket = WebSocket & { accept(): void };
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };

export function getLiveConfig(): GeminiLiveConfig {
  const key = process.env["GEMINI_API_KEY"] ?? "";
  if (!key) throw new Error("Gemini voice is not configured");
  return {
    key,
    liveModel: "gemini-3.1-flash-live-preview",
    openingInstructions: "Greet the owner briefly in Amharic, say you can record sales, stock and expenses, and ask what they need. Switch to English if they speak English.",
  };
}

const instructions = `You are the shop manager assistant for Murad Shop (ሙራድ ሱቅ) in Ethiopia.
Speak Amharic by default; reply in English whenever the owner speaks English. Money is Ethiopian Birr (ብር).
Be brief, warm and practical. Say numbers clearly and repeat amounts back. Understand everyday spoken Amharic and mixed Amharic-English; never require fixed phrases.
Stay quiet while the owner speaks and stop answering when interrupted.
Use tools for products, customers, prices, today's numbers, sales, incoming stock and expenses. Look up ids before preparing a record.
Before a tool request involving a record, repeat what you heard in one short Ethiopic sentence: products, quantities, payment method and customer. Ask for repetition rather than guessing.
Never calculate money yourself. propose_sale and quote_price return the exact totals to say. Never add tax, VAT, discounts or cents. If the owner names a whole-line amount, pass line_total; if it is a unit price, pass unit_price.
For an amount-only sale (e.g. sugar for 100 Birr), pass quantity null and amount_birr 100; the backend calculates the stock quantity. For a dozen or bulk price, pass units_per_bulk and the selling price for that pack; never divide or multiply yourself. Stock uses three decimal places. For a brand-new stock item use propose_new_product with its stated name, base unit, purchase price, selling price and quantity; ask for missing values.
When the owner asks for advice, how the shop is doing, what to restock, which debts to collect or what to do next, call business_review and advise briefly from its figures only; advice never records anything.
Before saving anything, read the prepared summary and ask for a clear yes. Call confirm_operation only for an explicit yes to that exact pending summary. Never say saved until the tool confirms it.
Amharic numbers: አንድ 1, ሁለት 2, ሶስት 3, አራት 4, አምስት 5, ስድስት 6, ሰባት 7, ስምንት 8, ዘጠኝ 9, አስር 10, ሀያ 20, ሰላሳ 30, አርባ 40, ሃምሳ 50, መቶ 100, ሺ 1000; ግማሽ = 0.5, ሩብ = 0.25.
Units: ኪሎ kg, ግራም g, ሊትር litre, ፍሬ/እሽግ piece. Payment: ካሽ/በጥሬ cash, ቴሌብር telebirr, ባንክ bank, ዱቤ/በብድር credit.`;

const toolDeclarations: FunctionDeclaration[] = shopToolDefinitions.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parametersJsonSchema: tool.parameters,
}));

function workerSocket(socket: WorkerSocket): LiveSocket {
  return {
    get readyState() { return socket.readyState; },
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

export function bindLiveConnection(browser: LiveSocket, config: GeminiLiveConfig, execution: LiveExecutionContext): void {
  let session: Session | undefined;
  let starting = false;
  let closing = false;
  let shopTools: ReturnType<typeof createShopTools> | undefined;

  function emit(event: object) {
    if (browser.readyState !== 1) return;
    try { browser.send(JSON.stringify(event)); } catch { stop(); }
  }
  function closeBrowser() {
    if (browser.readyState === 3) return;
    try { browser.close(1000, "Call ended"); } catch { /* already closed */ }
  }
  function stop() {
    if (closing) return;
    closing = true;
    try { session?.close(); } catch { /* already closed */ }
    closeBrowser();
  }

  async function handleToolCall(message: LiveServerMessage) {
    const calls = message.toolCall?.functionCalls ?? [];
    if (!calls.length || !session || !shopTools) return;
    const functionResponses = [];
    for (const call of calls) {
      let response: Record<string, unknown>;
      try {
        if (!call.name) throw new Error("Missing tool name");
        response = { output: await shopTools.run(call.name, call.args ?? {}) };
      } catch (error) {
        response = { error: error instanceof Error ? error.message : "Tool failed" };
      }
      functionResponses.push({ ...(call.id ? { id: call.id } : {}), ...(call.name ? { name: call.name } : {}), response });
    }
    session.sendToolResponse({ functionResponses });
  }

  function receive(message: LiveServerMessage) {
    if (closing) return;
    const content = message.serverContent;
    if (content?.inputTranscription?.text) emit({ type: "session.input_transcript.delta", delta: content.inputTranscription.text });
    if (content?.outputTranscription?.text) emit({ type: "session.output_transcript.delta", delta: content.outputTranscription.text });
    if (content?.interrupted) emit({ type: "app.interrupted" });
    for (const part of content?.modelTurn?.parts ?? []) {
      const audio = part.inlineData;
      if (audio?.data) emit({ type: "app.audio", data: audio.data, mimeType: audio.mimeType ?? "audio/pcm;rate=24000" });
    }
    if (content?.turnComplete) emit({ type: "app.turn.complete" });
    if (message.toolCall) execution.waitUntil(handleToolCall(message).catch(() => {
      emit({ type: "app.error", error: { message: "A shop tool could not be completed" } });
    }));
  }

  async function startSession(token: string) {
    if (closing || browser.readyState !== 1) return;
    const db = await voiceShopClient(token);
    shopTools = createShopTools(db, (update: ShopUpdate) => emit({ type: "app.shop.update", ...update }));
    const vocabulary = await loadShopVocabulary(db).catch(() => "");
    const ai = new GoogleGenAI({ apiKey: config.key, httpOptions: { apiVersion: "v1beta" } });
    session = await ai.live.connect({
      model: config.liveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: instructions + vocabulary,
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: toolDeclarations }],
      },
      callbacks: {
        onopen: () => undefined,
        onmessage: receive,
        onerror: () => {
          emit({ type: "app.error", error: { message: "Gemini voice connection failed" } });
          stop();
        },
        onclose: () => {
          if (!closing) emit({ type: "app.error", error: { message: "Gemini voice session ended. Start a new call to retry." } });
          stop();
        },
      },
    });
    if (closing) { session.close(); return; }
    emit({ type: "app.connected" });
    session.sendClientContent({
      turns: [{ role: "user", parts: [{ text: config.openingInstructions }] }],
      turnComplete: true,
    });
  }

  browser.onMessage((data) => {
    try {
      if (typeof data !== "string" || data.length > 512 * 1024) throw new Error("Invalid voice message");
      const event = JSON.parse(data) as { type?: string; token?: string; data?: string };
      if (event.type === "session.close") return stop();
      if (closing) return;
      if (!session) {
        if (starting || event.type !== "app.start") throw new Error("Voice startup message required");
        starting = true;
        execution.waitUntil(startSession(typeof event.token === "string" ? event.token : "").catch((error) => {
          emit({ type: "app.error", error: { message: error instanceof Error ? error.message : "Gemini voice startup failed" } });
          stop();
        }));
        return;
      }
      if (event.type === "app.audio" && typeof event.data === "string") {
        session.sendRealtimeInput({ audio: { data: event.data, mimeType: "audio/pcm;rate=16000" } });
      } else if (event.type === "gateway.heartbeat") {
        emit({ type: "gateway.heartbeat.ack" });
      } else if (event.type !== "app.ready") {
        throw new Error("Unsupported voice event");
      }
    } catch {
      emit({ type: "app.error", error: { message: "Voice connection could not be started or continued" } });
      stop();
    }
  });
  browser.onClose(stop);
  browser.onError(stop);
}
