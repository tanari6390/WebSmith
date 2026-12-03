# レガシー移行プラットフォーム (Migration Platform)

本プラットフォームは、レガシーシステム（VB.NET 2005 / Windows Forms）から、モダンWebシステム（React + Ruby on Rails + PostgreSQL）への「安価」「高速」「高保守性」な移行を支援するためのツールチェーンおよびAIエージェント指示書（Skills）群です。

---

## 1. ディレクトリ構成

```
migration-platform/
├── README.md                          # 本マニュアル
├── ddl-converter/                     # ① DDL変換 & 各種コード自動生成 CLI (Node.js/TS)
│   ├── src/
│   │   ├── parser.ts                  # DDLパーサー (Oracle/PostgreSQL対応)
│   │   ├── converter.ts               # スキーマ変換・データ型マッピング・主キー調整
│   │   ├── generator.ts               # Rails Scaffoldコマンドの組み立て
│   │   ├── rails_post_processor.ts    # ② Railsモデル/マイグレーションの自動補正パッチ
│   │   ├── react_generator.ts         # ③ React CRUD画面 (Axios通信) 自動生成
│   │   └── index.ts                   # メインエントリーポイント
│   └── test/                          # テスト用DDLおよびダミープロジェクト
└── ai-skills/                         # AIエージェント用の指示書 (プロンプト)
    ├── legacy-code-analyzer-instruction.md  # ④ VB.NETコード解析・ロジック分離
    ├── code-porter-instruction.md           # ⑤ ロジックのReact/Rails移植
    └── prawn-pdf-generator-instruction.md   # ⑥ PrawnによるPDF帳票コード自動生成
```

---

## 2. 移行実行フロー (使い方)

### ステップ 1: DBスキーマの自動移行と基本コード生成 (CLIツールの実行)
既存DBのDDLファイルをインプットとし、Rails Scaffoldの実行、Railsコードへのパッチ適用、およびReactの基本CRUD画面の自動生成をワンコマンドで行います。

```bash
# ddl-converter ディレクトリに移動
cd migration-platform/ddl-converter

# ビルドの実行
npm run build

# 実行コマンド (Dry-run: コマンドと設計JSONの出力のみ)
node dist/index.js -i <DDLファイルパス> -o <出力設計JSONパス>

# 実行コマンド (実生成: Rails/Reactプロジェクトを指定してコードを自動配置・補正)
node dist/index.js -i <DDLパス> -o <JSONパス> --rails-path <Railsルート> --react-path <Reactルート> --execute

# 照会専用として生成する場合 (更新系を生成しない。run_migration.sh 経由では _config.sh の GENERATION_KIND で指定)
node dist/index.js -i <DDLパス> -o <JSONパス> --rails-path <Railsルート> --react-path <Reactルート> --kind readonly --execute

# 定義ファイルを使う場合 (DDL に書けない情報: テーブル単位の種別・ラベル上書き・enum)
node dist/index.js -i <DDLパス> -o <JSONパス> --rails-path <Railsルート> --react-path <Reactルート> --definition <定義YAMLパス> --execute
```

定義ファイル (YAML) の形式は `ddl-converter/test/sample_definition.yml` を参照。`tables.<テーブル>.kind` は `--kind` より優先され、1回の実行で crud と readonly を混在できる。`label` はテーブル・列の論理名を上書きし、Rails / React 両方の i18n に反映される。`columns.<列>.enum`（key / value / label のリスト）は Rails モデルの `enum` 定義と、ロケールファイルの `enums` セクションを生成する。

