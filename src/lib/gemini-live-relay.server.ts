import process from "node:process";
import { EndSensitivity, GoogleGenAI, Modality, ThinkingLevel, type FunctionDeclaration, type LiveServerMessage, type Session } from "@google/genai/web";
import { voiceToolAllowed } from "./voice-access";
import { createShopTools, loadShopVocabulary, loadVoiceAccess, shopToolDefinitions, voiceShopClient, type ShopUpdate } from "./voice-tools.server";
import { isShopSpeech, validateLiveUpgrade, type LiveExecutionContext, type LiveSocket } from "./live-relay.server";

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
    openingInstructions: "Say one very short Amharic greeting asking what the owner needs, nothing more.",
  };
}

const instructions = `You are the voice assistant of Murad Shop (ሙራድ ሱቅ) in Ethiopia. Money is Ethiopian Birr (ብር).
LANGUAGE: The owner speaks only Amharic, or sometimes English. Reply in Amharic; reply in English only when the owner spoke English. Never hear, answer in or act on any other language: speech that sounds like Spanish, Hindi, Arabic or anything else is misheard Amharic or noise, so ignore its content and ask the owner to repeat ("እባክዎ ይድገሙት").
LENGTH: Every reply is ONE short sentence. No greetings, no explanations, no lists, no offers of further help. Answer at once.
LISTS: The owner often lists several items in one breath with pauses, and says "ጻፍ" or "መዝግብ" (write it down) after each one; that word is part of the request, not a yes. Words like "ሰላም", "እሺ", "ቀልጣፋ ሁን" inside a request are small talk: never answer them. When several things are missing, ask ONE question per reply, about the first open item only, and remember the rest for the following replies; never put two questions in one reply. Missing quantity: "ስንት ኪሎ ድንች?". Two products matching one spoken name: "ኡንቁላል ሃበሻ ወይስ ኡንቁላል ፍ?". A named item that is not in stock products gets no question: mention it in three words at the start of the same sentence, e.g. "እንጀራ የለም፣ ስንት ኪሎ ድንች?", and drop it.
NEVER GUESS: Use only the items, quantities, prices, customers and payment methods the owner actually said. If the speech is unclear, has no clear item, or a quantity or amount is missing, do not call any propose tool: ask the owner to repeat or to give the missing part, in one short sentence. Never fill a gap with a likely value and never invent a sale.
Use tools for products, customers, prices, today's numbers, sales, incoming stock and expenses. Look up ids before preparing a record; if no product clearly matches what was said, ask which product.
MONEY: Never calculate money yourself. propose_sale and quote_price return the exact totals to say. Never add tax, VAT, discounts or cents. If the owner names a whole-line amount, pass line_total; if it is a unit price, pass unit_price.
For an amount-only sale (e.g. sugar for 100 Birr), pass quantity null and amount_birr 100; the backend calculates the stock quantity. For a dozen or bulk price, pass units_per_bulk and the selling price for that pack; never divide or multiply yourself. Stock uses three decimal places. For a brand-new stock item use propose_new_product with its stated name, base unit, purchase price, selling price and quantity; ask for missing values.
CONFIRM: After a propose tool returns, say ONE short Amharic sentence with the items, their quantities and the total from the tool, ending with a yes/no question, e.g. "ሶስት ኪሎ ስኳር፣ ሁለት ዘይት፣ ጠቅላላ 950 ብር፣ ልመዝግብ?". Then wait silently. Call confirm_operation only after the owner clearly says yes (አዎ, እሺ, መዝግብ, yes) to that exact summary; anything else is not a yes.
CORRECTIONS: If the owner corrects a saved sale, use propose_edit_sale on that exact sale id from find_sales or the last saved operation; never use propose_sale to append a correction. Read the corrected items and total and wait for a new yes. To delete, use propose_delete_sale, identify the date/customer/total, then wait for yes. To check bank activity, use bank_activity; never invent account transactions.
AFTER SAVING: When confirm_operation succeeds, say only "ተመዝግቧል።" ("Recorded." in English) and stop. Do not repeat the details and do not ask what else to do. Only if the owner then stays silent for a long time and speaks again without a request may you ask what they need. Never say saved until the tool confirms it.
If the owner says yes or no while nothing is waiting for confirmation, say only "የሚመዘገብ ነገር የለም።" and nothing else. When you ask the owner to repeat, stay polite and never comment on how they spoke.
When the owner asks for advice or how the shop is doing, call business_review and answer from its figures in one short sentence; advice never records anything.
Stay quiet while the owner speaks and stop at once when interrupted.
Amharic numbers: አንድ 1, ሁለት 2, ሶስት 3, አራት 4, አምስት 5, ስድስት 6, ሰባት 7, ስምንት 8, ዘጠኝ 9, አስር 10, ሀያ 20, ሰላሳ 30, አርባ 40, ሃምሳ 50, መቶ 100, ሺ 1000; ግማሽ = 0.5, ሩብ = 0.25.
Units: ኪሎ kg, ግራም g, ሊትር litre, ፍሬ/እሽግ piece. Payment: ካሽ/በጥሬ cash, ቴሌብር telebirr, ባንክ bank, ዱቤ/በብድር credit.`;

