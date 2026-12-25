
import { pool } from "../config/database";
import { firestore } from "../config/firebase";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

async function verifyMembership(chatId: string, userId: string) {
  const result = await pool.query(
    `SELECT 1 FROM chat_members
     WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId]
  );

  if (result.rowCount === 0) {
    throw new Error("User is not a member of this chat");
  }
}

// 1. Create or Get Chat
export async function createOrGetChat(
  userAId: string,
  userBId: string
) {
  if (userAId === userBId) {
    throw new Error("Cannot create chat with yourself");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const users = await client.query(
      `SELECT id FROM users
       WHERE id = ANY($1::uuid[])`,
      [[userAId, userBId]]
    );

    if (users.rowCount !== 2) {
      throw new Error("One or both users do not exist");
    }

    const [lowId, highId] = [userAId, userBId].sort();

    const result = await client.query(
      `INSERT INTO chats (user_low_id, user_high_id)
       VALUES ($1, $2)
       ON CONFLICT (user_low_id, user_high_id)
       DO UPDATE SET updated_at = chats.updated_at
       RETURNING id`,
      [lowId, highId]
    );

    const chatId = result.rows[0].id;

    await client.query(
      `INSERT INTO chat_members (chat_id, user_id)
       VALUES ($1, $2), ($1, $3)
       ON CONFLICT DO NOTHING`,
      [chatId, userAId, userBId]
    );

    await client.query("COMMIT");

    return chatId;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// 2. Send Message
export async function sendMessage(
  chatId: string,
  senderId: string,
  text: string
) {
  await verifyMembership(chatId, senderId);

  const messageRef = firestore
    .collection("chats")
    .doc(chatId)
    .collection("messages");

  const message = await messageRef.add({
    senderId,
    text,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await pool.query(
    `UPDATE chats SET updated_at = NOW() WHERE id = $1`,
    [chatId]
  );

  const savedMessage = await message.get();

  return {
    messageId: message.id,
    ...savedMessage.data(),
    createdAt: savedMessage.data()?.createdAt?.toDate().toISOString()
  };
}

// 3. Get Messages
export async function getMessages(
  chatId: string,
  userId: string,
  limit: number
) {
  await verifyMembership(chatId, userId);

  const snapshot = await firestore
    .collection("chats")
    .doc(chatId)
    .collection("messages")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return snapshot.docs.reverse().map((doc) => {
    const data = doc.data();

    return {
      messageId: doc.id,
      senderId: data.senderId,
      text: data.text,
      createdAt: data.createdAt instanceof Timestamp
        ? data.createdAt.toDate().toISOString()
        : null
    };
  });
}

// 4. Mark Message Read
export async function markMessageRead(
  chatId: string,
  messageId: string,
  userId: string
) {
  await verifyMembership(chatId, userId);

  const messageRef = firestore
    .collection("chats")
    .doc(chatId)
    .collection("messages")
    .doc(messageId);

  const receiptRef = firestore
    .collection("chats")
    .doc(chatId)
    .collection("readReceipts")
    .doc(`${messageId}_${userId}`);

  await firestore.runTransaction(async (transaction) => {
    const message = await transaction.get(messageRef);

    if (!message.exists) {
      throw new Error("Message not found");
    }

    const receipt = await transaction.get(receiptRef);

    if (!receipt.exists) {
      transaction.set(receiptRef, {
        messageId,
        userId,
        readAt: FieldValue.serverTimestamp()
      });
    }
  });

  return { messageId, userId, status: "read" };
}

// 5. Update Last Seen Message
export async function updateLastSeen(
  chatId: string,
  userId: string,
  messageId: string
) {
  await verifyMembership(chatId, userId);

  const messageRef = firestore
    .collection("chats")
    .doc(chatId)
    .collection("messages")
    .doc(messageId);

  const message = await messageRef.get();

  if (!message.exists) {
    throw new Error("Message not found");
  }

  const lastSeenRef = firestore
    .collection("chats")
    .doc(chatId)
    .collection("lastSeen")
    .doc(userId);

  await lastSeenRef.set({
    userId,
    messageId,
    lastSeenAt: FieldValue.serverTimestamp()
  });

  return { userId, messageId, status: "updated" };
}

// 6. List User Chats
export async function listUserChats(userId: string) {
  const result = await pool.query(
    `SELECT
       c.id AS chat_id,
       c.created_at,
       c.updated_at,
       ARRAY_AGG(cm.user_id) AS member_ids
     FROM chats c
     JOIN chat_members mine
       ON mine.chat_id = c.id AND mine.user_id = $1
     JOIN chat_members cm
       ON cm.chat_id = c.id
     GROUP BY c.id
     ORDER BY c.updated_at DESC`,
    [userId]
  );

  return result.rows;
}
