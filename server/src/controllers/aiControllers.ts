import { Request, Response } from "express";
import {
  runAiAgent,
  type ChatContextInput,
  type ChatMessageInput,
} from "../services/aiAgent";

const MAX_MESSAGES = 12;
const MAX_USER_MESSAGE_LENGTH = 1000;
const MAX_ASSISTANT_MESSAGE_LENGTH = 4000;

export const chatWithAi = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const rawMessages = req.body?.messages;
    const rawContext = req.body?.context;

    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      res.status(400).json({
        message: "Please provide a non-empty 'messages' array.",
      });
      return;
    }

    const sanitizedMessages: ChatMessageInput[] = [];
    for (const item of rawMessages.slice(-MAX_MESSAGES)) {
      if (
        !item ||
        (item.role !== "user" && item.role !== "assistant") ||
        typeof item.content !== "string"
      ) {
        res.status(400).json({
          message:
            "Each message must have role ('user' or 'assistant') and string content.",
        });
        return;
      }

      const trimmed = item.content.trim();
      if (!trimmed) continue;

      if (item.role === "user" && trimmed.length > MAX_USER_MESSAGE_LENGTH) {
        res.status(400).json({
          message: `Your message is too long. Please keep it to ${MAX_USER_MESSAGE_LENGTH} characters or fewer.`,
        });
        return;
      }

      const safeContent =
        item.role === "assistant" &&
        trimmed.length > MAX_ASSISTANT_MESSAGE_LENGTH
          ? trimmed.slice(0, MAX_ASSISTANT_MESSAGE_LENGTH)
          : trimmed;

      sanitizedMessages.push({
        role: item.role,
        content: safeContent,
      });
    }

    const lastMessage = sanitizedMessages.at(-1); //sanitizedMessages[sanitizedMessages.length - 1]
    if (lastMessage?.role !== "user") {
      res.status(400).json({
        message: "The latest message must be from the user.",
      });
      return;
    }

    let context: ChatContextInput | undefined;
    if (rawContext && typeof rawContext === "object") {
      const pathname =
        typeof rawContext.pathname === "string"
          ? rawContext.pathname.slice(0, 200)
          : undefined;
      const parsedPropertyId = Number(rawContext.propertyId);
      const propertyId =
        Number.isInteger(parsedPropertyId) && parsedPropertyId > 0
          ? parsedPropertyId
          : undefined;
      context = { pathname, propertyId };
    }

    const result = await runAiAgent({
      messages: sanitizedMessages,
      context,
      user: req.user,
    });

    res.status(200).json(result);
  } catch (error) {
    console.error("Error in chatWithAi controller:", error);
    res.status(200).json({
      reply:
        "Something went wrong while processing your request. Please try again in a moment!",
      fallback: true,
    });
  }
};
