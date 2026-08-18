/**
 * 画面の動き（入力の受け取り・結果の表示・履歴の保存）
 * ---------------------------------------------------------------
 * 履歴はブラウザの localStorage に保存します。
 * データが外部に送信されることはありません。
 * ---------------------------------------------------------------
 */

const STORAGE_KEY = 'shokuji-history-v1';

/* ---------- 画面の部品を取得 ---------- */
const els = {
  input:        document.getElementById('meal-input'),
  analyzeBtn:   document.getElementById('analyze-btn'),
  clearBtn:     document.getElementById('clear-btn'),
  result:       document.getElementById('result'),
  historyList:  document.getElementById('history-list'),
  historyEmpty: document.getElementById('history-empty'),
  historyCount: document.getElementById('history-count'),
  historyTotal: document.getElementById('history-total'),
  historyAvg:   document.getElementById('history-average'),
  clearHistory: document.getElementById('clear-history-btn')
};

/** 分析したばかりの結果を一時的に持っておく（「記録する」ボタン用） */
let latestResult = null;

/* ---------- 便利な関数 ---------- */

/** 入力文字をそのままHTMLに埋め込まないようにする（安全のため） */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 「2026年8月18日 12:30」の形にする */
function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 '
       + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/* ---------- 履歴の読み書き ---------- */

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.warn('履歴の読み込みに失敗しました', e);
    return [];
  }
}

function saveHistory(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    alert('履歴の保存に失敗しました。ブラウザの設定をご確認ください。');
  }
}

/* ---------- 結果の表示 ---------- */

