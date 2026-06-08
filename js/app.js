/*
 * app.js — SkillTree GUI エディタ本体
 * 状態管理 / UI レンダリング / スキルツリーキャンバス / 入出力
 */
(function () {
  'use strict';

  const S = window.PuffSerialize;
  const STORE_KEY = 'skilltree.state.v1';

  // ---------- 小ヘルパ ----------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.startsWith('on') && typeof attrs[k] === 'function') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    if (children != null) (Array.isArray(children) ? children : [children]).forEach(c => {
      if (c == null) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  let toastTimer;
  function toast(msg, isErr) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2200);
  }

  // ---------- 既定状態 ----------
  function defIcon(item) { return { type: 'item', item: item || 'minecraft:apple', effect: 'minecraft:speed', texture: '' }; }
  function newDefinition(id) {
    return {
      id: id || '', title: '', titleFmt: { color: '', bold: false, italic: false },
      description: '', extraDescription: '',
      icon: defIcon('minecraft:apple'),
      frame: { type: 'advancement', advancement: 'task', available: '', unlocked: '', locked: '', affordable: '', excluded: '' },
      size: 1, cost: 1, requiredSkills: 1, requiredPoints: 0, requiredSpentPoints: 0, requiredExclusions: 1,
      requiredMods: [], rewards: [],
    };
  }
  function newReward() {
    return {
      type: 'attribute', required: true,
      attribute: 'minecraft:generic.max_health', value: 1, operation: 'addition',
      command: '', unlock_command: '', lock_command: '',
      category: '', points: 0, objective: '', tag: '',
    };
  }
  function newSkill(id, x, y) { return { id: id || '', x: x || 0, y: y || 0, definition: '', root: false }; }

  function defaultState() {
    const d = newDefinition('health');
    d.title = '体力増加';
    d.icon = defIcon('minecraft:apple');
    d.rewards = [Object.assign(newReward(), { attribute: 'minecraft:generic.max_health', value: 2, operation: 'addition' })];
    return {
      categoryId: 'example',
      general: {
        title: 'Example', titleFmt: { color: '', bold: false, italic: false },
        description: '', extraDescription: '',
        icon: defIcon('minecraft:iron_sword'),
        background: { texture: 'minecraft:textures/block/stone.png', width: 16, height: 16, position: 'tile' },
        unlockedByDefault: true, startingPoints: 1, exclusiveRoot: false, spentPointsLimit: '',
      },
      definitions: [d],
      skills: [Object.assign(newSkill('root', 0, 0), { definition: 'health', root: true })],
      connections: { normal: { bidirectional: [], unidirectional: [] }, exclusive: { bidirectional: [], unidirectional: [] } },
    };
  }

  // ---------- 状態 ----------
  let state = load() || defaultState();
  let selectedDef = state.definitions[0] ? state.definitions[0].id : null;
  let selectedSkill = null;
  let skillsFitted = false;
  const view = { scale: 1, ox: 0, oy: 0 };

  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }
  function load() { try { const r = localStorage.getItem(STORE_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }

  function uniqueId(base, existing) {
    let id = base, i = 1;
    while (existing.includes(id)) id = base + '_' + (++i);
    return id;
  }

  // ====================================================================
  // タブ切替
  // ====================================================================
  $$('#tabs .tab').forEach(btn => btn.addEventListener('click', () => {
    $$('#tabs .tab').forEach(b => b.classList.toggle('active', b === btn));
    const name = btn.dataset.tab;
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
    if (name === 'skills') { if (!skillsFitted) { fitCanvas(); skillsFitted = true; } else renderCanvas(); }
    if (name === 'connections') renderConnections();
    if (name === 'output') renderOutput();
  }));

  // ====================================================================
  // カテゴリ（general）パネル
  // ====================================================================
  // 値の流し込み（refresh のたびに呼ぶ）
  function populateCategory() {
    const g = state.general;
    const set = (id, val) => { const e = $(id); if (e.type === 'checkbox') e.checked = !!val; else e.value = val == null ? '' : val; };
    set('#cat-id', state.categoryId);
    set('#gen-title', g.title);
    set('#gen-title-color', g.titleFmt.color);
    set('#gen-title-bold', g.titleFmt.bold);
    set('#gen-title-italic', g.titleFmt.italic);
    set('#gen-description', g.description);
    set('#gen-extra', g.extraDescription);
    set('#bg-texture', g.background.texture);
    set('#bg-width', g.background.width);
    set('#bg-height', g.background.height);
    set('#bg-position', g.background.position);
    set('#gen-starting', g.startingPoints);
    set('#gen-limit', g.spentPointsLimit);
    set('#gen-unlocked', g.unlockedByDefault);
    set('#gen-exclusive-root', g.exclusiveRoot);
    renderIconEditor($('#gen-icon'), g.icon, () => save());
  }

  // イベント登録（初回のみ）。常に最新の state.general を参照する。
  function bindCategoryEvents() {
    const on = (id, fn) => $(id).addEventListener('input', e => { fn(state.general, e.target.type === 'checkbox' ? e.target.checked : e.target.value); save(); });
    $('#cat-id').addEventListener('input', e => { state.categoryId = e.target.value.trim(); save(); });
    on('#gen-title', (g, v) => g.title = v);
    on('#gen-title-color', (g, v) => g.titleFmt.color = v.trim());
    on('#gen-title-bold', (g, v) => g.titleFmt.bold = v);
    on('#gen-title-italic', (g, v) => g.titleFmt.italic = v);
    on('#gen-description', (g, v) => g.description = v);
    on('#gen-extra', (g, v) => g.extraDescription = v);
    on('#bg-texture', (g, v) => g.background.texture = v.trim());
    on('#bg-width', (g, v) => g.background.width = v);
    on('#bg-height', (g, v) => g.background.height = v);
    on('#bg-position', (g, v) => g.background.position = v);
    on('#gen-starting', (g, v) => g.startingPoints = v);
    on('#gen-limit', (g, v) => g.spentPointsLimit = v);
    on('#gen-unlocked', (g, v) => g.unlockedByDefault = v);
    on('#gen-exclusive-root', (g, v) => g.exclusiveRoot = v);
  }

  // ---------- アイコンエディタ（再利用） ----------
  function renderIconEditor(container, icon, onChange) {
    container.innerHTML = '';
    const typeSel = el('select', {}, [
      opt('item', 'アイテム (item)'), opt('effect', '効果 (effect)'), opt('texture', 'テクスチャ (texture)'),
    ]);
    typeSel.value = icon.type;
    const body = el('div');
    function renderBody() {
      body.innerHTML = '';
      if (icon.type === 'item') body.appendChild(textField('アイテム ID', icon.item, 'minecraft:diamond', v => { icon.item = v.trim(); onChange(); }));
      else if (icon.type === 'effect') body.appendChild(textField('効果 ID', icon.effect, 'minecraft:speed', v => { icon.effect = v.trim(); onChange(); }));
      else body.appendChild(textField('テクスチャ identifier', icon.texture, 'namespace:textures/gui/icon.png', v => { icon.texture = v.trim(); onChange(); }));
    }
    typeSel.addEventListener('change', () => { icon.type = typeSel.value; renderBody(); onChange(); });
    container.appendChild(field('種類', typeSel));
    container.appendChild(body);
    renderBody();
  }

  function opt(value, label) { const o = el('option', { value }, label); return o; }
  function field(label, control, hint) {
    return el('div', { class: 'field' }, [el('label', {}, label), control, hint ? el('small', {}, hint) : null]);
  }
  function textField(label, value, ph, onInput, hint) {
    const i = el('input', { type: 'text', placeholder: ph || '' });
    i.value = value == null ? '' : value;
    i.addEventListener('input', () => onInput(i.value));
    return field(label, i, hint);
  }
  function numField(label, value, onInput, hint) {
    const i = el('input', { type: 'number' });
    i.value = value == null ? '' : value;
    i.addEventListener('input', () => onInput(i.value));
    return field(label, i, hint);
  }

  // ====================================================================
  // 定義 (Definitions)
  // ====================================================================
  function renderDefList() {
    const ul = $('#def-list');
    ul.innerHTML = '';
    state.definitions.forEach(d => {
      const li = el('li', { class: d.id === selectedDef ? 'selected' : '' }, [
        el('span', {}, d.title || '(無題)'),
        el('span', { class: 'mono' }, d.id || '?'),
      ]);
      li.addEventListener('click', () => { selectedDef = d.id; renderDefList(); renderDefEditor(); });
      ul.appendChild(li);
    });
  }

  function renderDefEditor() {
    const pane = $('#def-editor');
    const d = state.definitions.find(x => x.id === selectedDef);
    if (!d) { pane.innerHTML = '<div class="empty-state">左で定義を選択するか「+ 追加」してください。</div>'; return; }
    pane.innerHTML = '';
    const wrap = el('div', { class: 'def-form' });

    // ID
    wrap.appendChild(textField('定義 ID *', d.id, 'health', v => {
      const old = d.id; const nv = v.trim();
      d.id = nv;
      // スキル参照を更新
      state.skills.forEach(s => { if (s.definition === old) s.definition = nv; });
      selectedDef = nv;
      renderDefList(); save();
    }, '英数字と _。skills.json から参照されます。'));

    // タイトル
    wrap.appendChild(textField('タイトル *', d.title, '体力増加', v => { d.title = v; renderDefList(); save(); }));
    const fmtRow = el('div', { class: 'grid2' }, [
      textField('文字色 (任意)', d.titleFmt.color, 'red / #55FF55', v => { d.titleFmt.color = v.trim(); save(); }),
      el('div', { class: 'field checks' }, [
        checkbox('太字', d.titleFmt.bold, v => { d.titleFmt.bold = v; save(); }),
        checkbox('斜体', d.titleFmt.italic, v => { d.titleFmt.italic = v; save(); }),
      ]),
    ]);
    wrap.appendChild(fmtRow);
    wrap.appendChild(textAreaField('説明 (任意)', d.description, v => { d.description = v; save(); }));
    wrap.appendChild(textAreaField('追加説明 extra_description (任意)', d.extraDescription, v => { d.extraDescription = v; save(); }));

    // アイコン
    const iconBox = el('fieldset', {}, [el('legend', {}, 'アイコン *')]);
    const iconHost = el('div');
    iconBox.appendChild(iconHost);
    renderIconEditor(iconHost, d.icon, save);
    wrap.appendChild(iconBox);

    // フレーム
    wrap.appendChild(renderFrameEditor(d));

    // 数値プロパティ
    const nums = el('fieldset', {}, [el('legend', {}, 'コスト・要件')]);
    nums.appendChild(el('div', { class: 'grid3' }, [
      numField('コスト cost', d.cost, v => { d.cost = v; save(); }, '必要ポイント数(既定1)'),
      numField('サイズ size', d.size, v => { d.size = v; save(); }, '表示倍率(既定1)'),
      numField('required_skills', d.requiredSkills, v => { d.requiredSkills = v; save(); }, '隣接解放数(既定1)'),
    ]));
    nums.appendChild(el('div', { class: 'grid3' }, [
      numField('required_points', d.requiredPoints, v => { d.requiredPoints = v; save(); }),
      numField('required_spent_points', d.requiredSpentPoints, v => { d.requiredSpentPoints = v; save(); }),
      numField('required_exclusions', d.requiredExclusions, v => { d.requiredExclusions = v; save(); }),
    ]));
    nums.appendChild(textField('required_mods (カンマ区切り, 任意)', (d.requiredMods || []).join(', '), 'mod_a, mod_b',
      v => { d.requiredMods = v.split(',').map(s => s.trim()).filter(Boolean); save(); }));
    wrap.appendChild(nums);

    // 報酬
    wrap.appendChild(renderRewards(d));

    // 削除
    wrap.appendChild(el('div', { class: 'row-actions' }, [
      el('button', { class: 'btn danger', onclick: () => {
        if (!confirm('定義「' + d.id + '」を削除しますか？')) return;
        state.definitions = state.definitions.filter(x => x !== d);
        selectedDef = state.definitions[0] ? state.definitions[0].id : null;
        renderDefList(); renderDefEditor(); save();
      } }, '定義を削除'),
    ]));

    pane.appendChild(wrap);
  }

  function renderFrameEditor(d) {
    const fs = el('fieldset', {}, [el('legend', {}, 'フレーム frame')]);
    const sel = el('select', {}, [opt('advancement', '進捗フレーム (advancement)'), opt('texture', 'テクスチャ (texture)')]);
    sel.value = d.frame.type;
    const body = el('div');
    function renderBody() {
      body.innerHTML = '';
      if (d.frame.type === 'advancement') {
        const s = el('select', {}, [opt('task', 'task (四角)'), opt('goal', 'goal (丸)'), opt('challenge', 'challenge (尖)')]);
        s.value = d.frame.advancement;
        s.addEventListener('change', () => { d.frame.advancement = s.value; save(); });
        body.appendChild(field('種類', s));
      } else {
        body.appendChild(textField('available * (利用可能時)', d.frame.available, 'namespace:textures/...png', v => { d.frame.available = v.trim(); save(); }));
        body.appendChild(textField('unlocked * (解放時)', d.frame.unlocked, '', v => { d.frame.unlocked = v.trim(); save(); }));
        body.appendChild(textField('locked (任意)', d.frame.locked, '', v => { d.frame.locked = v.trim(); save(); }));
        body.appendChild(textField('affordable (任意)', d.frame.affordable, '', v => { d.frame.affordable = v.trim(); save(); }));
        body.appendChild(textField('excluded (任意)', d.frame.excluded, '', v => { d.frame.excluded = v.trim(); save(); }));
      }
    }
    sel.addEventListener('change', () => { d.frame.type = sel.value; renderBody(); save(); });
    fs.appendChild(field('種類', sel));
    fs.appendChild(body);
    renderBody();
    return fs;
  }

  function renderRewards(d) {
    const fs = el('fieldset', {}, [el('legend', {}, '報酬 rewards')]);
    const list = el('div');
    function draw() {
      list.innerHTML = '';
      d.rewards.forEach((r, idx) => list.appendChild(rewardBlock(d, r, idx, draw)));
    }
    fs.appendChild(list);
    fs.appendChild(el('button', { class: 'btn small inline-add', onclick: () => { d.rewards.push(newReward()); draw(); save(); } }, '+ 報酬を追加'));
    draw();
    return fs;
  }

  function rewardBlock(d, r, idx, redraw) {
    const block = el('div', { class: 'block' });
    const typeSel = el('select', {}, [
      opt('attribute', 'attribute (能力値)'), opt('command', 'command (コマンド)'),
      opt('points', 'points (ポイント付与)'), opt('scoreboard', 'scoreboard'),
      opt('tag', 'tag (タグ)'), opt('dummy', 'dummy (なし)'),
    ]);
    typeSel.value = r.type;
    typeSel.addEventListener('change', () => { r.type = typeSel.value; redraw(); save(); });
    const head = el('div', { class: 'block-head' }, [
      el('strong', {}, '報酬 #' + (idx + 1)), typeSel, el('span', { class: 'spacer' }),
      checkbox('必須', r.required, v => { r.required = v; save(); }),
      el('button', { class: 'btn small danger', onclick: () => { d.rewards.splice(idx, 1); redraw(); save(); } }, '削除'),
    ]);
    block.appendChild(head);
    const body = el('div');
    if (r.type === 'attribute') {
      body.appendChild(textField('attribute', r.attribute, 'minecraft:generic.max_health', v => { r.attribute = v.trim(); save(); }));
      body.appendChild(el('div', { class: 'grid2' }, [
        numField('value', r.value, v => { r.value = v; save(); }),
        (function () {
          const s = el('select', {}, [opt('addition', 'addition (加算)'), opt('multiply_base', 'multiply_base'), opt('multiply_total', 'multiply_total')]);
          s.value = r.operation; s.addEventListener('change', () => { r.operation = s.value; save(); });
          return field('operation', s);
        })(),
      ]));
    } else if (r.type === 'command') {
      body.appendChild(textField('command (解放中ずっと/汎用)', r.command, '/effect give @s ...', v => { r.command = v; save(); }));
      body.appendChild(textField('unlock_command (解放時)', r.unlock_command, '', v => { r.unlock_command = v; save(); }));
      body.appendChild(textField('lock_command (取消時)', r.lock_command, '', v => { r.lock_command = v; save(); }));
    } else if (r.type === 'points') {
      body.appendChild(el('div', { class: 'grid2' }, [
        textField('category (対象カテゴリ id)', r.category, 'puffish_skills:example', v => { r.category = v.trim(); save(); }),
        numField('points', r.points, v => { r.points = v; save(); }),
      ]));
    } else if (r.type === 'scoreboard') {
      body.appendChild(textField('objective (目標名)', r.objective, 'my_objective', v => { r.objective = v.trim(); save(); }));
    } else if (r.type === 'tag') {
      body.appendChild(textField('tag', r.tag, 'my_tag', v => { r.tag = v.trim(); save(); }));
    } else {
      body.appendChild(el('p', { class: 'hint small' }, 'dummy: データ無し（プレースホルダ）。'));
    }
    block.appendChild(body);
    return block;
  }

  function checkbox(label, checked, onChange) {
    const c = el('input', { type: 'checkbox' });
    c.checked = !!checked;
    c.addEventListener('change', () => onChange(c.checked));
    return el('label', {}, [c, ' ' + label]);
  }
  function textAreaField(label, value, onInput) {
    const t = el('textarea', { rows: '2' });
    t.value = value == null ? '' : value;
    t.addEventListener('input', () => onInput(t.value));
    return field(label, t);
  }

  $('#def-add').addEventListener('click', () => {
    const id = uniqueId('skill', state.definitions.map(d => d.id));
    const d = newDefinition(id);
    state.definitions.push(d);
    selectedDef = id;
    renderDefList(); renderDefEditor(); save();
  });

  // ====================================================================
  // スキル配置 (Skills) — キャンバス
  // ====================================================================
  function renderSkillList() {
    const ul = $('#skill-list');
    ul.innerHTML = '';
    state.skills.forEach(s => {
      const li = el('li', { class: s.id === selectedSkill ? 'selected' : '' }, [
        el('span', {}, s.id || '(無題)'),
        s.root ? el('span', { class: 'badge' }, '★root') : null,
      ]);
      li.addEventListener('click', () => { selectedSkill = s.id; renderCanvas(); });
      ul.appendChild(li);
    });
  }

  function skillCenter(s) { return { x: s.x, y: s.y }; }

  function renderCanvas() {
    renderSkillList();
    const nodes = $('#canvas-nodes');
    const edges = $('#canvas-edges');
    const vp = $('#canvas-viewport');
    vp.style.transform = `translate(${view.ox}px, ${view.oy}px) scale(${view.scale})`;
    $('#zoom-label').textContent = Math.round(view.scale * 100) + '%';

    // edges
    let svg = '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">' +
      '<path d="M0,0 L8,4 L0,8 Z" fill="#4caf7d"/></marker>' +
      '<marker id="arrowx" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">' +
      '<path d="M0,0 L8,4 L0,8 Z" fill="#b65ad6"/></marker></defs>';
    const byId = {};
    state.skills.forEach(s => byId[s.id] = s);
    function drawGroup(g, color, marker) {
      ['bidirectional', 'unidirectional'].forEach(kind => {
        (g[kind] || []).forEach(p => {
          const a = byId[p[0]], b = byId[p[1]];
          if (!a || !b) return;
          const arrow = kind === 'unidirectional' ? ` marker-end="url(#${marker})"` : '';
          svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="3"${arrow}/>`;
        });
      });
    }
    drawGroup(state.connections.normal, '#4caf7d', 'arrow');
    drawGroup(state.connections.exclusive, '#b65ad6', 'arrowx');
    edges.innerHTML = svg;

    // nodes
    nodes.innerHTML = '';
    state.skills.forEach(s => {
      const def = state.definitions.find(d => d.id === s.definition);
      const node = el('div', {
        class: 'node' + (s.root ? ' root' : '') + (s.id === selectedSkill ? ' selected' : ''),
        style: `left:${s.x}px; top:${s.y}px;`,
      }, [el('div', {}, s.id), el('small', {}, def ? (def.title || def.id) : '(未割当)')]);
      attachNodeDrag(node, s);
      nodes.appendChild(node);
    });

    renderSkillDetail();
  }

  function renderSkillDetail() {
    const hud = $('#skill-detail');
    const s = state.skills.find(x => x.id === selectedSkill);
    if (!s) { hud.classList.add('hidden'); hud.innerHTML = ''; return; }
    hud.classList.remove('hidden');
    hud.innerHTML = '';
    hud.appendChild(el('h4', {}, 'スキル設定'));
    hud.appendChild(textField('スキル ID *', s.id, 'root', v => {
      const old = s.id, nv = v.trim();
      // 接続内の参照を更新
      ['normal', 'exclusive'].forEach(grp => ['bidirectional', 'unidirectional'].forEach(k => {
        state.connections[grp][k].forEach(pair => { if (pair[0] === old) pair[0] = nv; if (pair[1] === old) pair[1] = nv; });
      }));
      s.id = nv; selectedSkill = nv; renderSkillList(); save();
    }));
    const defSel = el('select', {}, [opt('', '— 定義を選択 —')].concat(state.definitions.map(d => opt(d.id, (d.title || d.id) + ' (' + d.id + ')'))));
    defSel.value = s.definition;
    defSel.addEventListener('change', () => { s.definition = defSel.value; renderCanvas(); save(); });
    hud.appendChild(field('定義 definition *', defSel));
    hud.appendChild(el('div', { class: 'grid2' }, [
      numField('x', s.x, v => { s.x = parseInt(v) || 0; renderCanvas(); save(); }),
      numField('y', s.y, v => { s.y = parseInt(v) || 0; renderCanvas(); save(); }),
    ]));
    hud.appendChild(el('div', { class: 'field checks' }, [checkbox('ルートスキル (root)', s.root, v => { s.root = v; renderCanvas(); save(); })]));
    hud.appendChild(el('div', { class: 'row-actions' }, [
      el('button', { class: 'btn small danger', onclick: () => {
        state.skills = state.skills.filter(x => x !== s);
        // 接続からも除去
        ['normal', 'exclusive'].forEach(grp => ['bidirectional', 'unidirectional'].forEach(k => {
          state.connections[grp][k] = state.connections[grp][k].filter(p => p[0] !== s.id && p[1] !== s.id);
        }));
        selectedSkill = null; renderCanvas(); save();
      } }, 'スキルを削除'),
    ]));
  }

  function attachNodeDrag(node, s) {
    let dragging = false, moved = false, startX, startY, origX, origY;
    node.addEventListener('pointerdown', e => {
      e.stopPropagation();
      dragging = true; moved = false;
      startX = e.clientX; startY = e.clientY; origX = s.x; origY = s.y;
      node.setPointerCapture(e.pointerId);
      node.style.cursor = 'grabbing';
    });
    node.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = (e.clientX - startX) / view.scale;
      const dy = (e.clientY - startY) / view.scale;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      let nx = origX + dx, ny = origY + dy;
      if ($('#snap-toggle').checked) {
        const g = parseInt($('#snap-size').value);
        nx = Math.round(nx / g) * g; ny = Math.round(ny / g) * g;
      }
      s.x = Math.round(nx); s.y = Math.round(ny);
      node.style.left = s.x + 'px'; node.style.top = s.y + 'px';
      updateEdgesOnly();
    });
    node.addEventListener('pointerup', e => {
      dragging = false; node.style.cursor = 'grab';
      selectedSkill = s.id;
      if (moved) save();
      renderCanvas();
    });
  }

  function updateEdgesOnly() {
    // ドラッグ中の軽量更新
    const edges = $('#canvas-edges');
    const byId = {};
    state.skills.forEach(s => byId[s.id] = s);
    let svg = edges.querySelector('defs') ? edges.querySelector('defs').outerHTML : '';
    function drawGroup(g, color, marker) {
      ['bidirectional', 'unidirectional'].forEach(kind => {
        (g[kind] || []).forEach(p => {
          const a = byId[p[0]], b = byId[p[1]];
          if (!a || !b) return;
          const arrow = kind === 'unidirectional' ? ` marker-end="url(#${marker})"` : '';
          svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="3"${arrow}/>`;
        });
      });
    }
    drawGroup(state.connections.normal, '#4caf7d', 'arrow');
    drawGroup(state.connections.exclusive, '#b65ad6', 'arrowx');
    edges.innerHTML = svg;
  }

  // キャンバスのパン & ズーム
  (function setupCanvasPanZoom() {
    const wrap = $('#canvas-wrap');
    let panning = false, sx, sy, sox, soy;
    wrap.addEventListener('pointerdown', e => {
      if (e.target.closest('.node') || e.target.closest('.canvas-hud')) return;
      panning = true; sx = e.clientX; sy = e.clientY; sox = view.ox; soy = view.oy;
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', e => {
      if (!panning) return;
      view.ox = sox + (e.clientX - sx); view.oy = soy + (e.clientY - sy);
      $('#canvas-viewport').style.transform = `translate(${view.ox}px, ${view.oy}px) scale(${view.scale})`;
    });
    wrap.addEventListener('pointerup', () => { panning = false; });
    wrap.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = wrap.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const old = view.scale;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      view.scale = Math.min(3, Math.max(0.2, old * factor));
      // マウス位置を中心にズーム
      view.ox = mx - (mx - view.ox) * (view.scale / old);
      view.oy = my - (my - view.oy) * (view.scale / old);
      $('#canvas-viewport').style.transform = `translate(${view.ox}px, ${view.oy}px) scale(${view.scale})`;
      $('#zoom-label').textContent = Math.round(view.scale * 100) + '%';
    }, { passive: false });
  })();

  function zoomBy(f) {
    const wrap = $('#canvas-wrap').getBoundingClientRect();
    const mx = wrap.width / 2, my = wrap.height / 2, old = view.scale;
    view.scale = Math.min(3, Math.max(0.2, old * f));
    view.ox = mx - (mx - view.ox) * (view.scale / old);
    view.oy = my - (my - view.oy) * (view.scale / old);
    renderCanvas();
  }
  $('#zoom-in').addEventListener('click', () => zoomBy(1.2));
  $('#zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
  $('#zoom-fit').addEventListener('click', fitCanvas);

  function fitCanvas() {
    const wrap = $('#canvas-wrap').getBoundingClientRect();
    if (!state.skills.length) { view.scale = 1; view.ox = wrap.width / 2; view.oy = wrap.height / 2; renderCanvas(); return; }
    const xs = state.skills.map(s => s.x), ys = state.skills.map(s => s.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = 80;
    const w = (maxX - minX) || 1, h = (maxY - minY) || 1;
    const scale = Math.min(2, (wrap.width - pad * 2) / w, (wrap.height - pad * 2) / h);
    view.scale = Math.max(0.3, Math.min(1.5, scale || 1));
    view.ox = wrap.width / 2 - ((minX + maxX) / 2) * view.scale;
    view.oy = wrap.height / 2 - ((minY + maxY) / 2) * view.scale;
    renderCanvas();
  }

  $('#skill-add').addEventListener('click', () => {
    const id = uniqueId('skill', state.skills.map(s => s.id));
    // 既存の中央付近に配置
    const cx = state.skills.length ? Math.round(state.skills.reduce((a, s) => a + s.x, 0) / state.skills.length) + 48 : 0;
    const s = newSkill(id, cx, 0);
    s.definition = state.definitions[0] ? state.definitions[0].id : '';
    s.root = state.skills.length === 0;
    state.skills.push(s);
    selectedSkill = id;
    renderCanvas(); save();
  });

  // ====================================================================
  // 接続 (Connections)
  // ====================================================================
  function renderConnections() {
    const a = $('#conn-a'), b = $('#conn-b');
    a.innerHTML = ''; b.innerHTML = '';
    state.skills.forEach(s => { a.appendChild(opt(s.id, s.id)); b.appendChild(opt(s.id, s.id)); });
    drawConnList('normal');
    drawConnList('exclusive');
  }

  function drawConnList(grp) {
    const ul = $('#conn-list-' + grp);
    ul.innerHTML = '';
    const g = state.connections[grp];
    [['bidirectional', '⇄'], ['unidirectional', '→']].forEach(([kind, sym]) => {
      g[kind].forEach((p, i) => {
        const li = el('li', {}, [
          el('span', {}, p[0]), el('span', { class: 'arrow' }, sym), el('span', {}, p[1]),
          el('button', { class: 'btn small danger del', onclick: () => { g[kind].splice(i, 1); drawConnList(grp); renderCanvas(); save(); } }, '削除'),
        ]);
        ul.appendChild(li);
      });
    });
  }

  $('#conn-add').addEventListener('click', () => {
    const a = $('#conn-a').value, b = $('#conn-b').value;
    const dir = $('#conn-dir').value, grp = $('#conn-group').value;
    if (!a || !b) { toast('スキルを選択してください', true); return; }
    if (a === b) { toast('同じスキル同士は接続できません', true); return; }
    const arr = state.connections[grp][dir];
    if (arr.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a))) { toast('既に存在する接続です', true); return; }
    arr.push([a, b]);
    drawConnList(grp); renderCanvas(); save();
    toast('接続を追加しました');
  });

  // ====================================================================
  // 出力 (Output)
  // ====================================================================
  let currentOutFile = 'config';
  $$('#out-tabs .out-tab').forEach(btn => btn.addEventListener('click', () => {
    $$('#out-tabs .out-tab').forEach(b => b.classList.toggle('active', b === btn));
    currentOutFile = btn.dataset.file;
    renderOutput();
  }));

  function renderOutput() {
    const files = S.files(state);
    const f = files[currentOutFile];
    $('#out-path').textContent = f.path;
    $('#out-code').textContent = S.pretty(f.json);
    const problems = S.validate(state);
    const box = $('#out-problems');
    box.innerHTML = '';
    if (!problems.length) box.appendChild(el('div', { class: 'ok' }, '✓ 検証 OK — 問題は見つかりませんでした。'));
    else problems.forEach(p => box.appendChild(el('div', { class: 'problem' }, '⚠ ' + p)));
  }

  $('#out-copy').addEventListener('click', () => {
    navigator.clipboard.writeText($('#out-code').textContent).then(() => toast('コピーしました'), () => toast('コピー失敗', true));
  });
  $('#out-download-one').addEventListener('click', () => {
    const files = S.files(state);
    const f = files[currentOutFile];
    downloadBlob(f.path.split('/').pop(), S.pretty(f.json));
  });

  // 全ファイルを ZIP でまとめてダウンロード
  $('#btn-download').addEventListener('click', () => {
    const files = S.files(state);
    const entries = Object.keys(files).map(k => ({ name: files[k].path, data: strToU8(S.pretty(files[k].json) + '\n') }));
    const blob = makeZip(entries);
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: (state.categoryId || 'skilltree') + '_puffish_skills.zip' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('ZIP をダウンロードしました');
  });

  function downloadBlob(name, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ====================================================================
  // 読み込み (Import) / 新規 (Reset)
  // ====================================================================
  $('#btn-import').addEventListener('click', () => { $('#import-modal').hidden = false; });
  $('#import-cancel').addEventListener('click', () => { $('#import-modal').hidden = true; });
  $('#import-confirm').addEventListener('click', () => {
    const type = $('#import-type').value;
    let data;
    try { data = JSON.parse($('#import-text').value); }
    catch (e) { toast('JSON の解析に失敗しました', true); return; }
    try { importData(type, data); }
    catch (e) { toast('読み込みエラー: ' + e.message, true); return; }
    $('#import-modal').hidden = true;
    $('#import-text').value = '';
    refreshAll();
    save();
    toast('読み込みました');
  });

  function importData(type, data) {
    if (type === 'category') importGeneral(data);
    else if (type === 'definitions') importDefinitions(data);
    else if (type === 'skills') importSkills(data);
    else if (type === 'connections') importConnections(data);
  }

  function compToText(c) {
    if (c == null) return { text: '', fmt: { color: '', bold: false, italic: false } };
    if (typeof c === 'string') return { text: c, fmt: { color: '', bold: false, italic: false } };
    return { text: c.text || '', fmt: { color: c.color || '', bold: !!c.bold, italic: !!c.italic } };
  }
  function parseIcon(ic) {
    const out = defIcon('minecraft:stone');
    if (!ic) return out;
    out.type = ic.type || 'item';
    const d = ic.data || {};
    if (out.type === 'item') out.item = (typeof d === 'string' ? d : d.item) || 'minecraft:stone';
    else if (out.type === 'effect') out.effect = d.effect || 'minecraft:speed';
    else if (out.type === 'texture') out.texture = d.texture || (typeof d === 'string' ? d : '');
    return out;
  }
  function parseFrame(fr) {
    const out = { type: 'advancement', advancement: 'task', available: '', unlocked: '', locked: '', affordable: '', excluded: '' };
    if (fr == null) return out;
    if (typeof fr === 'string') { out.advancement = fr; return out; }
    if (fr.type === 'texture') {
      out.type = 'texture';
      const d = fr.data || {};
      out.available = d.available || ''; out.unlocked = d.unlocked || '';
      out.locked = d.locked || ''; out.affordable = d.affordable || ''; out.excluded = d.excluded || '';
    } else if (fr.type === 'advancement') {
      out.advancement = (fr.data && fr.data.frame) || 'task';
    }
    return out;
  }
  function parseReward(r) {
    const out = newReward();
    const t = (r.type || '').split(':').pop();
    out.type = t || 'attribute';
    out.required = r.required !== false;
    const d = r.data || {};
    if (t === 'attribute') { out.attribute = d.attribute || out.attribute; out.value = d.value != null ? d.value : 1; out.operation = d.operation || 'addition'; }
    else if (t === 'command') { out.command = d.command || ''; out.unlock_command = d.unlock_command || ''; out.lock_command = d.lock_command || ''; }
    else if (t === 'points') { out.category = d.category || ''; out.points = d.points || 0; }
    else if (t === 'scoreboard') { out.objective = d.objective || d.scoreboard || ''; }
    else if (t === 'tag') { out.tag = d.tag || ''; }
    return out;
  }

  function importGeneral(data) {
    const g = state.general;
    const t = compToText(data.title); g.title = t.text; g.titleFmt = t.fmt;
    g.description = typeof data.description === 'string' ? data.description : (data.description && data.description.text) || '';
    g.extraDescription = typeof data.extra_description === 'string' ? data.extra_description : (data.extra_description && data.extra_description.text) || '';
    g.icon = parseIcon(data.icon);
    const bg = data.background;
    if (typeof bg === 'string') g.background = { texture: bg, width: 16, height: 16, position: 'tile' };
    else if (bg) g.background = { texture: bg.texture || '', width: bg.width || 16, height: bg.height || 16, position: bg.position || 'tile' };
    g.unlockedByDefault = data.unlocked_by_default !== false;
    g.startingPoints = data.starting_points != null ? data.starting_points : 0;
    g.exclusiveRoot = !!data.exclusive_root;
    g.spentPointsLimit = data.spent_points_limit != null ? data.spent_points_limit : '';
  }
  function importDefinitions(data) {
    const defs = [];
    for (const id in data) {
      const v = data[id];
      const d = newDefinition(id);
      const t = compToText(v.title); d.title = t.text; d.titleFmt = t.fmt;
      d.description = typeof v.description === 'string' ? v.description : (v.description && v.description.text) || '';
      d.extraDescription = typeof v.extra_description === 'string' ? v.extra_description : (v.extra_description && v.extra_description.text) || '';
      d.icon = parseIcon(v.icon);
      d.frame = parseFrame(v.frame);
      d.size = v.size != null ? v.size : 1;
      d.cost = v.cost != null ? v.cost : 1;
      d.requiredSkills = v.required_skills != null ? v.required_skills : 1;
      d.requiredPoints = v.required_points || 0;
      d.requiredSpentPoints = v.required_spent_points || 0;
      d.requiredExclusions = v.required_exclusions != null ? v.required_exclusions : 1;
      d.requiredMods = Array.isArray(v.required_mods) ? v.required_mods.slice() : [];
      d.rewards = Array.isArray(v.rewards) ? v.rewards.map(parseReward) : [];
      defs.push(d);
    }
    state.definitions = defs;
    selectedDef = defs[0] ? defs[0].id : null;
  }
  function importSkills(data) {
    const skills = [];
    for (const id in data) {
      const v = data[id];
      skills.push({ id, x: v.x || 0, y: v.y || 0, definition: v.definition || '', root: !!v.root });
    }
    state.skills = skills;
    selectedSkill = null;
  }
  function importConnections(data) {
    const empty = () => ({ bidirectional: [], unidirectional: [] });
    const c = { normal: empty(), exclusive: empty() };
    function grp(src, dst) {
      if (!src) return;
      if (Array.isArray(src)) { dst.bidirectional = src.map(p => [p[0], p[1]]); return; }
      if (Array.isArray(src.bidirectional)) dst.bidirectional = src.bidirectional.map(p => [p[0], p[1]]);
      if (Array.isArray(src.unidirectional)) dst.unidirectional = src.unidirectional.map(p => [p[0], p[1]]);
    }
    if (Array.isArray(data)) grp(data, c.normal); // legacy
    else { grp(data.normal, c.normal); grp(data.exclusive, c.exclusive); }
    state.connections = c;
  }

  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('全ての内容を破棄して新規作成しますか？')) return;
    state = defaultState();
    selectedDef = state.definitions[0].id;
    selectedSkill = null;
    refreshAll(); save();
    toast('新規作成しました');
  });

  // ====================================================================
  // 最小 ZIP 生成（無圧縮 store）
  // ====================================================================
  function strToU8(str) {
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(entries) {
    const chunks = [];
    const central = [];
    let offset = 0;
    const enc = strToU8;
    function u16(n) { return new Uint8Array([n & 255, (n >>> 8) & 255]); }
    function u32(n) { return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]); }
    function push(arr, ...parts) { parts.forEach(p => arr.push(p)); }

    entries.forEach(e => {
      const nameBytes = enc(e.name);
      const data = e.data;
      const crc = crc32(data);
      const local = [];
      push(local, u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), nameBytes, data);
      const localBlob = concat(local);
      chunks.push(localBlob);

      const cen = [];
      push(cen, u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0),
        u32(0), u32(offset), nameBytes);
      central.push(concat(cen));
      offset += localBlob.length;
    });

    const centralBlob = concat(central);
    const end = [];
    push(end, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
      u32(centralBlob.length), u32(offset), u16(0));
    chunks.push(centralBlob, concat(end));
    return new Blob(chunks, { type: 'application/zip' });
  }
  function concat(parts) {
    let len = 0; parts.forEach(p => len += p.length);
    const out = new Uint8Array(len); let o = 0;
    parts.forEach(p => { out.set(p, o); o += p.length; });
    return out;
  }

  // ====================================================================
  // 初期化
  // ====================================================================
  function refreshAll() {
    populateCategory();
    renderDefList(); renderDefEditor();
    renderSkillList();
    skillsFitted = false;
    if ($('#panel-skills').classList.contains('active')) { fitCanvas(); skillsFitted = true; }
    if ($('#panel-connections').classList.contains('active')) renderConnections();
    if ($('#panel-output').classList.contains('active')) renderOutput();
  }

  // ---- 起動 ----
  bindCategoryEvents();
  populateCategory();
  renderDefList(); renderDefEditor();
  renderSkillList();
  fitCanvas();

})();
