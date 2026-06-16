import { Response } from 'express';
import { eq, sql, and } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { chatSessions, chatMessages } from '../db/schema/chat';
import { ResponseGenerator } from '../services/chat/ResponseGenerator';
import { ContextManager } from '../services/chat/ContextManager';
import { successResponse, errorResponse } from '../types/api';
import { getCurrentUserId } from '../utils/context';
import { ResponseData } from '../types/chat';

const db = getDatabase();
const responseGenerator = new ResponseGenerator();
const contextManager = new ContextManager();

export async function sendMessage(req: AuthRequest, res: Response): Promise<void> {
  const { message, session_id, contextPage } = req.body as {
    message: string;
    session_id?: string;
    contextPage?: string;
  };

  if (!message?.trim()) {
    res.status(400).json(errorResponse('EMPTY_MESSAGE', 'Message cannot be empty'));
    return;
  }

  const userId = getCurrentUserId();

  // Get or create session
  const sessionId = await contextManager.getOrCreateSession(
    userId,
    session_id,
    message.slice(0, 60),
    contextPage,
  );

  // Save user message
  await contextManager.saveMessage({
    sessionId,
    userId: userId,
    role: 'user',
    content: message,
  });

  // Generate response
  const { text, responseData, commandType } = await responseGenerator.process(
    message,
    sessionId,
    userId,
  );

  // Save assistant message — cast responseData to the expected type
  const assistantMsg = await contextManager.saveMessage({
    sessionId,
    userId: userId,
    role: 'assistant',
    content: text,
    commandType,
    responseData: responseData as Record<string, unknown> | null,
  });

  res.json(successResponse({
    sessionId,
    message: assistantMsg,
    text,
    responseData,
    commandType,
  }));
}

export async function listSessions(_req: AuthRequest, res: Response): Promise<void> {
  const sessions = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, getCurrentUserId()))
    .orderBy(sql`updated_at DESC`)
    .limit(50);
  res.json(successResponse(sessions));
}

export async function getSessionMessages(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const [session] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, req.params.id), eq(chatSessions.userId, userId)))
    .limit(1);

  if (!session) {
    res.status(404).json(errorResponse('NOT_FOUND', 'Session not found'));
    return;
  }

  const messages = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, req.params.id))
    .orderBy(sql`created_at ASC`);

  res.json(successResponse({ session, messages }));
}

export async function deleteSession(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const deleted = await db.delete(chatSessions)
    .where(and(eq(chatSessions.id, req.params.id), eq(chatSessions.userId, userId)))
    .returning();
  if (!deleted.length) {
    res.status(404).json(errorResponse('NOT_FOUND', 'Session not found'));
    return;
  }
  res.json(successResponse({ deleted: true }));
}