function renderResult(result) {
  const blocks = [];
  const isLow = result.total < 30;
  const barWidth = Math.max(0, Math.min(100, result.total));

  /* --- 点数カード --- */
  let dishesHtml = '';
  if (result.dishes.length > 0) {
    dishesHtml =
      '<p class="dishes__label">読み取った料理</p>' +
      '<ul class="dishes">' +
      result.dishes.map(function (d) { return '<li>' + escapeHtml(d.name) + '</li>'; }).join('') +
      '</ul>';
  }

  blocks.push(
    '<div class="score">' +
      '<p class="score__input">「' + escapeHtml(result.input) + '」</p>' +
      '<div>' +
        '<span class="score__value' + (isLow ? ' score__value--low' : '') + '">' + result.total + '</span>' +
        '<span class="score__unit">ポイント</span>' +
      '</div>' +
      '<div class="score__bar"><div class="score__bar-fill" style="width:' + barWidth + '%"></div></div>' +
      '<div class="score__rank">' + result.rank.rank + ' ランク ／ ' + escapeHtml(result.rank.label) + '</div>' +
      '<p class="score__message">' + escapeHtml(result.rank.message) + '</p>' +
      dishesHtml +
    '</div>'
  );

  /* --- 「具材を書いてください」のお願い --- */
  if (result.hints.length > 0) {
    blocks.push(
      '<div class="hint">' +
        '<p class="hint__title">✏️ もう少しくわしく教えてください</p>' +
        result.hints.map(function (h) { return '<p>' + escapeHtml(h) + '</p>'; }).join('') +
      '</div>'
    );
  }

  /* --- 食材ごとのコメント --- */
  if (result.items.length > 0) {
    const foodCards = result.items.map(function (item) {
      const food = item.food;
      const cat = CATEGORY_LABELS[food.category] || { label: food.category, icon: '🍽' };
      // 調味料・調理法は「雑学」、0点の食材は「±0 pt」と表示します
      const isInfo = INFO_CATEGORIES.indexOf(food.category) !== -1;
      const isZero = food.score === 0;
      const pointLabel = isInfo ? '雑学' : (isZero ? '±0 pt' : '+' + food.score + ' pt');
      const from = item.source === 'dish'
        ? '<span class="food__from">（' + escapeHtml(item.from) + 'より）</span>'
        : '';
      return '' +
        '<article class="food' + (isZero ? ' food--info' : '') + '">' +
          '<div class="food__head">' +
            '<span class="food__name">' + cat.icon + ' ' + escapeHtml(food.name) + '</span>' +
            '<span class="food__cat">' + escapeHtml(cat.label) + '</span>' +
            from +
            '<span class="food__point' + (isZero ? ' food__point--zero' : '') + '">' +
              pointLabel + '</span>' +
          '</div>' +
          '<p class="food__comment">' + escapeHtml(food.comment) + '</p>' +
          '<div class="food__nutrients">' +
            food.nutrients.map(function (n) {
              return '<span class="food__nutrient">' + escapeHtml(n) + '</span>';
            }).join('') +
          '</div>' +
        '</article>';
    }).join('');
    blocks.push('<div class="foods">' + foodCards + '</div>');
  }

  /* --- 次の食事へのアドバイス --- */
  if (result.advice.length > 0) {
    blocks.push(
      '<div class="advice">' +
        '<p class="advice__title">🍀 次の食事へのヒント</p>' +
        '<ul>' + result.advice.map(function (a) { return '<li>' + escapeHtml(a) + '</li>'; }).join('') + '</ul>' +
      '</div>'
    );
  }

  /* --- 免責事項（評価のたびに表示） --- */
  blocks.push(
    '<div class="result-disclaimer">' +
      'この結果は医学的な根拠があるものではなく、エンターテインメントとしてお楽しみください。' +
    '</div>'
  );

  /* --- 記録ボタン --- */
  if (result.matched) {
    blocks.push(
      '<div class="save-row">' +
        '<button type="button" id="save-btn" class="btn btn--primary">この食事を記録する</button>' +
      '</div>'
    );
  }

  els.result.innerHTML = blocks.join('');
  els.result.hidden = false;

  const saveBtn = document.getElementById('save-btn');
  if (saveBtn) saveBtn.addEventListener('click', onSave);

  els.result.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- 履歴の表示 ---------- */

function renderHistory() {
  const list = loadHistory();

  els.historyCount.textContent = list.length;
  const total = list.reduce(function (sum, item) { return sum + item.total; }, 0);
  els.historyTotal.textContent = total;
  els.historyAvg.textContent = list.length ? Math.round(total / list.length) : 0;

  els.historyEmpty.hidden = list.length > 0;

  els.historyList.innerHTML = list.map(function (item, index) {
    return '' +
      '<li class="history__item">' +
        '<div class="history__body">' +
          '<div class="history__text">' + escapeHtml(item.input) + '</div>' +
          '<div class="history__date">' + formatDate(item.date) + ' ／ ' + escapeHtml(item.rank) + 'ランク</div>' +
        '</div>' +
        '<span class="history__score' + (item.total < 0 ? ' history__score--minus' : '') + '">' +
          item.total + ' pt</span>' +
        '<button type="button" class="history__delete" data-index="' + index + '" ' +
          'aria-label="この記録を消す" title="この記録を消す">×</button>' +
      '</li>';
  }).join('');

  Array.prototype.forEach.call(
    els.historyList.querySelectorAll('.history__delete'),
    function (btn) { btn.addEventListener('click', onDeleteHistoryItem); }
  );
}

/* ---------- 操作 ---------- */

function onAnalyze() {
  const text = els.input.value.trim();
  if (!text) {
    alert('食べたものを入力してください。');
    els.input.focus();
    return;
  }
  latestResult = analyzeMeal(text);
  renderResult(latestResult);
}

function onSave() {
  if (!latestResult) return;
  const list = loadHistory();
  list.unshift({
    input: latestResult.input,
    total: latestResult.total,
    rank:  latestResult.rank.rank,
    date:  new Date().toISOString()
  });
  saveHistory(list.slice(0, 100)); // 直近100件まで
  renderHistory();

  const saveBtn = document.getElementById('save-btn');
  if (saveBtn) {
    saveBtn.textContent = '✓ 記録しました';
    saveBtn.disabled = true;
  }
}

function onDeleteHistoryItem(event) {
  const index = Number(event.currentTarget.getAttribute('data-index'));
  const list = loadHistory();
  if (isNaN(index) || !list[index]) return;
  if (!confirm('この記録を消しますか？')) return;
  list.splice(index, 1);
  saveHistory(list);
  renderHistory();
}

function onClearHistory() {
  if (loadHistory().length === 0) return;
  if (!confirm('保存されている記録をすべて消します。よろしいですか？')) return;
  saveHistory([]);
  renderHistory();
}

function onClearInput() {
  els.input.value = '';
  els.result.hidden = true;
  els.result.innerHTML = '';
  latestResult = null;
  els.input.focus();
}

/* ---------- 起動 ---------- */

els.analyzeBtn.addEventListener('click', onAnalyze);
els.clearBtn.addEventListener('click', onClearInput);
els.clearHistory.addEventListener('click', onClearHistory);

// Ctrl+Enter でも分析できるように
els.input.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') onAnalyze();
});

// 「お試し入力」のボタン
Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (chip) {
  chip.addEventListener('click', function () {
    els.input.value = chip.getAttribute('data-example');
    onAnalyze();
  });
});

renderHistory();

// URLの末尾に ?q=食べたもの を付けて開くと、その内容ですぐ分析します。
// （例: index.html?q=豆腐ハンバーグ  結果を人に見せたいときに使えます）
try {
  const query = new URLSearchParams(location.search).get('q');
  if (query) {
    els.input.value = query;
    onAnalyze();
  }
} catch (e) {
  /* 古いブラウザでは無視します */
}
