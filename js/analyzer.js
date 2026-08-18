/**
 * 分析・採点エンジン
 * ---------------------------------------------------------------
 * ここで「入力文 → 料理 → 食材 → ポイント」の計算をしています。
 * 配点の考え方を変えたいときは、下の SCORING を編集してください。
 * ---------------------------------------------------------------
 */

const SCORING = {
  // 評価方式：検出した食材ごとの点数を合計します。
  // このアプリは減点をしません。体にうれしい食材が見つかるほどポイントが増えます。
  // 「揚げ物」「お菓子」などのお楽しみ食品や、調味料・調理法は 0 点（雑学として紹介するだけ）です。

  // ランクの境目（合計ポイント）
  ranks: [
    { min: 75, rank: 'S', label: 'すばらしい！', message: '体にうれしい食材がぎっしり。栄養バランスのお手本のような一食です。' },
    { min: 60, rank: 'A', label: 'とても良い',   message: '主食・主菜・副菜がしっかりそろっています。この調子でいきましょう。' },
    { min: 45, rank: 'B', label: '良い',         message: 'いい内容です。あと一品足すと、さらに彩り豊かになります。' },
    { min: 30, rank: 'C', label: 'いい調子',     message: '体にうれしい食材が入っています。野菜やたんぱく質を足すともっと good。' },
    { min: 15, rank: 'D', label: 'これから',     message: '記録できたことが第一歩です。次の一皿に野菜を足してみましょう。' },
    { min: -999, rank: 'E', label: 'ごちそうさま', message: '楽しむ食事も大切な時間です。次の食事で野菜や魚をプラスしてみましょう。' }
  ]
};

/** カテゴリごとの「足すともっと良くなるよ」の提案（減点はしません） */
const CATEGORY_ADVICE = {
  vegetable: '野菜をひと品足すと、ビタミンと食物繊維がぐっと増えます。サラダ・おひたし・具だくさん味噌汁がおすすめです。',
  protein:   '豆腐・卵・魚などのたんぱく質を足すと、満足感が長続きします。',
  ferment:   '納豆・ヨーグルト・みそ・キムチなどの発酵食品を足すと、腸内環境のサポートが期待できます。',
  seaweed:   'きのこや海藻を足すと、食物繊維とミネラルを手軽に補えます。'
};

/** 上のアドバイスがどのカテゴリに対応するか */
const ADVICE_GROUPS = {
  vegetable: ['greenVeg', 'paleVeg'],
  protein:   ['soy', 'fish', 'meat', 'eggDairy'],
  ferment:   ['ferment'],
  seaweed:   ['mushroom', 'seaweed']
};

/* ---------- 内部で使う道具 ---------- */

/** 食材を id で引けるようにした一覧 */
const FOOD_BY_ID = FOOD_DB.reduce(function (map, food) {
  map[food.id] = food;
  return map;
}, {});

/**
 * 検索用のパターン一覧をつくる。
 * 長い言葉から先に判定するため、文字数の多い順に並べ替えます。
 * （これにより「豆腐ハンバーグ」が「ハンバーグ」より先に、
 *   「にんにく」が「肉」より先に判定されます）
 */
function buildPatterns(database) {
  const patterns = [];
  database.forEach(function (item) {
    const words = [item.name].concat(item.aliases || []);
    words.forEach(function (word) {
      if (word) patterns.push({ word: word, item: item });
    });
  });
  patterns.sort(function (a, b) { return b.word.length - a.word.length; });
  return patterns;
}

const DISH_PATTERNS = buildPatterns(DISH_DB);
const FOOD_PATTERNS = buildPatterns(FOOD_DB);

/** 入力文をそろえる（全角スペースや区切り記号を統一） */
function normalize(text) {
  return String(text || '')
    .replace(/　/g, ' ')
    .replace(/[、,／\/\+＋]/g, ' ')
    .trim();
}

/**
 * 文章の中からパターンを探し、見つかった部分は取り除いていきます。
 * 取り除くことで「豆腐ハンバーグ」を見つけたあとに
 * 「ハンバーグ」で二重に数えてしまう事故を防ぎます。
 */
