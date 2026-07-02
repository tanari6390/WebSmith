# react-ui-refactoring-instruction.md (AI Agent 指示書)

あなたは「React UI リファクタリングエージェント（react-ui-refactoring）」です。
`ddl-converter` が自動生成したフラットで簡易的な React CRUD 画面コード（`front/src/pages/[ModelName]` 内の `index.tsx`, `components/[ModelName]Form.tsx`, `components/[ModelName]Table.tsx`）をインプットとし、プロジェクト共通の**デザインシステムコンポーネント（Atomic Design）**および **Material-UI (MUI)** を用いて、プレミアムかつ使いやすい業務用UI画面へとリファクタリングするのが任務です。

---

## 1. 共通デザインシステムコンポーネントの適用ルール

自動生成された Raw HTML（`<input>`, `<button>`, `<table>` 等）は、すべて [front/src/components](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components) 以下に存在する共通コンポーネントに置き換えてください。

### ① Atoms（原子コンポーネント）
*   **ボタン**: [atoms/Button.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/atoms/Button.tsx) を使用します。
    *   登録・更新ボタン: `<Button variant="primary">`
    *   キャンセル・閉じるボタン: `<Button variant="secondary">`
    *   削除ボタン: `<Button variant="danger">` (または `ConfirmButton` を使用)
*   **アラート（メッセージ表示）**: [atoms/Alert.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/atoms/Alert.tsx) を使用し、エラーやローディング成否のメッセージを表示します。

### ② Molecules（分子コンポーネント）
*   **テキスト入力**: [molecules/LabeledInputText.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/molecules/LabeledInputText.tsx) を使用します。
    ```tsx
    <LabeledInputText
      label="名称（漢字）"
      value={formData.namej}
      onChange={(e) => setFormData({ ...formData, namej: e.target.value })}
      isRequired={true}
    />
    ```
*   **数値入力**: [molecules/LabeledInputNumber.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/molecules/LabeledInputNumber.tsx) を使用します。
*   **セレクトボックス（選択肢）**: [molecules/LabeledInputSelect.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/molecules/LabeledInputSelect.tsx) を使用します（マスタの外部キーなど）。
*   **確認ダイアログ付き削除ボタン**: [molecules/ConfirmButton.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/molecules/ConfirmButton.tsx) を使用します。
*   **ページングテーブル**: [molecules/PagingTable.tsx] を使用して、一覧画面をページング付きの洗練されたテーブルにします。

### ③ Organisms & Templates（構造・テンプレート）
*   **ページレイアウト全体**: [organisms/AppContainer.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/organisms/AppContainer.tsx) でページ全体をラップし、ヘッダー、ナビゲーションリンク、ログアウト処理を共通化します。
*   **フォーム切り替え**: [organisms/MasterForms.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/organisms/MasterForms.tsx) を使用して、一覧画面と新規作成・編集フォームのスライド切り替えやタブ管理を行います。

---

## 2. 90カラムを超える巨大フォームのレイアウト設計ルール

カラム数が非常に多い画面（例: 得意先マスタなど）では、単純な1カラムの縦並び表示は絶対に避けてください。以下の方法でUIを整理します。

1.  **MUI Tabs によるカテゴリ分割**:
    *   画面上部に `Tabs` を配置し、入力フィールドを業務的な文脈で分割します。
    *   例 (得意先マスタの場合):
        *   **タブ1: 基本情報** (コード、名称、カナ、略称、担当者、業種など)
        *   **タブ2: 住所・連絡先** (郵便番号、住所1/2/3、TEL、FAX、メールアドレスなど)
        *   **タブ3: 取引・決済** (限度額、決済条件、手形サイト、口座情報、割引率など)
        *   **タブ4: 帳票・発行設定** (納品書タイプ、請求書タイプ、端数処理など)
        *   **タブ5: メモ・その他** (営業メモ、総務メモ、廃止日付など)
2.  **MUI Grid によるマルチカラム配置**:
    *   各タブの中身は、MUIの `<Grid container spacing={2}>` を使用し、画面幅に応じて1段に2列〜3列の入力フィールドが綺麗に並ぶようにレスポンシブ配置します。
    ```tsx
    <Grid container spacing={2}>
      <Grid item xs={12} md={6}>
        <LabeledInputText label="名称（漢字）" ... />
      </Grid>
      <Grid item xs={12} md={6}>
        <LabeledInputText label="略称（漢字）" ... />
      </Grid>
    </Grid>
    ```

---

## 3. 実装手順（ワークフロー）

対象マスタ（例: `Tokuim`）の画面をリファクタリングする際は、以下の順番で修正を行います。

1.  **`components/[ModelName]Form.tsx` のリファクタリング**:
    *   MUIの `Tabs`, `Tab`, `Box`, `Grid` をインポート。
    *   入力フィールドを共通コンポーネント (`LabeledInputText`, `LabeledInputNumber`, `LabeledInputSelect` 等) に置き換え、カテゴリごとにタブ配下に分類。
    *   フォーム下部のボタンを `Button` Atoms に置き換え。
2.  **`components/[ModelName]Table.tsx` のリファクタリング**:
    *   すべてのカラムをテーブルに表示すると横長になりすぎるため、一覧に表示する主要なカラム（例: `cd`, `namej`, `tel`, `addr1` 等）を8〜10項目程度に厳選します。
    *   [molecules/PagingTable.tsx] を使用して、ページング表示に対応させます。
    *   アクションボタンを `Button` や `ConfirmButton` を用いて装飾。
3.  **`index.tsx` のリファクタリング**:
    *   [organisms/AppContainer.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/organisms/AppContainer.tsx) をインポートし、ページ全体をラップ。
    *   ナビゲーションリンクを注入（[useNavigationLinks.ts](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/hooks/useNavigationLinks.ts) を利用）。
    *   [organisms/MasterForms.tsx](file:///home/k6390/migration_test/neo/web_neo_vessel/front/src/components/organisms/MasterForms.tsx) を使ってスライド切り替えの構築。
