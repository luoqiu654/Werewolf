/* UI 组件：Toast / 弹窗 / 预设头像（SVG data-URI，零外部资源） */
const UI = {
  /* ---------------- Toast ---------------- */
  toast(msg, type = 'info', ms = 3200) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : type === 'ok' ? 'ok' : ''}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, ms - 300);
    setTimeout(() => el.remove(), ms);
  },

  /* ---------------- 弹窗 ---------------- */
  modal(title, bodyHtml, opts = {}) {
    const root = document.getElementById('modal-root');
    const previous = root.lastElementChild;
    const previousFocus = document.activeElement;
    if (previous) { previous.hidden = true; previous.style.display = 'none'; previous.setAttribute('aria-hidden', 'true'); }
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${UI.esc(title)}
          <button type="button" class="m-close" data-close="1" aria-label="关闭">✕</button>
        </h2>
        <div class="m-body">${bodyHtml}</div>
        ${opts.footer !== undefined ? `<div class="modal-actions">${opts.footer}</div>` : ''}
      </div>`;
    // Give form labels their native association, including dynamically rendered dialogs.
    wrap.querySelectorAll('.field').forEach(field => {
      const label = field.querySelector('label');
      const control = field.querySelector('input, select, textarea');
      if (label && control && control.id && !label.htmlFor) label.htmlFor = control.id;
    });
    const focusables = () => [...wrap.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter(el => el.getClientRects().length);
    const onKey = (e) => {
      if (root.lastElementChild !== wrap) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const els = focusables();
      if (!els.length) { e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === els[0]) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === els[els.length - 1]) { e.preventDefault(); els[0].focus(); }
    };
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      opts.onClose?.();
      if (previous && previous.isConnected) { previous.hidden = false; previous.style.display = ''; previous.removeAttribute('aria-hidden'); }
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    };
    wrap.querySelector('[data-close]')?.addEventListener('click', close);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    root.appendChild(wrap);
    document.addEventListener('keydown', onKey);
    focusables()[0]?.focus();
    return {
      el: wrap,
      body: wrap.querySelector('.m-body'),
      close,
      setFooter(html) {
        const fa = wrap.querySelector('.modal-actions');
        if (fa) fa.innerHTML = html;
      },
    };
  },

  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  },

  timeStr(t) {
    const d = new Date(t * 1000);
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  },

  /* ---------------- 预设头像（12 个，色相 + 简单图腾） ---------------- */
  _avatarSvg(i) {
    const hues = ['#5b8def', '#d9a441', '#4cb3a8', '#b78ae0', '#e08a3c', '#c2463f',
                  '#7e1f1c', '#8fa3b8', '#3f8f7d', '#d4739b', '#6b7fd7', '#a8903f'];
    const c = hues[i % 12];
    const glyphs = [
      /* 月牙 */ '<path d="M30 16a16 16 0 0 0 0 32 18 18 0 0 1 0-32z" fill="#0d1117"/>',
      /* 星 */ '<path d="M40 18l5 11 12 2-9 8 2 12-10-6-10 6 2-12-9-8 12-2z" fill="#0d1117"/>',
      /* 盾 */ '<path d="M40 16l14 6v12c0 9-6 15-14 19-8-4-14-10-14-19V22z" fill="#0d1117"/>',
      /* 眼 */ '<ellipse cx="40" cy="40" rx="12" ry="9" fill="#0d1117"/><circle cx="40" cy="40" r="4" fill="#fff"/>',
      /* 王冠 */ '<path d="M28 48l3-16 9 8 9-8 3 16z" fill="#0d1117"/>',
      /* 獠牙 */ '<path d="M28 34l6-10 5 10-5 4zM46 34l6-10 5 10-5 4z" fill="#0d1117"/>',
      /* 镰月 */ '<path d="M48 18a22 22 0 1 0 0 44c-8-6-12-14-12-22s4-16 12-22z" fill="#0d1117"/>',
      /* 叶 */ '<path d="M40 18c-14 2-20 12-20 22 0 8 5 10 8 8 4-2 2-8-2-12 6 2 12 2 14-4 1-4 0-10 0-14z" fill="#0d1117"/>',
      /* 滴水 */ '<path d="M40 16c8 12 12 19 12 26a12 12 0 1 1-24 0c0-7 4-14 12-26z" fill="#0d1117"/>',
      /* 花 */ '<circle cx="40" cy="32" r="7" fill="#0d1117"/><circle cx="32" cy="41" r="6" fill="#0d1117"/><circle cx="48" cy="41" r="6" fill="#0d1117"/><circle cx="35" cy="51" r="5" fill="#0d1117"/><circle cx="45" cy="51" r="5" fill="#0d1117"/>',
      /* 双月 */ '<circle cx="34" cy="40" r="10" fill="#0d1117"/><circle cx="47" cy="34" r="6" fill="#0d1117"/>',
      /* 角 */ '<path d="M30 20c-6 8-6 18 2 26l-3 8 10-4c10-2 12-12 6-18l-8-8z" fill="#0d1117"/>',
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
      <circle cx="40" cy="40" r="40" fill="${c}"/>
      <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
      ${glyphs[i % 12]}
    </svg>`;
  },

  avatarDataUri(i) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(this._avatarSvg(i));
  },

  /** 头像渲染为 HTML（preset:N → SVG data-uri；其他 → URL） */
  avatarHtml(value, size = '') {
    const v = value || 'preset:0';
    let src;
    if (typeof v === 'string' && v.startsWith('preset:')) {
      src = this.avatarDataUri(parseInt(v.slice(7), 10) || 0);
    } else {
      src = v;
    }
    return `<img src="${this.esc(src)}" alt="avatar" ${size ? `style="width:${size}px;height:${size}px"` : ''}>`;
  },
};
