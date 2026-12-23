/* Supabase bridge for the original single-file Option Studio. */
(() => {
  const SUPABASE_URL = 'https://bdaulwudaypnriybxxrl.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_mCxZ4Jm1AmaAUWixlNC7HQ_mHm1BKOn';
  const BUCKET = 'option-studio-assets';
  const TEMPLATES = 'option_studio_templates';
  const FOLDERS = 'option_studio_folders';
  const OPTIONS = 'option_studio_options';
  // The callback is processed once below. Never reuse an unrelated cached
  // login when the invitation itself failed.
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { detectSessionInUrl: false }
  });
  const setupKey = 'optionStudioPasswordSetup';
  let passwordUserId = null;
  function rememberSetup(id) {
    try {
      if (id) sessionStorage.setItem(setupKey, id);
      else sessionStorage.removeItem(setupKey);
    } catch (_) { /* Private browsing may disable tab storage. */ }
  }

  const originalSetItem = Storage.prototype.setItem;
  const originalGetItem = Storage.prototype.getItem;
  const pending = new Map();
  let writing = false;
  let applyingGift = false;
  const orderPrefix = '__optionStudioOrder_v1__';
  const folderPrefix = '__optionStudioFolders_v1__';
  const orderRecords = new Map();
  const syncedOptions = new Map();
  const assetUrls = new Map();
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
    $('cloudPasswordModal').showModal();
    $('cloudNewPassword').focus();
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

  // Cache immutable content hashes only. Signed URLs change across logins.
  const assetLoads = new Map();
  const thumbnailLoads = new Map();
  let assetStore = null;
  const cacheName = userId => 'option-studio-v1-' + userId;
  const cacheKey = path => new URL('./_option_cache/' + path, location.href).href;

  async function trimStore(store) {
    const keys = await store.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - 160)).map(key => store.delete(key)));
  }

  async function openAssetStore(userId) {
    try {
      assetStore = await caches.open(cacheName(userId));
      await trimStore(assetStore);
    } catch (_) { /* Browser storage may be disabled. */ }
  }

  async function clearAssetStore() {
    assetStore = null;
    for (const url of assetUrls.values()) URL.revokeObjectURL(url);
    assetUrls.clear();
    assetLoads.clear();
    thumbnailLoads.clear();
    try { await caches.delete(cacheName(passwordUserId)); } catch (_) {}
  }

  function forgetAsset(path) {
    assetUrls.delete(path);
    thumbnailLoads.delete(path);
    assetLoads.delete(path);
    if (assetStore) assetStore.delete(cacheKey(path)).catch(() => {});
  }

  async function fetchAsset(path) {
    const store = /^shared\/[a-f0-9]{64}\.[a-z0-9]+$/.test(path) ? assetStore : null;
    if (store) {
      try {
        const cached = await store.match(cacheKey(path));
        if (cached) return await cached.blob();
      } catch (_) { /* A cache miss must not block editing. */ }
    }
    const { data, error } = await sb.storage.from(BUCKET).download(path);
    if (error) throw error;
    if (store && store === assetStore && data.size <= 10 * 1024 * 1024) {
      try {
        await store.put(cacheKey(path), new Response(data));
        await trimStore(store);
      } catch (_) { /* Quota errors should not interrupt a download. */ }
    }
    return data;
  }

  function assetBlob(path) {
    if (!assetLoads.has(path)) {
      assetLoads.set(path, fetchAsset(path).finally(() => assetLoads.delete(path)));
    }
    return assetLoads.get(path);
  }

  async function signAsset(path) {
    if (!path || /^(data:|blob:|https?:)/i.test(path)) return path || '';
    if (!assetUrls.has(path)) {
      const blob = await assetBlob(path);
      if (!assetUrls.has(path)) assetUrls.set(path, URL.createObjectURL(blob));
    }
    return assetUrls.get(path);
  }

  async function signAssets(paths) {
    const unique = [...new Set(paths.filter(Boolean))];
    return new Map(await Promise.all(unique.map(async path => [path, await signAsset(path)])));
  }

  async function smallPreview(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const scale = Math.min(1, 108 / image.naturalWidth, 140 / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.82);
  }

  async function previewFields(fields, preview, path, thumbnail = '') {
    const next = { ...fields };
    delete next.__optionThumb;
    if (path && !preview && thumbnail && thumbnail.length <= 16000) {
      next.__optionThumb = { path, src: thumbnail };
    } else if (path && preview?.startsWith('data:image/')) {
      try {
        const src = await smallPreview(preview);
        if (src.length <= 16000) next.__optionThumb = { path, src };
      } catch (_) { /* The full PNG remains available. */ }
    }
    return next;
  }

  window.optionStudioThumbnail = async item => {
    if (item.thumbnail) return item.thumbnail;
    const path = item.previewPath;
    if (!path) return item.preview;
    if (!thumbnailLoads.has(path)) {
      // Older options have no embedded thumbnail. Derive it on first view only.
      const load = async () => {
        const url = URL.createObjectURL(await assetBlob(path));
        try { return await smallPreview(url); }
        finally { URL.revokeObjectURL(url); }
      };
      thumbnailLoads.set(path, load().catch(error => {
        thumbnailLoads.delete(path);
        throw error;
      }));
    }
    return thumbnailLoads.get(path);
  };

  async function uploadAsset(src, knownPath = '') {
    if (knownPath && (!src || src === knownPath)) return knownPath;
    if (knownPath && await storedAsset(knownPath)) return knownPath;
    if (!src || !/^(data:|blob:|https?:)/i.test(src)) return src || '';
    const response = await fetch(src);
    if (!response.ok) throw new Error('이미지 데이터를 읽지 못했습니다.');
    const blob = await response.blob();
    const bytes = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
    const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
    const path = `shared/${hash}.${ext || 'bin'}`;
    if (await storedAsset(path)) return path;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, {
      upsert: false,
      contentType: blob.type || 'application/octet-stream'
    });
    // A simultaneous save can create the same content-addressed file first.
    if (error && !(await storedAsset(path))) throw error;
    return path;
  }

  async function storedAsset(path) {
    if (!path.startsWith('shared/')) return false;
    const name = path.slice(7);
    const { data, error } = await sb.storage.from(BUCKET).list('shared', { search: name });
    if (error) throw error;
    return data.some(file => file.name === name);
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
        ...await previewFields(item.fields, item.preview, previewPath, item.thumbnail),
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

  async function localOption(row, preview) {
    // Option list needs only the thumbnail; full-size image URLs are issued when an option is opened.
    const photos = (row.photos || []).map((photo) => {
      const path = photo.storagePath || photo.src;
      return { ...photo, storagePath: path, src: path };
    });
    const fields = { ...(row.fields || {}) };
    const sortOrder = Number(fields.__optionStudioOrder);
    const addedAt = Number(fields.__optionStudioAddedAt) || 0;
    const thumb = fields.__optionThumb;
    const thumbnail = thumb?.path === row.preview_path && /^data:image\/(webp|png);base64,/.test(thumb?.src) ? thumb.src : '';
    delete fields.__optionThumb;
    delete fields.__optionStudioAddedAt;
    delete fields.__optionStudioOrder;
    return {
      id: row.id, template: row.template_key, name: row.name, folder: row.folder_name,
      fields, addedAt, sortOrder: Number.isFinite(sortOrder) ? sortOrder : null, cfg: row.config || {}, photos,
      smartGiftImagePath: row.gift_image_path || '',
      smartGiftImage: '',
      smartGiftImageName: row.gift_image_name || '',
      previewPath: row.preview_path || '',
      thumbnail, preview: preview ?? ''
    };
  }

  setupUploadGuide(async () => {
    const { data, error } = await sb.from(TEMPLATES).select('config')
      .eq('template_key', '스마트스토어').eq('name', uploadGuideKey).maybeSingle();
    if (error) throw error;
    return data?.config?.nodes ?? [];
  }, async (nodes) => {
    const { error } = await sb.from(TEMPLATES).upsert({
      template_key: '스마트스토어', name: uploadGuideKey, config: { nodes },
      updated_by: (await sb.auth.getUser()).data.user?.id
    }, { onConflict: 'template_key,name' });
    if (error) throw error;
  });

  // Queue each edited preset separately so saving one list never rewrites the other.
  function queuePresetChanges(previous, raw) {
    if (!ready || syncing) return;
    const before = json(previous, {});
    for (const [name, config] of Object.entries(json(raw, {}))) {
      if (name === uploadGuideKey || name.startsWith(orderPrefix) || name.startsWith(folderPrefix)) continue;
      if (JSON.stringify(before[name]) === JSON.stringify(config)) continue;
      pending.set(keys.templates + ':' + name, async () => {
        const { error } = await sb.from(TEMPLATES).upsert({
          template_key: '스마트스토어', name, config,
          updated_by: (await sb.auth.getUser()).data.user?.id
        }, { onConflict: 'template_key,name' });
        if (error) throw error;
      });
    }
    flushPending();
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

  const assetColumns = 'photos,gift_image_path,preview_path';
  const cleanupPaths = new Set();
  function optionPaths(row) {
    return [row.gift_image_path, row.preview_path,
      ...(row.photos || []).flatMap(photo => [photo.storagePath, photo.src])]
      .filter(path => typeof path === 'string' && /^shared\/[a-f0-9]{64}\.[a-z0-9]+$/.test(path));
  }

  async function assetReferences() {
    const used = new Set();
    // Check all templates, including options created by other sessions.
    // Never treat a truncated PostgREST result as a complete reference list.
    let total, offset = 0;
    const seen = new Set();
    do {
      const { data: rows, count, error } = await sb.from(OPTIONS)
        .select('id,' + assetColumns, { count: 'exact' }).order('id').range(offset, offset + 499);
      if (error) throw error;
      total ??= count;
      if (!rows || !Number.isInteger(count) || total !== count || (!rows.length && offset < total)) {
        throw new Error('전체 옵션의 이미지 사용 여부를 확인하지 못했습니다.');
      }
      for (const row of rows) {
        seen.add(row.id);
        for (const path of optionPaths(row)) used.add(path);
        // Preserve older records containing full signed URLs too.
        for (const match of JSON.stringify(row).matchAll(/shared(?:\/|%2F)([a-f0-9]{64}\.[a-z0-9]+)/gi)) {
          used.add('shared/' + match[1]);
        }
      }
      offset += rows.length;
    } while (offset < total);
    if (seen.size !== total) throw new Error('옵션 목록이 변경되었습니다. 다시 시도해 주세요.');
    return { used, seen };
  }

  async function cleanDeletedAssets() {
    const { used } = await assetReferences();
    for (const path of used) cleanupPaths.delete(path);
    if (!cleanupPaths.size || pending.size) return;
    const paths = [...cleanupPaths].slice(0, 100);
    const bucket = sb.storage.from(BUCKET);
    const result = await bucket.remove(paths);
    if (result.error) throw result.error;
    const removed = new Set((result.data || []).map(file => file.name));
    for (const path of paths) {
      // Storage can silently skip objects when DELETE is denied.
      if (!removed.has(path)) {
        const name = path.slice('shared/'.length);
        const check = await bucket.list('shared', { search: name });
        if (check.error) throw check.error;
        if (!check.data || check.data.some(file => file.name === name)) {
          throw new Error('이미지 삭제 권한을 확인해 주세요.');
        }
      }
      forgetAsset(path);
      cleanupPaths.delete(path);
      // A deleted option may still be open in the editor. Re-upload its pixels on save.
      for (const photo of photos) {
        if (photo?._storagePath === path) photo._storagePath = '';
      }
      if (window.optionStudioGiftPath === path) {
        window.optionStudioGiftPath = '';
        if (smartGiftImage?.naturalWidth) {
          const copy = document.createElement('canvas');
          copy.width = smartGiftImage.naturalWidth;
          copy.height = smartGiftImage.naturalHeight;
          copy.getContext('2d').drawImage(smartGiftImage, 0, 0);
          smartGiftImageData = copy.toDataURL('image/png');
        }
      }
    }
  }

  const storageButton = $('cleanStorage');
  function requireIdleStorage() {
    if (!ready || writing || applyingGift || pending.size || cleanupPaths.size) {
      throw new Error('저장을 완료한 후 다시 시도해 주세요.');
    }
  }

  async function unusedImages() {
    const candidates = new Map();
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (let offset = 0; ; ) {
      const { data, error } = await sb.storage.from(BUCKET).list('shared', {
        limit: 100, offset, sortBy: { column: 'name', order: 'asc' }
      });
      if (error) throw error;
      for (const file of data) {
        if (!/^[a-f0-9]{64}\.(png|jpg|jpeg|webp|gif|avif)$/i.test(file.name)) continue;
        if (!file.id || !(Date.parse(file.updated_at || file.created_at) < cutoff)) continue;
        candidates.set('shared/' + file.name, file);
      }
      if (data.length < 100) break;
      offset += data.length;
    }
    const { used, seen } = await assetReferences();
    if (!seen.size || !used.size || [...syncedOptions.keys()].some(id => !seen.has(id))) {
      throw new Error('저장된 옵션 목록을 확인할 수 없습니다. 새로고침 후 다시 시도해 주세요.');
    }
    for (const path of used) candidates.delete(path);
    return { candidates, count: seen.size };
  }

  function imageSize(files) {
    const bytes = files.reduce((sum, file) => sum + Number(file.metadata?.size || 0), 0);
    return (bytes / 1000000).toFixed(2) + ' MB';
  }

  async function storageReview(approved) {
    storageButton.disabled = true;
    const deleted = [];
    try {
      requireIdleStorage();
      cloudMessage('저장된 옵션과 서버 이미지를 대조하고 있습니다…');
      const { candidates, count } = await unusedImages();
      requireIdleStorage();
      if (!approved) {
        const summary = '옵션 ' + count + '개 확인 · 미사용 이미지 ' + candidates.size + '개 (' +
          imageSize([...candidates.values()]) + ')';
        if (!candidates.size) return showNotice('스토리지 정리', summary + ' · 최근 1시간 이내 파일은 제외했습니다.');
        showAppDialog({
          title: '미사용 이미지 정리', subject: summary, danger: true, action: '영구 삭제',
          message: '저장된 옵션에서 사용하지 않는 파일만 삭제합니다. 최근 1시간 이내 파일은 제외했습니다. 삭제한 파일은 복구할 수 없습니다. 다른 사용자가 저장 중이면 취소해 주세요.',
          onAccept() { void storageReview(candidates); }
        });
        return;
      }
      const paths = [...candidates.keys()].filter(path => {
        const file = approved.get(path), current = candidates.get(path);
        return file && file.id === current.id && file.updated_at === current.updated_at;
      });
      while (paths.length) {
        const { used, seen } = await assetReferences();
        requireIdleStorage();
        if (seen.size !== count || !used.size) throw new Error('옵션이 변경됐습니다. 다시 검사해 주세요.');
        const batch = paths.splice(0, 100).filter(path => !used.has(path));
        if (!batch.length) continue;
        const { data, error } = await sb.storage.from(BUCKET).remove(batch);
        if (error) throw error;
        const removed = new Set(data.map(file => file.name));
        for (const path of batch) {
          if (!removed.has(path)) continue;
          forgetAsset(path);
          deleted.push(candidates.get(path));
        }
        if (batch.some(path => !removed.has(path))) throw new Error('일부 파일 삭제를 확인할 수 없습니다. 삭제 권한을 확인해 주세요.');
      }
      showNotice('정리 완료', '미사용 이미지 ' + deleted.length + '개를 삭제했습니다. 확보 용량 ' + imageSize(deleted));
    } catch (error) {
      showNotice('스토리지 정리 중단', '삭제 확인 ' + deleted.length + '개. ' + (error.message || error));
    } finally {
      storageButton.disabled = false;
      if (!writing && !pending.size && !cleanupPaths.size) cloudMessage('');
    }
  }
  storageButton.onclick = () => storageReview();

  async function writeOptionsCache(raw) {
    const items = JSON.parse(raw);
    const nextIds = new Set(items.map(item => item.id));
    const removed = [...syncedOptions.values()].filter(item => !nextIds.has(item.id));
    for (const item of removed) {
      const { data, error } = await sb.from(OPTIONS).delete().eq('id', item.id)
        .select(assetColumns).single();
      if (error) throw error;
      for (const path of optionPaths(data)) cleanupPaths.add(path);
      syncedOptions.delete(item.id);
    }
    for (const item of items) {
      const prev = syncedOptions.get(item.id);
      if (prev && JSON.stringify(prev) === JSON.stringify(item)) continue;
      await ensureOrder(item.template);
      let query, previous;
      if (prev) {
        const patch = {};
        if (prev.name !== item.name) patch.name = item.name;
        if (prev.folder !== item.folder) patch.folder_name = item.folder;
        const edited = [...new Set([...Object.keys(prev), ...Object.keys(item)])].some(key =>
          key !== 'name' && key !== 'folder' && JSON.stringify(item[key]) !== JSON.stringify(prev[key]));
        if (edited) {
          const before = await sb.from(OPTIONS).select(assetColumns + ',updated_at').eq('id', item.id).single();
          if (before.error) throw before.error;
          previous = before.data;
          const { id, name, template_key, folder_name, ...content } = await remoteOption(item);
          Object.assign(patch, content);
        }
        if (Object.keys(patch).length) query = sb.from(OPTIONS).update(patch).eq('id', item.id);
        if (previous) query = query.eq('updated_at', previous.updated_at);
      } else {
        // Retry by ID only. A conflicting name in a different tab must not be overwritten.
        query = sb.from(OPTIONS).upsert(await remoteOption(item), { onConflict: 'id' });
      }
      if (query) {
        const { error } = await query.select('id').single();
        if (error) throw error;
        if (previous) for (const path of optionPaths(previous)) cleanupPaths.add(path);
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
    if (writing || (!pending.size && !cleanupPaths.size)) return;
    writing = true;
    $('retryCloudSave').hidden = true;
    cloudMessage('클라우드에 저장 중…');
    try {
      while (pending.size || cleanupPaths.size) {
        if (!pending.size) {
          await cleanDeletedAssets();
          continue;
        }
        const [key, write] = pending.entries().next().value;
        await write();
        if (pending.get(key) === write) pending.delete(key);
      }
      cloudMessage('저장 완료');
    } catch (error) {
      console.error('Supabase sync failed', error);
      $('retryCloudSave').hidden = false;
      cloudMessage((pending.size ? '클라우드 저장 실패: ' : '미사용 이미지 정리 실패: ') + (error.message || error), true);
    } finally {
      writing = false;
    }
  }

  function scheduleWrite(key, raw) {
    const writers = {
      [keys.options]: writeOptionsCache,
      [keys.folders]: writeFoldersCache
    };
    if (!Object.hasOwn(writers, key) || !ready || syncing) return;
    pending.set(key, () => writers[key](raw));
    flushPending();
  }

  // Store only relationships. Moving a folder leaves its options and storage paths intact.
  window.optionStudioSaveFolderParents = (template, links) => {
    if (!ready || syncing) return;
    const name = folderPrefix + template;
    pending.set(name, async () => {
      const { error } = await sb.from(TEMPLATES).upsert({
        template_key: '스마트스토어', name, config: { links },
        updated_by: (await sb.auth.getUser()).data.user?.id
      }, { onConflict: 'template_key,name' });
      if (error) throw error;
    });
    flushPending();
  };

  window.optionStudioSaveOrder = (template, items) => {
    if (!ready || syncing) return;
    const ids = items.filter(item => item.template === template).map(item => item.id);
    memoryOptionsValue = JSON.stringify(items);
    pending.set(orderPrefix + template, () => saveOrder(template, ids));
    flushPending();
  };

  window.optionStudioApplyGift = async (targets, gift, progress) => {
    if (!ready || applyingGift || pending.size || writing) {
      throw new Error('진행 중인 저장을 완료한 후 다시 적용해 주세요.');
    }
    applyingGift = true;
    const failed = [], saved = new Map();
    const isKashora = gift.template === '카쇼라';
    const template = isKashora ? '카쇼라' : '스마트스토어';
    try {
      // Read the latest products. Never copy the open editor's product, price or layout.
      const rows = new Map();
      for (let i = 0; i < targets.length; i += 40) {
        const ids = targets.slice(i, i + 40).map(item => item.id);
        const { data, error } = await sb.from(OPTIONS).select('*')
          .eq('template_key', template).in('id', ids);
        if (error) throw new Error('선택한 옵션을 불러오지 못했습니다. 연결을 확인해 주세요.');
        for (const row of data) rows.set(row.id, row);
      }
      await ensureOrder(template);
      const uploads = [];
      if (isKashora) {
        for (const image of gift.images) {
          const path = await uploadAsset(image.src, image.storagePath);
          uploads.push({ ...image, storagePath: path, src: path });
        }
      }
      const path = isKashora ? null : await uploadAsset(gift.src, gift.path);
      await document.fonts.ready;
      for (const item of targets) {
        try {
          const row = rows.get(item.id);
          if (!row || row.name !== item.name || (row.folder_name || '') !== (item.folder || '')) {
            throw new Error('선택한 옵션이 변경되었습니다.');
          }
          let changes, preview;
          if (isKashora) {
            changes = kashora.mergeGifts(row, gift, uploads);
            preview = await kashora.preview({ ...row, ...changes }, gift.numbers.get(row.name) || '01');
          } else {
            const fields = { ...row.fields, smartGiftToggle: true,
              smartGiftImageHeight: gift.height, smartGiftImageBottom: gift.bottom };
            changes = { fields, gift_image_path: path, gift_image_name: gift.name };
            const signed = await signAssets((row.photos || []).map(photo => photo.storagePath || photo.src));
            preview = await renderGiftPreview({ ...row, fields }, gift.image, signed);
          }
          const previewPath = await uploadAsset(preview);
          const patch = {
            ...changes,
            fields: await previewFields(changes.fields, preview, previewPath),
            preview_path: previewPath
          };
          // Refuse to overwrite a newer edit made while this preview was rendering.
          const { data, error } = await sb.from(OPTIONS).update(patch)
            .eq('id', row.id).eq('updated_at', row.updated_at).select('*').single();
          if (error) throw error;
          const retained = new Set(optionPaths(data));
          for (const old of optionPaths(row)) {
            if (!retained.has(old)) cleanupPaths.add(old);
          }
          const updated = await localOption(data, preview);
          saved.set(item.id, updated);
          syncedOptions.set(item.id, updated);
        } catch (_) {
          failed.push(item);
        }
        progress(saved.size + failed.length);
      }
      return failed;
    } finally {
      applyingGift = false;
      if (saved.size) {
        const current = JSON.parse(memoryOptionsValue);
        memoryOptionsValue = JSON.stringify(current.map(item => saved.get(item.id) || item));
      }
      if (cleanupPaths.size) await flushPending();
    }
  };

  $('retryCloudSave').onclick = flushPending;
  window.addEventListener('beforeunload', event => {
    if (!pending.size && !cleanupPaths.size && !applyingGift && !storageButton.disabled) return;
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
      if (this === localStorage && key === keys.templates) {
        const previous = originalGetItem.call(this, key);
        originalSetItem.call(this, key, value);
        queuePresetChanges(previous, String(value));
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
      folderParentsByTemplate.clear();
      orderRecords.clear();
      for (const row of t.data) {
        if (row.name === uploadGuideKey) continue;
        if (row.name.startsWith(folderPrefix)) {
          const template = row.name.slice(folderPrefix.length);
          const names = new Set(f.data.filter(folder => folder.template_key === template).map(folder => folder.name));
          const links = Array.isArray(row.config?.links) ? row.config.links : [];
          const parents = new Map();
          for (const pair of links) {
            if (!Array.isArray(pair)) continue;
            const [child, parent] = pair;
            if (names.has(child) && names.has(parent) && !folderPath(parent, parents).includes(child)) {
              parents.set(child, parent);
            }
          }
          folderParentsByTemplate.set(template, [...parents]);
        } else if (row.name.startsWith(orderPrefix) && Array.isArray(row.config?.ids)) {
          orderRecords.set(row.name.slice(orderPrefix.length), row.config.ids);
        } else {
          templates[row.name] = row.config;
        }
      }
      const folders = {};
      for (const row of f.data) (folders[row.template_key] ||= []).push(row.name);
      const options = await Promise.all(orderedOptions(o.data).map(row => localOption(row)));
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

  async function startForUser(user, { setup = false } = {}) {
    passwordUserId = user.id;
    if (setup) {
      rememberSetup(user.id);
      openPasswordSetup((user.email || '인증된 계정') + ' 계정으로 로그인했습니다. 다음 로그인에 사용할 비밀번호를 설정하세요.');
    }
    loginMessage('공용 옵션과 템플릿을 불러오는 중입니다.');
    try {
      originalSetItem.call(localStorage, keys.workspace, '{}');
      await openAssetStore(user.id);
      await mergeLegacyLocalOnce();
      await loadRemote();
      ready = true;
      patchStorage();
      showApp(user);
      refreshSaved();
      renderSavedOptions();
      restoreWorkspace('스마트스토어');
      cloudMessage('');

    } catch (error) {
      loginMessage(`연결에 실패했습니다: ${error.message || error}`, true);
      console.error(error);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $('cloudEmail').value.trim();
    const password = $('cloudPassword').value;
    if (loginButton.disabled) return;
    busy(true);
    loginMessage('로그인 중입니다.');
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) return loginMessage('로그인에 실패했습니다. 이메일과 비밀번호를 확인해 주세요.', true);
      await startForUser(data.user);
    } catch (_) {
      loginMessage('로그인에 실패했습니다. 연결을 확인해 주세요.', true);
    } finally { busy(false); }
  });

  $('cloudLogout').addEventListener('click', async () => {
    if (writing) {
      showNotice('저장 확인', '저장이 완료된 후 로그아웃해 주세요.');
      return;
    }
    if (pending.size || cleanupPaths.size) {
      showAppDialog({
        title: '저장하지 않고 로그아웃', danger: true, action: '로그아웃',
        message: '저장에 실패한 변경사항이 사라집니다. 저장하려면 취소 후 다시 저장을 눌러 주세요.',
        onAccept() {
          pending.clear();
          cleanupPaths.clear();
          $('cloudLogout').click();
        }
      });
      return;
    }
    rememberSetup(null);
    await clearAssetStore();
    await sb.auth.signOut();
    location.reload();
  });
  $('cloudSetPassword').addEventListener('click', () => openPasswordSetup());
  const passwordDialog = $('cloudPasswordModal');
  $('cloudPasswordLater').addEventListener('click', () => passwordDialog.close());
  passwordDialog.addEventListener('close', () => {
    $('cloudPasswordForm').reset();
    rememberSetup(null);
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
      const current = await sb.auth.getUser();
      if (!passwordUserId || current.data?.user?.id !== passwordUserId) {
        throw new Error('로그인 계정이 변경되었거나 인증이 만료되었습니다. 다시 로그인해 주세요.');
      }
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      rememberSetup(null);
      status.style.color = '#237a4b';
      status.textContent = '비밀번호를 설정했습니다. 다음부터 이메일과 비밀번호로 로그인하면 됩니다.';
      history.replaceState(null, '', window.location.pathname);
      setTimeout(() => { $('cloudPasswordModal').close(); }, 900);
    } catch (error) {
      status.style.color = '#b42318';
      status.textContent = '비밀번호를 설정하지 못했습니다: ' + (error.message || error);
    } finally { button.disabled = false; }
  });
  $('downloadSelectedOptions').onclick = async () => {
    const entries = selectedOptionEntries();
    if (!entries.length) return showNotice('선택 항목 저장','저장할 옵션 이미지를 선택하세요.');
    if (activeTemplate === '카쇼라') return kashora.download(entries);
    if (activeTemplate === '선물세트') return downloadSavedGiftSets(entries);
    for (const { item, filename } of entries) {
      try {
        const readPreview = () => item.previewPath
          ? assetBlob(item.previewPath)
          : fetch(item.preview).then(response => {
              if (!response.ok) throw new Error('이미지를 내려받지 못했습니다.');
              return response.blob();
            });
        const url = URL.createObjectURL(await smartDownloadBlob(item, readPreview));
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        cloudMessage(`다운로드 실패: ${error.message || error}`, true);
      }
    }
  };

  const requestLink = $('cloudRequestLink');
  const loginButton = $('cloudLoginButton');
  function busy(value) {
    loginButton.disabled = requestLink.disabled = value;
  }

  requestLink.addEventListener('click', async () => {
    const email = $('cloudEmail');
    if (!email.reportValidity()) return;
    busy(true);
    loginMessage('비밀번호 설정 메일을 요청하고 있습니다.');
    try {
      const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), {
        redirectTo: window.location.origin + window.location.pathname
      });
      if (error) throw error;
      loginMessage('등록된 이메일이면 설정 링크가 발송됩니다. 가장 최근 메일의 링크를 열어 주세요. 메일이 오지 않으면 관리자에게 문의해 주세요.');
    } catch (error) {
      loginMessage(error.status === 429
        ? '메일 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'
        : '메일을 요청하지 못했습니다. 관리자에게 초대와 메일 발송 설정을 확인해 달라고 요청해 주세요.', true);
    } finally { busy(false); }
  });

  function linkProblem(code) {
    const expired = code === 'otp_expired' || code === 'expired_token';
    loginMessage((expired
      ? '링크가 만료되었거나 이미 사용되었습니다.'
      : '이 링크로 로그인할 수 없습니다. 가장 최근 메일의 링크를 열어 주세요.') +
      ' 초대받은 이메일을 입력하고 ‘비밀번호 설정 메일 받기’를 눌러 주세요.', true);
    $('cloudEmail').focus();
  }

  async function bootstrapAuth() {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const value = key => hash.get(key) || query.get(key);
    const type = value('type');
    const tokenHash = value('token_hash');
    const code = value('code');
    const access = value('access_token');
    const refresh = value('refresh_token');
    const failure = value('error_code') || value('error') || value('error_description');
    const isLink = failure || tokenHash || code || access || refresh ||
      type === 'invite' || type === 'recovery';
    busy(true);
    try {
      if (!isLink) {
        const { data, error } = await sb.auth.getSession();
        if (error) throw error;
        if (!data.session) return;
        const user = data.session.user;
        let setup = false;
        try { setup = sessionStorage.getItem(setupKey) === user.id; } catch (_) {}
        return await startForUser(user, { setup });
      }
      history.replaceState(null, '', window.location.pathname);
      if (failure) return linkProblem(failure);
      loginMessage('이메일 링크를 확인하고 있습니다.');
      let result;
      if (tokenHash && ['invite', 'recovery', 'email', 'magiclink'].includes(type)) {
        result = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
      } else if (access && refresh) {
        result = await sb.auth.setSession({ access_token: access, refresh_token: refresh });
      } else if (code) {
        result = await sb.auth.exchangeCodeForSession(code);
      } else {
        return linkProblem();
      }
      if (result.error || !result.data?.session?.user) return linkProblem(result.error?.code);
      await startForUser(result.data.session.user, { setup: true });
    } catch (error) {
      if (isLink) linkProblem(error.code);
      else loginMessage('로그인 상태를 확인하지 못했습니다. 다시 로그인해 주세요.', true);
    } finally { busy(false); }
  }
  sb.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT' && assetStore) void clearAssetStore();
  });
  bootstrapAuth();
})();
