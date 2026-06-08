# SkillTree

**Pufferfish's Skills**（Minecraft Mod / `puffish_skills`）のスキルツリー設定を
GUI で作成し、Mod がそのまま読み込める **JSON 形式で出力**できるブラウザアプリです。

ビルド不要・インストール不要。`index.html` をブラウザで開くだけで動作します。

![tabs: カテゴリ / 定義 / スキル配置 / 接続 / JSON出力](#)

## 使い方

1. このリポジトリをクローン（またはダウンロード）します。
2. `index.html` を Web ブラウザで開きます。
   - ローカルファイル (`file://`) のまま動作します。サーバは不要です。
3. 各タブで設定し、右上の **ダウンロード** で ZIP を取得します。
4. ZIP を展開し、中の `config/` フォルダを Minecraft インスタンスのルート
   （`.minecraft` 等、`config/` が既にある場所）に重ねてコピーします。
5. ゲームを起動するとスキルツリーが反映されます。

> 入力内容はブラウザの localStorage に自動保存されます。次回開いたときに復元されます。

## 画面（タブ）

| タブ | 対応ファイル | 内容 |
|------|------------|------|
| **カテゴリ** | `config.json`, `categories/<id>/category.json` | カテゴリ ID・タイトル・アイコン・背景・開始ポイントなど全般設定 |
| **定義 (Definitions)** | `categories/<id>/definitions.json` | スキルのテンプレート。タイトル/説明/アイコン/フレーム/コスト/要件/報酬 |
| **スキル配置 (Skills)** | `categories/<id>/skills.json` | スキルツリーをドラッグ＆ドロップで視覚的に配置（座標・root・定義割当） |
| **接続 (Connections)** | `categories/<id>/connections.json` | スキル同士を `normal` / `exclusive` × 双方向 / 単方向で接続 |
| **JSON出力** | すべて | 各ファイルの JSON プレビュー・コピー・個別保存・検証 |

## 出力されるファイル構成

```
config/
└─ puffish_skills/
   ├─ config.json
   └─ categories/
      └─ <カテゴリID>/
         ├─ category.json
         ├─ definitions.json
         ├─ skills.json
         └─ connections.json
```

## 対応しているスキーマ

Mod 本体（[pufmat/skillsmod](https://github.com/pufmat/skillsmod)）の設定パーサ（config version 3）に準拠しています。

- **アイコン**: `item` / `effect` / `texture`
- **フレーム**: `advancement`（task / goal / challenge）/ `texture`（5 状態テクスチャ）
- **報酬 (rewards)**: `attribute` / `command` / `points` / `scoreboard` / `tag` / `dummy`
  - 報酬タイプは自動で `puffish_skills:` 名前空間付きで出力されます。
- **接続**: `normal` / `exclusive`、それぞれ `bidirectional` / `unidirectional`
- **テキスト**: 文字色・太字・斜体を指定すると Minecraft のテキストコンポーネント
  （`{ "text": ..., "color": ... }`）として出力されます。

既定値（例: `cost: 1`, `frame: task`）は出力時に省略され、JSON が読みやすく保たれます。

## 既存設定の読み込み

右上の **読み込み** から、既存の `category.json` / `definitions.json` /
`skills.json` / `connections.json` を貼り付けてインポートし、編集を続けられます。

## キャンバス操作（スキル配置）

- ノードを **ドラッグ** で移動（グリッドスナップ対応）
- ノードを **クリック** で選択 → 右側パネルで ID・座標・定義・root を編集
- 背景を **ドラッグ** でパン、**マウスホイール** でズーム
- `全体` ボタンで全ノードが収まるように自動フィット

## 注意

- このアプリは非公式のサードパーティ製エディタです。Pufferfish 氏とは無関係です。
- アイテム ID や効果 ID などの妥当性は Minecraft 起動時に検証されます。
  エディタ側では値の存在チェックまでは行いません。

## ライセンス

このリポジトリのコードは自由に利用できます。
