/* API 层：所有后端请求的统一封装 */
const API = {
  async _req(url, options) {
    const resp = await fetch(url, options);
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const j = await resp.json();
        if (j.detail) detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      } catch (e) { /* ignore */ }
      throw new Error(detail);
    }
    return resp.json();
  },

  get(url) { return this._req(url); },

  async post(url, body) {
    return this._req(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  },

  async put(url, body) {
    return this._req(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  },

  async del(url) {
    return this._req(url, { method: 'DELETE' });
  },

  async uploadAvatar(url, file) {
    const fd = new FormData();
    fd.append('file', file);
    const resp = await fetch(url, { method: 'POST', body: fd });
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try { const j = await resp.json(); if (j.detail) detail = j.detail; } catch (e) { /* ignore */ }
      throw new Error(detail);
    }
    return resp.json();
  },

  /** AI 发言流式调用：POST + SSE 解析 */
  async streamSpeak(url, payload, handlers) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try { const j = await resp.json(); if (j.detail) detail = j.detail; } catch (e) { /* ignore */ }
      throw new Error(detail);
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const msg = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        for (const line of msg.split('\n')) {
          if (!line.startsWith('data:')) continue;
          try {
            const obj = JSON.parse(line.slice(5).trim());
            if (obj.delta) handlers.onDelta?.(obj.delta);
            if (obj.error) handlers.onError?.(obj.error);
            if (obj.done) handlers.onDone?.(obj.text || '');
          } catch (e) { /* ignore malformed chunk */ }
        }
      }
    }
  },
};
