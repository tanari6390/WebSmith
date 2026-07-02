class MRole < ApplicationRecord
  self.table_name = "m_roles"

  # Validations
  validates :role_cd, presence: true, length: { maximum: 3 }
  validates :role_name, presence: true, length: { maximum: 50 }

end
