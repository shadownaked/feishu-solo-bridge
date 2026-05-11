/**
 * 独立 MCP Server + 飞书 Webhook 服务器
 * 
 * 将 MCP Server 和飞书 Webhook 接收器合并到一个 Express 服务器中。
 * 适用于部署到独立服务器、Railway、Render、Fly.io 等平台。
 * 
 * 端点:
 *   POST /webhook          - 飞书 Webhook 接收
 *   GET  /mcp              - MCP SSE 连接
 *   POST /mcp              - MCP JSON-RPC
 *   GET  /health           - 健康检查
 */

import express from 'express';
import { createMCPServer } from './lib/mcp-server.js';
import { handleFeishuWebhook } from './lib/feishu-webhook.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(express.json());

// ==========================================
// 健康检查
// ==========================================
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ==========================================
// 飞书 Webhook 接收
// ==========================================
app.post('/webhook', (req, res) => {
  const verificationToken = process.env.FEISHU_VERIFICATION_TOKEN || '';
  const encryptKey = process.env.FEISHU_ENCRYPT_KEY || '';

  const result = handleFeishuWebhook(req.body, req.headers, verificationToken, encryptKey);
  res.status(result.statusCode).json(result.body);
});

// ==========================================
// MCP Server (Streamable HTTP 传输)
// ==========================================
async function setupMCPServer() {
  const mcpServer = createMCPServer();
  
  // 使用 Streamable HTTP 传输
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  });

  await mcpServer.connect(transport);

  // MCP 端点
  app.all('/mcp', async (req, res) => {
    // Token 认证
    const authToken = process.env.MCP_AUTH_TOKEN;
    if (authToken) {
      const clientToken = req.headers['authorization']?.replace('Bearer ', '');
      if (clientToken !== authToken) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
    }

    await transport.handleRequest(req, res);
  });

  console.log('[MCP] MCP Server 已启动，端点: /mcp');
}

// ==========================================
// 启动服务器
// ==========================================
async function start() {
  try {
    await setupMCPServer();
    
    app.listen(PORT, () => {
      console.log(`\n🚀 飞书 ↔ SOLO 桥接服务已启动`);
      console.log(`   服务地址: http://localhost:${PORT}`);
      console.log(`   飞书 Webhook: http://localhost:${PORT}/webhook`);
      console.log(`   MCP Server: http://localhost:${PORT}/mcp`);
      console.log(`   健康检查: http://localhost:${PORT}/health\n`);
    });
  } catch (error) {
    console.error('启动失败:', error);
    process.exit(1);
  }
}

start();
