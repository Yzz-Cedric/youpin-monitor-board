const state = {
  snapshot: null,
  selectedHistoryRunId: null,
  selectedTrendTemplateId: null,
  activeTab: 'monitor'
};

const els = {
  updatedAtText: document.getElementById('updatedAtText'),
  btnRefresh: document.getElementById('btnRefresh'),

  historyTabCount: document.getElementById('historyTabCount'),
  searchInput: document.getElementById('searchInput'),
  sortSelect: document.getElementById('sortSelect'),
  monitorTableBody: document.getElementById('monitorTableBody'),

  trendPanel: document.getElementById('trendPanel'),
  trendTitle: document.getElementById('trendTitle'),
  trendSub: document.getElementById('trendSub'),
  trendChartWrap: document.getElementById('trendChartWrap'),
  trendTableBody: document.getElementById('trendTableBody'),
  btnCloseTrend: document.getElementById('btnCloseTrend'),

  historyList: document.getElementById('historyList'),
  historyDetailTitle: document.getElementById('historyDetailTitle'),
  historyDetailMeta: document.getElementById('historyDetailMeta'),
  historyDetailBody: document.getElementById('historyDetailBody'),

  toast: document.getElementById('toast')
};

const WEAR_ORDER = {
  '略有磨损': 1,
  '久经沙场': 2,
  '崭新出厂': 3,
  '破损不堪': 4,
  '战痕累累': 5,
  '无磨损': 6
};

