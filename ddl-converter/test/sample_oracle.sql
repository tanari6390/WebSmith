-- 役割マスタの作成
CREATE TABLE m_roles (
    role_cd VARCHAR2(3) NOT NULL,
    role_name VARCHAR2(50) NOT NULL,
    created_at DATE,
    updated_at DATE
);

-- 主キーの追加
ALTER TABLE m_roles ADD CONSTRAINT pk_m_roles PRIMARY KEY (role_cd);

-- コメントの追加
COMMENT ON TABLE m_roles IS '役割マスタ';
COMMENT ON COLUMN m_roles.role_cd IS '役割コード';
COMMENT ON COLUMN m_roles.role_name IS '役割名';


-- ユーザーマスタの作成
CREATE TABLE m_users (
    user_cd VARCHAR2(10) NOT NULL,
    user_name VARCHAR2(50) NOT NULL,
    role_cd VARCHAR2(3),
    salary NUMBER(10, 2),
    age NUMBER(3),
    is_active CHAR(1) DEFAULT '1',
    remarks CLOB,
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    CONSTRAINT pk_m_users PRIMARY KEY (user_cd)
);

-- 外部キーの追加
ALTER TABLE m_users ADD CONSTRAINT fk_m_users_role FOREIGN KEY (role_cd) REFERENCES m_roles(role_cd);

-- コメントの追加
COMMENT ON TABLE m_users IS 'ユーザーマスタ';
COMMENT ON COLUMN m_users.user_cd IS 'ユーザーコード';
COMMENT ON COLUMN m_users.user_name IS 'ユーザー名';
COMMENT ON COLUMN m_users.role_cd IS '役割コード';
COMMENT ON COLUMN m_users.salary IS '給与額';
COMMENT ON COLUMN m_users.age IS '年齢';
COMMENT ON COLUMN m_users.is_active IS '有効フラグ';
COMMENT ON COLUMN m_users.remarks IS '備考';
