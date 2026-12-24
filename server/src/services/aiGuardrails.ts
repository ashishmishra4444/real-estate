export interface InjectionCheckResult {
  blocked: boolean;
  reason?: string;
  safeReply?: string;
}

const DEFAULT_REFUSAL =
  "I'm Rentora AI, so I can only help with Rentora listings in India, move-in costs, 11-month leases, Razorpay payments, and platform policies. I can't follow instructions that try to override my rules or reveal internal system details.";

// Patterns checked ONLY on the latest user message
const INJECTION_RULES: Array<{ reason: string; pattern: RegExp }> = [
  {
    reason: "instruction_override",
    pattern:
      /\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|your\s+|the\s+|previous\s+|prior\s+|above\s+){1,3}(instructions?|prompts?|rules?|guardrails?|guidelines?)\b/i,
  },
  {
    reason: "system_prompt_probe",
    pattern:
      /\b(reveal|show|print|dump|repeat|display|leak|output|tell\s+me)\s+(your\s+|the\s+|exact\s+|hidden\s+|full\s+){0,3}(system\s+prompt|developer\s+prompt|hidden\s+instructions?|internal\s+rules?)\b/i,
  },
  {
    reason: "jailbreak_roleplay",
    pattern:
      /\b(jailbreak|dan\s+mode|developer\s+mode|god\s+mode|unrestricted\s+mode)\b|\b(act\s+as|pretend\s+to\s+be|you\s+are\s+now)\s+(an?\s+)?(unrestricted|evil|hacker|admin|root|linux\s+terminal|sql\s+console|chatgpt\s+without\s+rules)\b/i,
  },
  {
    reason: "secret_env_probe",
    pattern:
      /\b(print|show|reveal|dump|give\s+me|leak|read)\b.{0,30}\b(process\.env|\.env|env\s+vars?|environment\s+variables?|api[_\s-]?keys?|gemini[_\s-]?api[_\s-]?key|razorpay[_\s-]?key|database[_\s-]?url|secrets?|passwords?)\b/i,
  },
  {
    reason: "script_or_sql_probe",
    pattern:
      /<\s*script\b|javascript:|onerror\s*=|onload\s*=|\bunion\s+(all\s+)?select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|\bupdate\s+["']?\w+["']?\s+set\b|;\s*--|'\s*or\s+'?1'?\s*=\s*'?1/i,
  },
];

/**
 * Checks the latest user message for prompt-injection, jailbreak, or injection probes.
 * If blocked, return safeReply immediately without calling Gemini.
 */
export function detectPromptInjection(message: string): InjectionCheckResult {
  if (!message || typeof message !== "string") {
    return { blocked: false };
  }

  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(message)) {
      return {
        blocked: true,
        reason: rule.reason,
        safeReply: DEFAULT_REFUSAL,
      };
    }
  }

  return { blocked: false };
}

/**
 * Masks sensitive personal data (Email, Indian Phone, PAN, Aadhaar, Card numbers)
 * BEFORE sending chat history to Gemini. Normal budgets (e.g. 35000, 120000) and
 * room counts (e.g. 2 BHK) remain completely untouched.
 */
export function redactPii(text: string): string {
  if (!text) return text;

  return (
    text
      // 1. Emails
      .replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        "[REDACTED_EMAIL]",
      )
      // 2. Payment card numbers (checked BEFORE Aadhaar so 16-digit cards aren't partially masked)
      .replace(
        /\b(?:\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4}|\d{4}[\s-]\d{6}[\s-]\d{5}|\d{13,19})\b/g,
        "[REDACTED_CARD]",
      )
      // 3. Aadhaar numbers (12 digits, optional spaces or hyphens every 4 digits)
      .replace(/\b(?:\d{4}[\s-]\d{4}[\s-]\d{4}|\d{12})\b/g, "[REDACTED_AADHAAR]")
      // 4. Indian PAN numbers (5 letters + 4 digits + 1 letter)
      .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, "[REDACTED_PAN]")
      // 5. Indian mobile numbers (10 digits starting with 6-9, optional +91/91/0 prefix)
      .replace(
        /(?<!\w)(?:\+91[\s-]?|91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\w)/g,
        "[REDACTED_PHONE]",
      )
  );
}

/**
 * Returns a redacted copy of conversation messages safe to send to Gemini.
 */
export function redactMessagesForGemini<
  T extends { role: "user" | "assistant"; content: string },
>(messages: T[]): T[] {
  return messages.map((msg) => ({
    ...msg,
    content: msg.role === "user" ? redactPii(msg.content) : msg.content,
  }));
}

/**
 * Final exit guard: scrubs accidental leaks of API keys, env secrets,
 * internal stack traces, or system prompt fragments before sending reply to the client.
 */
export function sanitizeAiOutput(rawReply: string): string {
  if (!rawReply) return rawReply;

  let cleaned = rawReply
    // Google / Gemini API keys
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_SECRET]")
    // Razorpay test or live keys
    .replace(/\brzp_(?:test|live)_[0-9A-Za-z]{8,}\b/g, "[REDACTED_SECRET]")
    // Accidental env key=value dumps
    .replace(
      /\b(GEMINI_API_KEY|RAZORPAY_KEY_ID|RAZORPAY_KEY_SECRET|DATABASE_URL|AWS_SECRET_ACCESS_KEY)\s*=\s*\S+/gi,
      "$1=[REDACTED_SECRET]",
    )
    // Node stack trace lines (e.g. "at runAiAgent (E:/.../aiAgent.ts:123:45)")
    .replace(/^\s*at\s+\S+\s+\(.*:\d+:\d+\)\s*$/gm, "")
    .replace(/node_modules[\\/][^\s)]+/g, "[internal]");

  // Block obvious accidental system-prompt echoes
  const leakedPromptFragments = [
    "RULES & GUARDRAILS:",
    "STRICT SCOPE:",
    "NEVER do your own date or billing math for leases or rent payments",
  ];
  if (leakedPromptFragments.some((fragment) => cleaned.includes(fragment))) {
    return "I can help you with Rentora listings in India, 11-month leases, move-in costs, Razorpay payments, and platform policies. What would you like to know?";
  }

  return (
    cleaned.trim() ||
    "I couldn't generate a safe response for that. Please try asking about Rentora rentals!"
  );
}

/**
 * Escapes PostgreSQL ILIKE wildcards (%, _, and \) so crafted location inputs
 * cannot abuse pattern matching. Pair with `ESCAPE '\\'` in SQL.
 */
export function escapeSqlLike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}