- **Rails側で自動で行われる処理**:
  - `bundle exec rails generate scaffold` の自動実行
  - モデルファイルへの `self.table_name = "..."` の自動追記、バリデーション定義（NOT NULL ➔ `presence`、桁数 ➔ `length` 等）の自動挿入、外部キーリレーション（`belongs_to`）の自動追記
  - マイグレーションファイルへの元の主キーに対するユニークインデックスおよび外部キー（`add_foreign_key`）の自動追記
  - i18nロケールファイルの自動生成: DDLの論理名（コメント）から `config/locales/models/<モデル>.ja.yml`（モデル名・項目名）を生成し、`<モデル>.en.yml` の枠（物理名のプレースホルダ）も用意する。既存のロケールファイルには触れず、生成済みファイルは上書きしない
  - テストの自動生成 (RSpec + FactoryBot): `spec/factories/<テーブル>.rb` と `spec/models/<モデル>_spec.rb` を生成する。spec の内容は後処理で挿入されるバリデーション（presence / length / 元主キーの uniqueness）に対応するものに絞り、生成済みファイルは上書きしない。前提として対象プロジェクトが RSpec / FactoryBot を利用していること
  - 用途種別 `--kind readonly`（照会専用）: scaffold 生成後の後処理で、コントローラーから更新系アクション（create / update / destroy）とパラメータメソッドを取り除き、ルーティングを `only: [:index, :show]` に限定する。React 側は Form コンポーネントと登録・更新・削除のフックを生成しない。加えて、更新系エンドポイントがルーティングされていないことを担保する request spec（`spec/requests/api/v1/<テーブル>_spec.rb`）を生成する
  - 用途種別 `report`（帳票専用。`--kind report` または定義ファイルの `kind: report`）: scaffold ではなくモデルのみを生成し、帳票専用のコントローラー（`app/controllers/api/v1/<テーブル>_report_controller.rb`、GET のみ）と、CSV を組み立てるサービスクラス（`app/services/<テーブル>_report.rb`、ヘッダーは論理名）を生成する。React 側はダウンロード専用画面になる。v1 の出力形式は CSV で、PDF 等はサービスクラスの行データ組み立てを差し替えて拡張する想定。帳票タイトルは定義ファイルの `report.title` で指定できる
- **React側で自動で作成されるフォルダ・ファイル**:
  - `src/pages/[ModelName]/` 以下に `index.tsx` (メイン)、`components/` (Form, Table)、`hooks/use[ModelName]Api.ts` (Axiosデータ通信フック) を一式自動生成
  - i18nロケール資源ファイル (react-i18next): 生成コンポーネントが参照するキー（`forms.fields.<列名>`、`pages.resources.<モデル>`、`common.*` 等）を `src/locales/<ja|en>/<forms|pages|common>.json` へ生成する。ja は DDL の論理名、en は物理名・英語の既定文言。既存ファイルには不足キーの追加のみを行い、既存の値は上書きしない。なお i18next 本体の初期化（resources の読み込み設定）は対象プロジェクト側で行うこと

---

### ステップ 2: VB.NETの業務ロジック解析 (AI Skill ④)
[legacy-code-analyzer-instruction.md](ai-skills/legacy-code-analyzer-instruction.md) のプロンプト指示書を GitHub Copilot Chat や生成AIに読み込ませ、対象画面の `.vb` ソースコードを渡します。

- **AIが自動出力するもの**:
  UIイベント、入力バリデーションチェック、SQLロジックを分離・構造化した `analyzed_logic.json`。
  ※SQL文は、文字列結合から安全なプレースホルダーバインド変数形式（`:param`）に自動変換されます。

---

### ステップ 3: 業務ロジックの移植 (AI Skill ⑤)
[code-porter-instruction.md](ai-skills/code-porter-instruction.md) のプロンプト指示書をAIに読み込ませ、ステップ1で自動生成されたRails/Reactファイルと、ステップ2で抽出した `analyzed_logic.json` を渡します。

- **AIが自動で行うこと**:
  - Railsのコントローラーに、トランザクション制御付きの `create`/`update`/`destroy` アクションや、重複チェックAPI、関連テーブルロードAPIをActiveRecordクエリを用いて実装。
  - Reactのフォームおよびイベントハンドラに、バリデーション警告（`alert`）とフォーカス移動、およびフォーカス喪失時の重複チェック非同期API連携を実装。

---

### ステップ 4: 帳票PDFクラスの自動生成 (AI Skill ⑥)
[prawn-pdf-generator-instruction.md](ai-skills/prawn-pdf-generator-instruction.md) のプロンプト指示書をAIに読み込ませ、紙の帳票レイアウト仕様（または帳票画像）とスキーマ情報を渡します。

- **AIが自動出力するもの**:
  ミリ単位の座標計算、日本語フォントフォールバック、自動ページまたぎ、セル幅・文字配置のアライメントを設定した、Rails用の Prawn PDF出力 Rubyクラスファイル（`app/reports/[table_name]_report.rb`）。