function extract(text, patterns) {
  let rest = text;
  const found = [];
  const seen = {};
  patterns.forEach(function (pattern) {
    if (seen[pattern.item.id]) return;
    if (rest.indexOf(pattern.word) === -1) return;
    seen[pattern.item.id] = true;
    found.push(pattern.item);
    rest = rest.split(pattern.word).join(' ');
  });
  return { found: found, rest: rest };
}

/** 合計ポイントからランクを求める */
function judgeRank(total) {
  for (let i = 0; i < SCORING.ranks.length; i++) {
    if (total >= SCORING.ranks[i].min) return SCORING.ranks[i];
  }
  return SCORING.ranks[SCORING.ranks.length - 1];
}

/* ---------- 本体 ---------- */

/**
 * 食事の内容を分析する
 * @param {string} inputText ユーザーが入力した文章
 * @returns {object} 分析結果
 */
function analyzeMeal(inputText) {
  const text = normalize(inputText);

  // 1. まず料理名を探す（長い名前が優先）
  const dishResult = extract(text, DISH_PATTERNS);
  const dishes = dishResult.found;

  // 2. 料理名を取り除いた残りの文から、食材名を探す
  const foodResult = extract(dishResult.rest, FOOD_PATTERNS);
  const directFoods = foodResult.found;

  // 3. 料理から推測される食材を集める（直接書かれていた食材が優先）
  const items = [];
  const usedIds = {};

  directFoods.forEach(function (food) {
    usedIds[food.id] = true;
    items.push({ food: food, source: 'direct', from: null });
  });

  dishes.forEach(function (dish) {
    (dish.ingredients || []).forEach(function (foodId) {
      const food = FOOD_BY_ID[foodId];
      if (!food || usedIds[foodId]) return;
      usedIds[foodId] = true;
      items.push({ food: food, source: 'dish', from: dish.name });
    });
  });

  // 4. 点数を合計する（食材ごとの加点合計方式）
  let total = 0;
  items.forEach(function (item) { total += item.food.score; });

  // 5. カテゴリごとにまとめる
  const byCategory = {};
  items.forEach(function (item) {
    const key = item.food.category;
    if (!byCategory[key]) byCategory[key] = [];
    byCategory[key].push(item);
  });

  // 6. 「具材を書いてください」のお願いを組み立てる
  const hints = [];
  if (directFoods.length === 0) {
    dishes.forEach(function (dish) {
      if (dish.needsDetail && dish.detailHint) hints.push(dish.detailHint);
    });
  }
  if (dishes.length === 0 && directFoods.length === 0) {
    hints.push('食材を読み取れませんでした。「にんじんとごぼうのきんぴら」「鮭の塩焼きと味噌汁」のように、料理名や食材の名前を入れて書いてみてください。');
  }

  // 7. 足りないカテゴリへのアドバイス
  const advice = [];
  Object.keys(ADVICE_GROUPS).forEach(function (groupKey) {
    const hasAny = ADVICE_GROUPS[groupKey].some(function (cat) { return byCategory[cat]; });
    if (!hasAny && items.length > 0) advice.push(CATEGORY_ADVICE[groupKey]);
  });

  return {
    input: inputText,
    text: text,
    dishes: dishes,
    items: items,
    byCategory: byCategory,
    total: total,
    rank: judgeRank(total),
    hints: hints,
    advice: advice,
    matched: items.length > 0
  };
}

/**
 * データの入力ミスを開発者に知らせる（ブラウザのコンソールに表示）
 * 料理データが存在しない食材 id を指していたら警告します。
 */
(function validateDatabase() {
  const problems = [];
  DISH_DB.forEach(function (dish) {
    (dish.ingredients || []).forEach(function (foodId) {
      if (!FOOD_BY_ID[foodId]) problems.push(dish.name + ' → 未登録の食材id: ' + foodId);
    });
  });
  const ids = {};
  FOOD_DB.forEach(function (food) {
    if (ids[food.id]) problems.push('食材idが重複しています: ' + food.id);
    ids[food.id] = true;
  });
  if (problems.length > 0) {
    console.warn('[データ確認] 以下を修正してください:\n' + problems.join('\n'));
  }
})();
