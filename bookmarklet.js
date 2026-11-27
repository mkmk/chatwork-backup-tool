// Chatwork 一括バックアップ ブックマークレット
// Chatworkの画面上で実行すると、画面中央に美しい進捗モーダルを表示し、
// 全ルームの過去ログ（index 1まで）を取得して「JSON」と「オフライン閲覧用HTML」を自動ダウンロードします。

javascript:(async function() {
  if (window.__cw_backup_running) {
    alert("バックアップ処理は既に実行中です。");
    return;
  }
  window.__cw_backup_running = true;

  const token = window.ACCESS_TOKEN;
  const myid = window.MYID || (document.cookie.match(/myid=(\d+)/) || [])[1] || "";

  if (!token) {
    alert("Chatworkの認証情報 (ACCESS_TOKEN) が取得できませんでした。\nログイン状態を確認し、ページをリロードして再度お試しください。");
    window.__cw_backup_running = false;
    return;
  }

  // UIモーダルの生成
  const modalId = '__cw_backup_modal';
  document.getElementById(modalId)?.remove();

  const modal = document.createElement('div');
  modal.id = modalId;
  modal.style.cssText = `
    position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
    background: rgba(0, 0, 0, 0.55); z-index: 999999;
    display: flex; align-items: center; justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  `;

  modal.innerHTML = `
    <div style="background: #fff; width: 520px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.3); overflow: hidden; display: flex; flex-direction: column;">
      <div style="background: #24292e; color: #fff; padding: 18px 24px;">
        <h3 style="margin: 0 0 6px 0; font-size: 17px; font-weight: 600;">Chatwork チャット履歴バックアップ</h3>
        <p style="margin: 0; font-size: 12px; opacity: 0.85;">全ルームの過去ログを最古 (index 1) まで完全取得中...</p>
      </div>
      <div style="padding: 24px;">
        <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 500; margin-bottom: 8px;">
          <span id="__cw_status_title">準備中...</span>
          <span id="__cw_status_pct">0%</span>
        </div>
        <div style="background: #e9ecef; border-radius: 6px; height: 10px; overflow: hidden; margin-bottom: 16px;">
          <div id="__cw_progress_bar" style="background: #0366d6; width: 0%; height: 100%; transition: width 0.2s ease;"></div>
        </div>
        <div id="__cw_log" style="background: #f8f9fa; border: 1px solid #e9ecef; border-radius: 6px; padding: 12px; height: 160px; overflow-y: auto; font-size: 11.5px; line-height: 1.6; color: #495057; font-family: monospace;"></div>
      </div>
      <div style="padding: 14px 24px; background: #fafbfc; border-top: 1px solid #eee; display: flex; justify-content: flex-end;">
        <button id="__cw_btn_cancel" style="padding: 8px 16px; border: 1px solid #ccc; background: #fff; border-radius: 6px; font-size: 13px; cursor: pointer;">中止</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const statusTitle = document.getElementById('__cw_status_title');
  const statusPct = document.getElementById('__cw_status_pct');
  const progressBar = document.getElementById('__cw_progress_bar');
  const logEl = document.getElementById('__cw_log');
  const cancelBtn = document.getElementById('__cw_btn_cancel');

  let cancelled = false;
  cancelBtn.onclick = () => {
    cancelled = true;
    log("⚠️ ユーザーにより中止リクエストが発行されました");
  };

  function log(msg) {
    const time = new Date().toLocaleTimeString();
    logEl.innerHTML += `<div>[${time}] ${msg}</div>`;
    logEl.scrollTop = logEl.scrollHeight;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 1. 全ルームの一覧を取得
  log("ルーム一覧をスキャン中...");
  const roomMap = new Map();

  document.querySelectorAll('[data-rid]').forEach(el => {
    const rid = el.getAttribute('data-rid');
    const label = el.getAttribute('aria-label') || el.innerText || '';
    const cleanName = label.replace(/\s+/g, ' ').trim().slice(0, 50);
    if (rid && !roomMap.has(rid) && cleanName) {
      roomMap.set(rid, cleanName);
    }
  });

  const targetRooms = Array.from(roomMap.entries()).map(([rid, name]) => ({ rid, name }));
  log(`合計 ${targetRooms.length} 件のチャットルームを検出しました`);

  const results = {};
  const totalRooms = targetRooms.length;

  for (let idx = 0; idx < totalRooms; idx++) {
    if (cancelled) break;
    const room = targetRooms[idx];
    const pct = Math.round(((idx) / totalRooms) * 100);
    statusTitle.innerText = `[${idx + 1}/${totalRooms}] ${room.name}`;
    statusPct.innerText = `${pct}%`;
    progressBar.style.width = `${pct}%`;

    log(`\n▶ [${idx + 1}/${totalRooms}] 「${room.name}」(RID: ${room.rid}) を読み込み中...`);

    location.hash = `#!rid${room.rid}`;
    await sleep(1500);

    const messageMap = new Map();
    let earliestMid = null;

    // 初期DOMメッセージ取得
    document.querySelectorAll('div[data-mid]').forEach(el => {
      const mid = el.getAttribute('data-mid');
      const index = parseInt(el.getAttribute('data-index'), 10);
      const nameEl = el.querySelector('._speakerName, [data-aid], .roomChat_header');
      const timeEl = el.querySelector('time, [data-tm]');
      const bodyEl = el.querySelector('pre, ._messageContent, .chatTimeLineMessage');
      const files = [];
      el.querySelectorAll('a[href*="download_file.php"]').forEach(a => {
        files.push({ name: a.textContent.trim(), href: a.href });
      });

      if (mid) {
        messageMap.set(mid, {
          id: mid,
          index: index,
          sender: nameEl ? nameEl.textContent.trim() : '',
          time: timeEl ? (timeEl.getAttribute('datetime') || timeEl.textContent.trim()) : '',
          body: bodyEl ? bodyEl.innerText : el.innerText,
          files: files
        });
      }
    });

    const firstMsgEl = document.querySelector('div[data-mid][data-index]');
    if (firstMsgEl) earliestMid = firstMsgEl.getAttribute('data-mid');

    // 内部APIで index 1 まで遡り
    while (earliestMid && !cancelled) {
      const url = `./gateway/load_old_chat.php?myid=${myid}&_v=1.80a&_av=5&ln=ja&room_id=${room.rid}&first_chat_id=${earliestMid}&_t=${token}`;
      let data;
      try {
        const res = await fetch(url);
        data = await res.json();
      } catch (e) {
        await sleep(500);
        continue;
      }

      const chatList = data?.result?.chat_list || [];
      if (chatList.length === 0) break;

      for (const m of chatList) {
        if (!messageMap.has(m.id)) {
          const dtStr = m.tm ? new Date(m.tm * 1000).toLocaleString('ja-JP') : '';
          messageMap.set(m.id, {
            id: m.id,
            index: m.index,
            aid: m.aid,
            time: dtStr,
            body: m.msg || '',
            raw: m
          });
        }
      }

      const oldest = chatList[chatList.length - 1];
      if (oldest.index <= 1) break;
      if (earliestMid === oldest.id) break;
      earliestMid = oldest.id;
      await sleep(150);
    }

    const sortedMessages = Array.from(messageMap.values()).sort((a, b) => (a.index || 0) - (b.index || 0));
    log(`  ✓ 完了: ${sortedMessages.length} 件 (最古 index: ${sortedMessages[0]?.index || '-'})`);

    results[room.rid] = {
      rid: room.rid,
      name: room.name,
      total_count: sortedMessages.length,
      first_index: sortedMessages[0]?.index,
      last_index: sortedMessages[sortedMessages.length - 1]?.index,
      messages: sortedMessages
    };
  }

  progressBar.style.width = '100%';
  statusPct.innerText = '100%';
  statusTitle.innerText = 'ダウンロード準備中...';
  log("\n💾 ファイルを生成してダウンロードします...");

  const dateStr = new Date().toISOString().slice(0, 10);

  // 1. JSONダウンロード
  const blobJson = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
  const aJson = document.createElement('a');
  aJson.href = URL.createObjectURL(blobJson);
  aJson.download = `chatwork_backup_${dateStr}.json`;
  aJson.click();

  // 2. HTMLビューアの生成とダウンロード
  const totalMsgs = Object.values(results).reduce((acc, r) => acc + (r.messages?.length || 0), 0);
  const htmlTemplate = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>Chatwork チャット履歴バックアップ</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; display: flex; height: 100vh; background: #f5f6f8; color: #333; }
  #sidebar { width: 340px; border-right: 1px solid #ddd; background: #fff; overflow-y: auto; display: flex; flex-direction: column; }
  #sidebar-header { padding: 16px; border-bottom: 1px solid #eee; background: #24292e; color: #fff; }
  #sidebar-header h2 { margin: 0 0 6px 0; font-size: 16px; }
  #sidebar-header p { margin: 0; font-size: 12px; opacity: 0.8; }
  #search { padding: 12px 16px; border: none; border-bottom: 1px solid #eee; width: 100%; font-size: 13px; outline: none; }
  #room-list { list-style: none; padding: 0; margin: 0; overflow-y: auto; flex: 1; }
  .room-item { padding: 12px 16px; border-bottom: 1px solid #f0f0f0; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
  .room-item:hover { background: #f4f8fc; }
  .room-item.active { background: #e8f2fc; font-weight: bold; border-left: 4px solid #0066cc; }
  .room-name { font-size: 13px; color: #333; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 210px; }
  .badge { background: #e9ecef; color: #495057; font-size: 11px; padding: 2px 7px; border-radius: 12px; }
  #content { flex: 1; display: flex; flex-direction: column; background: #fdfdfd; }
  #content-header { padding: 16px 24px; background: #fff; border-bottom: 1px solid #e1e4e8; }
  #content-header h1 { margin: 0; font-size: 17px; }
  #messages { flex: 1; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 10px; }
  .message { background: #fff; border: 1px solid #e1e4e8; border-radius: 6px; padding: 12px 16px; max-width: 900px; }
  .msg-meta { font-size: 12px; color: #6a737d; margin-bottom: 6px; display: flex; justify-content: space-between; }
  .msg-sender { font-weight: 600; color: #24292e; }
  .msg-body { font-size: 13.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
  .msg-files { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #e1e4e8; font-size: 12px; }
  .file-link { color: #0366d6; text-decoration: none; }
</style>
</head>
<body>
<div id="sidebar">
  <div id="sidebar-header">
    <h2>Chatwork バックアップ</h2>
    <p>全 ${Object.keys(results).length} ルーム (${totalMsgs.toLocaleString()} 件)</p>
  </div>
  <input type="text" id="search" placeholder="ルーム名を検索...">
  <ul id="room-list"></ul>
</div>
<div id="content">
  <div id="content-header"><h1 id="active-title">ルームを選択してください</h1></div>
  <div id="messages"></div>
</div>
<script>
  const data = ` + JSON.stringify(results) + `;
  const roomListEl = document.getElementById('room-list');
  const messagesEl = document.getElementById('messages');
  const activeTitleEl = document.getElementById('active-title');
  const rids = Object.keys(data).sort((a,b) => (data[b].messages?.length || 0) - (data[a].messages?.length || 0));

  function renderRooms(filter = "") {
    roomListEl.innerHTML = "";
    rids.forEach(rid => {
      const r = data[rid];
      if (filter && !r.name.toLowerCase().includes(filter.toLowerCase())) return;
      const li = document.createElement('li');
      li.className = 'room-item';
      li.innerHTML = '<span class="room-name">' + escapeHtml(r.name || '無題') + '</span><span class="badge">' + (r.messages?.length || 0).toLocaleString() + '</span>';
      li.onclick = () => selectRoom(rid, li);
      roomListEl.appendChild(li);
    });
  }

  function selectRoom(rid, el) {
    document.querySelectorAll('.room-item').forEach(i => i.classList.remove('active'));
    if (el) el.classList.add('active');
    const r = data[rid];
    activeTitleEl.innerHTML = escapeHtml(r.name || '無題') + ' <span style="font-size:12px;color:#888;">(RID: ' + rid + ' / ' + (r.messages?.length || 0).toLocaleString() + ' 件)</span>';
    messagesEl.innerHTML = "";
    (r.messages || []).forEach(m => {
      const div = document.createElement('div');
      div.className = 'message';
      let filesHtml = '';
      if (m.files && m.files.length) {
        filesHtml = '<div class="msg-files"><strong>添付ファイル:</strong> ' + m.files.map(f => '<a class="file-link" href="' + (f.href || '#') + '" target="_blank">' + escapeHtml(f.name || 'ファイル') + '</a>').join(', ') + '</div>';
      }
      div.innerHTML = '<div class="msg-meta"><span class="msg-sender">' + escapeHtml(m.sender || ('User ' + (m.aid || ''))) + '</span><span>' + escapeHtml(m.time || '') + ' (idx: ' + (m.index || '') + ')</span></div><div class="msg-body">' + escapeHtml(m.body || '') + '</div>' + filesHtml;
      messagesEl.appendChild(div);
    });
    messagesEl.scrollTop = 0;
  }

  function escapeHtml(str) { return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  document.getElementById('search').addEventListener('input', e => renderRooms(e.target.value));
  renderRooms();
  if (rids.length) selectRoom(rids[0], roomListEl.firstChild);
<\/script>
</body>
</html>`;

  const blobHtml = new Blob([htmlTemplate], { type: 'text/html' });
  const aHtml = document.createElement('a');
  aHtml.href = URL.createObjectURL(blobHtml);
  aHtml.download = `chatwork_viewer_${dateStr}.html`;
  aHtml.click();

  statusTitle.innerText = 'バックアップ完了！';
  log("🎉 完了！JSONとオフラインHTMLビューアがダウンロードされました。");
  cancelBtn.innerText = '閉じる';
  cancelBtn.onclick = () => modal.remove();
  window.__cw_backup_running = false;
})();
