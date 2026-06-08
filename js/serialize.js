/*
 * serialize.js — Pufferfish's Skills (puffish_skills) 設定の生成・検証
 *
 * 状態モデル(state)から、Mod が読み込む各 JSON ファイルを生成します。
 * スキーマは Mod 本体 (pufmat/skillsmod) の config パーサに準拠:
 *   - config.json            : { version: 3, categories: [<id>] }
 *   - category.json (general): title / description / icon / background / ...
 *   - definitions.json       : { <id>: { title, icon, frame, rewards, cost, ... } }
 *   - skills.json            : { <id>: { x, y, definition, root } }
 *   - connections.json       : { normal:{bidirectional,unidirectional}, exclusive:{...} }
 *
 * 既定値は省略して出力（Mod 側の既定と一致するため安全かつ読みやすい）。
 */
(function (global) {
  'use strict';

  const REWARD_NS = 'puffish_skills';

  // ---- テキストコンポーネント ----
  // 色や装飾が無ければ素の文字列、あれば {text,color,bold,italic} を返す。
  function textComponent(str, fmt) {
    str = (str || '');
    fmt = fmt || {};
    const hasFmt = fmt.color || fmt.bold || fmt.italic;
    if (!hasFmt) return str;
    const obj = { text: str };
    if (fmt.color) obj.color = fmt.color;
    if (fmt.bold) obj.bold = true;
    if (fmt.italic) obj.italic = true;
    return obj;
  }

  // ---- アイコン ----
  function buildIcon(icon) {
    if (!icon) return null;
    switch (icon.type) {
      case 'item':
        return { type: 'item', data: { item: icon.item || 'minecraft:stone' } };
      case 'effect':
        return { type: 'effect', data: { effect: icon.effect || 'minecraft:speed' } };
      case 'texture':
        return { type: 'texture', data: { texture: icon.texture || '' } };
      default:
        return { type: 'item', data: { item: 'minecraft:stone' } };
    }
  }

  // ---- フレーム ----
  // advancement かつ task は既定なので null（=省略）。
  function buildFrame(frame) {
    if (!frame) return null;
    if (frame.type === 'texture') {
      const data = { available: frame.available || '', unlocked: frame.unlocked || '' };
      if (frame.locked) data.locked = frame.locked;
      if (frame.affordable) data.affordable = frame.affordable;
      if (frame.excluded) data.excluded = frame.excluded;
      return { type: 'texture', data };
    }
    // advancement: 簡略表記の文字列。task は既定。
    const f = frame.advancement || 'task';
    if (f === 'task') return null;
    return f;
  }

  // ---- 報酬 ----
  function buildReward(r) {
    const out = { type: REWARD_NS + ':' + r.type };
    let data = null;
    switch (r.type) {
      case 'attribute':
        data = {
          attribute: r.attribute || 'minecraft:generic.max_health',
          value: Number(r.value) || 0,
          operation: r.operation || 'addition',
        };
        break;
      case 'command':
        data = {};
        if (r.command) data.command = r.command;
        if (r.unlock_command) data.unlock_command = r.unlock_command;
        if (r.lock_command) data.lock_command = r.lock_command;
        break;
      case 'points':
        data = { category: r.category || '', points: Number(r.points) || 0 };
        break;
      case 'scoreboard':
        data = { objective: r.objective || '' };
        break;
      case 'tag':
        data = { tag: r.tag || '' };
        break;
      case 'dummy':
      default:
        data = null;
    }
    if (data && Object.keys(data).length) out.data = data;
    if (r.required === false) out.required = false;
    return out;
  }

  // ---- config.json ----
  function buildConfig(state) {
    return { version: 3, categories: [state.categoryId || 'category'] };
  }

  // ---- category.json (general) ----
  function buildGeneral(state) {
    const g = state.general;
    const out = {};
    out.title = textComponent(g.title, g.titleFmt);
    if (g.description) out.description = g.description;
    if (g.extraDescription) out.extra_description = g.extraDescription;
    out.icon = buildIcon(g.icon);
    out.background = {
      texture: g.background.texture || '',
      width: Number(g.background.width) || 16,
      height: Number(g.background.height) || 16,
      position: g.background.position || 'tile',
    };
    if (g.unlockedByDefault === false) out.unlocked_by_default = false;
    if (Number(g.startingPoints) > 0) out.starting_points = Number(g.startingPoints);
    if (g.exclusiveRoot) out.exclusive_root = true;
    if (g.spentPointsLimit !== '' && g.spentPointsLimit != null)
      out.spent_points_limit = Number(g.spentPointsLimit);
    return out;
  }

  // ---- definitions.json ----
  function buildDefinitions(state) {
    const out = {};
    for (const d of state.definitions) {
      const o = {};
      o.title = textComponent(d.title, d.titleFmt);
      if (d.description) o.description = d.description;
      if (d.extraDescription) o.extra_description = d.extraDescription;
      o.icon = buildIcon(d.icon);
      const frame = buildFrame(d.frame);
      if (frame !== null) o.frame = frame;
      if (Number(d.size) && Number(d.size) !== 1) o.size = Number(d.size);
      if (d.rewards && d.rewards.length) o.rewards = d.rewards.map(buildReward);
      if (d.cost != null && Number(d.cost) !== 1) o.cost = Number(d.cost);
      if (Number(d.requiredSkills) && Number(d.requiredSkills) !== 1) o.required_skills = Number(d.requiredSkills);
      if (Number(d.requiredPoints) > 0) o.required_points = Number(d.requiredPoints);
      if (Number(d.requiredSpentPoints) > 0) o.required_spent_points = Number(d.requiredSpentPoints);
      if (Number(d.requiredExclusions) && Number(d.requiredExclusions) !== 1) o.required_exclusions = Number(d.requiredExclusions);
      if (d.requiredMods && d.requiredMods.length) o.required_mods = d.requiredMods.slice();
      out[d.id] = o;
    }
    return out;
  }

  // ---- skills.json ----
  function buildSkills(state) {
    const out = {};
    for (const s of state.skills) {
      const o = { x: Math.round(s.x), y: Math.round(s.y), definition: s.definition || '' };
      if (s.root) o.root = true;
      out[s.id] = o;
    }
    return out;
  }

  // ---- connections.json ----
  function buildConnections(state) {
    const c = state.connections;
    function group(g) {
      const r = {};
      if (g.bidirectional && g.bidirectional.length) r.bidirectional = g.bidirectional.map(p => [p[0], p[1]]);
      if (g.unidirectional && g.unidirectional.length) r.unidirectional = g.unidirectional.map(p => [p[0], p[1]]);
      return r;
    }
    const out = {};
    const n = group(c.normal);
    const e = group(c.exclusive);
    if (Object.keys(n).length) out.normal = n;
    if (Object.keys(e).length) out.exclusive = e;
    return out;
  }

  // ---- 検証 ----
  function validate(state) {
    const problems = [];
    if (!state.categoryId || !/^[a-z0-9_]+$/.test(state.categoryId))
      problems.push('カテゴリ ID は英小文字・数字・_ のみで指定してください。');
    if (!state.general.title) problems.push('カテゴリのタイトルが未設定です。');
    if (!state.general.background.texture) problems.push('背景テクスチャが未設定です。');

    const defIds = new Set();
    for (const d of state.definitions) {
      if (!d.id) problems.push('ID が空の定義があります。');
      else if (defIds.has(d.id)) problems.push('定義 ID が重複: ' + d.id);
      defIds.add(d.id);
      if (!d.title) problems.push('定義「' + (d.id || '?') + '」のタイトルが未設定です。');
      if (d.icon.type === 'texture' && !d.icon.texture)
        problems.push('定義「' + d.id + '」のテクスチャアイコンが未設定です。');
    }

    const skillIds = new Set();
    for (const s of state.skills) {
      if (!s.id) problems.push('ID が空のスキルがあります。');
      else if (skillIds.has(s.id)) problems.push('スキル ID が重複: ' + s.id);
      skillIds.add(s.id);
      if (!s.definition) problems.push('スキル「' + (s.id || '?') + '」に定義が割り当てられていません。');
      else if (!defIds.has(s.definition)) problems.push('スキル「' + s.id + '」が存在しない定義「' + s.definition + '」を参照しています。');
    }

    const hasRoot = state.skills.some(s => s.root);
    if (state.skills.length && !hasRoot) problems.push('ルートスキル (root) が1つもありません。');

    function checkConn(label, g) {
      ['bidirectional', 'unidirectional'].forEach(k => {
        (g[k] || []).forEach(p => {
          if (!skillIds.has(p[0]) || !skillIds.has(p[1]))
            problems.push(label + ' の接続に存在しないスキルが含まれます: [' + p[0] + ', ' + p[1] + ']');
        });
      });
    }
    checkConn('normal', state.connections.normal);
    checkConn('exclusive', state.connections.exclusive);

    return problems;
  }

  function pretty(obj) { return JSON.stringify(obj, null, 2); }

  global.PuffSerialize = {
    buildConfig, buildGeneral, buildDefinitions, buildSkills, buildConnections,
    validate, pretty,
    files(state) {
      return {
        config: { path: 'config/puffish_skills/config.json', json: buildConfig(state) },
        category: { path: 'config/puffish_skills/categories/' + (state.categoryId || 'category') + '/category.json', json: buildGeneral(state) },
        definitions: { path: 'config/puffish_skills/categories/' + (state.categoryId || 'category') + '/definitions.json', json: buildDefinitions(state) },
        skills: { path: 'config/puffish_skills/categories/' + (state.categoryId || 'category') + '/skills.json', json: buildSkills(state) },
        connections: { path: 'config/puffish_skills/categories/' + (state.categoryId || 'category') + '/connections.json', json: buildConnections(state) },
      };
    },
  };
})(window);
