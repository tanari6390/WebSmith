class CreateMRoles < ActiveRecord::Migration[7.0]
  def change
    create_table :m_roles do |t|
      t.string :role_cd
      t.string :role_name
      t.timestamps
    end

    add_index :m_roles, :role_cd, unique: true
  end
end
