'use strict';

window.PH_UTILS = (() => {
  let toastTimer = null;

  function showToast(message) {
    let el = document.getElementById('global-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'global-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  async function copyText(text, successMsg = 'تم النسخ') {
    const value = String(text || '');
    if (!value) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(successMsg);
      return true;
    } catch {
      showToast('تعذر النسخ تلقائياً');
      return false;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num < 1024) return `${num} بايت`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} ك.ب`;
    return `${(num / (1024 * 1024)).toFixed(2)} م.ب`;
  }

  function formatRelativeTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'الآن';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `منذ ${diffMin} د`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `منذ ${diffHr} س`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return 'أمس';
    if (diffDay < 7) return `منذ ${diffDay} أيام`;
    return formatDateTime(iso);
  }

  function formatDateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return d.toLocaleString();
    }
  }

  function buildWhatsAppUrl(item) {
    const phone = item.normalizedPhone || String(item.phone || '').replace(/[^\d]/g, '');
    const msg = item.status === 'confirmed'
      ? `أهلاً ${item.doctorName}، تم إنشاء الصيدلية وتفعيل طلبك بنجاح ✓\n— شركة ميرا ميديكال`
      : `أهلاً ${item.doctorName}، تم استلام صورة الترخيص وجاري تسجيل الصيدلية.\n— شركة ميرا ميديكال`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }

  return {
    showToast,
    copyText,
    escapeHtml,
    formatBytes,
    formatRelativeTime,
    formatDateTime,
    buildWhatsAppUrl,
  };
})();
