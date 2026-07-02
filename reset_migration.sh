#!/bin/bash
###############################################################################
# reset_migration.sh
#
# run_migration.sh で生成した内容（Rails のテーブル・モデル・コントローラー・
# マイグレーション・ルーティング、React のページ・ルーティング登録）を
# すべて取り消し、再実行可能なクリーンな状態に戻すスクリプト。
#
# DBは既にテーブルが作成済みの状態を想定しているため、
# schema_migrations の履歴と実テーブルを直接削除する（db:rollback には依存しない）。
# development / test 両方の DB を対象にする
#（db:prepare が起動時に test DB も自動マイグレーションするため、片方だけ消すと
#   コンテナ再起動時に「テーブルが既に存在する」エラーになるので注意）。
#
# 使い方:
#   ./reset_migration.sh <DDLファイルパス>
#   例) ./reset_migration.sh ../ddl/TOKUIM.sql
###############################################################################
set -euo pipefail

# ============================================================================
# 設定項目 (環境や対象プロジェクトに応じて変更する場合は _config.sh を編集する)
# ============================================================================
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/_config.sh"

# ============================================================================
# ここから下は基本的に変更不要
# ============================================================================

if [ $# -lt 1 ]; then
  echo "Usage: $0 <DDLファイルパス>"
  echo "例:    $0 ../ddl/TOKUIM.sql"
  exit 1
fi

DDL_FILE_INPUT="$1"
DDL_FILE_ABS="$(cd "$(dirname "${DDL_FILE_INPUT}")" && pwd)/$(basename "${DDL_FILE_INPUT}")"
DDL_DIR="$(dirname "${DDL_FILE_ABS}")"
DDL_BASENAME="$(basename "${DDL_FILE_ABS}")"
SCHEMA_BASENAME="$(basename "${DDL_BASENAME%.*}")_schema"
OUTPUT_JSON_NAME="${SCHEMA_BASENAME}.json"
OUTPUT_JSON_PATH="${OUTPUT_DIR}/${OUTPUT_JSON_NAME}"

if [ ! -f "${DDL_FILE_ABS}" ]; then
  echo "Error: DDLファイルが見つかりません: ${DDL_FILE_ABS}"
  exit 1
fi

mkdir -p "${OUTPUT_DIR}"

# ----------------------------------------------------------------------------
# ① ddl-converter を dry-run 実行し、対象テーブル一覧の中間スキーマ JSON を得る
#    (run_migration.sh を一度も実行していない状態でも reset 対象を特定できるようにするため)
# ----------------------------------------------------------------------------
echo "=== スキーマ解析 (${DDL_BASENAME}) ==="
docker compose -f "${MIGRATION_PLATFORM_DIR}/docker-compose.yml" run --rm \
  -v "${DDL_DIR}:/input" \
  -v "${OUTPUT_DIR}:/output" \
  ddl-converter \
  -i "/input/${DDL_BASENAME}" \
  -o "/output/${OUTPUT_JSON_NAME}" > /dev/null

if [ ! -f "${OUTPUT_JSON_PATH}" ]; then
  echo "Error: スキーマ JSON の生成に失敗しました: ${OUTPUT_JSON_PATH}"
  exit 1
fi

# ----------------------------------------------------------------------------
# ② スキーマ JSON からテーブルごとの各種名称 (モデル名・ルート名等) を算出
#    ddl-converter (generator.ts) の命名規則と同じロジックを Python で再現している。
#    出力形式: table_name|model_name|snake_model|route_name  (1行1テーブル)
# ----------------------------------------------------------------------------
TABLE_INFO="$(python3 - "${OUTPUT_JSON_PATH}" <<'PYEOF'
import json
import re
import sys

def to_model_name(table_name):
    parts = table_name.split("_")
    camel_parts = []
    for part in parts:
        word = part
        if word.endswith("ies"):
            word = word[:-3] + "y"
        elif word.endswith("s") and not word.endswith("ss") and word != "status":
            word = word[:-1]
        camel_parts.append(word[0].upper() + word[1:] if word else word)
    return "".join(camel_parts)

def to_snake_case(s):
    s1 = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", s)
    s2 = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s1)
    return s2.lower()

def pluralize_word(word):
    if re.search(r"(s|ss|sh|ch|x|z)$", word, re.I):
        return word + "es"
    if re.search(r"[^aeiou]y$", word, re.I):
        return word[:-1] + "ies"
    return word + "s"

def to_route_name(table_name):
    model = to_model_name(table_name)
    snake = to_snake_case(model)
    parts = snake.split("_")
    last = parts.pop()
    parts.append(pluralize_word(last))
    return "_".join(parts)

with open(sys.argv[1]) as f:
    tables = json.load(f)

for t in tables:
    table_name = t["table_name"]
    model_name = to_model_name(table_name)
    snake_model = to_snake_case(model_name)
    route_name = to_route_name(table_name)
    print(f"{table_name}|{model_name}|{snake_model}|{route_name}")
PYEOF
)"

if [ -z "${TABLE_INFO}" ]; then
  echo "対象テーブルが見つかりませんでした。何もリセットしません。"
  exit 0
fi

echo ""
echo "以下のテーブルに対する生成物をリセットします:"
echo "${TABLE_INFO}" | awk -F'|' '{print "  - " $1 " (model: " $2 ")"}'
echo ""

