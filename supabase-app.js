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
  const pending = new Map();
  let writing = false;
  const orderPrefix = '__optionStudioOrder_v1__';
  const orderRecords = new Map();
  const syncedOptions = new Map();
  const signedAssetCache = new Map();
  let ready = false;
  let syncing = false;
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
      fields: {
        ...item.fields,
        ...(Number.isFinite(item.sortOrder) ? { __optionStudioOrder: item.sortOrder } : {}),
        ...(item.addedAt ? { __optionStudioAddedAt: item.addedAt } : {})
      },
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
    const addedAt = Number(fields.__optionStudioAddedAt) || 0;
    delete fields.__optionStudioAddedAt;
    delete fields.__optionStudioOrder;
    return {
      id: row.id, template: row.template_key, name: row.name, folder: row.folder_name,
      fields, addedAt, sortOrder: Number.isFinite(sortOrder) ? sortOrder : null, cfg: row.config || {}, photos,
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
      if (name.startsWith(orderPrefix)) continue;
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

  // One shared config entry per template. A drag replaces a single ID list,
  // never the photos, fields or timestamps of other people's options.
  async function saveOrder(template, ids, initialize = false) {
    const { error } = await sb.from(TEMPLATES).upsert({
      template_key: '스마트스토어',
      name: orderPrefix + template,
      config: { ids },
      updated_by: (await sb.auth.getUser()).data.user?.id
    }, { onConflict: 'template_key,name', ignoreDuplicates: initialize });
    if (error) throw error;
    orderRecords.set(template, ids);
  }

  function orderedOptions(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.template_key)) groups.set(row.template_key, []);
      groups.get(row.template_key).push(row);
    }
    const result = [];
    for (const [template, group] of groups) {
      const ids = orderRecords.get(template);
      const rank = new Map((ids || []).map((id, i) => [id, i]));
      group.sort((a, b) => {
        // New entries stay ahead of the last explicit drag, newest first.
        if (rank.has(a.id) && rank.has(b.id)) return rank.get(a.id) - rank.get(b.id);
        if (rank.has(a.id)) return 1;
        if (rank.has(b.id)) return -1;
        const added = (Number(b.fields?.__optionStudioAddedAt) || 0) -
                      (Number(a.fields?.__optionStudioAddedAt) || 0);
        if (added) return added;
        if (ids) return a.id.localeCompare(b.id);
        // Before the first edit, exactly match the previous site's ordering.
        const x = Number(a.fields?.__optionStudioOrder);
        const y = Number(b.fields?.__optionStudioOrder);
        if (Number.isFinite(x) && Number.isFinite(y)) return x - y;
        return Number(Number.isFinite(y)) - Number(Number.isFinite(x));
      });
      result.push(...group);
    }
    return result;
  }

  async function ensureOrder(template) {
    if (orderRecords.has(template)) return;
    const ids = [...syncedOptions.values()].filter(x => x.template === template).map(x => x.id);
    // Capture even tied legacy ranks before an edit changes updated_at.
    // ON CONFLICT DO NOTHING protects a drag already saved by another tab.
    await saveOrder(template, ids, true);
  }

  async function writeOptionsCache(raw) {
    const items = JSON.parse(raw);
    const nextIds = new Set(items.map(item => item.id));
    const removed = [...syncedOptions.values()].filter(item => !nextIds.has(item.id));
    for (const item of removed) {
      const { error } = await sb.from(OPTIONS).delete().eq('id', item.id);
      if (error) throw error;
      syncedOptions.delete(item.id);
    }
    for (const item of items) {
      const prev = syncedOptions.get(item.id);
      if (prev && JSON.stringify(prev) === JSON.stringify(item)) continue;
      await ensureOrder(item.template);
      let query;
      if (prev) {
        const patch = {};
        if (prev.name !== item.name) patch.name = item.name;
        if (prev.folder !== item.folder) patch.folder_name = item.folder;
        const edited = [...new Set([...Object.keys(prev), ...Object.keys(item)])].some(key =>
          key !== 'name' && key !== 'folder' && JSON.stringify(item[key]) !== JSON.stringify(prev[key]));
        if (edited) {
          const { id, name, template_key, folder_name, ...content } = await remoteOption(item);
          Object.assign(patch, content);
        }
        if (Object.keys(patch).length) query = sb.from(OPTIONS).update(patch).eq('id', item.id);
      } else {
        // Retry by ID only. A conflicting name in a different tab must not be overwritten.
        query = sb.from(OPTIONS).upsert(await remoteOption(item), { onConflict: 'id' });
      }
      if (query) {
        const { error } = await query.select('id').single();
        if (error) throw error;
      }
      syncedOptions.set(item.id, item);
    }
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

  // Run one request group at a time. If another edit arrives while saving,
  // keep its latest snapshot queued, without letting a slower save finish last.
  async function flushPending() {
    if (writing || !pending.size) return;
    writing = true;
    $('retryCloudSave').hidden = true;
    cloudMessage('클라우드에 저장 중…');
    try {
      while (pending.size) {
        const [key, write] = pending.entries().next().value;
        await write();
        if (pending.get(key) === write) pending.delete(key);
      }
      cloudMessage('저장 완료');
    } catch (error) {
      console.error('Supabase sync failed', error);
      $('retryCloudSave').hidden = false;
      cloudMessage('클라우드 저장 실패: ' + (error.message || error), true);
    } finally {
      writing = false;
    }
  }

  function scheduleWrite(key, raw) {
    const writers = {
      [keys.templates]: writeTemplatesCache,
      [keys.options]: writeOptionsCache,
      [keys.folders]: writeFoldersCache
    };
    if (!Object.hasOwn(writers, key) || !ready || syncing) return;
    pending.set(key, () => writers[key](raw));
    flushPending();
  }

  window.optionStudioSaveOrder = (template, items) => {
    if (!ready || syncing) return;
    const ids = items.filter(item => item.template === template).map(item => item.id);
    memoryOptionsValue = JSON.stringify(items);
    pending.set(orderPrefix + template, () => saveOrder(template, ids));
    flushPending();
  };

  $('retryCloudSave').onclick = flushPending;
  window.addEventListener('beforeunload', event => {
    if (!pending.size) return;
    event.preventDefault();
    event.returnValue = true;
  });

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
      orderRecords.clear();
      for (const row of t.data) {
        if (row.name.startsWith(orderPrefix) && Array.isArray(row.config?.ids)) {
          orderRecords.set(row.name.slice(orderPrefix.length), row.config.ids);
        } else {
          templates[row.name] = row.config;
        }
      }
      const folders = {};
      for (const row of f.data) (folders[row.template_key] ||= []).push(row.name);
      const options = await Promise.all(orderedOptions(o.data).map(localOption));
      originalSetItem.call(localStorage, keys.templates, JSON.stringify(templates));
      originalSetItem.call(localStorage, keys.folders, JSON.stringify(folders));
      memoryOptionsValue = JSON.stringify(options);
      try { originalSetItem.call(localStorage, keys.options, memoryOptionsValue); } catch (_) { /* Cloud-backed option cache stays in memory when browser storage is full. */ }
      syncedOptions.clear();
      for (const item of options) syncedOptions.set(item.id, item);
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
    if (writing) {
      showNotice('저장 확인', '저장이 완료된 후 로그아웃해 주세요.');
      return;
    }
    if (pending.size) {
      showAppDialog({
        title: '저장하지 않고 로그아웃', danger: true, action: '로그아웃',
        message: '저장에 실패한 변경사항이 사라집니다. 저장하려면 취소 후 다시 저장을 눌러 주세요.',
        onAccept() {
          pending.clear();
          $('cloudLogout').click();
        }
      });
      return;
    }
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
