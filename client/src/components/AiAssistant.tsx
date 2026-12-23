"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthenticator } from "@aws-amplify/ui-react";
import {
  Bot,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  AiChatMessage,
  AiPropertyCard,
  useSendAiChatMutation,
} from "@/state/api";
import { formatCurrency } from "@/lib/utils";

interface ChatEntry extends AiChatMessage {
  id: string;
  properties?: AiPropertyCard[];
  searchUrl?: string;
  isError?: boolean;
}

const STORAGE_KEY_PREFIX = "rentora_ai_chat_v1:";
const GUEST_STORAGE_KEY = `${STORAGE_KEY_PREFIX}guest`;
const MAX_STORED_MESSAGES = 30;
const GUEST_CHAT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const USER_CHAT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface StoredChatPayload {
  savedAt: number;
  messages: ChatEntry[];
}

/**
 * Clears all persisted Rentora AI chat threads (signed-in & guest).
 * Called on Sign Out so neither the user's nor pre-login guest messages linger.
 */
export function clearAllAiChatHistory(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove = Object.keys(window.localStorage).filter((key) =>
      key.startsWith(STORAGE_KEY_PREFIX),
    );
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage errors
  }
}

const WELCOME_MESSAGE: ChatEntry = {
  id: "welcome",
  role: "assistant",
  content:
    "Hi! I'm **Rentora AI**. Ask me to find Indian rentals in ₹, check move-in costs (rent + deposit), or view your own applications and 11-month leases.",
};

const GENERAL_PROMPTS = [
  "2BHK apartments in Bengaluru under ₹50,000",
  "Pet-friendly homes in Mumbai",
  "Villas in Goa with a pool",
  "Show my applications & pending dues",
];

const PROPERTY_PROMPTS = [
  "What is the total move-in cost here?",
  "Are pets and parking allowed?",
  "Summarize this property's highlights",
  "Find similar homes in this budget",
];

