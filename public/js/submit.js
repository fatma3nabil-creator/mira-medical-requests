'use strict';

(() => {
  const { copyText, formatBytes, showToast } = window.PH_UTILS;

  const form = document.getElementById('pharmacy-request-form');
  const formCard = document.getElementById('form-card');
  const successCard = document.getElementById('success-card');
  const errorBox = document.getElementById('form-error');
  const submitBtn = document.getElementById('btn-submit-request');

  const fileInput = document.getElementById('licenseFile');
  const cameraInput = document.getElementById('licenseCameraInput');
  const dropzone = document.getElementById('license-dropzone');
  const chooseBtn = document.getElementById('btn-choose-file');
  const cameraBtn = document.getElementById('btn-open-camera');
  const replaceBtn = document.getElementById('btn-replace-file');
  const removeBtn = document.getElementById('btn-remove-file');

  const previewBox = document.getElementById('file-preview');
  const previewImg = document.getElementById('file-preview-img');
  const previewPdf = document.getElementById('file-preview-pdf');
  const previewName = document.getElementById('file-preview-name');
  const previewSize = document.getElementById('file-preview-size');

  let selectedFile = null;
  let previewObjectUrl = null;
  let lastSubmittedId = '';

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.add('visible');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.remove('visible');
  }

  function resetPreviewUrl() {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }

  function setSelectedFile(file) {
    clearError();
    dropzone.classList.remove('has-error');

    if (!file) {
      selectedFile = null;
      resetPreviewUrl();
      previewBox.classList.remove('visible');
      dropzone.style.display = 'block';
      fileInput.value = '';
      cameraInput.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showError('حجم الملف كبير جداً (الحد الأقصى 10 ميجابايت).');
      dropzone.classList.add('has-error');
      return;
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    if (!isPdf && !isImage) {
      showError('اختر صورة أو ملف PDF فقط.');
      dropzone.classList.add('has-error');
      return;
    }

    selectedFile = file;
    resetPreviewUrl();
    previewName.textContent = file.name || 'صورة الترخيص';
    previewSize.textContent = formatBytes(file.size);

    if (isPdf) {
      previewImg.style.display = 'none';
      previewPdf.style.display = 'grid';
    } else {
      previewObjectUrl = URL.createObjectURL(file);
      previewImg.src = previewObjectUrl;
      previewImg.style.display = 'block';
      previewPdf.style.display = 'none';
    }

    dropzone.style.display = 'none';
    previewBox.classList.add('visible');
  }

  chooseBtn.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
  cameraBtn.addEventListener('click', (e) => { e.stopPropagation(); cameraInput.click(); });
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });

  fileInput.addEventListener('change', () => fileInput.files[0] && setSelectedFile(fileInput.files[0]));
  cameraInput.addEventListener('change', () => cameraInput.files[0] && setSelectedFile(cameraInput.files[0]));
  replaceBtn.addEventListener('click', () => fileInput.click());
  removeBtn.addEventListener('click', () => setSelectedFile(null));

  ['dragenter', 'dragover'].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); });
  });
  dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) setSelectedFile(file);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const doctorName = form.doctorName.value.trim();
    const phone = form.phone.value.trim();

    if (!doctorName) return showError('اكتب اسمك من فضلك.');
    if (!phone || phone.replace(/[^\d]/g, '').length < 9) {
      return showError('اكتب رقم موبايل صحيح من فضلك.');
    }
    if (!selectedFile) {
      dropzone.classList.add('has-error');
      return showError('ارفق صورة الترخيص من فضلك.');
    }

    const fd = new FormData();
    fd.append('doctorName', doctorName);
    fd.append('phone', phone);
    fd.append('licenseFile', selectedFile);

    const originalHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> جاري الإرسال...';

    try {
      const res = await fetch('/api/requests', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'تعذر الإرسال، حاول مرة أخرى.');

      lastSubmittedId = data.request.id;
      document.getElementById('success-ref-id').textContent = lastSubmittedId;
      document.getElementById('success-text').textContent =
        `شكراً ${data.request.doctorName}، وصلت بياناتك وصورة الترخيص وهنرد عليك قريباً.`;

      formCard.style.display = 'none';
      successCard.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('تم الإرسال بنجاح');
    } catch (err) {
      showError(err.message || 'تعذر الاتصال بالسيرفر.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHtml;
    }
  });

  document.getElementById('btn-copy-ref').addEventListener('click', () => {
    if (lastSubmittedId) copyText(lastSubmittedId, 'تم نسخ رقم الطلب');
  });

  document.getElementById('btn-new-request').addEventListener('click', () => {
    form.reset();
    setSelectedFile(null);
    clearError();
    successCard.style.display = 'none';
    formCard.style.display = 'block';
  });
})();
