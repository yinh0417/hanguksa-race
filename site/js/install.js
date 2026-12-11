/* 홈 화면에 앱으로 설치하기 안내 (.install-tip 칸을 채워요)
   - 안드로이드: 브라우저가 설치를 허락하면 '앱으로 설치' 버튼
   - 아이폰: 설치 버튼이 없어서 누르는 순서를 알려 줘요
   - 이미 앱으로 열었으면 아무것도 보이지 않아요 */
(function () {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const tips = () => document.querySelectorAll('.install-tip');
  const fill = html => tips().forEach(el => { el.innerHTML = html; el.classList.remove('hidden'); });
  const hide = () => tips().forEach(el => el.classList.add('hidden'));

  let evt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    evt = e;
    fill('<p><b>다음부터는 아이콘만 눌러요</b><br>홈 화면에 앱으로 설치하면 QR 없이 바로 들어와요.</p><button type="button" class="btn primary">앱으로 설치</button>');
  });
  window.addEventListener('appinstalled', () => { evt = null; hide(); });
  document.addEventListener('click', e => {
    if (!evt || !e.target.closest('.install-tip .btn')) return;
    const p = evt;
    evt = null;
    hide();
    p.prompt();
  });

  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) {
    fill(/KAKAOTALK|NAVER|Instagram|FBAN/i.test(ua)
      ? '<p><b>다음부터는 아이콘만 눌러요</b><br>이 화면을 Safari로 연 다음, 공유 버튼에서 \'홈 화면에 추가\'를 눌러요.</p>'
      : '<p><b>다음부터는 아이콘만 눌러요</b><br>공유 버튼(네모에 위쪽 화살표)을 누르고 \'홈 화면에 추가\'를 골라요.</p>');
  }
})();
