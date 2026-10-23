/* 入口：加载元数据 + 简易 hash 路由 */
async function boot() {
  Resources.init();
  try {
    await Store.loadMeta();
  } catch (e) {
    UI.toast('无法连接后端服务，请确认已启动：python -m uvicorn backend.main:app --port 21345', 'error', 6000);
  }
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  const h = location.hash || '#/home';
  if (h.startsWith('#/room/')) {
    const id = decodeURIComponent(h.slice('#/room/'.length));
    Views.room(id);
  } else {
    Views.home();
  }
}

boot();