# ----------------------------------------------------------------------------
# ③ Rails 側: DB のテーブル・マイグレーション履歴、生成ファイル一式を削除
# ----------------------------------------------------------------------------
while IFS='|' read -r table_name model_name snake_model route_name; do
  [ -z "${table_name}" ] && continue

  echo "--- Rails 側リセット: ${table_name} ---"

  # マイグレーションファイルからバージョン番号を取得 (schema_migrations 削除用)
  MIGRATION_FILE=$(
    cd "${TARGET_PROJECT_DIR}"
    docker compose exec -T "${RAILS_SERVICE_NAME}" bash -c "ls db/migrate/*_create_${route_name}.rb 2>/dev/null | head -n1" | tr -d '\r'
  )
  VERSION=""
  if [ -n "${MIGRATION_FILE}" ]; then
    VERSION=$(basename "${MIGRATION_FILE}" | cut -d'_' -f1)
  fi

  # DBのテーブルとマイグレーション履歴を削除 (development / test 両方)
  for rails_env in "${RAILS_ENVS_TO_RESET[@]}"; do
    (
      cd "${TARGET_PROJECT_DIR}"
      docker compose exec -T "${RAILS_SERVICE_NAME}" bash -c "
        RAILS_ENV=${rails_env} bundle exec rails runner '
          table = \"${table_name}\"
          version = \"${VERSION}\"
          conn = ActiveRecord::Base.connection
          if conn.table_exists?(table)
            conn.drop_table(table, if_exists: true)
            puts \"[${rails_env}] dropped table: #{table}\"
          end
          if version.present? && conn.table_exists?(:schema_migrations)
            conn.execute(\"DELETE FROM schema_migrations WHERE version = #{conn.quote(version)}\")
            puts \"[${rails_env}] removed schema_migrations version: #{version}\"
          end
        '
      "
    )
  done

  # 生成された Rails ファイル一式を削除
  (
    cd "${TARGET_PROJECT_DIR}"
    docker compose exec -T "${RAILS_SERVICE_NAME}" bash -c "
      rm -f app/models/${snake_model}.rb \
            app/controllers/${route_name}_controller.rb \
            app/controllers/api/v1/${route_name}_controller.rb \
            app/serializers/${snake_model}_serializer.rb \
            test/models/${snake_model}_test.rb \
            test/fixtures/${route_name}.yml \
            test/controllers/${route_name}_controller_test.rb \
            db/migrate/*_create_${route_name}.rb
      # routes.rb からトップレベル/namespace内どちらの resources 行も削除
      sed -i '/resources :${route_name}\$/d' config/routes.rb
    "
  )
  echo "  Rails 生成ファイルを削除しました (model/controller/serializer/migration/tests)"

done <<< "${TABLE_INFO}"

# ----------------------------------------------------------------------------
# ④ React 側: 生成ページフォルダ、registry.ts / App.tsx のエントリを削除
#    (registry.ts / App.tsx は k6390 所有のためホスト側で直接編集可能)
# ----------------------------------------------------------------------------
while IFS='|' read -r table_name model_name snake_model route_name; do
  [ -z "${table_name}" ] && continue

  echo "--- React 側リセット: ${model_name} ---"

  # 生成ページフォルダの削除 (Dockerコンテナが root で作成しているため rm も컨テナ経由で行う)
  docker run --rm -v "${REACT_PATH}/src/pages:/pages" alpine:latest rm -rf "/pages/${model_name}"

  # registry.ts から import 文とエントリを削除
  REGISTRY_FILE="${REACT_PATH}/src/pages/registry.ts"
  if [ -f "${REGISTRY_FILE}" ]; then
    python3 - "${REGISTRY_FILE}" "${model_name}" <<'PYEOF'
import re
import sys

path, model_name = sys.argv[1], sys.argv[2]
with open(path, "r", encoding="utf-8") as f:
    content = f.read()

# import 行の削除
content = re.sub(
    rf'^const {re.escape(model_name)}Page = lazy\(\(\) => import\("\./{re.escape(model_name)}"\)\);\n',
    "",
    content,
    flags=re.MULTILINE,
)

# レジストリエントリ（コメント込み）の削除
key = model_name[0].lower() + model_name[1:]
entry_pattern = re.compile(
    rf'  // ===== .*?\(ddl-converter 自動生成\) =====\n  {re.escape(key)}: \{{\n(?:.*\n)*?  \}},\n\n',
)
content = entry_pattern.sub("", content)

with open(path, "w", encoding="utf-8") as f:
    f.write(content)
PYEOF
    echo "  registry.ts から ${model_name} のエントリを削除しました"
  fi

  # App.tsx から Route ブロックの削除
  APP_FILE="${REACT_PATH}/src/App.tsx"
  if [ -f "${APP_FILE}" ]; then
    python3 - "${APP_FILE}" "${model_name}" <<'PYEOF'
import re
import sys

path, model_name = sys.argv[1], sys.argv[2]
with open(path, "r", encoding="utf-8") as f:
    content = f.read()

route_pattern = re.compile(
    rf'        \{{/\* ===== {re.escape(model_name)} \(ddl-converter 自動生成\) ===== \*/\}}\n'
    rf'(?:.*\n)*?        />\n\n',
)
content = route_pattern.sub("", content)

with open(path, "w", encoding="utf-8") as f:
    f.write(content)
PYEOF
    echo "  App.tsx から ${model_name} の Route を削除しました"
  fi

done <<< "${TABLE_INFO}"

# ----------------------------------------------------------------------------
# ⑤ 中間スキーマ JSON / Rails コマンド一覧ファイルの削除
# ----------------------------------------------------------------------------
rm -f "${OUTPUT_JSON_PATH}" "${OUTPUT_DIR}/${SCHEMA_BASENAME}.rails-commands.txt"

echo ""
echo "=== Rails サーバーを再起動して autoload キャッシュをクリアします ==="
(
  cd "${TARGET_PROJECT_DIR}"
  docker compose restart "${RAILS_SERVICE_NAME}"
)

echo ""
echo "=== リセット完了 ==="
echo "再度 ./run_migration.sh ${DDL_FILE_INPUT} を実行できます。"
