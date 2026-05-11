/**
 * 消息存储模块
 * 
 * 在 Vercel Serverless 环境下，使用全局变量实现跨请求的消息持久化。
 * Vercel 的 Serverless Functions 在同一实例被复用时可以共享全局变量。
 * 
 * 如需更可靠的持久化，建议接入 Vercel KV 或外部 Redis。
 */

// 消息队列：存储从飞书收到的待处理消息
const messageQueue = [];

// 已处理消息 ID 集合（防止重复处理）
const processedMessages = new Set();

// 最大队列长度
const MAX_QUEUE_SIZE = 100;

/**
 * 添加消息到队列
 * @param {object} message - 飞书消息对象
 * @returns {boolean} 是否添加成功
 */
export function enqueueMessage(message) {
  const messageId = message.message_id || message.event?.message?.message_id;
  
  // 防止重复
  if (messageId && processedMessages.has(messageId)) {
    return false;
  }
  
  if (messageId) {
    processedMessages.add(messageId);
  }
  
  // 构造标准化的消息对象
  const normalizedMessage = {
    id: messageId || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: message.event?.message?.message_type || 'unknown',
    content: message.event?.message?.content || '',
    chatId: message.event?.message?.chat_id || '',
    senderId: message.event?.sender?.sender_id?.user_id || '',
    senderType: message.event?.sender?.sender_type || '',
    timestamp: message.event?.message?.create_time 
      ? new Date(parseInt(message.event.message.create_time) * 1000).toISOString()
      : new Date().toISOString(),
    raw: message,
  };
  
  messageQueue.push(normalizedMessage);
  
  // 限制队列大小
  if (messageQueue.length > MAX_QUEUE_SIZE) {
    messageQueue.shift();
  }
  
  console.log(`[MessageStore] 消息入队: ${normalizedMessage.id}, 队列长度: ${messageQueue.length}`);
  return true;
}

/**
 * 从队列中取出消息（FIFO）
 * @param {number} count - 一次取出的消息数量
 * @returns {Array} 取出的消息数组
 */
export function dequeueMessages(count = 1) {
  const messages = messageQueue.splice(0, count);
  console.log(`[MessageStore] 取出 ${messages.length} 条消息, 剩余: ${messageQueue.length}`);
  return messages;
}

/**
 * 获取队列中的所有消息（不移除）
 * @returns {Array} 消息数组
 */
export function peekMessages() {
  return [...messageQueue];
}

/**
 * 获取队列长度
 * @returns {number}
 */
export function getQueueLength() {
  return messageQueue.length;
}

/**
 * 清空队列
 */
export function clearQueue() {
  const count = messageQueue.length;
  messageQueue.length = 0;
  console.log(`[MessageStore] 队列已清空, 清除了 ${count} 条消息`);
}

/**
 * 存储指令结果（SOLO 执行完任务后，可以存储结果供查询）
 */
const resultStore = new Map();

/**
 * 存储执行结果
 * @param {string} messageId - 关联的消息 ID
 * @param {object} result - 执行结果
 */
export function storeResult(messageId, result) {
  resultStore.set(messageId, {
    ...result,
    storedAt: new Date().toISOString(),
  });
}

/**
 * 获取执行结果
 * @param {string} messageId - 关联的消息 ID
 * @returns {object|null}
 */
export function getResult(messageId) {
  return resultStore.get(messageId) || null;
}
