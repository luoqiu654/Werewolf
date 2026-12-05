/* 全局状态 + 数据加载 */
const Store = {
  roles: {},        // role_id -> meta
  presets: [],      // 预设牌组
  sessions: [],     // 会话列表
  session: null,    // 当前对局完整状态
  route: 'home',    // home | room
  sessionId: null,

  async loadMeta() {
    const d = await API.get('/api/decks');
    this.roles = d.roles;
    this.presets = d.presets;
  },

  async refreshSessions() {
    const d = await API.get('/api/sessions');
    this.sessions = d.sessions || [];
  },

  // Do not let an old room request replace state after the user navigates away.
  async _applyRoomRequest(request) {
    const id = this.sessionId;
    const navigation = Views._navigation;
    const result = await request(id);
    if (this.route !== 'room' || this.sessionId !== id || Views._navigation !== navigation) {
      throw new Error('对局已切换，请返回原对局查看结果');
    }
    this.session = result;
    return result;
  },

  async createSession(name, deckId) {
    return API.post('/api/sessions', { name, deck_id: deckId });
  },

  async deleteSession(id) {
    await API.del(`/api/sessions/${id}`);
  },

  async updatePlayer(seat, body) {
    return this._applyRoomRequest(id => API.put(`/api/sessions/${id}/players/${seat}`, body));
  },

  async uploadAvatar(seat, file) {
    let upload;
    await this._applyRoomRequest(async id => {
      upload = await API.uploadAvatar(`/api/sessions/${id}/players/${seat}/avatar`, file);
      return API.get(`/api/sessions/${id}`);
    });
    return upload;
  },

  async deal(seat, roleId) {
    return this._applyRoomRequest(id => API.post(`/api/sessions/${id}/deal`, { seat, role_id: roleId }));
  },

  async dealRandom() {
    return this._applyRoomRequest(id => API.post(`/api/sessions/${id}/deal/random`, {}));
  },

  async dealReset() {
    return this._applyRoomRequest(id => API.post(`/api/sessions/${id}/deal/reset`, {}));
  },

  async setPhase(label, note) {
    return this._applyRoomRequest(id => API.put(`/api/sessions/${id}`, { phase: { label, note } }));
  },

  async updateSettings(patch) {
    return this._applyRoomRequest(id => API.put(`/api/sessions/${id}`, { settings: patch }));
  },

  async addLog(text) {
    return this._applyRoomRequest(id => API.post(`/api/sessions/${id}/log`, { type: 'announce', text }));
  },

  async clearLog() {
    return this._applyRoomRequest(id => API.del(`/api/sessions/${id}/log`));
  },

  /** 该座位当前实际生效的 LLM 配置（座位自配优先，否则继承会话默认） */
  effectiveLlm(seat) {
    const p = this.session?.players?.find(x => x.seat === seat) || {};
    const st = this.session?.settings || {};
    const comparableBase = value => (value || '').replace(/\/+$/, '').replace(/\/v1$/, '');
    const mayInheritKey = !p.api_base || comparableBase(p.api_base) === comparableBase(st.llm_base);
    return {
      base: p.api_base || st.llm_base || '',
      key: p.api_key || (mayInheritKey ? st.llm_key : '') || '',
      model: p.model || st.llm_model || '',
    };
  },

  effectiveVoice(seat) {
    const p = this.session?.players?.find(x => x.seat === seat) || {};
    const st = this.session?.settings || {};
    return { api: p.voice_api || st.voice_api || '', key: p.voice_key || st.voice_key || '', voice: p.voice_name || st.voice_name || '' };
  },

  roleName(id) { return this.roles[id]?.name || id; },
  roleColor(id) { return this.roles[id]?.color || '#8fa3b8'; },
  roleFaction(id) { return this.roles[id]?.faction || 'good'; },

  /** 剩余牌：牌组总量 - 已发牌数量 */
  remainingCards() {
    const dealt = this.session?.dealt || {};
    const full = this.buildFullDeck();
    const counts = {};
    for (const r of full) counts[r] = (counts[r] || 0) + 1;
    for (const r of Object.values(dealt)) counts[r] = (counts[r] || 0) - 1;
    const out = [];
    for (const [r, n] of Object.entries(counts)) for (let i = 0; i < n; i++) out.push(r);
    return out;
  },

  buildFullDeck() {
    const preset = this.presets.find(p => p.id === this.session?.deck_id);
    if (!preset) return [];
    const out = [];
    for (const item of preset.roles) for (let i = 0; i < item.n; i++) out.push(item.role);
    return out;
  },
};
