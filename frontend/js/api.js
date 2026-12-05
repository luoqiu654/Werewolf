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
    if (!resp.body) throw new Error('响应不支持流式读取');
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '', completed = false, failed = false;
    const processEvent = async (message) => {
      const data = message.split(/\r?\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart()).join('\n');
      if (!data) return;
      let obj;
      try { obj = JSON.parse(data); }
      catch (e) { throw new Error('收到无效的流式响应'); }
      if (obj.delta && !failed) await handlers.onDelta?.(obj.delta);
      if (obj.error) { failed = true; await handlers.onError?.(obj.error); }
      if (obj.done) {
        completed = true;
        if (!failed) await handlers.onDone?.(obj.text || '');
      }
    };
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) { buf += decoder.decode(); break; }
        buf += decoder.decode(value, { stream: true });
        let match;
        while ((match = /\r?\n\r?\n/.exec(buf))) {
          const message = buf.slice(0, match.index);
          buf = buf.slice(match.index + match[0].length);
          await processEvent(message);
        }
      }
      if (buf.trim()) await processEvent(buf);
      if (!completed && !failed) throw new Error('连接已中断，发言未完成');
    } finally {
      reader.releaseLock();
    }
  },
};
