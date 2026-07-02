class MUser < ApplicationRecord
  self.table_name = "m_users"

  # Validations
  validates :user_cd, presence: true, length: { maximum: 10 }
  validates :user_name, presence: true, length: { maximum: 50 }
  validates :role_cd, length: { maximum: 3 }
  validates :salary, numericality: { allow_nil: true }
  validates :age, numericality: { allow_nil: true }
  validates :is_active, length: { maximum: 1 }

  # Associations
  belongs_to :role, class_name: "MRole", foreign_key: "role_cd", optional: true

end
