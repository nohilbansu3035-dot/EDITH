import { eq, sql } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { chatMessages, chatSessions } from '../../db/schema/chat';
import { CHAT_CONTEXT_WINDOW } from '../../config/constants';
import { LLMMessage } from '../../types/agent';

export class ContextManager {
  private readonly db = getDatabase();

  async getContext(sessionId: string): Promise<LLMMessage[]> {
    const messages = await this.db
      .select({ role: chatMessages.role, content: chatMessages.content })
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(sql`created_at DESC`)
      .limit(CHAT_CONTEXT_WINDOW);

    return messages.reverse().map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));
  }

  async saveMessage(data: {
    sessionId: string;
    userId: string;
    role: 'user' | 'assistant';
    content: string;
    commandType?: string | null;
    responseData?: Record<string, unknown> | null;
  }) {
    const [msg] = await this.db
      .insert(chatMessages)
      .values({
        sessionId: data.sessionId,
        userId: data.userId,
        role: data.role,
        content: data.content,
        commandType: data.commandType || null,
        responseData: data.responseData || null,
      })
      .returning();

    // Update session message count & updatedAt
    await this.db
      .update(chatSessions)
      .set({ messageCount: sql`message_count + 1`, updatedAt: new Date() })
      .where(eq(chatSessions.id, data.sessionId));

    return msg;
  }

  async getOrCreateSession(
    userId: string,
    sessionId?: string,
    title?: string,
    contextPage?: string,
  ): Promise<string> {
    if (sessionId) {
      const [existing] = await this.db
        .select({ id: chatSessions.id })
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId))
        .limit(1);
      if (existing) return existing.id;
    }

    const [session] = await this.db
      .insert(chatSessions)
      .values({
        userId,
        title: title || 'New Conversation',
        contextPage: contextPage || null,
        messageCount: 0,
      })
      .returning({ id: chatSessions.id });

    return session.id;
  }
}
