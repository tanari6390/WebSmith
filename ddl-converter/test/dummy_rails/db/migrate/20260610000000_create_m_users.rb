class CreateMUsers < ActiveRecord::Migration[7.0]
  def change
    create_table :m_users do |t|
      t.string :user_cd
      t.string :user_name
      t.string :role_cd
      t.decimal :salary
      t.decimal :age
      t.string :is_active
      t.text :remarks
      t.timestamps
    end

    add_index :m_users, :user_cd, unique: true
    add_index :m_users, :role_cd, unique: true
    add_foreign_key :m_users, :m_roles, column: :role_cd, primary_key: :role_cd
  end
end