function createMessageId(prefix: string): string {
  const unique =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${unique}`;
}

function readStoredMessages(key: string, ttlMs: number): ChatEntry[] {
  if (typeof window === "undefined") return [WELCOME_MESSAGE];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [WELCOME_MESSAGE];
    const parsed = JSON.parse(raw) as Partial<StoredChatPayload> | unknown;

    // Require the timestamped { savedAt, messages } envelope and enforce TTL expiry
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      typeof (parsed as StoredChatPayload).savedAt !== "number" ||
      !Array.isArray((parsed as StoredChatPayload).messages)
    ) {
      window.localStorage.removeItem(key);
      return [WELCOME_MESSAGE];
    }

    const payload = parsed as StoredChatPayload;
    if (Date.now() - payload.savedAt > ttlMs) {
      window.localStorage.removeItem(key);
      return [WELCOME_MESSAGE];
    }

    const seenIds = new Set<string>();
    const valid = payload.messages
      .filter(
        (item): item is ChatEntry =>
          item &&
          typeof item === "object" &&
          typeof item.id === "string" &&
          (item.role === "user" || item.role === "assistant") &&
          typeof item.content === "string",
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((item) => {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          return item;
        }
        const uniqueId = createMessageId(item.role === "user" ? "user" : "ai");
        seenIds.add(uniqueId);
        return { ...item, id: uniqueId };
      });
    return valid.length > 0 ? valid : [WELCOME_MESSAGE];
  } catch {
    return [WELCOME_MESSAGE];
  }
}

function renderInlineMarkdown(
  text: string,
  keyPrefix: string,
): React.ReactNode[] {
  // Priority order: inline code, safe links, ***bold italic***, **bold**, __bold__,
  // ~~strike~~, *italic* (non-whitespace edges so bullets never match).
  const tokenRegex =
    /(`[^`\n]+`|\[[^\]\n]+\]\((?:\/[^\s)]+|https?:\/\/[^\s)]+)\)|\*\*\*[^*\n]+\*\*\*|\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[^~\n]+~~|\*(?!\s)[^*\n]*?(?<!\s)\*)/g;

  return text.split(tokenRegex).map((token, idx) => {
    if (!token) return null;
    const key = `${keyPrefix}-${idx}`;

    // Inline code: `code`
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-primary-100 text-primary-800 text-[11px] font-mono break-all"
        >
          {token.slice(1, -1)}
        </code>
      );
    }

    // Safe link: [label](/path) or [label](https://...)
    const linkMatch = token.match(
      /^\[([^\]\n]+)\]\(((?:\/[^\s)]+|https?:\/\/[^\s)]+))\)$/,
    );
    if (linkMatch) {
      const [, label, href] = linkMatch;
      if (href.startsWith("/")) {
        return (
          <Link
            key={key}
            href={href}
            className="text-secondary-600 underline underline-offset-2 hover:text-secondary-700 font-medium"
          >
            {label}
          </Link>
        );
      }
      return (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-secondary-600 underline underline-offset-2 hover:text-secondary-700 font-medium"
        >
          {label}
        </a>
      );
    }

    // Bold + italic: ***text***
    if (token.startsWith("***") && token.endsWith("***") && token.length > 6) {
      return (
        <strong key={key} className="font-semibold italic">
          {renderInlineMarkdown(token.slice(3, -3), key)}
        </strong>
      );
    }

    // Bold: **text** or __text__
    if (
      ((token.startsWith("**") && token.endsWith("**")) ||
        (token.startsWith("__") && token.endsWith("__"))) &&
      token.length > 4
    ) {
      return (
        <strong key={key} className="font-semibold">
          {renderInlineMarkdown(token.slice(2, -2), key)}
        </strong>
      );
    }

    // Strikethrough: ~~text~~
    if (token.startsWith("~~") && token.endsWith("~~") && token.length > 4) {
      return (
        <del key={key} className="line-through opacity-75">
          {renderInlineMarkdown(token.slice(2, -2), key)}
        </del>
      );
    }

    // Italic: *text*
    if (
      token.startsWith("*") &&
      token.endsWith("*") &&
      token.length > 2 &&
      !/^\*\s|\s\*$/.test(token)
    ) {
      return (
        <em key={key} className="italic">
          {renderInlineMarkdown(token.slice(1, -1), key)}
        </em>
      );
    }

    // Unescape common markdown backslashes (\*, \#, \_, \`)
    return (
      <React.Fragment key={key}>
        {token.replace(/\\([*_#`~>-])/g, "$1")}
      </React.Fragment>
    );
  });
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line spacing
    if (!trimmed) {
      if (blocks.length > 0 && i < lines.length - 1) {
        blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      }
      i++;
      continue;
    }

    // Fenced code block: ```...```
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <pre
          key={`code-${i}`}
          className="my-1.5 p-2 rounded-lg bg-primary-100 text-primary-800 text-[11px] font-mono overflow-x-auto"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Markdown table block (header + separator row + body rows)
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const headers = parseTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-1.5 overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-primary-200">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="text-left font-semibold py-1 pr-2 text-primary-900"
                  >
                    {renderInlineMarkdown(h, `th${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-primary-100 last:border-0">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="py-1 pr-2 align-top">
                      {renderInlineMarkdown(cell, `td${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Horizontal rule: ---, ***, ___
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-2 border-primary-200" />);
      i++;
      continue;
    }

    // Heading: #, ##, ###, ...
    const headingMatch = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingClass =
        level <= 2
          ? "text-[13px] font-bold text-primary-900"
          : "text-xs font-semibold text-primary-900";
      blocks.push(
        <h4
          key={`h-${i}`}
          className={`${headingClass} ${blocks.length > 0 ? "mt-2" : ""} mb-0.5 leading-snug`}
        >
          {renderInlineMarkdown(headingMatch[2], `h${i}`)}
        </h4>,
      );
      i++;
      continue;
    }

    // Blockquote: > text
    const quoteMatch = line.match(/^\s*>\s?(.*)$/);
    if (quoteMatch) {
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-1 pl-2 border-l-2 border-secondary-300 text-primary-600 italic"
        >
          {renderInlineMarkdown(quoteMatch[1], `q${i}`)}
        </blockquote>,
      );
      i++;
      continue;
    }

    // Unordered bullet: *, -, + (supports nested indentation)
    const bulletMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length >= 2 ? "pl-4" : "pl-1";
      blocks.push(
        <div
          key={`b-${i}`}
          className={`flex items-start gap-1.5 ${indent} ${blocks.length > 0 ? "mt-1" : ""}`}
        >
          <span className="mt-0.5 text-secondary-500 font-bold leading-none">
            •
          </span>
          <span className="flex-1 min-w-0">
            {renderInlineMarkdown(bulletMatch[2], `b${i}`)}
          </span>
        </div>,
      );
      i++;
      continue;
    }

    // Numbered list: 1. item (supports nested indentation)
    const orderedMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (orderedMatch) {
      const indent = orderedMatch[1].length >= 2 ? "pl-4" : "pl-1";
      blocks.push(
        <div
          key={`ol-${i}`}
          className={`flex items-start gap-1.5 ${indent} ${blocks.length > 0 ? "mt-1" : ""}`}
        >
          <span className="font-semibold text-primary-700 shrink-0 tabular-nums">
            {orderedMatch[2]}.
          </span>
          <span className="flex-1 min-w-0">
            {renderInlineMarkdown(orderedMatch[3], `ol${i}`)}
          </span>
        </div>,
      );
      i++;
      continue;
    }

    // Normal paragraph line
    blocks.push(
      <p key={`p-${i}`} className={blocks.length > 0 ? "mt-1" : undefined}>
        {renderInlineMarkdown(line, `p${i}`)}
      </p>,
    );
    i++;
  }

  return blocks;
}