let toastTimer = null;
function showToast(msg, isError = false) {
  els.toast.textContent = msg;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3200);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPrice(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  return `¥${val.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function formatSpread(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

function formatTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function inferWearName(item) {
  if (item?.wearName && item.wearName !== '--' && item.wearName !== '未知') {
    return item.wearName;
  }
  const text = `${item?.label || ''} ${item?.itemName || ''}`;
  for (const wear of Object.keys(WEAR_ORDER)) {
    if (wear !== '无磨损' && text.includes(wear)) return wear;
  }
  return item?.wearName || '--';
}

function getWearRank(item) {
  return WEAR_ORDER[inferWearName(item)] ?? 99;
}

function sortByWearOrder(list) {
  return list
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const diff = getWearRank(a.item) - getWearRank(b.item);
      return diff !== 0 ? diff : a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

function isAlertTriggered(item) {
  if (!state.snapshot?.alertEnabled) return false;
  if (!item || typeof item.spreadPct !== 'number') return false;
  const threshold = Number(state.snapshot.defaultThresholdPct ?? -3.0);
  return item.spreadPct >= threshold;
}

function renderSummary() {
  const latest = state.snapshot?.latestRun || null;
  const updatedIso = latest?.finishedAt || state.snapshot?.generatedAt || null;

  els.updatedAtText.textContent = updatedIso
    ? `最近更新：${formatTime(updatedIso)}（北京时间）`
    : '暂无已发布的行情数据';

  const runs = state.snapshot?.history || [];
  els.historyTabCount.textContent = String(runs.length);
}

function renderMonitorTable() {
  let items = [...(state.snapshot?.latestRun?.items || [])];
  const query = els.searchInput.value.trim().toLowerCase();
  const sortBy = els.sortSelect.value;

  if (query) {
    items = items.filter((it) => {
      const hay = `${it.itemName || ''} ${inferWearName(it)}`.toLowerCase();
      return hay.includes(query);
    });
  }

  if (sortBy === 'wear') {
    items = sortByWearOrder(items);
  } else if (sortBy === 'name') {
    items.sort((a, b) => {
      const nameA = a.itemName || a.label || '';
      const nameB = b.itemName || b.label || '';
      const cmp = nameA.localeCompare(nameB, 'zh-CN');
      return cmp !== 0 ? cmp : getWearRank(a) - getWearRank(b);
    });
  } else if (sortBy === 'spread_desc') {
    items.sort((a, b) => (b.spreadPct ?? -9999) - (a.spreadPct ?? -9999));
  } else if (sortBy === 'spread_asc') {
    items.sort((a, b) => (a.spreadPct ?? 9999) - (b.spreadPct ?? 9999));
  } else if (sortBy === 'sale_asc') {
    items.sort((a, b) => (a.saleLowest ?? 99999999) - (b.saleLowest ?? 99999999));
  } else if (sortBy === 'sale_desc') {
    items.sort((a, b) => (b.saleLowest ?? -1) - (a.saleLowest ?? -1));
  }

  if (items.length === 0) {
    els.monitorTableBody.innerHTML = '<tr><td colspan="5" class="empty-cell">暂无可展示的行情数据。</td></tr>';
    return;
  }

  els.monitorTableBody.innerHTML = items.map((item) => {
    const alertHit = isAlertTriggered(item);
    const selected = item.templateId === state.selectedTrendTemplateId;
    const rowClasses = [
      'monitor-row',
      alertHit ? 'alert-row' : '',
      selected ? 'selected-row' : ''
    ].filter(Boolean).join(' ');

    return `
      <tr class="${rowClasses}" data-template-id="${escapeHtml(item.templateId)}">
        <td class="item-name-primary col-name">
          <span class="item-name-text">${escapeHtml(item.itemName || item.label)}</span><a class="item-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">原页 ↗</a>
        </td>
        <td class="wear-cell col-wear">${escapeHtml(inferWearName(item))}</td>
        <td class="num-col col-sale"><span class="price-main">${formatPrice(item.saleLowest)}</span></td>
        <td class="num-col col-buy"><span class="price-main">${item.buyUnlimited === null ? '无不限求购' : formatPrice(item.buyUnlimited)}</span></td>
        <td class="num-col col-spread"><span class="spread-value ${alertHit ? 'alert-hit' : ''}">${formatSpread(item.spreadPct)}</span></td>
      </tr>
    `;
  }).join('');
}

function openTrendPanel(templateId, itemTitle, wearName) {
  state.selectedTrendTemplateId = templateId;
  renderMonitorTable();
  els.trendPanel.classList.remove('hidden');
  els.trendTitle.textContent = `${itemTitle} (${wearName}) — 历史价格与价差走势`;
  els.trendSub.textContent = '展示历次已发布快照中的在售最低价与磨损不限求购最高价变化';

  const points = state.snapshot?.seriesByTemplateId?.[templateId] || [];
  renderTrendChart(points);
  renderTrendTable(points);
}

function renderTrendChart(points) {
  if (!points || points.length === 0) {
    els.trendChartWrap.innerHTML = '<div class="empty-cell">该饰品暂无历史查询记录。</div>';
    return;
  }

  const values = [];
  for (const p of points) {
    if (typeof p.saleLowest === 'number') values.push(p.saleLowest);
    if (typeof p.buyUnlimited === 'number') values.push(p.buyUnlimited);
  }
  if (values.length === 0) {
    els.trendChartWrap.innerHTML = '<div class="empty-cell">暂无有效价格点。</div>';
    return;
  }

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const pad = Math.max((maxVal - minVal) * 0.12, maxVal * 0.005, 10);
  const yMin = minVal - pad;
  const yMax = maxVal + pad;

  const width = 560;
  const height = 190;
  const left = 64;
  const right = 18;
  const top = 14;
  const bottom = 26;
  const plotW = width - left - right;
  const plotH = height - top - bottom;

  const getX = (i) => (points.length === 1 ? left + plotW / 2 : left + (i / (points.length - 1)) * plotW);
  const getY = (v) => top + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  const salePts = points
    .map((p, i) => (typeof p.saleLowest === 'number' ? `${getX(i).toFixed(1)},${getY(p.saleLowest).toFixed(1)}` : null))
    .filter(Boolean)
    .join(' ');
  const buyPts = points
    .map((p, i) => (typeof p.buyUnlimited === 'number' ? `${getX(i).toFixed(1)},${getY(p.buyUnlimited).toFixed(1)}` : null))
    .filter(Boolean)
    .join(' ');

  const gridLines = [0, 0.5, 1].map((t) => {
    const y = top + t * plotH;
    const val = yMax - t * (yMax - yMin);
    return `
      <line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="#E5E7EC" stroke-width="1" />
      <text x="${left - 8}" y="${(y + 4).toFixed(1)}" fill="#747882" font-size="11" font-family="var(--font-mono)" text-anchor="end">¥${Math.round(val).toLocaleString('zh-CN')}</text>
    `;
  }).join('');

  const saleDots = points.map((p, i) =>
    typeof p.saleLowest === 'number'
      ? `<circle cx="${getX(i).toFixed(1)}" cy="${getY(p.saleLowest).toFixed(1)}" r="3" fill="#121317" />`
      : ''
  ).join('');

  const buyDots = points.map((p, i) =>
    typeof p.buyUnlimited === 'number'
      ? `<circle cx="${getX(i).toFixed(1)}" cy="${getY(p.buyUnlimited).toFixed(1)}" r="3" fill="#2F6BFF" />`
      : ''
  ).join('');

  const firstTime = formatTime(points[0].timestamp).slice(0, 11);
  const lastTime = formatTime(points[points.length - 1].timestamp).slice(0, 11);

  els.trendChartWrap.innerHTML = `
    <div class="chart-legend">
      <span class="legend-item"><span class="legend-swatch" style="background:#121317"></span>当前在售最低价</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#2F6BFF"></span>磨损不限求购最高价</span>
    </div>
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="190" role="img" aria-label="价格趋势图">
      ${gridLines}
      ${salePts ? `<polyline fill="none" stroke="#121317" stroke-width="2" points="${salePts}" />` : ''}
      ${buyPts ? `<polyline fill="none" stroke="#2F6BFF" stroke-width="2" points="${buyPts}" />` : ''}
      ${saleDots}
      ${buyDots}
      <text x="${left}" y="${height - 6}" fill="#747882" font-size="11" font-family="var(--font-mono)">${escapeHtml(firstTime)}</text>
      <text x="${width - right}" y="${height - 6}" fill="#747882" font-size="11" font-family="var(--font-mono)" text-anchor="end">${escapeHtml(lastTime)}</text>
    </svg>
  `;
}

function renderTrendTable(points) {
  if (!points || points.length === 0) {
    els.trendTableBody.innerHTML = '<tr><td colspan="4" class="empty-cell">暂无记录</td></tr>';
    return;
  }
  const desc = [...points].reverse();
  els.trendTableBody.innerHTML = desc.map((p) => `
    <tr>
      <td class="mono">${formatTime(p.timestamp).slice(0, 11)}</td>
      <td class="num-col mono">${formatPrice(p.saleLowest)}</td>
      <td class="num-col mono">${formatPrice(p.buyUnlimited)}</td>
      <td class="num-col mono">${formatSpread(p.spreadPct)}</td>
    </tr>
  `).join('');
}

function renderHistoryList() {
  const runs = state.snapshot?.history || [];
  if (runs.length === 0) {
    els.historyList.innerHTML = '<div class="empty-cell">暂无历史快照</div>';
    els.historyDetailTitle.textContent = '暂无历史快照';
    els.historyDetailBody.innerHTML = '<tr><td colspan="5" class="empty-cell">暂无快照详情</td></tr>';
    return;
  }

  if (!state.selectedHistoryRunId || !runs.some((r) => r.runId === state.selectedHistoryRunId)) {
    state.selectedHistoryRunId = runs[0].runId;
  }

  els.historyList.innerHTML = runs.map((run) => {
    const active = run.runId === state.selectedHistoryRunId;
    return `
      <div class="history-item ${active ? 'active' : ''}" data-run-id="${escapeHtml(run.runId)}">
        <div class="history-item-top">
          <span class="mono">${formatTime(run.finishedAt)}</span>
        </div>
        <div class="history-item-meta">${run.items.length} 项饰品行情</div>
      </div>
    `;
  }).join('');

  const selected = runs.find((r) => r.runId === state.selectedHistoryRunId) || runs[0];
  renderHistoryDetail(selected);
}

function renderHistoryDetail(run) {
  if (!run) return;
  els.historyDetailTitle.textContent = `快照：${formatTime(run.finishedAt)}`;
  els.historyDetailMeta.textContent = `共记录 ${run.items.length} 项饰品，按差额百分比从低到高展示`;

  const items = [...(run.items || [])].sort((a, b) => (a.spreadPct ?? 9999) - (b.spreadPct ?? 9999));
  if (items.length === 0) {
    els.historyDetailBody.innerHTML = '<tr><td colspan="5" class="empty-cell">本次快照无有效数据</td></tr>';
    return;
  }

  els.historyDetailBody.innerHTML = items.map((item) => {
    const alertHit = isAlertTriggered(item);
    return `
      <tr class="${alertHit ? 'alert-row' : ''}">
        <td class="item-name-primary col-name">${escapeHtml(item.itemName || item.label)}</td>
        <td class="wear-cell col-wear">${escapeHtml(inferWearName(item))}</td>
        <td class="num-col col-sale"><span class="price-main">${formatPrice(item.saleLowest)}</span></td>
        <td class="num-col col-buy"><span class="price-main">${item.buyUnlimited === null ? '无不限求购' : formatPrice(item.buyUnlimited)}</span></td>
        <td class="num-col col-spread"><span class="spread-value ${alertHit ? 'alert-hit' : ''}">${formatSpread(item.spreadPct)}</span></td>
      </tr>
    `;
  }).join('');
}

async function loadSnapshot(showNotify = false) {
  els.btnRefresh.disabled = true;
  els.btnRefresh.textContent = '刷新中...';
  try {
    const res = await fetch(`./data/snapshot.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`加载失败 (${res.status})`);
    const data = await res.json();
    state.snapshot = data;
    renderSummary();
    renderMonitorTable();
    renderHistoryList();
    if (showNotify) showToast('已刷新最新行情快照');
  } catch (err) {
    els.monitorTableBody.innerHTML = `<tr><td colspan="5" class="empty-cell">加载行情数据失败：${escapeHtml(err.message)}</td></tr>`;
    if (showNotify) showToast(err.message, true);
  } finally {
    els.btnRefresh.disabled = false;
    els.btnRefresh.textContent = '刷新数据';
  }
}

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      state.activeTab = target;
      document.querySelectorAll('.nav-tab').forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.view-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === `view-${target}`);
      });
    });
  });

  els.btnRefresh.addEventListener('click', () => loadSnapshot(true));
  els.searchInput.addEventListener('input', renderMonitorTable);
  els.sortSelect.addEventListener('change', renderMonitorTable);

  els.monitorTableBody.addEventListener('click', (e) => {
    const row = e.target.closest('tr.monitor-row');
    if (!row) return;
    const tid = row.dataset.templateId;
    const item = (state.snapshot?.latestRun?.items || []).find((it) => it.templateId === tid);
    if (!item) return;
    openTrendPanel(tid, item.itemName || item.label, inferWearName(item));
  });

  els.btnCloseTrend.addEventListener('click', () => {
    state.selectedTrendTemplateId = null;
    els.trendPanel.classList.add('hidden');
    renderMonitorTable();
  });

  els.historyList.addEventListener('click', (e) => {
    const item = e.target.closest('.history-item');
    if (!item) return;
    state.selectedHistoryRunId = item.dataset.runId;
    renderHistoryList();
  });
}

bindEvents();
loadSnapshot(false);
