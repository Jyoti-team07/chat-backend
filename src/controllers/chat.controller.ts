
import { Request, Response } from "express";
import { z } from "zod";

import * as chatService from "../services/chat.service";

const uuidSchema = z.string().uuid();

const createChatSchema = z.object({
  userAId: uuidSchema,
  userBId: uuidSchema
});

const sendMessageSchema = z.object({
  senderId: uuidSchema,
  text: z.string().trim().min(1).max(5000)
});

const userSchema = z.object({
  userId: uuidSchema
});

const lastSeenSchema = z.object({
  userId: uuidSchema,
  messageId: z.string().min(1)
});

// Create or Get Chat
export async function createChat(req: Request, res: Response) {
  try {
    const data = createChatSchema.parse(req.body);

    const chatId = await chatService.createOrGetChat(
      data.userAId,
      data.userBId
    );

    res.status(200).json({
      success: true,
      chatId
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}

// Send Message
export async function sendMessage(req: Request, res: Response) {
  try {
    const { chatId } = req.params;
    const data = sendMessageSchema.parse(req.body);

    const message = await chatService.sendMessage(
      chatId,
      data.senderId,
      data.text
    );

    res.status(201).json({
      success: true,
      message
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}

// Get Messages
export async function getMessages(req: Request, res: Response) {
  try {
    const { chatId } = req.params;

    

    const userId = uuidSchema.parse(req.query.userId);
    const limit = z.coerce.number().int().min(1).max(100)
      .default(50).parse(req.query.limit);

    const messages = await chatService.getMessages(
      chatId,
      userId,
      limit
    );

    res.json({
      success: true,
      messages
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}

// Mark Message Read
export async function markMessageRead(req: Request, res: Response) {
  try {
    const { chatId, messageId } = req.params;
    const { userId } = userSchema.parse(req.body);

    const result = await chatService.markMessageRead(
      chatId,
      messageId,
      userId
    );

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}

// Update Last Seen
export async function updateLastSeen(req: Request, res: Response) {
  try {
    const { chatId } = req.params;
    const data = lastSeenSchema.parse(req.body);

    const result = await chatService.updateLastSeen(
      chatId,
      data.userId,
      data.messageId
    );

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}

// List User Chats
export async function listUserChats(req: Request, res: Response) {
  try {
    const userId = uuidSchema.parse(req.params.userId);

    const chats = await chatService.listUserChats(userId);

    res.json({
      success: true,
      chats
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Error"
    });
  }
}
