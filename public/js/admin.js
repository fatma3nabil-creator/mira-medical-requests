'use strict';

(() => {
  const {
    showToast,
    copyText,
    escapeHtml,
    formatRelativeTime,
    formatDateTime,
    buildWhatsAppUrl,
  } = window.PH_UTILS;

  const loginSection = document.getElementById('login-section');
  const adminSection = document.getElementById('admin-section');
  const logoutBtn = document.getElementById('btn-logout');
  const copyLinkBtn = document.getElementById('btn-copy-doctor-link');
  const loginForm = document.getElementById('login-form');
  const loginError = document.getElementById('login-error');
  const pinInput = document.getElementById('admin-pin-input');

  const tabPending = document.getElementById('tab-pending');
  const tabConfirmed = document.getElementById('tab-confirmed');
  const countPendingEl = document.getElementById('count-pending');
  const countConfirmedEl = document.getElementById('count-confirmed');
  const searchInput = document.getElementById('admin-search');
  const listEl = document.getElementById('requests-list');

  const viewerModal = document.getElementById('viewer-modal');
  const viewerTitle = document.getElementById('viewer-modal-title');
  const viewerImg = document.getElementById('viewer-img');
  const viewerPdfBox = document.getElementById('viewer-pdf-box');
  const viewerPdfLink = document.getElementById('viewer-pdf-link');
  const downloadBtn = document.getElementById('btn-download-file');

  const deleteModal = document.getElementById('delete-modal');
  const deleteDesc = document.getElementById('delete-modal-desc');

  let allItems = [];
  let activeTab = 'pending'; // 'pending' | 'confirmed'
  let pendingDeleteId = null;
  let imgScale = 1;
  let imgRotate = 0;

  const COPY_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
  const CHECK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  const TRASH_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  function fileUrl(filename, download = false) {
    return `/api/admin/uploads/${encodeURIComponent(filename)}${download ? '?download=1' : ''}`;
  }

  function showLogin() {
    loginSection.style.display = 'block';
    adminSection.style.display = 'none';
    logoutBtn.style.display = 'none';
    copyLinkBtn.style.display = 'none';
    pinInput.focus();
  }

  function showAdmin() {
    loginSection.style.display = 'none';
    adminSection.style.display = 'block';
    logoutBtn.style.display = 'inline-flex';
    copyLinkBtn.style.display = 'inline-flex';
  }

  function applyTransform() {
    viewerImg.style.transform = `scale(${imgScale}) rotate(${imgRotate}deg)`;
  }

  function openLicenseViewer(item) {
    if (!item || !item.file) return;
    imgScale = 1;
    imgRotate = 0;
    applyTransform();

    viewerTitle.textContent = `ترخيص: ${item.doctorName}`;
    downloadBtn.href = fileUrl(item.file.filename, true);
    const isPdf = item.file.mimeType === 'application/pdf' || /\.pdf$/i.test(item.file.filename);

    if (isPdf) {
      viewerImg.style.display = 'none';
      viewerPdfBox.style.display = 'block';
      viewerPdfLink.href = fileUrl(item.file.filename);
    } else {
      viewerPdfBox.style.display = 'none';
      viewerImg.style.display = 'block';
      viewerImg.src = fileUrl(item.file.filename);
    }

    viewerModal.classList.add('open');
  }

  function render() {
    const pendingCount = allItems.filter((x) => x.status !== 'confirmed').length;
    const confirmedCount = allItems.filter((x) => x.status === 'confirmed').length;
    countPendingEl.textContent = pendingCount;
    countConfirmedEl.textContent = confirmedCount;

    tabPending.classList.toggle('active', activeTab === 'pending');
    tabPending.setAttribute('aria-selected', activeTab === 'pending' ? 'true' : 'false');
    tabConfirmed.classList.toggle('active', activeTab === 'confirmed');
    tabConfirmed.setAttribute('aria-selected', activeTab === 'confirmed' ? 'true' : 'false');

    const q = searchInput.value.trim().toLowerCase();
    const list = allItems.filter((item) => {
      const isConfirmed = item.status === 'confirmed';
      if (activeTab === 'pending' && isConfirmed) return false;
      if (activeTab === 'confirmed' && !isConfirmed) return false;
      if (q) {
        const hay = `${item.doctorName} ${item.phone} ${item.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (list.length === 0) {
      listEl.innerHTML = `
        <div class="card empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2"/>
            <line x1="7" y1="9" x2="17" y2="9"/>
            <line x1="7" y1="13" x2="13" y2="13"/>
          </svg>
          <h3>${activeTab === 'pending' ? 'مفيش طلبات جديدة حالياً' : 'لسه مفيش طلبات متأكدة'}</h3>
          <p style="margin:0; font-size:0.88rem;">${activeTab === 'pending' ? 'لما أي دكتور يبعت بياناته وصورة الترخيص هتظهر هنا فوراً.' : 'لما تضغطي تأكيد على أي طلب هيظهر هنا.'}</p>
        </div>`;
      return;
    }

    listEl.innerHTML = list
      .map((item) => {
        const isConfirmed = item.status === 'confirmed';
        const isPdf = item.file && (item.file.mimeType === 'application/pdf' || /\.pdf$/i.test(item.file.filename));
        const thumbHtml = !item.file
          ? `<div class="simple-thumb simple-thumb-pdf">—</div>`
          : isPdf
            ? `<button type="button" class="simple-thumb-btn" data-view="${escapeHtml(item.id)}" aria-label="فتح ملف الترخيص">
                <span class="simple-thumb simple-thumb-pdf">PDF</span>
                <span class="thumb-caption">فتح الملف</span>
              </button>`
            : `<button type="button" class="simple-thumb-btn" data-view="${escapeHtml(item.id)}" aria-label="عرض صورة الترخيص">
                <img class="simple-thumb" src="${fileUrl(item.file.filename)}" alt="ترخيص ${escapeHtml(item.doctorName)}" loading="lazy" />
                <span class="thumb-caption">عرض الصورة</span>
              </button>`;

        const waUrl = buildWhatsAppUrl(item);

        const actionSideHtml = isConfirmed
          ? `
            <div class="simple-action-col">
              <span class="status-badge status-confirmed">تم ✓</span>
              ${item.confirmedAt ? `<span class="simple-time">${escapeHtml(formatDateTime(item.confirmedAt))}</span>` : ''}
              <div class="simple-mini-actions">
                <a class="btn btn-whatsapp btn-sm" href="${waUrl}" target="_blank" rel="noopener">واتساب</a>
                <button type="button" class="btn btn-secondary btn-sm" data-undo="${escapeHtml(item.id)}">إرجاع</button>
                <button type="button" class="copy-icon-btn" data-delete="${escapeHtml(item.id)}" title="حذف الطلب" aria-label="حذف الطلب">${TRASH_SVG}</button>
              </div>
            </div>`
          : `
            <div class="simple-action-col">
              <span class="confirm-hint">خلصته عندك على الجهاز؟</span>
              <button type="button" class="btn btn-primary simple-confirm-btn" data-confirm="${escapeHtml(item.id)}" id="confirm-btn-${escapeHtml(item.id)}">
                ${CHECK_SVG}
                تأكيد
              </button>
              <div class="simple-mini-actions">
                <a class="btn btn-secondary btn-sm" href="${waUrl}" target="_blank" rel="noopener">واتساب</a>
                <button type="button" class="copy-icon-btn" data-delete="${escapeHtml(item.id)}" title="حذف الطلب" aria-label="حذف الطلب">${TRASH_SVG}</button>
              </div>
            </div>`;

        return `
          <article class="card simple-req-card ${isConfirmed ? 'is-done' : ''}" id="card-${escapeHtml(item.id)}">
            <div class="simple-req-main">
              ${thumbHtml}
              <div class="simple-req-info">
                <div class="simple-name-row">
                  <h2 class="simple-doc-name">${escapeHtml(item.doctorName)}</h2>
                  <button type="button" class="copy-icon-btn" data-copy="${escapeHtml(item.doctorName)}" title="نسخ الاسم" aria-label="نسخ الاسم">${COPY_SVG}</button>
                </div>
                <div class="simple-phone-row">
                  <span class="mono simple-phone">${escapeHtml(item.phone)}</span>
                  <button type="button" class="copy-icon-btn" data-copy="${escapeHtml(item.phone)}" title="نسخ الرقم" aria-label="نسخ الرقم">${COPY_SVG}</button>
                </div>
                <div class="simple-meta">
                  <span>${escapeHtml(formatRelativeTime(item.createdAt))}</span>
                  <span class="mono">${escapeHtml(item.id)}</span>
                  ${item.isDemo ? '<span class="demo-pill">تجريبي</span>' : ''}
                </div>
              </div>
            </div>
            ${actionSideHtml}
          </article>`;
      })
      .join('');

    listEl.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = allItems.find((x) => x.id === btn.getAttribute('data-view'));
        if (item) openLicenseViewer(item);
      });
    });

    listEl.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy'), 'تم النسخ'));
    });

    listEl.querySelectorAll('[data-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateStatus(btn.getAttribute('data-confirm'), 'confirmed', 'تم التأكيد ونُقل للطلبات اللي تمت ✓');
      });
    });

    listEl.querySelectorAll('[data-undo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateStatus(btn.getAttribute('data-undo'), 'pending', 'تم إرجاع الطلب للطلبات الجديدة');
      });
    });

    listEl.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = allItems.find((x) => x.id === btn.getAttribute('data-delete'));
        if (!item) return;
        pendingDeleteId = item.id;
        deleteDesc.textContent = `سيتم حذف طلب "${item.doctorName}" وصورة الترخيص نهائياً.`;
        deleteModal.classList.add('open');
      });
    });
  }

  async function loadRequests() {
    const res = await fetch('/api/admin/requests');
    if (res.status === 401) return showLogin();
    const data = await res.json();
    allItems = data.items || [];
    render();
  }

  async function updateStatus(id, status, msg) {
    try {
      const res = await fetch(`/api/admin/requests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) return showLogin();
      if (!res.ok) throw new Error('تعذر تحديث الطلب.');
      await loadRequests();
      showToast(msg);
    } catch (err) {
      showToast(err.message || 'حدث خطأ');
    }
  }

  async function deleteRequest() {
    if (!pendingDeleteId) return;
    try {
      const res = await fetch(`/api/admin/requests/${encodeURIComponent(pendingDeleteId)}`, { method: 'DELETE' });
      if (res.status === 401) return showLogin();
      if (!res.ok) throw new Error('تعذر الحذف.');
      deleteModal.classList.remove('open');
      pendingDeleteId = null;
      await loadRequests();
      showToast('تم حذف الطلب');
    } catch (err) {
      showToast(err.message || 'تعذر الحذف');
    }
  }

  // Events
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.classList.remove('visible');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput.value.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        loginError.textContent = data.error || 'رمز الدخول غير صحيح.';
        loginError.classList.add('visible');
        return;
      }
      pinInput.value = '';
      showAdmin();
      await loadRequests();
    } catch {
      loginError.textContent = 'تعذر الاتصال بالسيرفر.';
      loginError.classList.add('visible');
    }
  });

  logoutBtn.addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    showLogin();
  });

  copyLinkBtn.addEventListener('click', () => {
    copyText(`${window.location.origin}/`, 'تم نسخ رابط الدكاترة للمشاركة على واتساب');
  });

  tabPending.addEventListener('click', () => { activeTab = 'pending'; render(); });
  tabConfirmed.addEventListener('click', () => { activeTab = 'confirmed'; render(); });
  searchInput.addEventListener('input', render);

  document.getElementById('btn-refresh').addEventListener('click', async () => {
    await loadRequests();
    showToast('تم التحديث');
  });

  // Viewer controls
  document.getElementById('btn-zoom-in').addEventListener('click', () => { imgScale = Math.min(3.5, imgScale + 0.3); applyTransform(); });
  document.getElementById('btn-zoom-out').addEventListener('click', () => { imgScale = Math.max(0.5, imgScale - 0.3); applyTransform(); });
  document.getElementById('btn-rotate').addEventListener('click', () => { imgRotate = (imgRotate + 90) % 360; applyTransform(); });
  document.getElementById('btn-reset-view').addEventListener('click', () => { imgScale = 1; imgRotate = 0; applyTransform(); });
  document.getElementById('btn-close-viewer').addEventListener('click', () => viewerModal.classList.remove('open'));
  viewerModal.addEventListener('click', (e) => { if (e.target === viewerModal) viewerModal.classList.remove('open'); });

  // Delete modal controls
  document.getElementById('btn-cancel-delete').addEventListener('click', () => deleteModal.classList.remove('open'));
  document.getElementById('btn-confirm-delete').addEventListener('click', deleteRequest);
  deleteModal.addEventListener('click', (e) => { if (e.target === deleteModal) deleteModal.classList.remove('open'); });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      viewerModal.classList.remove('open');
      deleteModal.classList.remove('open');
    }
  });

  // Boot
  (async () => {
    try {
      const res = await fetch('/api/admin/session');
      const data = await res.json();
      if (data.authenticated) {
        showAdmin();
        await loadRequests();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  })();
})();
