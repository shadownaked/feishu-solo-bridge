/**
 * Vercel Serverless Function - MCP Server HTTP 端点
 * 
 * 路由: 
 *   GET  /api/mcp - SSE 连接端点（SOLO 通过此 URL 连接 MCP Server）
 *   POST /api/mcp - MCP JSON-RPC 请求端点
 * 
 * 注意：Vercel Serverless 环境对长连接有限制。
 * 对于生产环境，建议使用 Vercel 的 Edge Functions 或部署到独立服务器。
 */

import { createMCPServer } from '../../lib/mcp-server.js';

// 创建 MCP Server 实例
const mcpServer = createMCPServer();

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  // 简单的 Token 认证
  const authToken = process.env.MCP_AUTH_TOKEN;
  if (authToken) {
    const clientToken = req.headers['authorization']?.replace('Bearer ', '');
    if (clientToken !== authToken) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  // 处理 CORS（开发用）
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(200).end();
  }

  // SSE 连接
  if (req.method === 'GET') {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');

    // 发送 SSE 保持连接的心跳
    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    // 在 Vercel Serverless 中，长连接会在超时后断开
    // 这里发送初始连接确认
    res.write('event: connected\n');
    res.write('data: {"status":"connected","message":"MCP Server ready. SOLO can now call tools."}\n\n');

    req.on('close', () => {
      clearInterval(keepAlive);
    });

    return;
  }

  // MCP JSON-RPC 请求
  if (req.method === 'POST') {
    try {
      // 读取请求体
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString('utf-8');
      const rpcRequest = JSON.parse(body);

      console.log(`[MCP API] 收到请求: ${rpcRequest.method || 'unknown'}`);

      // 这里需要实际的 MCP 协议处理
      // 由于 Vercel Serverless 的限制，完整的 MCP 协议处理比较复杂
      // 推荐使用下面的独立服务器模式

      return res.status(501).json({
        error: 'MCP over HTTP is not fully supported in Vercel Serverless. Please use the standalone server mode or SSE transport.',
        hint: 'See README.md for deployment options.',
      });
    } catch (error) {
      console.error('[MCP API] 处理出错:', error);
      return res.status(500).json({ error: error.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
