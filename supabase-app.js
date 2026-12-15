/* Supabase bridge for the original single-file Option Studio. */
(() => {
  const SUPABASE_URL = 'https://bdaulwudaypnriybxxrl.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_mCxZ4Jm1AmaAUWixlNC7HQ_mHm1BKOn';
  const BUCKET = 'option-studio-assets';
  const TEMPLATES = 'option_studio_templates';
  const FOLDERS = 'option_studio_folders';
  const OPTIONS = 'option_studio_options';
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const callbackHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const callbackQuery = new URLSearchParams(window.location.search);
  const callbackType = callbackHash.get('type') || callbackQuery.get('type');
  let inviteFlow = callbackType === 'invite' || callbackQuery.has('code') || callbackQuery.has('token_hash');

  const originalSetItem = Storage.prototype.setItem;
  const originalGetItem = Storage.prototype.getItem;
  const timers = new Map();
  const signedAssetCache = new Map();
  let ready = false;
  let syncing = false;
  let lastOptionKeys = new Set();
  let memoryOptionsValue = null;

  const $ = (id) => document.getElementById(id);
  const loginBox = $('cloudLogin');
  const form = $('cloudLoginForm');
  const status = $('cloudLoginStatus');
  const topbar = $('cloudTopbar');
  const loginMessage = (message, error = false) => {
    status.textContent = message;
    status.style.color = error ? '#b42318' : '#536175';
  };
  const openPasswordSetup = (message = '') => {
    $('cloudPasswordForm').reset();
    $('cloudPasswordStatus').textContent = '';
    $('cloudPasswordHint').textContent = message || '사이트에서 사용할 비밀번호를 설정하거나 변경하세요.';
    $('cloudPasswordModal').hidden = false;
  };

  const json = (value, fallback) => {
    try { return JSON.parse(value || ''); } catch (_) { return fallback; }
  };
  const keys = {
    workspace: 'optionStudioWorkspaceTabsV1',
    templates: 'optionStudioFixedTemplates',
    options: 'optionStudioSavedOptionsV1',
    folders: 'optionStudioSavedOptionFoldersV1'
  };

  function showApp(user) {
    document.body.classList.add('cloud-ready');
    loginBox.hidden = true;
    topbar.hidden = false;
    $('cloudUser').textContent = user.email || '로그인됨';
  }

  async function signAsset(path) {
    if (!path) return '';
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 86400);
    if (error) throw error;
    return data.signedUrl;
  }

  async function signAssets(paths) {
    const remotePaths = [...new Set((paths || []).filter((path) => path && !/^(data:|blob:|https?:)/i.test(path)))];
    const signed = new Map();
    if (!remotePaths.length) return signed;
    const now = Date.now(), uncached = [];
    for (const path of remotePaths) {
      const cached = signedAssetCache.get(path);
      if (cached && cached.expiresAt > now) signed.set(path, cached.url);
      else uncached.push(path);
    }
    if (uncached.length) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(uncached, 86400);
      if (error) throw error;
      for (const item of data || []) {
        if (item.error) throw new Error(item.error.message || '사진 접근 주소를 만들지 못했습니다.');
        if (item.path && item.signedUrl) {
          signed.set(item.path, item.signedUrl);
          signedAssetCache.set(item.path, { url: item.signedUrl, expiresAt: now + 23 * 60 * 60 * 1000 });
        }
      }
    }
    return signed;
  }

  async function uploadAsset(src, knownPath = '') {
    if (knownPath) return knownPath;
    if (!src || !/^(data:|blob:|https?:)/i.test(src)) return src || '';
    const response = await fetch(src);
    if (!response.ok) throw new Error('이미지 데이터를 읽지 못했습니다.');
    const blob = await response.blob();
    const bytes = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
    const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
    const path = `shared/${hash}.${ext || 'bin'}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, {
      upsert: true,
      contentType: blob.type || 'application/octet-stream'
    });
    if (error) throw error;
    return path;
  }

  async function remoteOption(input) {
    const item = structuredClone(input);
    const giftPath = await uploadAsset(item.smartGiftImage, item.smartGiftImagePath || '');
    const photos = [];
    for (const photo of item.photos || []) {
      const path = await uploadAsset(photo.src, photo.storagePath || '');
      photos.push({ ...photo, src: path, storagePath: path });
    }
    const previewPath = await uploadAsset(item.preview, item.previewPath || '');
    return {
      id: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.id || '') ? item.id : crypto.randomUUID(),
      template_key: item.template || '스마트스토어',
      name: item.name || '옵션',
      folder_name: item.folder || '',
      // Store the shared saved-option order in the existing JSON column; no schema change is needed.
      fields: Number.isFinite(item.sortOrder)
        ? { ...(item.fields || {}), __optionStudioOrder: item.sortOrder }
        : (item.fields || {}),
      config: item.cfg || {},
      photos,
      gift_image_path: giftPath || null,
      gift_image_name: item.smartGiftImageName || null,
      preview_path: previewPath || null
    };
  }

  async function localOption(row) {
    // Option list needs only the thumbnail; full-size image URLs are issued when an option is opened.
    const photos = (row.photos || []).map((photo) => {
      const path = photo.storagePath || photo.src;
      return { ...photo, storagePath: path, src: path };
    });
    const fields = { ...(row.fields || {}) };
    const sortOrder = Number(fields.__optionStudioOrder);
    delete fields.__optionStudioOrder;
    return {
      id: row.id, template: row.template_key, name: row.name, folder: row.folder_name,
      fields, sortOrder: Number.isFinite(sortOrder) ? sortOrder : null, cfg: row.config || {}, photos,
      smartGiftImagePath: row.gift_image_path || '',
      smartGiftImage: '',
      smartGiftImageName: row.gift_image_name || '',
      previewPath: row.preview_path || '',
      preview: row.preview_path ? await signAsset(row.preview_path) : ''
    };
  }

  async function writeTemplatesCache(raw) {
    const obj = json(raw, {});
    for (const [name, config] of Object.entries(obj)) {
      // The original site keeps saved color/layout presets in one shared list.
      const { error } = await sb.from(TEMPLATES).upsert({
        template_key: '스마트스토어', name, config,
        updated_by: (await sb.auth.getUser()).data.user?.id
      }, { onConflict: 'template_key,name' });
      if (error) throw error;
    }
  }

  async function writeFoldersCache(raw) {
    const obj = json(raw, {});
    for (const [template, names] of Object.entries(obj)) {
      const { data: old, error: readError } = await sb.from(FOLDERS).select('name').eq('template_key', template);
      if (readError) throw readError;
      const keep = new Set(Array.isArray(names) ? names : []);
      for (const row of old || []) {
        if (!keep.has(row.name)) {
          const { error } = await sb.from(FOLDERS).delete().eq('template_key', template).eq('name', row.name);
          if (error) throw error;
        }
      }
      if (keep.size) {
        const { error } = await sb.from(FOLDERS).upsert([...keep].map((name) => ({ template_key: template, name })), { onConflict: 'template_key,name' });
        if (error) throw error;
      }
    }
  }

  async function writeOptionsCache(raw) {
    const items = json(raw, []);
    const nextKeys = new Set(items.map((item) => `${item.template || '스마트스토어'}\u0000${item.name}`));
    for (const [sortOrder, item] of items.entries()) {
      const row = await remoteOption({ ...item, sortOrder });
      const { error } = await sb.from(OPTIONS).upsert(row, { onConflict: 'template_key,name' });
      if (error) throw error;
    }
    for (const oldKey of lastOptionKeys) {
      if (nextKeys.has(oldKey)) continue;
      const [template, name] = oldKey.split('\u0000');
      const { error } = await sb.from(OPTIONS).delete().eq('template_key', template).eq('name', name);
      if (error) throw error;
    }
    lastOptionKeys = nextKeys;
  }

  async function mergeLegacyLocalOnce() {
    const migrationKey = 'optionStudioSupabaseLegacyImportV1';
    if (originalGetItem.call(localStorage, migrationKey) === '1') return;
    const user = (await sb.auth.getUser()).data.user;
    const [t, f, o] = await Promise.all([
      sb.from(TEMPLATES).select('template_key,name'),
      sb.from(FOLDERS).select('template_key,name'), sb.from(OPTIONS).select('template_key,name')
    ]);
    for (const result of [t, f, o]) if (result.error) throw result.error;

    const oldTemplates = json(originalGetItem.call(localStorage, keys.templates), {});
    const presentTemplates = new Set(t.data.map((row) => `${row.template_key}\u0000${row.name}`));
    for (const [name, config] of Object.entries(oldTemplates)) {
      const key = `스마트스토어\u0000${name}`;
      if (presentTemplates.has(key)) continue;
      const { error } = await sb.from(TEMPLATES).insert({ template_key: '스마트스토어', name, config, updated_by: user?.id });
      if (error) throw error;
    }

    const oldFolders = json(originalGetItem.call(localStorage, keys.folders), {});
    const presentFolders = new Set(f.data.map((row) => `${row.template_key}\u0000${row.name}`));
    for (const [template, names] of Object.entries(oldFolders)) {
      const missing = (Array.isArray(names) ? names : []).filter((name) => !presentFolders.has(`${template}\u0000${name}`));
      if (!missing.length) continue;
      const { error } = await sb.from(FOLDERS).insert(missing.map((name) => ({ template_key: template, name, created_by: user?.id })));
      if (error) throw error;
    }

    const oldOptions = json(originalGetItem.call(localStorage, keys.options), []);
    const presentOptions = new Set(o.data.map((row) => `${row.template_key}\u0000${row.name}`));
    for (const item of oldOptions) {
      const key = `${item.template || '스마트스토어'}\u0000${item.name}`;
      if (presentOptions.has(key)) continue;
      const row = await remoteOption(item);
      row.created_by = user?.id;
      row.updated_by = user?.id;
      const { error } = await sb.from(OPTIONS).insert(row);
      if (error) throw error;
    }
    originalSetItem.call(localStorage, migrationKey, '1');
  }

  function scheduleWrite(key, raw) {
    const writers = {
      [keys.templates]: writeTemplatesCache,
      [keys.options]: writeOptionsCache,
      [keys.folders]: writeFoldersCache
    };
    if (!writers[key] || !ready || syncing) return;
    clearTimeout(timers.get(key));
    cloudMessage('클라우드에 저장 중…');
    timers.set(key, setTimeout(async () => {
      try {
        await writers[key](raw);
        cloudMessage('저장 완료');
      } catch (error) {
        console.error('Supabase sync failed', error);
        cloudMessage(`클라우드 저장 실패: ${error.message || error}`, true);
      }
    }, 700));
  }

  function patchStorage() {
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && key === keys.options && memoryOptionsValue !== null) return memoryOptionsValue;
      return originalGetItem.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === keys.options) {
        memoryOptionsValue = String(value);
        scheduleWrite(key, memoryOptionsValue);
        return;
      }
      originalSetItem.call(this, key, value);
      if (this === localStorage) scheduleWrite(key, String(value));
    };
  }

  async function loadRemote() {
    const [t, f, o] = await Promise.all([
      sb.from(TEMPLATES).select('*'),
      sb.from(FOLDERS).select('*'), sb.from(OPTIONS).select('*').order('updated_at', { ascending: false })
    ]);
    for (const result of [t, f, o]) if (result.error) throw result.error;
    syncing = true;
    try {
      const templates = {};
      for (const row of t.data) templates[row.name] = row.config;
      const folders = {};
      for (const row of f.data) (folders[row.template_key] ||= []).push(row.name);
      const orderedRows = [...o.data].sort((a, b) => {
        const aOrder = Number(a.fields?.__optionStudioOrder), bOrder = Number(b.fields?.__optionStudioOrder);
        const aHasOrder = Number.isFinite(aOrder), bHasOrder = Number.isFinite(bOrder);
        if (aHasOrder && bHasOrder) return aOrder - bOrder;
        if (aHasOrder) return -1;
        if (bHasOrder) return 1;
        return 0;
      });
      const options = await Promise.all(orderedRows.map(localOption));
      originalSetItem.call(localStorage, keys.templates, JSON.stringify(templates));
      originalSetItem.call(localStorage, keys.folders, JSON.stringify(folders));
      memoryOptionsValue = JSON.stringify(options);
      try { originalSetItem.call(localStorage, keys.options, memoryOptionsValue); } catch (_) { /* Cloud-backed option cache stays in memory when browser storage is full. */ }
      lastOptionKeys = new Set(options.map((item) => `${item.template}\u0000${item.name}`));
    } finally {
      syncing = false;
    }
  }

  function cloudMessage(message, isError = false) {
    const el = $('cloudSyncStatus');
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? '#b42318' : '#536175';
  }

  window.optionStudioSignAsset = async (path) => {
    if (!path || /^(data:|blob:|https?:)/i.test(path)) return path || '';
    return signAsset(path);
  };
  window.optionStudioSignAssets = signAssets;

  async function startForUser(user, { invitation = false } = {}) {
    loginMessage('공용 옵션과 템플릿을 불러오는 중입니다.');
    // Draft work is local to this browser session and starts empty after every login/page load.
    originalSetItem.call(localStorage, keys.workspace, '{}');
    try {
      await mergeLegacyLocalOnce();
      await loadRemote();
      ready = true;
      patchStorage();
      showApp(user);
      refreshSaved();
      renderSavedOptions();
      restoreWorkspace('스마트스토어');
      cloudMessage('');
      if (invitation) openPasswordSetup('초대가 수락되어 로그인되었습니다. 이 화면에서 비밀번호를 설정하면 다음부터 이메일과 비밀번호로 로그인할 수 있습니다.');

    } catch (error) {
      loginMessage(`연결에 실패했습니다: ${error.message || error}`, true);
      console.error(error);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('cloudEmail').value.trim();
    const password = $('cloudPassword').value;
    const button = $('cloudLoginButton');
    button.disabled = true;
    loginMessage('로그인 중입니다.');
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    button.disabled = false;
    if (error) return loginMessage(`로그인에 실패했습니다: ${error.message}`, true);
    await startForUser(data.user);
  });

  $('cloudLogout').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.reload();
  });
  $('cloudSetPassword').addEventListener('click', () => openPasswordSetup());
  $('cloudPasswordLater').addEventListener('click', () => {
    inviteFlow = false;
    $('cloudPasswordModal').hidden = true;
    history.replaceState(null, '', window.location.pathname);
  });
  $('cloudPasswordForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = $('cloudNewPassword').value;
    const confirmation = $('cloudConfirmPassword').value;
    const status = $('cloudPasswordStatus');
    const button = $('cloudPasswordSave');
    if (password.length < 8) { status.textContent = '비밀번호를 8자 이상 입력해 주세요.'; return; }
    if (password !== confirmation) { status.textContent = '두 비밀번호가 서로 다릅니다.'; return; }
    button.disabled = true;
    status.style.color = '#536175';
    status.textContent = '비밀번호를 저장하는 중입니다.';
    try {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      inviteFlow = false;
      status.style.color = '#237a4b';
      status.textContent = '비밀번호를 설정했습니다. 다음부터 이메일과 비밀번호로 로그인하면 됩니다.';
      history.replaceState(null, '', window.location.pathname);
      setTimeout(() => { $('cloudPasswordModal').hidden = true; }, 900);
    } catch (error) {
      status.style.color = '#b42318';
      status.textContent = '비밀번호를 설정하지 못했습니다: ' + (error.message || error);
    } finally { button.disabled = false; }
  });
  $('downloadSelectedOptions').onclick = async () => {
    const items = getSavedOptions().filter((item) => selectedOptionIds.has(optionId(item)) && (item.template || '스마트스토어') === activeTemplate);
    if (!items.length) return showNotice('선택 항목 저장','저장할 옵션 이미지를 선택하세요.');
    for (let i = 0; i < items.length; i++) {
      try {
        const response = await fetch(items[i].preview);
        if (!response.ok) throw new Error('이미지를 내려받지 못했습니다.');
        const url = URL.createObjectURL(await response.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = `${items[i].name || 'option'}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        cloudMessage(`다운로드 실패: ${error.message || error}`, true);
      }
    }
  };

  async function bootstrapAuth() {
    const tokenHash = callbackQuery.get('token_hash');
    if (tokenHash && callbackType === 'invite') {
      const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });
      if (error) return loginMessage('초대 링크를 확인하지 못했습니다. 링크가 만료되었을 수 있습니다. (' + error.message + ')', true);
      return startForUser(data.user, { invitation: true });
    }
    const { data, error } = await sb.auth.getSession();
    if (error) return loginMessage(error.message, true);
    if (data.session) return startForUser(data.session.user, { invitation: inviteFlow });
  }
  bootstrapAuth();
})();
