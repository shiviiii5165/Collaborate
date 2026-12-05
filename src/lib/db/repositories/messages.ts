import { DirectMessage, Conversation } from '@/lib/types';
import { queryNeon, withNeonTransaction, isNeonConfigured, assertDatabaseAvailable } from '../neon';
import { ConnectionsRepository } from './connections';
import crypto from 'crypto';
import { conversationRowAad, messageRowAad, openField, sealField } from '@/lib/security/field-crypto';

function toMessage(r: any): DirectMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    recipientId: r.recipient_id,
    content: openField(r.content, messageRowAad(r.id)),
    timestamp: new Date(r.created_at).toISOString(),
    status: r.status as any,
  };
}

export class MessagesRepository {
  public static async sendMessage(
    senderId: string,
    recipientId: string,
    content: string
  ): Promise<DirectMessage> {
    // 1. Enforce accepted connection
    const areConnected = await ConnectionsRepository.areConnected(senderId, recipientId);
    if (!areConnected) {
      throw new Error('Must be accepted connections to exchange direct messages');
    }

    // 2. Enforce safety block check
    const isBlocked = await ConnectionsRepository.isBlocked(senderId, recipientId);
    if (isBlocked) {
      throw new Error('Cannot deliver message: user is blocked');
    }

    if (isNeonConfigured()) {
      return await withNeonTransaction(async (client) => {
        const [p1, p2] = [senderId, recipientId].sort();

        // Upsert conversation idempotently
        const convInsertRes = await client.query(
          `INSERT INTO conversations (
             id, participant_one, participant_two, last_message_content, 
             last_message_timestamp, last_message_sender, unread_count_one, 
             unread_count_two, created_at, updated_at
           ) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, $5, 0, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
           ON CONFLICT (participant_one, participant_two) DO UPDATE SET 
             last_message_content = EXCLUDED.last_message_content,
             last_message_timestamp = CURRENT_TIMESTAMP,
             last_message_sender = EXCLUDED.last_message_sender,
             updated_at = CURRENT_TIMESTAMP
           RETURNING id`,
          [`conv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, p1, p2, sealField(content, conversationRowAad(p1, p2)), senderId]
        );
        const convId = convInsertRes.rows[0].id;

        // Insert direct message
        const msgId = `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const msgRes = await client.query(
          `INSERT INTO direct_messages (id, conversation_id, sender_id, recipient_id, content, status, created_at)
           VALUES ($1, $2, $3, $4, $5, 'delivered', CURRENT_TIMESTAMP)
           RETURNING *`,
          [msgId, convId, senderId, recipientId, sealField(content, messageRowAad(msgId))]
        );

        return toMessage(msgRes.rows[0]);

      });
    }

    assertDatabaseAvailable();
    throw new Error('Database unavailable');
  }

  public static async getMessages(conversationId: string): Promise<DirectMessage[]> {
    if (isNeonConfigured()) {
      const rows = await queryNeon<any>(
        `SELECT * FROM direct_messages WHERE conversation_id = $1 ORDER BY created_at ASC`,
        [conversationId]
      );
      return rows.map(toMessage);

    }
    assertDatabaseAvailable();
    return [];
  }

  public static async getMissedMessages(
    recipientId: string,
    lastEventId: string
  ): Promise<DirectMessage[]> {
    if (isNeonConfigured()) {
      const rows = await queryNeon<any>(
        `SELECT * FROM direct_messages WHERE recipient_id = $1 AND id > $2 ORDER BY created_at ASC`,
        [recipientId, lastEventId]
      );
      return rows.map(toMessage);

    }
    assertDatabaseAvailable();
    return [];
  }

  public static async getNewMessagesForRecipient(
    recipientId: string,
    sinceTimestamp: string
  ): Promise<DirectMessage[]> {
    if (isNeonConfigured()) {
      const rows = await queryNeon<any>(
        `SELECT * FROM direct_messages WHERE recipient_id = $1 AND created_at > $2 ORDER BY created_at ASC`,
        [recipientId, sinceTimestamp]
      );
      return rows.map(toMessage);

    }
    assertDatabaseAvailable();
    return [];
  }
}
