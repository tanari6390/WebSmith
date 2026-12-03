# WebSmith 拡張（db_designer 用）

db_designer の汎用拡張機構で動く拡張パッケージです。db_designer 本体はこの拡張のことを一切知りません。

## 取り込み方

1. db_designer の「拡張」画面で「取り込む」を押し、このフォルダ（`extension/websmith`）を選択する
2. 一覧に「WebSmith コード生成」が出たら「開く」

## 使い方

1. 接続設定: WSL ディストリビューション名、WSL 上の ddl-converter の場所（既定 `~/websmith/ddl-converter`）、作業フォルダ（既定 `~/websmith-work`）を指定し、「接続確認」を押す
2. 対象アプリ: 生成先プロジェクトの Rails / React パス（WSL パス）を登録する（複数可）
3. 生成内容: テーブルと用途（登録系 / 照会専用 / 帳票）を選ぶ
4. 「生成を実行」: db_designer で開いているスキーマから DDL と定義ファイルを組み立てて作業フォルダへ書き込み、WSL 経由で ddl-converter を実行する。画面下には常時「同等の CLI コマンド」が表示され、GUI の操作はそのコマンドと一致する

## 前提と制限（v0.1）

- WSL 上に Node.js が入っていて、ddl-converter がビルド済み（`dist/index.js` がある）こと
- scaffold 本体の実行は WebSmith の従来フローどおり、対象プロジェクトの Rails コンテナ側で行う。この拡張はコンバータの実行（後処理パッチ・画面生成）と、実行すべき Rails コマンドの表示までを担う
- 用途（kind）は選択したテーブルにのみ定義ファイル経由で適用され、他のテーブルは登録系で生成される
- enum など定義ファイルの詳細編集は未対応（CLI / 定義ファイルの直接編集を使う）
