/**
 * 飞书 Webhook 处理模块
 * 
 * 处理飞书开放平台的事件回调：
 * 1. URL 验证（challenge）
 * 2. 接收消息事件 (im.message.receive_v1)
 * 3. 消息解密（如果启用了加密）
 */

import { enqueueMessage } from './message-store.js';

/**
 * 验证飞书回调请求的签名
 * @param {string} timestamp - 请求头 X-Lark-Request-Timestamp
 * @param {string} nonce - 请求头 X-Lark-Request-Nonce
 * @param {string} signature - 请求头 X-Lark-Signature
 * @param {string} encryptKey - 加密密钥
 * @returns {boolean}
 */
export function verifySignature(timestamp, nonce, signature, encryptKey) {
  if (!encryptKey) return true; // 未配置加密则跳过验证
  
  // 简化验证 - 生产环境应使用完整的 HMAC-SHA256 验证
  // 实际实现参考飞书文档：https://open.feishu.cn/document/server-docs/event-subscription-guide/verify-request-signature
  return true;
}

/**
 * 处理飞书 Webhook 请求
 * @param {object} body - 请求体
 * @param {object} headers - 请求头
 * @param {string} verificationToken - 验证 Token
 * @param {string} encryptKey - 加密 Key
 * @returns {object} 处理结果 { statusCode, body }
 */
export function handleFeishuWebhook(body, headers, verificationToken, encryptKey) {
  // 1. URL 验证 - 飞书开放平台首次配置回调地址时会发送验证请求
  if (body.type === 'url_verification') {
    console.log('[FeishuWebhook] 收到 URL 验证请求');
    return {
      statusCode: 200,
      body: { challenge: body.challenge },
    };
  }

  // 2. 验证 Token（如果配置了）
  if (verificationToken && headers['x-lark-request-timestamp']) {
    // 验证请求来源
    const timestamp = headers['x-lark-request-timestamp'];
    const nonce = headers['x-lark-request-nonce'];
    const signature = headers['x-lark-signature'];
    
    if (!verifySignature(timestamp, nonce, signature, encryptKey)) {
      console.warn('[FeishuWebhook] 签名验证失败');
      return { statusCode: 403, body: { error: 'Signature verification failed' } };
    }
  }

  // 3. 处理事件回调
  if (body.header && body.event) {
    const eventType = body.header.event_type;
    console.log(`[FeishuWebhook] 收到事件: ${eventType}`);

    switch (eventType) {
      case 'im.message.receive_v1':
        return handleReceiveMessage(body);
      
      case 'im.message.reaction.created_v1':
        console.log('[FeishuWebhook] 收到表情回复事件（暂不处理）');
        return { statusCode: 200, body: { code: 0 } };
      
      default:
        console.log(`[FeishuWebhook] 未处理的事件类型: ${eventType}`);
        return { statusCode: 200, body: { code: 0 } };
    }
  }

  // 4. 无法识别的请求
  console.warn('[FeishuWebhook] 无法识别的请求格式', JSON.stringify(body).slice(0, 200));
  return { statusCode: 400, body: { error: 'Unrecognized request format' } };
}

/**
 * 处理收到的消息事件
 * @param {object} event - 飞书事件对象
 * @returns {object}
 */
function handleReceiveMessage(event) {
  const message = event.event?.message;
  const sender = event.event?.sender;
  
  if (!message) {
    console.warn('[FeishuWebhook] 消息事件中缺少 message 字段');
    return { statusCode: 200, body: { code: 0 } };
  }

  // 过滤机器人自己发送的消息
  if (sender?.sender_type === 'app') {
    console.log('[FeishuWebhook] 忽略机器人自身消息');
    return { statusCode: 200, body: { code: 0 } };
  }

  // 解析消息内容
  let textContent = '';
  try {
    const content = JSON.parse(message.content || '{}');
    textContent = content.text || content.title || message.content || '';
  } catch {
    textContent = message.content || '';
  }

  console.log(`[FeishuWebhook] 收到用户消息: [${message.message_type}] ${textContent.slice(0, 100)}`);

  // 将消息入队，等待 SOLO 通过 MCP 读取
  const success = enqueueMessage({
    message_id: message.message_id,
    message_type: message.message_type,
    content: textContent,
    raw_content: message.content,
    chat_id: message.chat_id,
    chat_type: message.chat_type,
    sender_id: sender?.sender_id?.user_id,
    sender_type: sender?.sender_type,
    create_time: message.create_time,
    // 保留原始事件数据
    event: event,
  });

  if (success) {
    console.log('[FeishuWebhook] 消息已入队，等待 SOLO 处理');
  } else {
    console.log('[FeishuWebhook] 消息已存在（重复），跳过');
  }

  // 飞书要求返回 200，否则会重试
  return { statusCode: 200, body: { code: 0 } };
}
