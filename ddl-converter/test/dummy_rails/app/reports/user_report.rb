# app/reports/user_report.rb
require 'prawn'
require 'prawn/table'
require 'active_support/number_helper'

class UserReport
  # @param data [ActiveRecord::Relation, Array] MUser (または User) のオブジェクトのコレクション
  def initialize(data)
    @data = data
  end

  def generate
    # 日本語フォントを適用するため、適正なフォントパスを指定可能にする
    font_candidates = [
      Rails.root.join("app/assets/fonts/ipaexg.ttf"),
      Rails.root.join("vendor/assets/fonts/ipaexg.ttf"),
      "C:/Windows/Fonts/ipaexg.ttf", # Windowsローカル環境用
      "/usr/share/fonts/truetype/ipaexgothic/ipaexg.ttf" # Linux環境用
    ]
    font_path = font_candidates.find { |path| path && File.exist?(path.to_s) }

    Prawn::Document.new(page_size: "A4", page_layout: :portrait, margin: [40, 40, 40, 40]) do |pdf|
      # フォントの登録と設定
      if font_path
        pdf.font_families.update("IPAexGothic" => { normal: font_path.to_s })
        pdf.font "IPAexGothic"
      end

      # --- 1. ヘッダー描画 (Y座標: 760 〜 700) ---
      # 帳票名: 「ユーザー一覧表」(フォントサイズ: 18pt, 太字, 中央揃え)
      pdf.text_box "ユーザー一覧表",
                   at: [0, 760],
                   width: 515,
                   height: 30,
                   align: :center,
                   size: 18,
                   style: :bold

      # 出力情報 (右上寄せ):
      # - 「出力日: [現在のシステム日付]」 (フォントサイズ: 9pt)
      # - 「システム名: LegacyRebuild」 (フォントサイズ: 9pt)
      current_date = Time.current.strftime('%Y/%m/%d')
      pdf.text_box "出力日: #{current_date}\nシステム名: LegacyRebuild",
                   at: [0, 760],
                   width: 515,
                   height: 30,
                   align: :right,
                   size: 9

      # 装飾: ヘッダーの下部 (Y座標: 700) に幅 515pt、太さ 1.5pt の黒い横線 (仕切り線) を引く。
      pdf.stroke_color "000000"
      pdf.line_width 1.5
      pdf.stroke_horizontal_line 0, 515, at: 700

      # --- 2. 明細テーブル部 (Y座標: 680 から開始) ---
      pdf.move_cursor_to 680

      if @data.empty?
        # データがない場合: 「データが存在しません」と中央に表示
        pdf.text "データが存在しません", align: :center, size: 12
      else
        # データ列定義 (合計 515pt):
        # 1. ユーザーコード (user_cd): 幅 80pt, 左寄せ
        # 2. ユーザー名 (user_name): 幅 120pt, 左寄せ
        # 3. 役割名 (role_name): 幅 80pt, 左寄せ
        # 4. 給与額 (salary): 幅 70pt, 右寄せ, 通貨フォーマット (￥付き)
        # 5. 年齢 (age): 幅 40pt, 右寄せ
        # 6. 備考 (remarks): 幅 125pt, 左寄せ
        table_data = [["ユーザーCD", "ユーザー名", "役割名", "給与額", "年齢", "備考"]]
        
        @data.each do |user|
          role_name = user.role&.role_name || ""
          salary_formatted = if user.salary
                               "￥#{ActiveSupport::NumberHelper.number_to_delimited(user.salary.to_i)}"
                             else
                               ""
                             end
          age_formatted = user.age ? user.age.to_i.to_s : ""
          remarks = user.remarks || ""

          table_data << [
            user.user_cd || "",
            user.user_name || "",
            role_name,
            salary_formatted,
            age_formatted,
            remarks
          ]
        end

        # テーブル描画
        pdf.table(table_data, header: true, column_widths: [80, 120, 80, 70, 40, 125]) do |t|
          # ヘッダー行スタイル
          t.row(0).background_color = "EAEAEA"
          t.row(0).font_style = :bold
          
          # 全セル共通のパディングと境界線設定
          t.cells.padding = 6
          t.cells.border_width = 0.5
          t.cells.border_color = "CCCCCC"
          
          # 各列の文字寄せ
          t.column(0).align = :left
          t.column(1).align = :left
          t.column(2).align = :left
          t.column(3).align = :right
          t.column(4).align = :right
          t.column(5).align = :left

          # ヘッダー行の文字寄せを中央揃えに強制上書き
          t.row(0).align = :center
        end
      end

      # --- 3. フッター部 (Y座標: 0 〜 30) ---
      # ページ番号 (右下寄せ): 「[現在のページ] / [総ページ数]」 (フォントサイズ: 9pt)
      # 装飾: フッターの上部 (Y座標: 30) に幅 515pt、太さ 0.5pt の灰色の線を引く。
      pdf.page_count.times do |i|
        pdf.go_to_page(i + 1)
        
        # 灰色の線を引く
        pdf.stroke_color "CCCCCC"
        pdf.line_width 0.5
        pdf.stroke_horizontal_line 0, 515, at: 30

        # ページ番号
        pdf.text_box "#{i + 1} / #{pdf.page_count}",
                     at: [0, 20],
                     width: 515,
                     height: 15,
                     align: :right,
                     size: 9
      end
    end
  end
end
