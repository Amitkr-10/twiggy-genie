// Minimal standards-compliant MCP Streamable HTTP client (JSON-RPC 2.0).
// Supports both application/json and text/event-stream responses.

const DEFAULT_MCP_URL = process.env.MCP_SERVER_URL || 'http://localhost:4001/mcp';

function parseSseJson(text) {
  const events = text.split(/\r?\n\r?\n/);
  let lastJson = null;

  for (const event of events) {
    const dataLines = event
      .split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trim());

    if (!dataLines.length) continue;
    const raw = dataLines.join('\n');
    if (!raw || raw === '[DONE]') continue;

    try {
      lastJson = JSON.parse(raw);
    } catch {
      // Ignore non-JSON SSE keepalive/comment frames.
    }
  }

  return lastJson;
}

export class McpHttpClient {
  constructor(token, mcpUrl = DEFAULT_MCP_URL) {
    this.token = token;
    this.mcpUrl = mcpUrl;
    this.nextId = 1;
    this.initialized = false;
  }

  async rpc(method, params = {}, isNotification = false) {
    const body = isNotification
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', id: this.nextId++, method, params };

    const response = await fetch(this.mcpUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream'
      },
      body: JSON.stringify(body)
    });

    if (isNotification && (response.status === 202 || response.status === 204)) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();

    let payload = null;
    if (contentType.includes('text/event-stream')) {
      payload = parseSseJson(text);
    } else if (text.trim()) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const errMsg =
        payload?.error?.message ||
        payload?.error ||
        `MCP server returned HTTP ${response.status}`;
      throw new Error(errMsg);
    }

    if (payload?.error) {
      throw new Error(payload.error.message || 'MCP JSON-RPC error');
    }

    return payload?.result ?? null;
  }

  async ensureInitialized() {
    if (this.initialized) return;
    await this.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'twiggy-genie-agent', version: '1.0.0' }
    });
    await this.rpc('notifications/initialized', {}, true).catch(() => null);
    this.initialized = true;
  }

  async listTools() {
    await this.ensureInitialized();
    const result = await this.rpc('tools/list', {});
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  async callTool(name, args = {}) {
    await this.ensureInitialized();
    const result = await this.rpc('tools/call', {
      name,
      arguments: args
    });

    const textPart = Array.isArray(result?.content)
      ? result.content.find(c => c.type === 'text')?.text
      : '';

    let parsed = null;
    if (textPart) {
      try {
        parsed = JSON.parse(textPart);
      } catch {
        parsed = textPart;
      }
    }

    return {
      isError: Boolean(result?.isError),
      data: parsed,
      rawText: textPart || ''
    };
  }
}