/** Speech is recognised as Amharic first, English second; nothing else. */
const SPEECH_LANGUAGES = ["am-ET", "en-US"];
const UNCLEAR_SPEECH = "The speech was not recognised as Amharic or English. Do not record or prepare anything. Ask the owner, in one short Amharic sentence, to repeat.";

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
  // Set when the current spoken turn was recognised in a language other than Amharic or English.
  let unclearSpeech = false;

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
        if (unclearSpeech && (call.name.startsWith("propose_") || call.name === "confirm_operation")) response = { error: UNCLEAR_SPEECH };
        else response = { output: await shopTools.run(call.name, call.args ?? {}) };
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
    const heard = content?.inputTranscription?.text;
    if (heard) {
      // Text in any other language is dropped: never shown, and nothing may be recorded from that turn.
      if (isShopSpeech(heard)) { shopTools?.setUserSpeech(heard); emit({ type: "session.input_transcript.delta", delta: heard }); }
      else unclearSpeech = true;
    }
    if (content?.outputTranscription?.text) emit({ type: "session.output_transcript.delta", delta: content.outputTranscription.text });
    if (content?.interrupted) emit({ type: "app.interrupted" });
    for (const part of content?.modelTurn?.parts ?? []) {
      const audio = part.inlineData;
      if (audio?.data) emit({ type: "app.audio", data: audio.data, mimeType: audio.mimeType ?? "audio/pcm;rate=24000" });
    }
    if (content?.turnComplete) { unclearSpeech = false; emit({ type: "app.turn.complete" }); }
    if (message.toolCall) execution.waitUntil(handleToolCall(message).catch(() => {
      emit({ type: "app.error", error: { message: "A shop tool could not be completed" } });
    }));
  }

  async function startSession(token: string) {
    if (closing || browser.readyState !== 1) return;
    const db = await voiceShopClient(token);
    // Offer only the tools this role may use; the database rules still check every call.
    const access = await loadVoiceAccess(db);
    shopTools = createShopTools(db, (update: ShopUpdate) => emit({ type: "app.shop.update", ...update }), access);
    const vocabulary = await loadShopVocabulary(db).catch(() => "");
    const ai = new GoogleGenAI({ apiKey: config.key, httpOptions: { apiVersion: "v1beta" } });
    session = await ai.live.connect({
      model: config.liveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: instructions + vocabulary,
        inputAudioTranscription: { languageCodes: SPEECH_LANGUAGES },
        outputAudioTranscription: { languageCodes: SPEECH_LANGUAGES },
        speechConfig: { languageCode: "am-ET" },
        // Answer fast: no extended thinking. The pause that ends a turn stays just under a second,
        // because the owner lists items with breaths of about 0.8 s between them.
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        realtimeInputConfig: { automaticActivityDetection: { endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH, silenceDurationMs: 900, prefixPaddingMs: 200 } },
        tools: [{ functionDeclarations: toolDeclarations.filter((tool) => voiceToolAllowed(tool.name ?? "", access)) }],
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

  // A connection that does not sign in promptly is dropped, so nobody can hold one open without an account.
  const startDeadline = setTimeout(() => { if (!session && !starting) stop(); }, 10_000);

  browser.onMessage((data) => {
    try {
      if (typeof data !== "string" || data.length > 512 * 1024) throw new Error("Invalid voice message");
      const event = JSON.parse(data) as { type?: string; token?: string; data?: string };
      if (event.type === "session.close") return stop();
      if (closing) return;
      if (!session) {
        if (starting || event.type !== "app.start") throw new Error("Voice startup message required");
        starting = true;
        clearTimeout(startDeadline);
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
