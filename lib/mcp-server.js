/**
 * MCP Server 模块
 * 
 * 实现一个符合 MCP 协议的 Server，暴露以下工具供 SOLO 调用：
 * 
 * 1. read_feishu_messages - 读取飞书新消息队列
 * 2. get_feishu_message_count - 获取队列中的消息数量
 * 3. store_task_result - 存储任务执行结果
 * 4. get_task_result - 获取任务执行结果
 * 5. clear_feishu_messages - 清空消息队列
 * 
 * 传输方式：Streamable HTTP（兼容 SSE）
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  dequeueMessages,
  peekMessages,
  getQueueLength,
  clearQueue,
  storeResult,
  getResult,
} from './message-store.js';

/**
 * 创建并配置 MCP Server
 * @returns {McpServer}
 */
export function createMCPServer() {
  const server = new McpServer({
    name: 'feishu-solo-bridge',
    version: '1.0.0',
    description: '飞书 ↔ SOLO 双向桥接服务。接收飞书 Webhook 消息，供 SOLO 读取和处理。',
  });

  // ==========================================
  // 工具 1：读取飞书新消息
  // ==========================================
  server.tool(
    'read_feishu_messages',
    '读取飞书新消息队列中的消息。SOLO 应定期调用此工具检查是否有来自飞书的新指令。',
    {
      count: z.number().min(1).max(20).default(5).describe('一次读取的消息数量，最多20条'),
      remove: z.boolean().default(true).describe('读取后是否从队列中移除（默认 true）'),
    },
    async ({ count, remove }) => {
      const messages = remove ? dequeueMessages(count) : peekMessages().slice(0, count);
      
      if (messages.length === 0) {
        return {
          content: [{
            type: 'text',
            text: '当前没有新的飞书消息。',
          }],
        };
      }

      // 格式化消息列表
      const formatted = messages.map((msg, index) => {
        return `[${index + 1}] 消息ID: ${msg.id}
    类型: ${msg.type}
    发送者: ${msg.senderId} (${msg.senderType})
    群组: ${msg.chatId}
    时间: ${msg.timestamp}
    内容: ${msg.content}`;
      }).join('\n\n');

      return {
        content: [{
          type: 'text',
          text: `收到 ${messages.length} 条飞书新消息：\n\n${formatted}`,
        }],
      };
    }
  );

  // ==========================================
  // 工具 2：获取消息队列状态
  // ==========================================
  server.tool(
    'get_feishu_queue_status',
    '获取飞书消息队列的当前状态（消息数量等）。',
    {},
    async () => {
      const length = getQueueLength();
      return {
        content: [{
          type: 'text',
          text: length > 0
            ? `飞书消息队列中有 ${length} 条待处理消息。请调用 read_feishu_messages 读取。`
            : '飞书消息队列为空，没有待处理的消息。',
        }],
      };
    }
  );

  // ==========================================
  // 工具 3：存储任务结果
  // ==========================================
  server.tool(
    'store_task_result',
    '存储 SOLO 执行任务的结果，关联到对应的飞书消息 ID。',
    {
      messageId: z.string().describe('关联的飞书消息 ID'),
      result: z.string().describe('任务执行结果的文本描述'),
      status: z.enum(['success', 'partial', 'failed']).default('success').describe('任务执行状态'),
    },
    async ({ messageId, result, status }) => {
      storeResult(messageId, { result, status });
      return {
        content: [{
          type: 'text',
          text: `任务结果已存储。消息ID: ${messageId}, 状态: ${status}`,
        }],
      };
    }
  );

  // ==========================================
  // 工具 4：获取任务结果
  // ==========================================
  server.tool(
    'get_task_result',
    '获取之前存储的任务执行结果。',
    {
      messageId: z.string().describe('关联的飞书消息 ID'),
    },
    async ({ messageId }) => {
      const result = getResult(messageId);
      if (!result) {
        return {
          content: [{
            type: 'text',
            text: `未找到消息 ${messageId} 的任务结果。`,
          }],
        };
      }
      return {
        content: [{
          type: 'text',
          text: `任务结果 (消息 ${messageId}):\n状态: ${result.status}\n结果: ${result.result}\n存储时间: ${result.storedAt}`,
        }],
      };
    }
  );

  // ==========================================
  // 工具 5：清空消息队列
  // ==========================================
  server.tool(
    'clear_feishu_messages',
    '清空飞书消息队列中的所有未处理消息。',
    {},
    async () => {
      const length = getQueueLength();
      clearQueue();
      return {
        content: [{
          type: 'text',
          text: length > 0
            ? `已清空 ${length} 条飞书消息。`
            : '消息队列已经是空的。',
        }],
      };
    }
  );

  return server;
}