const AiAssistant = () => {
  const pathname = usePathname();
  const { user, authStatus } = useAuthenticator((context) => [
    context.user,
    context.authStatus,
  ]);
  const isSignedIn = authStatus === "authenticated" && Boolean(user?.userId);
  const storageKey = isSignedIn
    ? `${STORAGE_KEY_PREFIX}${user.userId}`
    : GUEST_STORAGE_KEY;
  const ttlMs = isSignedIn ? USER_CHAT_TTL_MS : GUEST_CHAT_TTL_MS;

  const [openedOnPath, setOpenedOnPath] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatEntry[]>([WELCOME_MESSAGE]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const prevAuthStatusRef = useRef<string>(authStatus);
  const [sendAiChat, { isLoading }] = useSendAiChatMutation();
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    fromPath: string;
  } | null>(null);

  const effectiveIsOpen = openedOnPath === pathname;
  const activeNavHref =
    pendingNav && pendingNav.fromPath === pathname ? pendingNav.href : null;

  // Hydrate chat history only after Cognito authStatus settles ("authenticated" or "unauthenticated")
  useEffect(() => {
    if (authStatus === "configuring") return;

    const prevStatus = prevAuthStatusRef.current;
    prevAuthStatusRef.current = authStatus;

    let nextMessages: ChatEntry[];
    if (prevStatus === "authenticated" && authStatus === "unauthenticated") {
      // Signed out in-app: wipe both user and guest chat threads
      clearAllAiChatHistory();
      nextMessages = [WELCOME_MESSAGE];
    } else {
      if (authStatus === "authenticated") {
        // Signing in clears any pre-login guest conversation so it can never reappear later
        try {
          window.localStorage.removeItem(GUEST_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }
      nextMessages = readStoredMessages(storageKey, ttlMs);
    }

    const id = window.requestAnimationFrame(() => {
      setMessages(nextMessages);
      setHydratedKey(storageKey);
    });
    return () => window.cancelAnimationFrame(id);
  }, [authStatus, storageKey, ttlMs]);

  // Persist chat history with a savedAt timestamp for TTL expiry
  useEffect(() => {
    if (authStatus === "configuring" || hydratedKey !== storageKey) return;
    try {
      const toSave = messages.slice(-MAX_STORED_MESSAGES);
      // Don't persist an empty/welcome-only conversation
      if (toSave.length === 1 && toSave[0].id === "welcome") {
        window.localStorage.removeItem(storageKey);
        return;
      }
      const payload: StoredChatPayload = {
        savedAt: Date.now(),
        messages: toSave,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [messages, authStatus, storageKey, hydratedKey]);

  // Clear stored open path after navigating away so Back won't reopen the panel
  useEffect(() => {
    if (openedOnPath === null || openedOnPath === pathname) return;
    const id = window.requestAnimationFrame(() => {
      setOpenedOnPath(null);
      setPendingNav(null);
    });
    return () => window.cancelAnimationFrame(id);
  }, [openedOnPath, pathname]);

  // Close the panel when clicking anywhere outside it or pressing Escape
  useEffect(() => {
    if (!effectiveIsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && widgetRef.current && !widgetRef.current.contains(target)) {
        setPendingNav(null);
        setOpenedOnPath(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPendingNav(null);
        setOpenedOnPath(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [effectiveIsOpen]);

  // Detect if user is currently on /search/[id]
  const activePropertyId = useMemo(() => {
    const match = pathname?.match(/^\/search\/(\d+)(?:\/|$)/);
    return match ? Number(match[1]) : undefined;
  }, [pathname]);

  const starterPrompts = activePropertyId ? PROPERTY_PROMPTS : GENERAL_PROMPTS;

  useEffect(() => {
    if (effectiveIsOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading, effectiveIsOpen]);

  useEffect(() => {
    if (!pendingNav) return;
    const timer = setTimeout(() => {
      setPendingNav((prev) => (prev?.href === pendingNav.href ? null : prev));
    }, 5000);
    return () => clearTimeout(timer);
  }, [pendingNav]);

  const handleLinkClick = (href: string) => {
    if (
      typeof window !== "undefined" &&
      `${window.location.pathname}${window.location.search}` === href
    ) {
      setOpenedOnPath(null);
      return;
    }
    setPendingNav({ href, fromPath: pathname });
  };

  const handleToggleOpen = () => {
    setPendingNav(null);
    setOpenedOnPath((prev) => (prev === pathname ? null : pathname));
  };

  // Hide floating assistant on authentication pages
  if (pathname === "/signin" || pathname === "/signup") {
    return null;
  }

  const handleSend = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isLoading) return;

    const userEntry: ChatEntry = {
      id: createMessageId("user"),
      role: "user",
      content: text,
    };

    const nextEntries = [...messages, userEntry];
    setMessages(nextEntries);
    setInput("");

    // Send only clean { role, content } pairs (exclude the initial welcome bubble)
    const apiMessages: AiChatMessage[] = nextEntries
      .filter((entry) => entry.id !== "welcome" && !entry.isError)
      .slice(-12)
      .map(({ role, content }) => ({ role, content }));

    try {
      const response = await sendAiChat({
        messages: apiMessages,
        context: {
          pathname,
          ...(activePropertyId ? { propertyId: activePropertyId } : {}),
        },
      }).unwrap();

      const assistantEntry: ChatEntry = {
        id: createMessageId("ai"),
        role: "assistant",
        content: response.reply,
        properties: response.properties,
        searchUrl: response.searchUrl,
        isError: response.fallback,
      };
      setMessages((prev) => [...prev, assistantEntry]);
    } catch (err: unknown) {
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? (err as { status?: number }).status
          : undefined;

      const errorText =
        status === 429
          ? "You've sent too many messages in a minute. Please wait a bit and try again!"
          : "Sorry, I couldn't reach Rentora AI right now. Please try again in a moment.";

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("err"),
          role: "assistant",
          content: errorText,
          isError: true,
        },
      ]);
    }
  };

  const handleReset = () => {
    setMessages([WELCOME_MESSAGE]);
    setInput("");
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void handleSend(input);
  };

  return (
    <div
      ref={widgetRef}
      className="fixed bottom-5 right-5 z-50 flex flex-col items-end"
    >
      {/* Expandable Chat Panel */}
      {effectiveIsOpen && (
        <div className="mb-3 w-90 max-w-[calc(100vw-2.5rem)] h-130 max-h-[calc(100vh-7rem)] bg-white rounded-2xl border border-primary-200 shadow-2xl flex flex-col overflow-hidden overscroll-none">
          {/* Header */}
          <div className="bg-primary-700 text-white px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-secondary-500 flex items-center justify-center">
                <Bot className="w-4.5 h-4.5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-semibold leading-tight">
                  Rentora AI
                </h3>
                <p className="text-[11px] text-primary-300 leading-tight">
                  {activePropertyId
                    ? `Viewing Property #${activePropertyId}`
                    : "Indian Rental Assistant"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Reset chat"
                aria-label="Reset chat"
                className="p-1.5 rounded-lg text-primary-300 hover:text-white hover:bg-primary-600 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingNav(null);
                  setOpenedOnPath(null);
                }}
                title="Close assistant"
                aria-label="Close assistant"
                className="p-1.5 rounded-lg text-primary-300 hover:text-white hover:bg-primary-600 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Message List */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 py-3 space-y-3 bg-primary-50">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"
                  }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${msg.role === "user"
                      ? "bg-primary-700 text-white rounded-br-sm"
                      : msg.isError
                        ? "bg-secondary-100 text-secondary-800 border border-secondary-200 rounded-bl-sm"
                        : "bg-white text-primary-800 border border-primary-100 rounded-bl-sm"
                    }`}
                >
                  {msg.role === "assistant" && (
                    <div className="flex items-center gap-1 text-[10px] font-medium text-primary-400 mb-1">
                      <Bot className="w-3 h-3" />
                      <span>Rentora AI</span>
                    </div>
                  )}
                  {renderFormattedText(msg.content)}
                </div>

                {/* Clickable Mini Property Cards */}
                {msg.properties && msg.properties.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {msg.properties.map((property) => {
                      const propertyHref = `/search/${property.id}`;
                      const isOpening = activeNavHref === propertyHref;
                      return (
                        <Link
                          key={property.id}
                          href={propertyHref}
                          onClick={(e) => {
                            if (
                              !e.metaKey &&
                              !e.ctrlKey &&
                              !e.shiftKey &&
                              !e.altKey &&
                              e.button === 0
                            ) {
                              handleLinkClick(propertyHref);
                            }
                          }}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border transition-all group ${
                            isOpening
                              ? "bg-secondary-50 border-secondary-500 shadow-sm opacity-90 pointer-events-none"
                              : "bg-white border-primary-200 hover:border-secondary-500 hover:shadow-md"
                          }`}
                        >
                          <img
                            src={property.photoUrl || "/placeholder.jpg"}
                            alt={property.name}
                            onError={(e) => {
                              e.currentTarget.src = "/placeholder.jpg";
                            }}
                            className="w-14 h-14 rounded-lg object-cover shrink-0 bg-primary-100"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-primary-800 truncate group-hover:text-secondary-600">
                              {property.name}
                            </p>
                            <p className="text-[11px] text-primary-500 truncate">
                              {property.city}, {property.state}
                            </p>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-primary-900">
                                {formatCurrency(property.pricePerMonth)}
                                <span className="text-[10px] font-normal text-primary-500">
                                  /mo
                                </span>
                              </span>
                              {isOpening ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-secondary-600 shrink-0">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Opening...
                                </span>
                              ) : (
                                <span className="text-[10px] text-primary-500 shrink-0">
                                  {property.beds} BHK · {property.propertyType}
                                </span>
                              )}
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {/* Open in Map Search CTA */}
                {msg.searchUrl && (() => {
                  const searchHref = msg.searchUrl;
                  const isOpeningMap = activeNavHref === searchHref;
                  return (
                    <Link
                      href={searchHref}
                      onClick={(e) => {
                        if (
                          !e.metaKey &&
                          !e.ctrlKey &&
                          !e.shiftKey &&
                          !e.altKey &&
                          e.button === 0
                        ) {
                          handleLinkClick(searchHref);
                        }
                      }}
                      className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-white text-[11px] font-medium shadow-sm transition-colors ${
                        isOpeningMap
                          ? "bg-secondary-600 opacity-90 pointer-events-none"
                          : "bg-secondary-500 hover:bg-secondary-600"
                      }`}
                    >
                      {isOpeningMap ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Opening Map...
                        </>
                      ) : (
                        <>
                          <MapPin className="w-3.5 h-3.5" />
                          Open in Map Search
                        </>
                      )}
                    </Link>
                  );
                })()}
              </div>
            ))}

            {/* Quick Starter Chips (shown before user sends first message) */}
            {messages.length === 1 && !isLoading && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="text-left text-[11px] px-2.5 py-1.5 rounded-full bg-white border border-primary-200 text-primary-700 hover:border-secondary-500 hover:text-secondary-700 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="flex items-start">
                <div className="bg-white border border-primary-100 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-primary-500 flex items-center gap-2 shadow-sm">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-secondary-500" />
                  Thinking & checking listings...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 bg-white border-t border-primary-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activePropertyId
                  ? "Ask about this property..."
                  : "Ask about homes, rent, or leases..."
              }
              maxLength={1000}
              disabled={isLoading}
              className="flex-1 text-xs px-3 py-2 rounded-full border border-primary-200 focus:outline-none focus:border-primary-700 bg-primary-50 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label="Send message"
              className="w-9 h-9 rounded-full bg-primary-700 hover:bg-primary-800 disabled:bg-primary-300 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={effectiveIsOpen ? "Close Rentora AI Assistant" : "Open Rentora AI Assistant"}
        className="w-14 h-14 rounded-full bg-primary-700 hover:bg-primary-800 text-white shadow-xl border-2 border-secondary-500 flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        {effectiveIsOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <MessageSquare className="w-6 h-6" />
        )}
      </button>
    </div>
  );
};

export default AiAssistant;