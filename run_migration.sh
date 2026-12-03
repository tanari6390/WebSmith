#!/bin/bash
###############################################################################
# run_migration.sh
#
# DDL ファイルから Rails/React コードを自動生成するオーケストレーションスクリプト。
#
# 実行内容:
#   ① ddl-converter で DDL を解析し、React コードを生成、Rails 用コマンドを出力
#   ② 出力された Rails コマンドを対象プロジェクトの Rails コンテナ内で自動実行
#   ③ ddl-converter を再実行し、生成された Rails ファイルへパッチ（バリデーション等）を適用
#
# 使い方:
#   ./run_migration.sh <DDLファイルパス>
#   例) ./run_migration.sh ../ddl/TOKUIM.sql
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
RAILS_COMMANDS_FILE="${OUTPUT_DIR}/${SCHEMA_BASENAME}.rails-commands.txt"

if [ ! -f "${DDL_FILE_ABS}" ]; then
  echo "Error: DDLファイルが見つかりません: ${DDL_FILE_ABS}"
  exit 1
fi

mkdir -p "${OUTPUT_DIR}"

run_ddl_converter() {
  echo ""
  echo "=== ddl-converter 実行 (${DDL_BASENAME}) ==="
  docker compose -f "${MIGRATION_PLATFORM_DIR}/docker-compose.yml" run --rm \
    -v "${DDL_DIR}:/input" \
    -v "${OUTPUT_DIR}:/output" \
    -v "${RAILS_PATH}:/rails" \
    -v "${REACT_PATH}:/react" \
    ddl-converter \
    -i "/input/${DDL_BASENAME}" \
    -o "/output/${OUTPUT_JSON_NAME}" \
    --mode "${GENERATION_MODE}" \
    --kind "${GENERATION_KIND:-crud}" \
    --rails-path /rails \
    --react-path /react \
    --execute
}

# ----------------------------------------------------------------------------
# ① ddl-converter 実行 (1回目): React コード生成 + Rails コマンド出力
# ----------------------------------------------------------------------------
run_ddl_converter

if [ ! -f "${RAILS_COMMANDS_FILE}" ]; then
  echo "Error: Rails コマンド一覧ファイルが生成されませんでした: ${RAILS_COMMANDS_FILE}"
  exit 1
fi

# ----------------------------------------------------------------------------
# ② 出力された Rails コマンドを対象プロジェクトの Rails コンテナ内で実行
# ----------------------------------------------------------------------------
echo ""
echo "=== Rails scaffold コマンドを ${RAILS_SERVICE_NAME} コンテナ内で実行 ==="

while IFS= read -r rails_command || [ -n "${rails_command}" ]; do
  [ -z "${rails_command}" ] && continue
  echo ""
  echo "--- 実行: ${rails_command}"
  (
    cd "${TARGET_PROJECT_DIR}"
    # 注意: rails_command には decimal{8,0} のような { } を含む型指定が入っており、
    # bash -c で新しいシェルとして再解釈されると brace expansion (decimal{8,0} -> decimal8 decimal0)
    # が発生してしまうため、set +B (braceexpand無効化) を先頭に付与して防止する
    docker compose exec -T "${RAILS_SERVICE_NAME}" bash -c "set +B; ${rails_command}"
  )
done < "${RAILS_COMMANDS_FILE}"

# ----------------------------------------------------------------------------
# ③ ddl-converter 再実行: 生成済み Rails ファイル（モデル・マイグレーション）へパッチ適用
# ----------------------------------------------------------------------------
run_ddl_converter

# ----------------------------------------------------------------------------
# ④ パッチ適用後のマイグレーションを対象プロジェクトの Rails コンテナ内で実行し、実テーブルを作成
# ----------------------------------------------------------------------------
echo ""
echo "=== db:migrate を ${RAILS_SERVICE_NAME} コンテナ内で実行 ==="
(
  cd "${TARGET_PROJECT_DIR}"
  docker compose exec -T "${RAILS_SERVICE_NAME}" bash -c "bundle exec rails db:migrate"
)

echo ""
echo "=== 完了 ==="
echo "React: ${REACT_PATH}/src/pages/ 配下に生成されました"
echo "Rails: ${RAILS_PATH}/app 配下にモデル・コントローラー・マイグレーションが生成され、パッチ適用/db:migrate まで完了しました"
