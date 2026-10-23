/* 全局资源管理：背景图 / 背景音乐，持久化到 localStorage（用户本地偏好，不影响对局数据） */
const Resources = {
  KEY_BG: 'aw_background',
  KEY_MUSIC: 'aw_music',
  KEY_VOL: 'aw_volume',
  _audio: null,

  /* 列出 sources/{type}/ 下的文件（avatar / background / music） */
  async list(type) {
    const d = await API.get(`/api/sources?type=${encodeURIComponent(type)}`);
    return d.files || [];
  },

  /* ==================== 背景图 ==================== */
  getBackground() { return localStorage.getItem(this.KEY_BG) || ''; },

  setBackground(url) {
    if (url) localStorage.setItem(this.KEY_BG, url);
    else localStorage.removeItem(this.KEY_BG);
    this._applyBackground();
  },

  _applyBackground() {
    const url = this.getBackground();
    const body = document.body;
    if (url) {
      body.style.backgroundImage = `url("${url}")`;
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center center';
      body.style.backgroundAttachment = 'fixed';
      body.style.backgroundRepeat = 'no-repeat';
      body.classList.add('has-custom-bg');
    } else {
      body.style.backgroundImage = '';
      body.style.backgroundSize = '';
      body.style.backgroundPosition = '';
      body.style.backgroundAttachment = '';
      body.style.backgroundRepeat = '';
      body.classList.remove('has-custom-bg');
    }
  },

  /* ==================== 背景音乐 ==================== */
  getMusic() { return localStorage.getItem(this.KEY_MUSIC) || ''; },
  getVolume() { return parseFloat(localStorage.getItem(this.KEY_VOL) || '0.5'); },

  setMusic(url) {
    if (url) localStorage.setItem(this.KEY_MUSIC, url);
    else localStorage.removeItem(this.KEY_MUSIC);
    if (this._audio) {
      this._audio.pause();
      this._audio.src = url || '';
      if (url) this._audio.play().catch(() => { /* 自动播放被拦截时静默，等用户交互 */ });
    }
  },

  setVolume(v) {
    const clamped = Math.max(0, Math.min(1, v));
    localStorage.setItem(this.KEY_VOL, String(clamped));
    if (this._audio) this._audio.volume = clamped;
  },

  play() {
    if (this._audio && this._audio.src) this._audio.play().catch(() => {});
  },

  pause() { if (this._audio) this._audio.pause(); },

  isPlaying() {
    return !!(this._audio && this._audio.src && !this._audio.paused);
  },

  /* ==================== 初始化 ==================== */
  init() {
    this._audio = new Audio();
    this._audio.loop = true;
    this._audio.volume = this.getVolume();
    const m = this.getMusic();
    if (m) {
      this._audio.src = m;
      // 浏览器自动播放策略：首次用户点击后再尝试播放
      const tryPlay = () => {
        this._audio.play().catch(() => {});
        document.removeEventListener('click', tryPlay);
      };
      document.addEventListener('click', tryPlay, { once: true });
    }
    this._applyBackground();
  },
};
