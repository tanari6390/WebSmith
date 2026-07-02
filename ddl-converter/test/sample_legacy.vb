Imports System.Data.SqlClient

Public Class UserForm
    Inherits System.Windows.Forms.Form

    Private connectionString As String = "Server=myServerAddress;Database=myDataBase;User Id=myUsername;Password=myPassword;"

    ' 画面ロードイベント: 役割一覧をロードしてコンボボックスにセット
    Private Sub UserForm_Load(ByVal sender As System.Object, ByVal e As System.EventArgs) Handles MyBase.Load
        Dim sql As String = "SELECT role_cd, role_name FROM m_roles ORDER BY role_cd"
        Using conn As New SqlConnection(connectionString)
            Dim cmd As New SqlCommand(sql, conn)
            Try
                conn.Open()
                Dim reader As SqlDataReader = cmd.ExecuteReader()
                cmbRole.Items.Clear()
                While reader.Read()
                    cmbRole.Items.Add(New DictionaryEntry(reader("role_name").ToString(), reader("role_cd").ToString()))
                End While
                reader.Close()
            Catch ex As Exception
                MessageBox.Show("役割データのロードに失敗しました: " & ex.Message, "エラー", MessageBoxButtons.OK, MessageBoxIcon.Error)
            End Try
        End Using
    End Sub

    ' ユーザーコードロストフォーカス時: 重複チェック
    Private Sub txtUserCd_LostFocus(ByVal sender As Object, ByVal e As System.EventArgs) Handles txtUserCd.LostFocus
        If txtUserCd.Text.Trim() = "" Then Exit Sub

        Dim sql As String = "SELECT COUNT(*) FROM m_users WHERE user_cd = '" & txtUserCd.Text.Trim() & "'"
        Using conn As New SqlConnection(connectionString)
            Dim cmd As New SqlCommand(sql, conn)
            Try
                conn.Open()
                Dim count As Integer = Convert.ToInt32(cmd.ExecuteScalar())
                If count > 0 Then
                    MessageBox.Show("指定されたユーザーコードは既に登録されています。", "警告", MessageBoxButtons.OK, MessageBoxIcon.Warning)
                    txtUserCd.Focus()
                End If
            Catch ex As Exception
                MessageBox.Show("重複チェック中にエラーが発生しました: " & ex.Message, "エラー", MessageBoxButtons.OK, MessageBoxIcon.Error)
            End Try
        End Using
    End Sub

    ' 保存ボタン押下イベント
    Private Sub btnSave_Click(ByVal sender As System.Object, ByVal e As System.EventArgs) Handles btnSave.Click
        ' 1. バリデーションチェック
        If txtUserCd.Text.Trim() = "" Then
            MessageBox.Show("ユーザーコードを入力してください。", "入力チェック", MessageBoxButtons.OK, MessageBoxIcon.Warning)
            txtUserCd.Focus()
            Exit Sub
        End If

        If txtUserName.Text.Trim() = "" Then
            MessageBox.Show("ユーザー名を入力してください。", "入力チェック", MessageBoxButtons.OK, MessageBoxIcon.Warning)
            txtUserName.Focus()
            Exit Sub
        End If

        ' 数値バリデーション
        Dim salaryVal As Decimal = 0
        If txtSalary.Text.Trim() <> "" Then
            If Not Decimal.TryParse(txtSalary.Text.Trim(), salaryVal) Then
                MessageBox.Show("給与額には数値を入力してください。", "入力チェック", MessageBoxButtons.OK, MessageBoxIcon.Warning)
                txtSalary.Focus()
                Exit Sub
            End If
        End If

        ' 2. DB登録処理
        Dim selectedRoleCd As String = ""
        If cmbRole.SelectedItem IsNot Nothing Then
            selectedRoleCd = CType(cmbRole.SelectedItem, DictionaryEntry).Value.ToString()
        End If

        Dim sql As String = "INSERT INTO m_users (user_cd, user_name, role_cd, salary, age, is_active, remarks, created_at) " & _
                           "VALUES ('" & txtUserCd.Text.Trim() & "', " & _
                           "'" & txtUserName.Text.Trim() & "', " & _
                           "'" & selectedRoleCd & "', " & _
                           salaryVal & ", " & _
                           "NULL, '1', '" & txtRemarks.Text.Trim() & "', GETDATE())"

        Using conn As New SqlConnection(connectionString)
            Dim cmd As New SqlCommand(sql, conn)
            Try
                conn.Open()
                cmd.ExecuteNonQuery()
                MessageBox.Show("ユーザー情報を登録しました。", "情報", MessageBoxButtons.OK, MessageBoxIcon.Information)
                Me.DialogResult = DialogResult.OK
                Me.Close()
            Catch ex As Exception
                MessageBox.Show("登録処理に失敗しました: " & ex.Message, "エラー", MessageBoxButtons.OK, MessageBoxIcon.Error)
            End Try
        End Using
    End Sub
End Class
