/**
 * Vercel Serverless Function - 飞书 Webhook 接收端
 * 
 * 路由: POST /api/feishu/webhook
 * 
 * 接收飞书开放平台的事件回调，将消息存入队列。
 * SOLO 通过 MCP Server 的 read_feishu_messages 工具读取这些消息。
 */

import { handleFeishuWebhook } from '../../lib/feishu-webhook.js';

export const config = {
  api: {
    bodyParser: true,
  },
};

export default async function handler(req, res) {
  // 只接受 POST 请求
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const verificationToken = process.env.FEISHU_VERIFICATION_TOKEN || '';
    const encryptKey = process.env.FEISHU_ENCRYPT_KEY || '';

    const result = handleFeishuWebhook(
      req.body,
      req.headers,
      verificationToken,
      encryptKey
    );

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    console.error('[Webhook API] 处理出错:', error);
    // 飞书要求返回 200，否则会重试
    return res.status(200).json({ code: 0, error: 'Internal error' });
  }
}
