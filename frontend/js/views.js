/* 视图层：首页（会话列表） + 对局房间（法官舞台） */
const Views = {
  el: document.getElementById('view'),
  _speaking: false,      // 是否正在生成发言
  _streamText: '',       // 当前流式文本
  _selectedRole: null,   // 点击选中的待发牌角色
  _navigation: 0,        // 屏蔽已经离开的页面所发出的异步结果

  /* ================================ 首页 ================================ */
  async home() {
    const navigation = ++this._navigation;
    Store.route = 'home';
    try {
      const data = await API.get('/api/sessions');
      if (navigation !== this._navigation) return;
      Store.sessions = data.sessions || [];
    } catch (e) {
      if (navigation !== this._navigation) return;
      UI.toast('加载会话失败：' + e.message, 'error');
    }
    const opts = Store.presets.map(p =>
      `<option value="${p.id}">${UI.esc(p.name)}</option>`).join('');

    this.el.innerHTML = `
      <div class="home">
        <div class="home-hero">
          <h1>AI 狼人杀 · <span>法官舞台</span></h1>
          <p>法官（你）发牌、主持。点击玩家头像配置 AI，点击「发言」让 AI 开口。</p>
        </div>
        <div class="home-bar">
          <input id="new-name" aria-label="对局名称" placeholder="对局名称，例如：镜隐迷踪·首局" maxlength="40">
          <select id="new-deck" aria-label="选择牌组">${opts}</select>
          <button class="btn gold" id="btn-create">开新对局</button>
          <button class="btn ghost" id="btn-appearance-home" title="背景图 / 背景音乐">外观</button>
        </div>
        <div class="section-label">已有对局</div>
        <div class="session-grid" id="session-grid">${this._sessionCards()}</div>
      </div>`;

    document.getElementById('btn-create').addEventListener('click', async () => {
      const name = document.getElementById('new-name').value.trim() || '未命名对局';
      const deckId = document.getElementById('new-deck').value;
      try {
        const s = await Store.createSession(name, deckId);
        if (navigation !== this._navigation) return;
        location.hash = `#/room/${s.id}`;
      } catch (e) { UI.toast('创建失败：' + e.message, 'error'); }
    });
    document.getElementById('btn-appearance-home').addEventListener('click', () => this._openAppearance());

    document.getElementById('session-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = btn.dataset.sid;
      const act = btn.dataset.act;
      if (act === 'open') { location.hash = `#/room/${id}`; return; }
      if (act === 'del') {
        if (!confirm('确定删除这个对局吗？所有配置和记录都会被移除。')) return;
        Store.deleteSession(id).then(() => { if (navigation === this._navigation) Views.home(); }).catch(err => UI.toast('删除失败：' + err.message, 'error'));
      }
    });
  },

  _sessionCards() {
    if (!Store.sessions.length) {
      return `<div class="empty-tip">还没有对局。<br>在上面填个名字、选个牌组，开第一局吧。</div>`;
    }
    return Store.sessions.map(s => `
      <div class="session-card">
        <h3>${UI.esc(s.name)}</h3>
        <div class="sc-meta">
          <span class="sc-tag">${UI.esc(s.deck_name)}</span>
          <span class="sc-tag phase">${UI.esc(s.phase)}</span>
          <span>已发 ${s.dealt_count}/${s.player_count}</span>
          <span>${this._relTime(s.updated_at)}</span>
        </div>
        <div class="sc-actions">
          <button class="btn gold sm" data-act="open" data-sid="${s.id}">进入对局</button>
          <button class="btn ghost danger sm" data-act="del" data-sid="${s.id}">删除</button>
        </div>
      </div>`).join('');
  },

  _relTime(t) {
    const diff = Math.floor(Date.now() / 1000 - t);
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
    return new Date(t * 1000).toLocaleDateString('zh-CN');
  },

  /* ================================ 对局房间 ================================ */
  async room(id) {
    const navigation = ++this._navigation;
    Store.route = 'room';
    try {
      const session = await API.get(`/api/sessions/${encodeURIComponent(id)}`);
      if (navigation !== this._navigation) return;
      Store.sessionId = id;
      Store.session = session;
    } catch (e) {
      if (navigation !== this._navigation) return;
      location.hash = '#/home'; UI.toast('对局不存在或已删除', 'error'); return;
    }
    this._selectedRole = null;
    this._speaking = false;

    this.el.innerHTML = `
      <div class="room">
        <div class="topbar">
          <button class="btn ghost" id="btn-home">← 对局列表</button>
          <div class="tb-title"><h1 id="session-name"></h1><span class="deck-tag" id="deck-name"></span></div>
          <div class="tb-phase">
            <select id="phase-select" aria-label="对局阶段"></select>
            <input id="phase-note" aria-label="阶段备注" placeholder="阶段备注（可选）" maxlength="200">
            <button class="btn gold sm" id="phase-apply">应用</button>
          </div>
          <div class="tb-actions">
            <button class="btn ghost sm" id="btn-appearance" title="背景图 / 背景音乐">外观</button>
            <button class="btn ghost sm" id="btn-settings">全局设置</button>
            <button class="btn ghost sm" id="btn-export">导出记录</button>
            <button class="btn ghost danger sm" id="btn-clear-log">清空记录</button>
          </div>
        </div>
        <div class="room-main">
          <div class="table-wrap">
            <div class="table" id="table">
              <div class="judge-dais">
                <div class="eye">◉</div>
                <div class="label">法官席</div>
                <div class="sub">你主持这局</div>
              </div>
            </div>
          </div>
          <div class="console">
            <div class="csec">
              <div class="csec-title">牌堆<span class="count" id="deck-count"></span></div>
              <div class="deck-tray" id="deck-tray"></div>
              <div class="deck-actions">
                <button class="btn sm" id="btn-deal-random">随机发牌</button>
                <button class="btn ghost sm" id="btn-deal-reset">重置发牌</button>
              </div>
              <div class="hint">把牌拖到座位发牌；或先点一张牌、再点座位。发牌结果只有你（法官）能看到。</div>
            </div>
            <div class="csec">
              <div class="csec-title">法官指令</div>
              <textarea id="judge-instruction" aria-label="法官指令" placeholder="给 AI 的额外指令（可选）。例如：3号查杀了你，请回应；今晚刀 7 号…"></textarea>
              <button class="btn sm" id="btn-announce">发布公告</button>
            </div>
          </div>
        </div>
        <div class="feed">
          <div class="feed-head">
            <span class="feed-title">对局记录</span>
            <span class="feed-meta" id="feed-meta"></span>
          </div>
          <div class="feed-body" id="feed-body"></div>
        </div>
      </div>`;

    this._bindTopbar();
    this._bindConsole();
    this._bindTable();
    this.renderTopbar();
    this.renderSeats();
    this.renderDeck();
    this.renderFeed();

    window.addEventListener('resize', this._onResize);
  },

  _onResize() {
    if (Store.route === 'room' && document.getElementById('table')) Views.positionSeats();
  },

  /* ---------------- 顶栏 ---------------- */
  _bindTopbar() {
    document.getElementById('btn-home').addEventListener('click', () => { location.hash = '#/home'; });
    document.getElementById('phase-apply').addEventListener('click', async () => {
      try {
        await Store.setPhase(
          document.getElementById('phase-select').value,
          document.getElementById('phase-note').value.trim());
        this.renderTopbar();
        UI.toast('阶段已更新', 'ok');
      } catch (e) { UI.toast('更新失败：' + e.message, 'error'); }
    });
    document.getElementById('btn-settings').addEventListener('click', () => this._openSettings());
    document.getElementById('btn-appearance').addEventListener('click', () => this._openAppearance());
    document.getElementById('btn-export').addEventListener('click', () => this._exportLog());
    document.getElementById('btn-clear-log').addEventListener('click', async () => {
      if (!confirm('清空当前对局的全部记录？')) return;
      try { await Store.clearLog(); this.renderFeed(); UI.toast('记录已清空', 'ok'); }
      catch (e) { UI.toast('清空失败：' + e.message, 'error'); }
    });
  },

  renderTopbar() {
    const s = Store.session;
    document.getElementById('session-name').textContent = s.name;
    document.getElementById('deck-name').textContent = s.deck_name;
    const sel = document.getElementById('phase-select');
    const labels = ['休会', '夜晚', '天亮', '警长竞选', '白天发言', '投票', '放逐', '遗言', '游戏结束'];
    sel.innerHTML = labels.map(l => `<option ${l === s.phase.label ? 'selected' : ''}>${l}</option>`).join('');
    document.getElementById('phase-note').value = s.phase.note || '';
  },

  /* ---------------- 控制台 ---------------- */
  _bindConsole() {
    document.getElementById('btn-deal-random').addEventListener('click', async () => {
      if (!confirm('随机发牌会覆盖当前已发的牌，继续？')) return;
      try { await Store.dealRandom(); this.renderSeats(); this.renderDeck(); UI.toast('已随机发牌', 'ok'); }
      catch (e) { UI.toast('发牌失败：' + e.message, 'error'); }
    });
    document.getElementById('btn-deal-reset').addEventListener('click', async () => {
      if (!confirm('收回所有已发的牌？')) return;
      try { await Store.dealReset(); this._selectedRole = null; this.renderSeats(); this.renderDeck(); UI.toast('已收回所有牌', 'ok'); }
      catch (e) { UI.toast('操作失败：' + e.message, 'error'); }
    });
    document.getElementById('btn-announce').addEventListener('click', async () => {
      const text = document.getElementById('judge-instruction').value.trim();
      if (!text) { UI.toast('先输入公告内容', 'error'); return; }
      try { await Store.addLog(text); this.renderFeed(); UI.toast('公告已发布', 'ok'); }
      catch (e) { UI.toast('发布失败：' + e.message, 'error'); }
    });
  },

  /* ---------------- 牌桌与座位 ---------------- */
  _bindTable() {
    const table = document.getElementById('table');
    // 点击头像 → 打开玩家配置（用户核心需求）
    table.addEventListener('click', (e) => {
      if (e.target.closest('.seat-menu, .seat-menu-toggle')) return;
      const avatarBtn = e.target.closest('.avatar-btn');
      if (avatarBtn) {
        const seatEl = avatarBtn.closest('.seat');
        const seat = parseInt(seatEl.dataset.seat, 10);
        if (this._selectedRole) this._dealTo(seat, this._selectedRole);
        else this._openPlayerConfig(seat);
        return;
      }
      // 点击座位其它区域：若已选中某张牌则发牌
      const seatEl = e.target.closest('.seat');
      if (!seatEl) return;
      const seat = parseInt(seatEl.dataset.seat, 10);
      if (this._selectedRole) {
        this._dealTo(seat, this._selectedRole);
      }
    });
    // 拖拽发牌
    table.addEventListener('dragover', (e) => {
      const seatEl = e.target.closest('.seat');
      if (seatEl) { e.preventDefault(); seatEl.classList.add('drag-over'); }
    });
    table.addEventListener('dragleave', (e) => {
      const seatEl = e.target.closest('.seat');
      if (seatEl) seatEl.classList.remove('drag-over');
    });
    table.addEventListener('drop', (e) => {
      const seatEl = e.target.closest('.seat');
      if (!seatEl) return;
      e.preventDefault();
      seatEl.classList.remove('drag-over');
      const role = e.dataTransfer.getData('text/role');
      if (role) this._dealTo(parseInt(seatEl.dataset.seat, 10), role);
    });
    // 座位操作菜单
    table.addEventListener('click', (e) => {
      const toggle = e.target.closest('.seat-menu-toggle');
      if (toggle) {
        const seatEl = toggle.closest('.seat');
        const open = !seatEl.classList.contains('menu-open');
        table.querySelectorAll('.seat.menu-open').forEach(el => {
          el.classList.remove('menu-open');
          el.querySelector('.seat-menu-toggle')?.setAttribute('aria-expanded', 'false');
        });
        seatEl.classList.toggle('menu-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        return;
      }
      const btn = e.target.closest('.sm-btn');
      if (!btn) return;
      const seatEl = btn.closest('.seat');
      const seat = parseInt(seatEl.dataset.seat, 10);
      const act = btn.dataset.act;
      if (act === 'config') { this._openPlayerConfig(seat); return; }
      this._speak(seat, act);
    });
  },

  async _dealTo(seat, roleId) {
    try {
      await Store.deal(seat, roleId);
      this._selectedRole = null;
      this.renderSeats();
      this.renderDeck();
      UI.toast(`已给 ${seat} 号发牌`, 'ok');
    } catch (e) { UI.toast('发牌失败：' + e.message, 'error'); }
  },

  renderSeats() {
    const table = document.getElementById('table');
    const s = Store.session;
    table.querySelectorAll('.seat').forEach(n => n.remove());
    const playerCount = Store.buildFullDeck().length || s.players.length;
    for (const p of s.players.filter(player => player.seat <= playerCount)) {
      const dealt = s.dealt[String(p.seat)];
      const role = dealt ? Store.roles[dealt] : null;
      const chip = role
        ? `<span class="role-chip f-${role.faction}">${UI.esc(role.name)}</span>`
        : `<span class="role-chip undela">未发牌</span>`;
      const div = document.createElement('div');
      div.className = 'seat';
      div.dataset.seat = p.seat;
      div.innerHTML = `
        <div class="seat-inner">
          <button type="button" class="avatar-btn" aria-label="${UI.esc(p.name)}：配置或发牌" title="点击配置 ${UI.esc(p.name)}">${UI.avatarHtml(p.avatar)}</button>
          ${chip}
          <div class="seat-name">${UI.esc(p.name)}</div>
          <button type="button" class="seat-menu-toggle" aria-expanded="false" aria-label="${UI.esc(p.name)}的操作">操作</button>
          <div class="seat-menu">
            <button class="sm-btn" data-act="speak">发言</button>
            <button class="sm-btn" data-act="sheriff">竞选</button>
            <button class="sm-btn" data-act="vote">投票</button>
            <button class="sm-btn" data-act="night">夜间</button>
            <button class="sm-btn danger" data-act="self_destruct">自爆</button>
            <button class="sm-btn" data-act="last_words">遗言</button>
            <button class="sm-btn" data-act="config">配置</button>
          </div>
        </div>`;
      table.appendChild(div);
    }
    this.positionSeats();
  },

  positionSeats() {
    const table = document.getElementById('table');
    if (!table) return;
    const w = table.clientWidth, h = table.clientHeight;
    if (!w || !h) return;
    const rx = Math.max(w / 2 - 96, 70);
    const ry = Math.max(h / 2 - 74, 46);
    const cx = w / 2, cy = h / 2;
    table.querySelectorAll('.seat').forEach((seatEl, i) => {
      const ang = (i / table.querySelectorAll('.seat').length) * Math.PI * 2 - Math.PI / 2;
      seatEl.style.left = (cx + rx * Math.cos(ang)) + 'px';
      seatEl.style.top = (cy + ry * Math.sin(ang)) + 'px';
    });
  },

  /* ---------------- 牌堆 ---------------- */
  renderDeck() {
    const tray = document.getElementById('deck-tray');
    const s = Store.session;
    const remaining = Store.remainingCards();
    const full = Store.buildFullDeck();
    const counts = {};
    for (const r of remaining) counts[r] = (counts[r] || 0) + 1;
    document.getElementById('deck-count').textContent = `剩余 ${remaining.length} 张`;

    tray.innerHTML = [...new Set(full)].map((r, idx) => {
      const meta = Store.roles[r];
      const left = counts[r] || 0;
      const used = left === 0;
      const selected = this._selectedRole === r;
      return `
        <button type="button" class="deck-card ${used ? 'used' : ''} ${selected ? 'selected' : ''}" aria-pressed="${selected}" ${used ? 'disabled' : ''}
             draggable="${used ? 'false' : 'true'}"
             data-role="${r}" data-idx="${idx}"
             style="${used ? 'opacity:.35' : ''}">
          <div class="d-color-bar" style="background:${meta.color}"></div>
          <span class="d-name" style="color:${meta.color}">${UI.esc(meta.name)}</span>
          <span class="d-num">×${left}</span>
        </button>`;
    }).join('');

    tray.querySelectorAll('.deck-card').forEach(card => {
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/role', card.dataset.role);
        e.dataTransfer.effectAllowed = 'copy';
      });
      card.addEventListener('click', () => {
        if (card.dataset.role && !card.classList.contains('used')) {
          this._selectedRole = this._selectedRole === card.dataset.role ? null : card.dataset.role;
          this.renderDeck();
          tray.querySelector(`.deck-card[data-idx="${card.dataset.idx}"]`)?.focus();
        }
      });
    });
  },

  /* ---------------- 记录流 ---------------- */
  renderFeed() {
    const body = document.getElementById('feed-body');
    const s = Store.session;
    document.getElementById('feed-meta').textContent = `${s.log.length} 条`;

    body.innerHTML = s.log.map(e => this._logHtml(e)).join('');
    body.scrollTop = body.scrollHeight;
  },

  _logHtml(e) {
    const who = UI.esc(e.seat_name || (e.seat ? e.seat + '号' : '法官'));
    const badge = e.badge ? `<span class="log-badge">${UI.esc(e.badge)}</span>` : '';
    const avatar = e.seat
      ? (Store.session.players.find(p => p.seat === e.seat) || {}).avatar
      : null;
    const avHtml = e.seat
      ? `<div class="log-avatar">${UI.avatarHtml(avatar)}</div>`
      : `<div class="log-avatar" style="background:#2a2f1c;border-color:var(--gold)"><svg viewBox="0 0 80 80" width="100%" height="100%"><circle cx="40" cy="40" r="16" fill="none" stroke="#d9a441" stroke-width="4"/></svg></div>`;
    const cls = e.type === 'announce' ? ' announce' : e.type === 'error' ? ' error' : '';
    return `
      <div class="log-entry${cls}">
        ${avHtml}
        <div class="log-body">
          <div class="log-meta"><span class="log-who">${who}</span>${badge}<span>${UI.timeStr(e.t)}</span></div>
          <div class="log-text">${UI.esc(e.text)}</div>
        </div>
      </div>`;
  },

  _streamEntry(seat, badge, initialText) {
    const body = document.getElementById('feed-body');
    const p = Store.session.players.find(x => x.seat === seat) || {};
    const div = document.createElement('div');
    div.className = 'log-entry stream';
    div.id = 'stream-entry';
    div.innerHTML = `
      <div class="log-avatar">${UI.avatarHtml(p.avatar)}</div>
      <div class="log-body">
        <div class="log-meta"><span class="log-who">${UI.esc(p.name || seat + '号')}</span>
          <span class="log-badge">${UI.esc(badge)}</span><span>生成中…</span></div>
        <div class="log-text">${UI.esc(initialText)}<span class="stream-caret"></span></div>
      </div>`;
    body.appendChild(div);
    body.scrollTop = body.scrollHeight;
    return div;
  },

  _setStreamText(div, text) {
    const t = div.querySelector('.log-text');
    if (t) {
      t.textContent = text + ' ';
      const caret = document.createElement('span');
      caret.className = 'stream-caret';
      t.appendChild(caret);
      document.getElementById('feed-body').scrollTop = 1e9;
    }
  },

  /* ---------------- AI 发言 ---------------- */
  async _speak(seat, actionType) {
    if (this._speaking) { UI.toast('有发言正在生成，请稍候', 'error'); return; }
    const s = Store.session;
    const navigation = this._navigation;
    const isActive = () => this._navigation === navigation && Store.route === 'room' && Store.sessionId === s.id;
    if (!s.dealt[String(seat)]) { UI.toast(`${seat} 号还没发牌，先在牌堆发牌`, 'error'); return; }
    const cfg = Store.effectiveLlm(seat);
    if (!cfg.base) {
      UI.toast(`${seat} 号未配置 API 地址：点击头像填写（本地模型填 http://localhost:11434，Key 可留空）`, 'error', 5000);
      return;
    }
    const badgeMap = { speak: '发言', sheriff: '警长竞选', vote: '投票', night: '夜间行动', self_destruct: '自爆', last_words: '遗言' };
    const badge = badgeMap[actionType] || '发言';
    const instruction = document.getElementById('judge-instruction')?.value.trim() || '';

    this._speaking = true;
    const seatEl = document.querySelector(`.seat[data-seat="${seat}"]`);
    seatEl?.classList.add('speaking');
    const entry = this._streamEntry(seat, badge, '');

    try {
      await API.streamSpeak(`/api/sessions/${s.id}/speak`, {
        seat, action_type: actionType, instruction: instruction || null,
      }, {
        onDelta: (d) => { if (isActive()) this._setStreamText(entry, entry._buf = (entry._buf || '') + d); },
        onError: (msg) => {
          if (!isActive()) return;
          entry.querySelector('.log-text').textContent = '【生成失败】' + msg;
          entry.classList.add('error');
        },
        onDone: async (text) => {
          const session = await API.get(`/api/sessions/${encodeURIComponent(s.id)}`);
          if (!isActive()) return;
          Store.session = session;
          this.renderFeed();
          this.renderDeck();
        },
      });
    } catch (e) {
      if (!isActive()) return;
      entry.querySelector('.log-text').textContent = '【调用失败】' + e.message;
      entry.classList.add('error');
      UI.toast('发言失败：' + e.message, 'error', 5000);
    } finally {
      if (isActive()) this._speaking = false;
      seatEl?.classList.remove('speaking');
    }
  },

  /* ---------------- 玩家配置弹窗 ---------------- */
  _openPlayerConfig(seat) {
    const s = Store.session;
    const p = s.players.find(x => x.seat === seat) || {};
    const eff = Store.effectiveLlm(seat);
    const effV = Store.effectiveVoice(seat);
    const inherit = !p.api_base && (s.settings.llm_base || '');
    const voiceInherit = !p.voice_api && (s.settings.voice_api || '');

    const m = UI.modal(
      `配置 ${UI.esc(p.name || seat + '号')}`,
      `
      <div class="field">
        <label>AI 头像（点击选择预设 / 从资源库选 / 上传图片 / 填图片地址）</label>
        <div class="avatar-grid" id="avatar-grid">${Array.from({ length: 12 }, (_, i) => `
          <button type="button" class="avatar-opt ${p.avatar === `preset:${i}` ? 'selected' : ''}" data-pre="${i}" aria-label="预设头像 ${i + 1}">${UI.avatarHtml(`preset:${i}`)}</button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;margin-bottom:8px">
          <button class="btn sm" id="avatar-from-lib">从资源库选</button>
          <button class="btn sm" id="avatar-upload">上传本地图片</button>
          <input type="file" id="avatar-file" accept="image/*" style="display:none">
        </div>
        <input id="avatar-url" placeholder="或粘贴图片 URL（http://... / /avatars/xxx.png / /sources/avatar/xxx.png）" value="${UI.esc(p.avatar?.startsWith('preset:') ? '' : p.avatar || '')}">
      </div>
      <div class="divider"></div>
      <div class="field"><label>座位昵称</label><input id="cfg-name" value="${UI.esc(p.name)}" maxlength="12"></div>
      <div class="field">
        <label>API 地址（base_url）</label>
        <input id="cfg-base" placeholder="本地 Ollama：http://localhost:11434" value="${UI.esc(p.api_base)}">
        ${inherit ? `<div class="inherit-note">当前继承会话默认：${UI.esc(s.settings.llm_base)}</div>` : ''}
      </div>
      <div class="field"><label>API Key（本地模型可留空）</label>
        <input id="cfg-key" type="password" placeholder="sk-… / 留空" value="${UI.esc(p.api_key)}">
        <div class="hint">留空时，仅当座位地址为空或与全局地址相同（忽略末尾 /v1 和斜杠）才继承全局 Key。</div></div>
      <div class="field"><label>模型名</label>
        <input id="cfg-model" placeholder="本地模型如 qwen2.5:7b" value="${UI.esc(p.model)}"></div>
      <div class="field"><label>备注</label>
        <textarea id="cfg-note" rows="2" placeholder="这个 AI 的人设 / 扮演风格 / 你的记录…">${UI.esc(p.note)}</textarea></div>
      <div class="divider"></div>
      <div class="field">
        <label>语音朗读（后续接入，现在留空即可）</label>
        <input id="cfg-voice-api" placeholder="语音 API 地址（edge-tts/火山/OpenAI/Azure）" value="${UI.esc(p.voice_api)}">
        <input id="cfg-voice-key" type="password" placeholder="语音 API Key（可留空）" value="${UI.esc(p.voice_key)}" style="margin-top:6px">
        <input id="cfg-voice-name" placeholder="音色名（如 zh-CN-XiaoxiaoNeural）" value="${UI.esc(p.voice_name)}" style="margin-top:6px">
        ${voiceInherit ? `<div class="inherit-note">当前继承会话默认：${UI.esc(s.settings.voice_api)}</div>` : ''}
      </div>
      <div class="inherit-note">当前生效：${eff.base ? UI.esc(eff.base) + (eff.model ? ' / ' + UI.esc(eff.model) : '') : '未配置，发言功能不可用'}</div>
      `,
      {
        footer: `<button class="btn ghost" id="cfg-cancel">取消</button>
                 <button class="btn gold" id="cfg-save">保存配置</button>`,
      });

    m.el.querySelectorAll('.avatar-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        m.el.querySelectorAll('.avatar-opt').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        m.el.querySelector('#avatar-url').value = '';
      });
    });
    m.el.querySelector('#avatar-from-lib').addEventListener('click', () => {
      this._openResourcePicker('avatar', {
        title: '从资源库选头像',
        onPick: async (url) => {
          if (!url) return;
          m.el.querySelector('#avatar-url').value = url;
          m.el.querySelectorAll('.avatar-opt').forEach(o => o.classList.remove('selected'));
        },
      });
    });
    m.el.querySelector('#avatar-upload').addEventListener('click', () => m.el.querySelector('#avatar-file').click());
    m.el.querySelector('#avatar-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await Store.uploadAvatar(seat, file);
        UI.toast('头像已更新', 'ok');
        this.renderSeats();
        m.el.querySelector('#avatar-url').value = Store.session.players.find(p => p.seat === seat)?.avatar || '';
        m.el.querySelectorAll('.avatar-opt').forEach(o => o.classList.remove('selected'));
      } catch (err) { UI.toast('头像上传失败：' + err.message, 'error'); }
    });
    m.el.querySelector('#cfg-cancel').addEventListener('click', m.close);
    m.el.querySelector('#cfg-save').addEventListener('click', async () => {
      const selectedPre = m.el.querySelector('.avatar-opt.selected')?.dataset.pre;
      const avatarUrl = m.el.querySelector('#avatar-url').value.trim();
      let avatar;
      if (avatarUrl) avatar = avatarUrl;
      else if (selectedPre !== undefined) avatar = `preset:${selectedPre}`;
      const body = {
        name: m.el.querySelector('#cfg-name').value.trim() || `${seat}号`,
        api_base: m.el.querySelector('#cfg-base').value.trim(),
        api_key: m.el.querySelector('#cfg-key').value.trim(),
        model: m.el.querySelector('#cfg-model').value.trim(),
        note: m.el.querySelector('#cfg-note').value.trim(),
        voice_api: m.el.querySelector('#cfg-voice-api').value.trim(),
        voice_key: m.el.querySelector('#cfg-voice-key').value.trim(),
        voice_name: m.el.querySelector('#cfg-voice-name').value.trim(),
      };
      if (avatar) body.avatar = avatar;
      try {
        await Store.updatePlayer(seat, body);
        m.close();
        this.renderSeats();
        this.renderTopbar();
        UI.toast(`${seat} 号配置已保存`, 'ok');
      } catch (e) { UI.toast('保存失败：' + e.message, 'error'); }
    });
  },

  /* ---------------- 全局设置弹窗 ---------------- */
  _openSettings() {
    const s = Store.session;
    const st = s.settings || {};
    const m = UI.modal('全局设置（座位未单独配置时继承）', `
      <div class="field">
        <label>默认 LLM · API 地址</label>
        <input id="st-base" placeholder="本地 Ollama：http://localhost:11434" value="${UI.esc(st.llm_base || '')}">
      </div>
      <div class="field"><label>默认 LLM · API Key</label>
        <input id="st-key" type="password" placeholder="sk-… / 留空" value="${UI.esc(st.llm_key || '')}"></div>
      <div class="field"><label>默认 LLM · 模型名</label>
        <input id="st-model" placeholder="qwen2.5:7b" value="${UI.esc(st.llm_model || '')}"></div>
      <div class="divider"></div>
      <div class="field"><label>默认语音 · API 地址（后续接入）</label>
        <input id="st-vapi" placeholder="语音 API 地址" value="${UI.esc(st.voice_api || '')}"></div>
      <div class="field"><label>默认语音 · Key</label>
        <input id="st-vkey" type="password" placeholder="可留空" value="${UI.esc(st.voice_key || '')}"></div>
      <div class="field"><label>默认音色</label>
        <input id="st-vname" placeholder="如 zh-CN-XiaoxiaoNeural" value="${UI.esc(st.voice_name || '')}"></div>
      <div class="inherit-note">在这里填一次，12 个座位就都能发言（除非某个座位单独填了自己的配置）。语音字段现在留空即可。</div>
      `, {
      footer: `<button class="btn ghost" id="st-cancel">取消</button>
               <button class="btn gold" id="st-save">保存</button>`,
    });
    m.el.querySelector('#st-cancel').addEventListener('click', m.close);
    m.el.querySelector('#st-save').addEventListener('click', async () => {
      try {
        await Store.updateSettings({
          llm_base: m.el.querySelector('#st-base').value.trim(),
          llm_key: m.el.querySelector('#st-key').value.trim(),
          llm_model: m.el.querySelector('#st-model').value.trim(),
          voice_api: m.el.querySelector('#st-vapi').value.trim(),
          voice_key: m.el.querySelector('#st-vkey').value.trim(),
          voice_name: m.el.querySelector('#st-vname').value.trim(),
        });
        m.close();
        UI.toast('全局设置已保存', 'ok');
      } catch (e) { UI.toast('保存失败：' + e.message, 'error'); }
    });
  },

  /* ---------------- 导出 ---------------- */
  _exportLog() {
    const s = Store.session;
    const lines = [`【AI 狼人杀 · 对局记录】${s.name}（${s.deck_name}）`, '', `阶段：${s.phase.label}${s.phase.note ? ' · ' + s.phase.note : ''}`, ''];
    for (const e of s.log) {
      const who = e.seat_name || (e.seat ? e.seat + '号' : '法官');
      const badge = e.badge ? `（${e.badge}）` : '';
      lines.push(`[${UI.timeStr(e.t)}] ${who}${badge}：${e.text}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${s.name}_对局记录.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  },

  /* ---------------- 通用资源选择器（头像 / 背景图 / 音乐） ---------------- */
  async _openResourcePicker(type, opts = {}) {
    const titleMap = { avatar: '从资源库选头像', background: '选择背景图片', music: '选择背景音乐' };
    let m;
    m = UI.modal(opts.title || titleMap[type] || '选择资源', '<div class="res-loading">加载中…</div>', {
      footer: '',
      onClose: () => m.el.querySelectorAll('.res-music-item').forEach(el => el._preview?.pause()),
    });

    let files = [];
    try { files = await Resources.list(type); }
    catch (e) { UI.toast('加载资源列表失败：' + e.message, 'error'); }

    const typeLabel = { avatar: '头像', background: '背景图', music: '音乐' }[type];
    const extHint = type === 'music'
      ? '支持 mp3 / wav / ogg / flac / m4a / aac'
      : '支持 jpg / png / gif / webp（gif 可为动图）';

    let body;
    if (!files.length) {
      body = `<div class="res-empty">
        <p>资源库为空。</p>
        <p>把 ${typeLabel} 文件放到以下目录后刷新：</p>
        <p><code>sources/${type}/</code></p>
        <p style="margin-top:8px;font-size:11px;color:var(--text-faint)">${extHint}</p>
        <button class="btn sm" id="res-refresh" style="margin-top:14px">刷新列表</button>
      </div>`;
    } else if (type === 'music') {
      body = `<div class="res-list">${files.map(f => `
        <div class="res-music-item" role="button" tabindex="0" data-url="${UI.esc(f.url)}" data-name="${UI.esc(f.name)}">
          <span class="res-music-name">${UI.esc(f.name)}</span>
          <span class="res-music-size">${(f.size / 1024).toFixed(0)} KB</span>
          <button class="btn sm res-preview">试听</button>
        </div>`).join('')}</div>`;
    } else {
      body = `<div class="res-grid">${files.map(f => `
        <button type="button" class="res-img-item" data-url="${UI.esc(f.url)}" data-name="${UI.esc(f.name)}" title="${UI.esc(f.name)}">
          <img src="${UI.esc(f.url)}" alt="${UI.esc(f.name)}" loading="lazy">
        </button>`).join('')}</div>`;
    }

    const footer = opts.allowClear
      ? `<button class="btn ghost danger" id="res-clear">${opts.clearLabel || '清除选择'}</button>
         <button class="btn ghost" id="res-cancel">取消</button>`
      : `<button class="btn ghost" id="res-cancel">取消</button>`;

    m.body.innerHTML = body;
    m.setFooter(footer);

    m.el.querySelector('#res-cancel')?.addEventListener('click', m.close);
    m.el.querySelector('#res-refresh')?.addEventListener('click', () => { m.close(); this._openResourcePicker(type, opts); });
    m.el.querySelector('#res-clear')?.addEventListener('click', () => { opts.onPick?.('', ''); m.close(); });

    // 图片点击选中
    m.el.querySelectorAll('.res-img-item').forEach(el => {
      el.addEventListener('click', () => { opts.onPick?.(el.dataset.url, el.dataset.name); m.close(); });
    });
    // 音乐：点击选中，试听按钮单独处理
    m.el.querySelectorAll('.res-music-item').forEach(el => {
      el.addEventListener('keydown', e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); } });
      el.addEventListener('click', (e) => {
        if (e.target.closest('.res-preview')) return;
        opts.onPick?.(el.dataset.url, el.dataset.name);
        m.close();
      });
      el.querySelector('.res-preview')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const btn = e.currentTarget;
        if (!el._preview) {
          el._preview = new Audio(el.dataset.url);
          el._preview.addEventListener('ended', () => { btn.textContent = '试听'; });
        }
        if (el._preview.paused) {
          el._preview.play().catch(() => UI.toast('试听失败', 'error'));
          btn.textContent = '停止';
        } else {
          el._preview.pause();
          el._preview.currentTime = 0;
          btn.textContent = '试听';
        }
      });
    });
  },

  /* ---------------- 外观设置弹窗（背景图 + 背景音乐） ---------------- */
  _openAppearance() {
    const bg = Resources.getBackground();
    const music = Resources.getMusic();
    const vol = Resources.getVolume();

    const m = UI.modal('外观与氛围', `
      <div class="field">
        <label>背景图片</label>
        <div class="appearance-row">
          <div class="appearance-preview" id="bg-preview" style="${bg ? `background-image:url('${UI.esc(bg)}')` : ''}">
            ${bg ? '' : '<span>默认深色</span>'}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn sm" id="btn-pick-bg">选择背景</button>
            <button class="btn ghost sm" id="btn-clear-bg" ${bg ? '' : 'disabled'}>恢复默认</button>
          </div>
        </div>
        <div class="hint">从 <code>sources/background/</code> 读取，支持 jpg/png/gif/webp；gif 动图可直接作为背景。</div>
      </div>
      <div class="divider"></div>
      <div class="field">
        <label>背景音乐</label>
        <div class="appearance-row">
          <div class="music-info" id="music-info">${music ? UI.esc(decodeURIComponent(music.split('/').pop())) : '未选择'}</div>
        </div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
          <button class="btn sm" id="btn-pick-music">选择音乐</button>
          <button class="btn sm" id="btn-play-music" ${music ? '' : 'disabled'}>${Resources.isPlaying() ? '暂停' : '播放'}</button>
          <button class="btn ghost sm" id="btn-clear-music" ${music ? '' : 'disabled'}>清除</button>
        </div>
        <div class="field" style="margin-top:12px;margin-bottom:0">
          <label>音量 <span id="vol-val">${Math.round(vol * 100)}%</span></label>
          <input type="range" id="music-vol" min="0" max="100" value="${Math.round(vol * 100)}" style="width:100%;accent-color:var(--gold)">
        </div>
        <div class="hint">从 <code>sources/music/</code> 读取，支持 mp3/wav/ogg/flac/m4a；循环播放，设置保存在本机浏览器。</div>
      </div>
    `, {
      footer: `<button class="btn gold" id="appearance-close">完成</button>`,
    });

    const refresh = () => {
      const bg2 = Resources.getBackground();
      const music2 = Resources.getMusic();
      const pv = m.el.querySelector('#bg-preview');
      if (bg2) { pv.style.backgroundImage = `url('${bg2}')`; pv.innerHTML = ''; }
      else { pv.style.backgroundImage = ''; pv.innerHTML = '<span>默认深色</span>'; }
      m.el.querySelector('#btn-clear-bg').disabled = !bg2;
      m.el.querySelector('#music-info').textContent = music2 ? decodeURIComponent(music2.split('/').pop()) : '未选择';
      m.el.querySelector('#btn-play-music').disabled = !music2;
      m.el.querySelector('#btn-clear-music').disabled = !music2;
      m.el.querySelector('#btn-play-music').textContent = Resources.isPlaying() ? '暂停' : '播放';
    };

    m.el.querySelector('#btn-pick-bg').addEventListener('click', () => {
      this._openResourcePicker('background', {
        title: '选择背景图片',
        onPick: (url) => {
          if (url) {
            Resources.setBackground(url);
            UI.toast('背景已更换', 'ok');
            refresh();
          }
        },
      });
    });
    m.el.querySelector('#btn-clear-bg').addEventListener('click', () => {
      Resources.setBackground('');
      UI.toast('已恢复默认背景', 'ok');
      refresh();
    });
    m.el.querySelector('#btn-pick-music').addEventListener('click', () => {
      this._openResourcePicker('music', {
        title: '选择背景音乐',
        onPick: (url) => {
          if (url) {
            Resources.setMusic(url);
            UI.toast('音乐已设置并播放', 'ok');
            refresh();
          }
        },
      });
    });
    m.el.querySelector('#btn-play-music').addEventListener('click', () => {
      if (Resources.isPlaying()) Resources.pause(); else Resources.play();
      m.el.querySelector('#btn-play-music').textContent = Resources.isPlaying() ? '暂停' : '播放';
    });
    m.el.querySelector('#btn-clear-music').addEventListener('click', () => {
      Resources.setMusic('');
      refresh();
    });
    m.el.querySelector('#music-vol').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10) / 100;
      Resources.setVolume(v);
      m.el.querySelector('#vol-val').textContent = e.target.value + '%';
    });
    m.el.querySelector('#appearance-close').addEventListener('click', m.close);
  },
};
