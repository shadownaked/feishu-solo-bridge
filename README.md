# 飞书 ↔ SOLO 双向桥接服务

让 SOLO 能够实时接收飞书消息指令，实现"在飞书中直接操作 SOLO"的体验。

## 架构概览

```
┌──────────┐     Webhook      ┌─────────────────────┐    MCP/HTTP    ┌──────────┐
│  飞书用户  │ ──────────────→ │  桥接服务 (Vercel)   │ ←──────────── │   SOLO    │
│          │                  │                     │               │          │
│  发消息   │ ←────────────── │  接收消息 → 存入队列  │  读取消息队列   │  执行任务  │
└──────────┘    飞书API回复    └─────────────────────┘               └──────────┘
```

**工作流程：**
1. 您在飞书中给机器人发消息
2. 飞书通过 Webhook 将消息推送到桥接服务
3. 桥接服务将消息存入队列
4. SOLO 通过 MCP 工具定期检查队列
5. SOLO 读取消息 → 执行任务 → 通过 lark-mcp 将结果发回飞书

## 部署方式

### 方式一：独立服务器部署（推荐）

适用于 Railway、Render、Fly.io、自有服务器等支持 Node.js 长连接的平台。

#### 1. 克隆项目

```bash
git clone https://github.com/your-username/feishu-solo-bridge.git
cd feishu-solo-bridge
npm install
```

#### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env，填入实际值
```

#### 3. 本地测试

```bash
node server.js
```

服务启动后：
- 飞书 Webhook: `http://localhost:3000/webhook`
- MCP Server: `http://localhost:3000/mcp`
- 健康检查: `http://localhost:3000/health`

#### 4. 部署到 Railway（示例）

```bash
# 安装 Railway CLI
npm i -g @railway/cli

# 登录
railway login

# 初始化项目
railway init

# 设置环境变量
railway variables set FEISHU_APP_ID=cli_xxx
railway variables set FEISHU_APP_SECRET=xxx
railway variables set FEISHU_VERIFICATION_TOKEN=xxx
railway variables set MCP_AUTH_TOKEN=your-custom-token

# 部署
railway up
```

部署成功后，Railway 会提供一个公开 URL（如 `https://xxx.up.railway.app`）。

---

### 方式二：Vercel 部署（有限支持）

> ⚠️ Vercel Serverless Functions 对长连接有限制（10秒超时），MCP 的 SSE 长连接可能不稳定。
> 推荐使用方式一。

```bash
# 安装 Vercel CLI
npm i -g vercel

# 部署
vercel

# 设置环境变量
vercel env add FEISHU_APP_ID
vercel env add FEISHU_APP_SECRET
vercel env add FEISHU_VERIFICATION_TOKEN
vercel env add MCP_AUTH_TOKEN
```

---

## 飞书机器人配置

### 步骤 1：创建/选择飞书应用

1. 打开 [飞书开放平台](https://open.feishu.cn/)
2. 进入 **应用管理** → **创建应用**（或选择已有应用）
3. 记下 **App ID** 和 **App Secret**

### 步骤 2：配置事件订阅

1. 进入应用 → **事件与回调** → **事件配置**
2. 选择 **使用请求地址接收事件**
3. 填入 Webhook 地址：`https://your-domain.com/webhook`
4. 保存后飞书会发送验证请求，桥接服务会自动处理

### 步骤 3：添加事件

在 **事件管理** 中添加以下事件：

| 事件名称 | 事件标识 | 说明 |
|---------|---------|------|
| 接收消息 | `im.message.receive_v1` | 接收用户发送给机器人的消息 |

### 步骤 4：配置权限

在 **权限管理** 中申请以下权限：

| 权限 | 权限标识 | 说明 |
|------|---------|------|
| 获取与发送单聊、群组消息 | `im:message` | 机器人发送消息 |
| 读取消息 | `im:message:readonly` | 读取消息内容 |
| 获取用户基本信息 | `contact:user.base:readonly` | 识别发送者 |

### 步骤 5：发布应用

1. 在 **版本管理与发布** 中创建版本
2. 提交审核（企业内部应用可直接发布）

---

## SOLO 端配置

### 添加 MCP Server

在 Trae IDE 中：

1. 打开 **设置** → **MCP**
2. 点击 **手动添加**
3. 粘贴以下配置（替换 URL 和 Token）：

```json
{
  "mcpServers": {
    "feishu-bridge": {
      "type": "sse",
      "url": "https://your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer your-custom-mcp-auth-token"
      }
    }
  }
}
```

### 验证连接

配置完成后，SOLO 会自动加载 `feishu-bridge` MCP Server，您将获得以下工具：

| 工具名 | 说明 |
|-------|------|
| `read_feishu_messages` | 读取飞书新消息队列 |
| `get_feishu_queue_status` | 查看队列状态 |
| `store_task_result` | 存储任务执行结果 |
| `get_task_result` | 获取任务执行结果 |
| `clear_feishu_messages` | 清空消息队列 |

---

## 使用方式

### 自动化模式（推荐）

在 SOLO 中设置定时任务，定期检查飞书消息：

> "每分钟检查一次飞书消息队列，如果有新消息就根据内容执行对应任务，并将结果通过飞书发送给我。"

SOLO 会：
1. 调用 `read_feishu_messages` 检查新消息
2. 根据消息内容判断需要执行的任务
3. 执行任务（生成文档、搜索信息、处理数据等）
4. 通过 `lark-mcp` 将结果发送到飞书对话

### 手动模式

直接在 SOLO 对话中说：

> "帮我看看飞书上有没有新消息"

SOLO 会调用 `read_feishu_messages` 读取队列。

---

## 消息格式建议

为了让 SOLO 更好地理解您的指令，建议使用以下消息格式：

```
@机器人 [任务类型] 任务描述

示例：
@机器人 生成文档 帮我写一份本周工作总结
@机器人 搜索信息 查一下2026年AI发展趋势
@机器人 数据分析 分析一下这份销售数据
```

---

## 持久化存储（可选）

默认使用内存存储，Vercel Serverless 环境下每次请求可能丢失数据。

### 使用 Vercel KV

```bash
vercel env add KV_REST_API_URL
vercel env add KV_REST_API_TOKEN
```

然后修改 `lib/message-store.js`，将内存存储替换为 Vercel KV。

### 使用 Redis

设置环境变量 `REDIS_URL`，然后在代码中接入 Redis 客户端。

---

## 故障排查

### 飞书 Webhook 验证失败
- 确认 Webhook URL 可以从公网访问
- 检查服务是否正常运行（访问 `/health` 端点）
- 查看飞书开放平台的事件订阅配置

### SOLO 无法连接 MCP Server
- 确认 MCP Server URL 正确
- 检查 `MCP_AUTH_TOKEN` 是否匹配
- 确认服务器防火墙允许入站连接

### 消息丢失
- Vercel Serverless 环境下内存不持久，建议使用 Redis/KV
- 检查消息队列是否已满（默认 100 条上限）

---

## 项目结构

```
feishu-solo-bridge/
├── api/
│   ├── feishu/
│   │   └── webhook.js      # Vercel: 飞书 Webhook 端点
│   └── mcp.js              # Vercel: MCP 端点（有限支持）
├── lib/
│   ├── feishu-webhook.js   # 飞书事件处理逻辑
│   ├── mcp-server.js       # MCP Server 定义（工具）
│   └── message-store.js    # 消息存储模块
├── server.js               # 独立服务器（推荐）
├── package.json
├── .env.example            # 环境变量模板
├── .gitignore
└── README.md               # 本文件
```

## License

MIT
