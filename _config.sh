###############################################################################
# _config.sh
#
# run_migration.sh / reset_migration.sh で共有する設定ファイル。
# 他プロジェクトへ適用する場合は、ここだけ変更すればよい。
###############################################################################

# migration-platform のディレクトリ（このファイルの場所を自動検出）
MIGRATION_PLATFORM_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# 成果物の出力先となる対象プロジェクトのルートディレクトリ
# 他プロジェクトに適用する場合はここを変更する
TARGET_PROJECT_DIR="$(cd "${MIGRATION_PLATFORM_DIR}/../web_neo_vessel" && pwd)"

# 対象プロジェクト内の Rails / React サブディレクトリ名
RAILS_SUBDIR="back"
REACT_SUBDIR="front"

# 対象プロジェクトの docker-compose.yml 内での Rails サービス名
RAILS_SERVICE_NAME="back"

# 中間スキーマ JSON や Rails コマンド一覧の出力先ディレクトリ
OUTPUT_DIR="${MIGRATION_PLATFORM_DIR}/ddl-converter/output"

# Rails scaffold か migration か (通常は scaffold のままでOK)
GENERATION_MODE="scaffold"

# 生成の用途種別: crud (通常) / readonly (照会専用。更新系を生成しない) / report (帳票専用)
# テーブル単位で変える場合は定義ファイル (--definition) の kind が優先される
GENERATION_KIND="crud"

# リセット時に DB のテーブル・マイグレーション履歴をクリアする対象環境
# (development に加えて test も db:prepare 時に自動マイグレーションされるため両方クリアする)
RAILS_ENVS_TO_RESET=("development" "test")

RAILS_PATH="${TARGET_PROJECT_DIR}/${RAILS_SUBDIR}"
REACT_PATH="${TARGET_PROJECT_DIR}/${REACT_SUBDIR}"
