-- AICamp Minitask空间 - D1 数据库初始化脚本
-- 部署命令: wrangler d1 execute aicamp-db --file=worker/schema.sql
-- 或在 Cloudflare Dashboard → D1 → Console 中执行

-- ==================== 用户表 ====================
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    nickname TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'mentor', 'student')),
    mentor_id TEXT,
    avatar TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ==================== 标签表 ====================
CREATE TABLE IF NOT EXISTS task_tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1',
    category TEXT NOT NULL CHECK(category IN ('tech', 'type', 'difficulty', 'auxiliary')),
    is_preset INTEGER DEFAULT 0,
    creator_id TEXT,
    scope TEXT DEFAULT 'private',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ==================== 任务表 ====================
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    goal TEXT DEFAULT '',
    background TEXT DEFAULT '',
    requirements TEXT DEFAULT '',
    deliverables TEXT DEFAULT '[]',
    publisher_id TEXT NOT NULL,
    assignee_ids TEXT DEFAULT '[]',
    deadline DATETIME,
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'review', 'completed', 'returned', 'expired')),
    tags TEXT DEFAULT '[]',
    is_public INTEGER DEFAULT 0,
    claimed_by TEXT,
    claim_time DATETIME,
    reject_reason TEXT,
    attachments TEXT DEFAULT '[]',
    submission TEXT,           -- 提交的材料（JSON字符串）
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ==================== 任务依赖关系表 ====================
CREATE TABLE IF NOT EXISTS task_dependencies (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    prerequisite_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(task_id, prerequisite_id)
);

-- ==================== 任务活动记录表 ====================
CREATE TABLE IF NOT EXISTS task_activities (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ==================== 索引 ====================
CREATE INDEX IF NOT EXISTS idx_tasks_publisher ON tasks(publisher_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_ids);
CREATE INDEX IF NOT EXISTS idx_tasks_claimed ON tasks(claimed_by);
CREATE INDEX IF NOT EXISTS idx_tasks_public ON tasks(is_public);
CREATE INDEX IF NOT EXISTS idx_task_deps_task ON task_dependencies(task_id);
CREATE INDEX IF NOT EXISTS idx_task_activities_task ON task_activities(task_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_mentor ON users(mentor_id);
CREATE INDEX IF NOT EXISTS idx_tags_category ON task_tags(category);

-- ==================== 默认数据初始化 ====================
-- 管理员账号 (密码: cccyt2026 的 bcrypt hash)
INSERT OR IGNORE INTO users (id, username, password, nickname, role) VALUES (
    'admin-001', 
    'cccyt2026', 
    '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    '系统管理员', 
    'admin'
);

-- 导师账号 (密码: mentor123 的 bcrypt hash)
INSERT OR IGNORE INTO users (id, username, password, nickname, role) VALUES (
    'mentor-001',
    'mentor',
    '$2a$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    '张导师',
    'mentor'
);

-- 学员账号 (密码: student123 的 bcrypt hash)
INSERT OR IGNORE INTO users (id, username, password, nickname, role, mentor_id) VALUES (
    'student-001',
    'student',
    '$2a$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    '学员小王',
    'student',
    'mentor-001'
);

-- 预设标签
INSERT OR IGNORE INTO task_tags (id, name, color, category, is_preset, scope) VALUES
('tag-tech-01',  'Agent后训练', '#8b5cf6',   'tech',      1, 'public'),
('tag-tech-02',  'RL框架',     '#06b6d4',     'tech',      1, 'public'),
('tag-tech-03',  '上下文优化', '#10b981',     'tech',      1, 'public'),
('tag-tech-04',  '数据智能体', '#f59e0b',     'tech',      1, 'public'),
('tag-tech-05',  'AI Function','#ef4444',     'tech',      1, 'public'),
('tag-tech-06',  'Agent平台',  '#ec4899',     'tech',      1, 'public'),
('tag-tech-07',  '模型评估',   '#6366f1',     'tech',      1, 'public'),
('tag-tech-08',  'Prompt工程', '#14b8a6',     'tech',      1, 'public'),
('tag-tech-09',  '其他',       '#94a3b8',     'tech',      1, 'public'),

('tag-type-01',  '算法研究',   '#8b5cf6',     'type',      1, 'public'),
('tag-type-02',  '平台研发',   '#06b6d4',     'type',      1, 'public'),
('tag-type-03',  '应用开发',   '#10b981',     'type',      1, 'public'),
('tag-type-04',  '数据分析',   '#f59e0b',     'type',      1, 'public'),
('tag-type-05',  '技术文档',   '#ef4444',     'type',      1, 'public'),
('tag-type-06',  '实验复现',   '#ec4899',     'type',      1, 'public'),
('tag-type-07',  'Bug修复',    '#f97316',     'type',      1, 'public'),
('tag-type-08',  '代码Review', '#6366f1',     'type',      1, 'public'),
('tag-type-09',  '其他',       '#94a3b8',     'type',      1, 'public'),

('tag-diff-01',  'L1',         '#22c55e',     'difficulty',1, 'public'),
('tag-diff-02',  'L2',         '#f59e0b',     'difficulty',1, 'public'),
('tag-diff-03',  'L3',         '#ef4444',     'difficulty',1, 'public'),

('tag-aux-01',   'T0-紧急',    '#ef4444',     'auxiliary', 1, 'public'),
('tag-aux-02',   'T1-高优',    '#f97316',     'auxiliary', 1, 'public'),
('tag-aux-03',   'T2-普通',    '#eab308',     'auxiliary', 1, 'public'),
('tag-aux-04',   'T3-低优',    '#22c55e',     'auxiliary', 1, 'public'),
('tag-aux-05',   '长期项目',   '#6366f1',     'auxiliary', 1, 'public'),
('tag-aux-06',   '可并行',     '#14b8a6',     'auxiliary', 1, 'public');
