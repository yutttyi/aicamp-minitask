/**
 * AICamp Minitask空间 - 独立可分发版服务器 v2
 *
 * 特点：
 * 1. 同时托管前端静态文件和后端API（只需一个端口）
 * 2. 使用 JSON 文件存储数据（彻底解决 Node v24 + sql.js 兼容性问题）
 * 3. 无需任何外部依赖（Node.js 内置模块即可）
 *
 * 使用方式：node server-standalone.js
 */

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

// ==================== 配置 ====================
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';  // 0.0.0.0 允许所有设备访问
const JWT_SECRET = process.env.JWT_SECRET || 'aicamp-minitask-secret-key-2026';

// 路径配置
const ROOT_DIR = path.dirname(__filename);
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'database.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const STATIC_DIR = path.join(ROOT_DIR, 'client', 'dist');

// 创建Express应用实例
const app = express();

// 中间件配置
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 确保数据目录存在
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// 静态文件服务
app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/api', (req, res, next) => next());

// 文件上传中间件（原生实现，无需multer）
// 注意：不使用express.raw()，因为它会消费请求体，导致后续multipart解析器无法读取数据

/**
 * 自定义 multipart/form-data 解析中间件（无需multer依赖）
 * 将上传的文件保存到磁盘，字段值解析为req.body
 */
app.use((req, res, next) => {
    if (req.method === 'POST' || req.method === 'PUT') {
        const ct = req.headers['content-type'] || '';
        if (ct.includes('multipart/form-data')) {
            parseMultipart(req, res, next);
            return;
        }
    }
    next();
});

/**
 * 简易 multipart/form-data 解析器
 * 支持普通字段和文件字段（文件保存到uploads目录）
 */
function parseMultipart(req, res, next) {
    const ct = req.headers['content-type'] || '';
    const rawBoundary = (ct.split('boundary=')[1] || '').trim();
    // 去掉可能带的双引号
    const boundary = '--' + rawBoundary.replace(/^"|"$/g, '');
    
    if (!rawBoundary || boundary === '--') {
        // 没有有效的boundary，跳过解析
        return next();
    }
    
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
        try {
            const buf = Buffer.concat(chunks);
            const body = {};
            const files = [];
            const parts = buf.toString('binary').split(boundary);
            
            for (const part of parts) {
                if (!part.includes('Content-Disposition')) continue;
                if (part.trim() === '--') continue;
                
                // 提取头部信息
                const headerEnd = part.indexOf('\r\n\r\n');
                if (headerEnd < 0) continue;
                
                const headers = part.substring(0, headerEnd);
                const content = Buffer.from(part.substring(headerEnd + 4), 'binary');
                
                // 提取 name 和 filename
                const nameMatch = headers.match(/name="([^"]+)"/);
                const filenameMatch = headers.match(/filename="([^"]*)"/);
                
                if (!nameMatch) continue;
                const fieldName = nameMatch[1];
                const fileName = filenameMatch ? filenameMatch[1] : null;
                
                if (fileName) {
                    // 文件字段：保存到磁盘
                    const ext = fileName.split('.').pop() || 'bin';
                    const savedName = `${Date.now()}_${Math.random().toString(36).slice(2,8)}.${ext}`;
                    const savePath = path.join(UPLOAD_DIR, savedName);
                    
                    // 去掉末尾的 \r\n
                    const fileContent = content.length > 2 && content[content.length-2] === 0x0d 
                        ? content.subarray(0, content.length - 2) : content;
                    fs.writeFileSync(savePath, fileContent);
                    
                    files.push({
                        originalName: fileName,
                        path: savedName,
                        size: fileContent.length,
                        type: headers.match(/content-type:\s*(.+)/i)?.[1]?.trim() || 'application/octet-stream'
                    });
                    
                    if (!body[fieldName]) body[fieldName] = [];
                    body[fieldName].push(savedName);
                } else {
                    // 普通字段：解码值
                    let value = content.toString('utf-8');
                    // 去掉末尾的 \r\n
                    if (value.endsWith('\r\n')) value = value.slice(0, -2);
                    
                    // 尝试JSON解析
                    try {
                        const parsed = JSON.parse(value);
                        body[fieldName] = parsed;
                    } catch(e) {
                        body[fieldName] = value;
                    }
                }
            }
            
            req.body = body;
            req.files = files;
            next();
        } catch(err) {
            console.error('Multipart解析失败:', err.message);
            next();
        }
    });
    
    req.on('error', (err) => {
        console.error('请求读取错误:', err.message);
        next(err);
    });
}

// 前端静态文件托管
app.use(express.static(STATIC_DIR));

// 注意：SPA fallback 已移到文件末尾，确保所有 API 路由优先匹配


/**
 * ==================== JSON 数据库引擎 ====================
 * 
 * 使用 JSON 文件代替 SQLite，解决 Node v24 + sql.js 兼容性问题
 */

let dbData = null;

function initDatabase() {
    console.log('正在初始化数据库...');
    
    if (fs.existsSync(DATA_FILE)) {
        try {
            const raw = fs.readFileSync(DATA_FILE, 'utf-8');
            dbData = JSON.parse(raw);
            console.log(`已加载数据库 (${Math.round(raw.length / 1024)} KB)`);
        } catch(e) {
            console.warn('读取数据库失败，创建新数据库:', e.message);
            dbData = createEmptyDB();
        }
    } else {
        dbData = createEmptyDB();
        seedDefaultData();
        saveDB();
        console.log('已创建新数据库！');
    }
    
    // 确保所有必要表/集合存在
    ensureCollections();
    
    return dbData;
}

function createEmptyDB() {
    return {
        users: [],
        task_tags: [],
        tasks: [],
        task_dependencies: [],
        task_activities: [],
        _meta: { version: 2, created_at: new Date().toISOString() }
    };
}

function ensureCollections() {
    let changed = false;
    ['users', 'task_tags', 'tasks', 'task_dependencies', 'task_activities'].forEach(col => {
        if (!Array.isArray(dbData[col])) {
            dbData[col] = [];
            changed = true;
        }
    });
    if (changed) saveDB();
}

/** 同步保存到磁盘 */
function saveDB() {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(dbData, null, 2), 'utf-8');
    } catch(e) {
        console.error('保存失败:', e.message);
    }
}

// ==================== 查询工具函数 ====================

/** 查找用户 */
function findUser(condition) {
    return dbData.users.find(u => {
        return Object.entries(condition).every(([k, v]) => u[k] === v);
    }) || null;
}

/** 查找多个用户 */
function findUsers(condition) {
    return dbData.users.filter(u => {
        return Object.entries(condition).every(([k, v]) => u[k] === v);
    });
}

/** 查找任务 */
function findTask(id) {
    return dbData.tasks.find(t => t.id === id) || null;
}

/** 查找多个任务 */
function findTasks(condition) {
    return dbData.tasks.filter(t => {
        return Object.entries(condition).every(([k, v]) => {
            if (Array.isArray(v)) return v.includes(t[k]);
            if (typeof v === 'function') return v(t[k], t);
            return t[k] === v;
        });
    });
}

/** 获取标签 */
function findTags(condition) {
    return dbData.task_tags.filter(t => {
        return Object.entries(condition).every(([k, v]) => t[k] === v);
    });
}

/** 统计数量 */
function count(collection, condition = {}) {
    const arr = dbData[collection];
    if (!arr) return 0;
    return arr.filter(item => {
        return Object.entries(condition).every(([k, v]) => item[k] === v);
    }).length;
}

/**
 * 数据库迁移：确保旧版本数据有新字段
 */
function migrateDatabase() {
    let changed = false;
    
    // 迁移 tasks 表的新字段
    const newTaskFields = [
        { name: 'goal', def: '' },
        { name: 'background', def: '' },
        { name: 'requirements', def: '' },
        { name: 'deliverables', def: '[]' },
        { name: 'attachments', def: '[]' }
    ];
    
    dbData.tasks.forEach(task => {
        newTaskFields.forEach(field => {
            if (task[field.name] === undefined) {
                task[field.name] = field.def;
                changed = true;
            }
        });
    });
    
    // 迁移 task_tags 的 scope 字段
    dbData.task_tags.forEach(tag => {
        if (tag.scope === undefined) {
            tag.scope = 'private';
            changed = true;
        }
    });
    
    // 确保 _meta 存在
    if (!dbData._meta) {
        dbData._meta = { version: 2 };
        changed = true;
    }
    
    if (changed) {
        saveDB();
        console.log('数据库迁移完成');
    }
}

/**
 * 初始化预设数据
 */
function seedDefaultData() {
    // 创建管理员
    if (!findUser({ role: 'admin' })) {
        dbData.users.push({
            id: uuidv4(),
            username: 'cccyt2026',
            password: bcrypt.hashSync('cccyt2026', 10),
            nickname: '系统管理员',
            role: 'admin',
            mentor_id: null,
            avatar: '',
            created_at: new Date().toISOString()
        });
        console.log('已创建默认管理员账号: cccyt2026 / cccyt2026');
    }

    // 创建默认导师账号
    if (!findUser({ role: 'mentor' })) {
        dbData.users.push({
            id: uuidv4(),
            username: 'mentor',
            password: bcrypt.hashSync('mentor123', 10),
            nickname: '张导师',
            role: 'mentor',
            mentor_id: null,
            avatar: '',
            created_at: new Date().toISOString()
        });
        console.log('已创建默认导师账号: mentor / mentor123');
    }

    // 创建默认学员账号（关联到导师）
    const defaultMentor = findUser({ role: 'mentor' });
    if (defaultMentor && !findUser({ role: 'student' })) {
        dbData.users.push({
            id: uuidv4(),
            username: 'student',
            password: bcrypt.hashSync('student123', 10),
            nickname: '学员小王',
            role: 'student',
            mentor_id: defaultMentor.id,  // 自动关联到默认导师
            avatar: '',
            created_at: new Date().toISOString()
        });
        console.log('已创建默认学员账号: student / student123 (导师: ' + defaultMentor.nickname + ')');
    }

    // 初始化预设标签
    if (dbData.task_tags.filter(t => t.is_preset === 1).length === 0) {
        const tags = [
            // 技术方向
            { name: 'Agent后训练', color: '#8b5cf6', cat: 'tech' },
            { name: 'RL框架', color: '#06b6d4', cat: 'tech' },
            { name: '上下文优化', color: '#10b981', cat: 'tech' },
            { name: '数据智能体', color: '#f59e0b', cat: 'tech' },
            { name: 'AI Function', color: '#ef4444', cat: 'tech' },
            { name: 'Agent平台', color: '#ec4899', cat: 'tech' },
            { name: '模型评估', color: '#6366f1', cat: 'tech' },
            { name: 'Prompt工程', color: '#14b8a6', cat: 'tech' },
            { name: '其他', color: '#94a3b8', cat: 'tech' },
            // 任务类型
            { name: '算法研究', color: '#8b5cf6', cat: 'type' },
            { name: '平台研发', color: '#06b6d4', cat: 'type' },
            { name: '应用开发', color: '#10b981', cat: 'type' },
            { name: '数据分析', color: '#f59e0b', cat: 'type' },
            { name: '技术文档', color: '#ef4444', cat: 'type' },
            { name: '实验复现', color: '#ec4899', cat: 'type' },
            { name: 'Bug修复', color: '#f97316', cat: 'type' },
            { name: '代码Review', color: '#6366f1', cat: 'type' },
            { name: '其他', color: '#94a3b8', cat: 'type' },
            // 难度
            { name: 'L1', color: '#22c55e', cat: 'difficulty' },
            { name: 'L2', color: '#f59e0b', cat: 'difficulty' },
            { name: 'L3', color: '#ef4444', cat: 'difficulty' },
            // 辅助标签
            { name: 'T0-紧急', color: '#ef4444', cat: 'auxiliary' },
            { name: 'T1-高优', color: '#f97316', cat: 'auxiliary' },
            { name: 'T2-普通', color: '#eab308', cat: 'auxiliary' },
            { name: 'T3-低优', color: '#22c55e', cat: 'auxiliary' },
            { name: '长期项目', color: '#6366f1', cat: 'auxiliary' },
            { name: '可并行', color: '#14b8a6', cat: 'auxiliary' }
        ];

        tags.forEach(t => {
            dbData.task_tags.push({
                id: uuidv4(),
                name: t.name,
                color: t.color,
                category: t.cat,
                is_preset: 1,
                creator_id: null,
                scope: 'public',
                created_at: new Date().toISOString()
            });
        });
        console.log(`已初始化 ${tags.length} 个预设标签`);
    }
}


/**
 * ==================== 认证中间件 ====================
 */
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: '未提供认证令牌' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: '令牌无效或已过期' });
        req.user = user;
        next();
    });
}


/**
 * ==================== 工具函数 ====================
 */

function getVisibleTasks(user, filters = {}) {
    let tasks = dbData.tasks.map(t => ({
        ...t,
        publisher_name: findUser({ id: t.publisher_id })?.nickname || '',
        claimed_by_name: t.claimed_by ? (findUser({ id: t.claimed_by })?.nickname || '') : undefined
    }));

    // 数据隔离逻辑
    tasks = tasks.filter(t => {
        if (user.role === 'mentor') {
            return t.publisher_id === user.id ||
                   JSON.parse(t.assignee_ids || '[]').includes(user.id) ||
                   t.is_public === 1;
        } else if (user.role === 'student') {
            const assignees = JSON.parse(t.assignee_ids || '[]');
            return assignees.includes(user.id) || (t.is_public === 1 && t.claimed_by === user.id);
        }
        return true; // admin 可以看到所有
    });

    if (filters.status) {
        tasks = tasks.filter(t => t.status === filters.status);
    }

    if (filters.is_public !== undefined) {
        tasks = tasks.filter(t => t.is_public === (filters.is_public ? 1 : 0));
    }

    tasks.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return tasks;
}

function hasCircularDependency(taskId, prerequisiteId) {
    const visited = new Set();
    const stack = [prerequisiteId];

    while (stack.length > 0) {
        const current = stack.pop();
        if (current === taskId) return true;
        if (visited.has(current)) continue;
        visited.add(current);

        const prereqs = dbData.task_dependencies
            .filter(d => d.task_id === current)
            .map(d => d.prerequisite_id);
        prereqs.forEach(p => stack.push(p));
    }
    return false;
}

function getCountdownInfo(deadline) {
    if (!deadline) return { text: '无截止时间', status: 'none', remainingHours: null };

    const now = new Date();
    const end = new Date(deadline);
    const diff = end - now;

    if (diff <= 0) {
        const expiredHours = Math.abs(Math.floor(diff / (1000 * 60 * 60)));
        const expiredDays = Math.floor(expiredHours / 24);
        let text = expiredDays > 0 ? `已逾期 ${expiredDays} 天` : `已逾期 ${expiredHours} 小时`;
        return { text, status: 'expired', remainingHours: -expiredHours };
    }

    const remainingHours = Math.floor(diff / (1000 * 60 * 60));
    const remainingDays = Math.floor(remainingHours / 24);
    const remainingMinutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

    let text, status = 'normal';

    if (remainingDays > 0) text = `剩余 ${remainingDays} 天 ${remainingHours % 24} 小时`;
    else if (remainingHours >= 2) text = `剩余 ${remainingHours} 小时 ${remainingMinutes} 分钟`;
    else if (remainingHours > 0) { text = `剩余 ${remainingHours} 小时 ${remainingMinutes} 分钟`; status = 'warning'; }
    else if (remainingMinutes > 0) { text = `剩余 ${remainingMinutes} 分钟`; status = 'danger'; }
    else { text = '即将到期'; status = 'danger'; }

    return { text, status, remainingHours };
}

function getDependencyGraph(taskId) {
    function getPrerequisites(id, depth = 0, visited = new Set()) {
        if (visited.has(id) || depth > 5) return [];
        visited.add(id);
        return dbData.task_dependencies
            .filter(d => d.task_id === id)
            .map(dep => {
                const t = findTask(dep.prerequisite_id);
                return t ? {
                    ...dep,
                    title: t.title,
                    status: t.status,
                    publisher_name: findUser({ id: t.publisher_id })?.nickname || '',
                    depth,
                    children: getPrerequisites(dep.prerequisite_id, depth + 1, new Set(visited))
                } : null;
            })
            .filter(Boolean);
    }

    function getDependents(id, depth = 0, visited = new Set()) {
        if (visited.has(id) || depth > 5) return [];
        visited.add(id);
        return dbData.task_dependencies
            .filter(d => d.prerequisite_id === id)
            .map(dep => {
                const t = findTask(dep.task_id);
                return t ? {
                    dependent_id: dep.task_id,
                    title: t.title,
                    status: t.status,
                    publisher_name: findUser({ id: t.publisher_id })?.nickname || '',
                    depth,
                    children: getDependents(dep.task_id, depth + 1, new Set(visited))
                } : null;
            })
            .filter(Boolean);
    }

    return {
        current: findTask(taskId),
        prerequisites: getPrerequisites(taskId),
        dependents: getDependents(taskId)
    };
}

function parseCSV(csvText) {
    const lines = csvText.split('\n').filter(l => l.trim());
    if (lines.length < 2) return { headers: [], rows: [], error: 'CSV至少需要标题行和数据行' };
    
    function parseRow(line) {
        const result = [];
        let current = '';
        let inQuotes = false;
        
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                if (inQuotes && line[i+1] === '"') {
                    current += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (char === ',' && !inQuotes) {
                result.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current.trim());
        return result;
    }
    
    const headers = parseRow(lines[0]).map(h => h.replace(/^\ufeff/, '').trim());
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const values = parseRow(lines[i]);
        if (values.some(v => v)) {
            const row = {};
            headers.forEach((h, idx) => { row[h] = values[idx] || ''; });
            rows.push(row);
        }
    }
    
    return { headers, rows, error: null };
}


/**
 * ==================== API路由定义 ====================
 */

// -------------------- 认证API --------------------
app.post('/api/auth/login', (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) return res.status(400).json({ error: '请输入用户名和密码' });

        const user = findUser({ username });
        if (!user || !bcrypt.compareSync(password, user.password)) {
            return res.status(401).json({ error: '用户名或密码错误' });
        }

        const token = jwt.sign(
            { id: user.id, username: user.username, role: user.role, nickname: user.nickname },
            JWT_SECRET, { expiresIn: '7d' }
        );

        res.json({
            token,
            user: { id: user.id, username: user.username, nickname: user.nickname, role: user.role, mentor_id: user.mentor_id }
        });
    } catch (error) { 
        console.error('登录失败:', error);
        res.status(500).json({ error: '登录失败' }); 
    }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
    const user = findUser({ id: req.user.id });
    if (!user) return res.status(404).json({ error: '用户不存在' });
    const { password, ...safeUser } = user;
    res.json(safeUser);
});

// -------------------- 管理员API --------------------
app.get('/api/admin/stats', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    res.json({
        totalMentors: count('users', { role: 'mentor' }),
        totalStudents: count('users', { role: 'student' }),
        totalTasks: dbData.tasks.length,
        inProgressTasks: count('tasks', s => ['pending', 'in_progress'].includes(s.status)),
        completedTasks: count('tasks', { status: 'completed' })
    });
});

app.get('/api/admin/mentors', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const mentors = findUsers({ role: 'mentor' }).map(m => ({
        id: m.id, username: m.username, nickname: m.nickname, avatar: m.avatar, created_at: m.created_at,
        student_count: count('users', { role: 'student', mentor_id: m.id }),
        task_count: count('tasks', { publisher_id: m.id })
    }));
    res.json(mentors.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
});

app.post('/api/admin/mentors', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const { username, password, nickname } = req.body;
    if (!username || !password || !nickname) return res.status(400).json({ error: '请填写完整信息' });
    if (findUser({ username })) return res.status(400).json({ error: '用户名已存在' });
    
    dbData.users.push({
        id: uuidv4(), username, password: bcrypt.hashSync(password, 10), nickname,
        role: 'mentor', mentor_id: null, avatar: '', created_at: new Date().toISOString()
    });
    saveDB();
    res.status(201).json({ message: '导师创建成功' });
});

app.post('/api/admin/mentors/batch-import', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const { csv } = req.body;
    if (!csv) return res.status(400).json({ error: '缺少CSV数据' });
    
    const { headers, rows, error } = parseCSV(csv);
    if (error) return res.status(400).json({ error });
    
    const requiredFields = ['用户名', '密码', '昵称'];
    const missingFields = requiredFields.filter(f => !headers.includes(f));
    if (missingFields.length > 0) return res.status(400).json({ error: `缺少必需列: ${missingFields.join(', ')}` });
    
    let successCount = 0, errors = [];
    
    for (const row of rows) {
        const username = row['用户名']?.trim();
        const password = row['密码']?.trim();
        const nickname = row['昵称']?.trim();
        
        if (!username || !password || !nickname) { errors.push({ row, reason: '必填字段为空' }); continue; }
        if (findUser({ username })) { errors.push({ row, reason: `用户名"${username}"已存在` }); continue; }
        
        dbData.users.push({
            id: uuidv4(), username, password: bcrypt.hashSync(password, 10),
            nickname, role: 'mentor', mentor_id: null, avatar: '', created_at: new Date().toISOString()
        });
        successCount++;
    }
    
    if (successCount > 0) saveDB();
    res.json({ message: `导入完成：成功 ${successCount} 条，失败 ${errors.length} 条`, successCount, errors: errors.slice(0, 10) });
});

/**
 * ==================== 文件上传批量导入（支持Excel/CSV）====================
 * 前端将文件base64编码后发送，后端解码并解析
 */

app.post('/api/admin/batch-import-file', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    
    const { fileData, fileName, importType } = req.body;
    if (!fileData) return res.status(400).json({ error: '缺少文件数据' });
    
    try {
        const buffer = Buffer.from(fileData, 'base64');
        const ext = (fileName || '').split('.').pop().toLowerCase();
        
        let csvText = '';
        if (['xlsx', 'xls'].includes(ext)) {
            csvText = extractTextFromExcelBuffer(buffer);
        } else {
            csvText = detectAndDecode(buffer);
        }
        
        if (!csvText || !csvText.trim()) {
            return res.status(400).json({ error: '无法读取文件内容，文件可能为空或格式不支持' });
        }
        
        console.log(`[文件导入] ${fileName}, ${(buffer.length/1024).toFixed(1)}KB`);
        
        const { headers, rows, error } = parseCSV(csvText);
        if (error) return res.status(400).json({ error });
        
        const isMentor = importType === 'mentor';
        const requiredFields = ['用户名', '密码', '昵称'];
        const missingFields = requiredFields.filter(f => !headers.includes(f));
        if (missingFields.length > 0) return res.status(400).json({ error: `缺少必需列: ${missingFields.join(', ')}` });
        
        let successCount = 0, errors = [];
        for (const row of rows) {
            const username = row['用户名']?.trim();
            const password = row['密码']?.trim();
            const nickname = row['昵称']?.trim();
            
            if (!username || !password || !nickname) { errors.push({ row, reason: '必填字段为空' }); continue; }
            if (findUser({ username })) { errors.push({ row, reason: `用户名"${username}"已存在` }); continue; }
            
            let mentorId = null;
            if (!isMentor) {
                const mentorUsername = row['导师用户名']?.trim() || '';
                if (mentorUsername) {
                    const mentor = findUser({ username: mentorUsername, role: 'mentor' });
                    if (mentor) mentorId = mentor.id;
                }
            }
            
            dbData.users.push({
                id: uuidv4(), username, password: bcrypt.hashSync(password, 10),
                nickname, role: isMentor ? 'mentor' : 'student',
                mentor_id: isMentor ? null : mentorId,
                avatar: '', created_at: new Date().toISOString()
            });
            successCount++;
        }
        
        if (successCount > 0) saveDB();
        res.json({ message: `✅ 导入完成：成功 ${successCount} 条，失败 ${errors.length} 条`, successCount, errors: errors.slice(0, 10), preview: csvText.substring(0, 300) });
    } catch(e) {
        console.error('文件导入失败:', e);
        res.status(500).json({ error: '文件解析失败: ' + e.message });
    }
});

/** Excel (.xlsx ZIP格式) 文本提取 */
function extractTextFromExcelBuffer(buffer) {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4B) return extractFromXLS(buffer);
    
    try {
        const entries = parseSimpleZip(buffer);
        const ssXml = entries['xl/sharedStrings.xml'];
        const sheetXml = entries['xl/worksheets/sheet1.xml'];
        if (!sheetXml) return '';
        
        // 提取共享字符串
        const ss = [];
        if (ssXml) {
            for (const m of ssXml.match(/<t[^>]*>([^<]*)<\/t>/g) || []) {
                ss.push(m.replace(/<t[^>]*>|<\/t>/g, ''));
            }
        }
        
        const rows = [];
        for (const rowMatch of sheetXml.match(/<row[^>]*>([\s\S]*?)<\/row>/g) || []) {
            const cells = [];
            for (const cellMatch of rowMatch.match(/<c[^>]*>([\s\S]*?)<\/c>/g) || []) {
                let v = '';
                const t = cellMatch.match(/<t[^>]*>([^<]*)<\/t>/);
                if (t && t[1]) v = t[1];
                else {
                    const vm = cellMatch.match(/<v>([^<]*)<\/v>/);
                    if (vm) v = ss[parseInt(vm[1])] || vm[1];
                }
                cells.push(v.trim());
            }
            if (cells.some(c => c)) rows.push(cells.join(','));
        }
        return rows.join('\n');
    } catch(e) { return ''; }
}

/** 简易 ZIP 解析器 */
function parseSimpleZip(buf) {
    const e = {};
    let off = buf.length - 22;
    while (off >= 0 && !(buf[off]===0x50&&buf[off+1]===0x4B&&buf[off+2]===0x05&&buf[off+3]===0x06)) off--;
    if (off < 0) return e;
    const cdOff = buf.readUInt32LE(off + 16), cdSz = buf.readUInt32LE(off + 12);
    let p = cdOff;
    while (p < cdOff + cdSz) {
        if (buf[p]===0x50&&buf[p+1]===0x4B&&buf[p+2]===0x01&&buf[p+3]===0x02) {
            const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30);
            const cl = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
            const cm = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), usz = buf.readUInt32LE(p + 24);
            const name = buf.toString('utf8', p + 46, p + 46 + nl);
            let dp = lho + 30 + nl + el;
            if (cm === 0) e[name] = buf.toString('utf8', dp, dp + usz);
            else if (cm === 8) try { e[name] = require('zlib').inflateRawSync(buf.subarray(dp, dp + csz)).toString('utf8'); } catch(err) {}
            p += 46 + nl + el + cl;
        } else break;
    }
    return e;
}

/** 简易 XLS (OLE2) 文本提取 */
function extractFromXLS(buf) {
    try {
        const parts = [];
        for (let i = 0; i < buf.length - 6; i++) {
            const rt = buf.readUInt16LE(i), rl = buf.readUInt16LE(i + 2);
            if ((rt===0x00FD||rt===0x01FC) && rl > 0 && rl < 32768) {
                const d = buf.subarray(i + 4, Math.min(i + 4 + rl, buf.length));
                const txt = decodeBIFFString(d); if (txt) parts.push(txt);
            }
        }
        return parts.join('\n') || '';
    } catch(e) { return ''; }
}
function decodeBIFFString(b) {
    if (!b || b.length < 3) return null;
    try {
        const u = (b[0] & 0x01) !== 0; let cc = b.readUInt16LE(0) >> 1;
        if (!cc) cc = b.readUInt16LE(0); if (cc > 500) return null;
        if (u) { let r=''; for(let j=3;j<Math.min(3+cc*2,b.length);j+=2) r+=String.fromCharCode(b[j]|(b[j+1]<<8)); return r; }
        return b.toString('ascii', 3, Math.min(3+cc, b.length));
    } catch(e) { return null; }
}

/** 检测并解码 CSV/TXT（自动 UTF-8 / GBK） */
function detectAndDecode(buf) {
    if (buf[0]===0xEF&&buf[1]===0xBB&&buf[2]===0xBF) return buf.toString('utf8', 3);
    if (isValidUTF8(buf)) return buf.toString('utf8');
    return convertGBKtoUTF8(buf);
}

function isValidUTF8(b) { let i=0; while(i<b.length){if(b[i]<0x80){i++;continue;}if(b[i]<0xC0||b[i]>0xFD)return false;const eb=b[i]<0xE0?2:(b[i]<0xF0?3:(b[i]<0xF8?4:5));i++;for(let j=1;j<eb;j++,i++)if(i>=b.length||(b[i]&0xC0)!==0x80)return false;}return true; }

function convertGBKtoUTF8(b){const r=[];let i=0;while(i<b.length){const bt=b[i];if(bt<0x80){r.push(String.fromCharCode(bt));i++}else if(bt>=0x81&&bt<=0xFE&&i+1<b.length){r.push(String.fromCharCode((bt<<8)|b[++i]));}else{r.push('?');i++;}}return r.join('');}

app.get('/api/admin/students', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const students = findUsers({ role: 'student' }).map(s => ({
        ...s,
        mentor_name: s.mentor_id ? findUser({ id: s.mentor_id })?.nickname || '' : '',
        completion_rate: (() => {
            const related = dbData.tasks.filter(t => JSON.parse(t.assignee_ids || '[]').includes(s.id));
            return related.length > 0 ? ((related.filter(t => t.status === 'completed').length / related.length) * 100).toFixed(1) : 0;
        })(),
        expired_count: dbData.tasks.filter(t => JSON.parse(t.assignee_ids || '[]').includes(s.id) && t.status === 'expired').length
    }));
    res.json(students.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
});

app.post('/api/admin/students', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const { username, password, nickname, mentor_id } = req.body;
    if (!username || !password || !nickname) return res.status(400).json({ error: '请填写完整信息' });
    if (findUser({ username })) return res.status(400).json({ error: '用户名已存在' });
    if (mentor_id && !findUser({ id: mentor_id, role: 'mentor' })) return res.status(400).json({ error: '指定的导师不存在' });
    
    dbData.users.push({
        id: uuidv4(), username, password: bcrypt.hashSync(password, 10),
        nickname, role: 'student', mentor_id: mentor_id || null, avatar: '', created_at: new Date().toISOString()
    });
    saveDB();
    res.status(201).json({ message: '学员创建成功' });
});

app.post('/api/admin/students/batch-import', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const { csv } = req.body;
    if (!csv) return res.status(400).json({ error: '缺少CSV数据' });
    
    const { headers, rows, error } = parseCSV(csv);
    if (error) return res.status(400).json({ error });
    
    const requiredFields = ['用户名', '密码', '昵称'];
    const missingFields = requiredFields.filter(f => !headers.includes(f));
    if (missingFields.length > 0) return res.status(400).json({ error: `缺少必需列: ${missingFields.join(', ')}` });
    
    let successCount = 0, errors = [];
    
    for (const row of rows) {
        const username = row['用户名']?.trim();
        const password = row['密码']?.trim();
        const nickname = row['昵称']?.trim();
        const mentorUsername = row['导师用户名']?.trim() || '';
        
        if (!username || !password || !nickname) { errors.push({ row, reason: '必填字段为空' }); continue; }
        if (findUser({ username })) { errors.push({ row, reason: `用户名"${username}"已存在` }); continue; }
        
        let mentorId = null;
        if (mentorUsername) {
            const mentor = findUser({ username: mentorUsername, role: 'mentor' });
            if (mentor) mentorId = mentor.id;
        }
        
        dbData.users.push({
            id: uuidv4(), username, password: bcrypt.hashSync(password, 10),
            nickname, role: 'student', mentor_id: mentorId, avatar: '', created_at: new Date().toISOString()
        });
        successCount++;
    }
    
    if (successCount > 0) saveDB();
    res.json({ message: `导入完成：成功 ${successCount} 条，失败 ${errors.length} 条`, successCount, errors: errors.slice(0, 10) });
});

app.put('/api/admin/students/:id/mentor', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const student = findUser({ id: req.params.id, role: 'student' });
    if (!student) return res.status(404).json({ error: '学员不存在' });
    const { mentor_id } = req.body;
    if (mentor_id && !findUser({ id: mentor_id, role: 'mentor' })) return res.status(400).json({ error: '指定的导师不存在' });
    student.mentor_id = mentor_id || null;
    saveDB();
    res.json({ message: '导师分配更新成功' });
});

app.delete('/api/users/:id', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: '无权限访问' });
    const { id } = req.params;
    if (id === req.user.id) return res.status(400).json({ error: '不能删除自己的账号' });
    
    const relatedTasks = dbData.tasks.filter(t =>
        t.publisher_id === id || JSON.parse(t.assignee_ids || '[]').includes(id)
    );
    if (relatedTasks.length > 0) return res.status(400).json({ error: `该用户还有 ${relatedTasks.length} 个关联任务，无法删除` });
    
    dbData.users = dbData.users.filter(u => u.id !== id);
    saveDB();
    res.json({ message: '删除成功' });
});

// -------------------- 任务API --------------------
app.post('/api/tasks', authenticateToken, (req, res) => {
    try {
        console.log('[DEBUG-POST-TASKS] User:', req.user?.role, req.user?.username);
        console.log('[DEBUG-POST-TASKS] Body keys:', Object.keys(req.body || {}));
        console.log('[DEBUG-POST-TASKS] Body:', JSON.stringify(req.body)?.substring(0, 500));

        if (!['admin', 'mentor'].includes(req.user.role))
            return res.status(403).json({ error: '只有导师和管理员可以发布任务' });
        
        const {
            title, goal = '', background = '', requirements = '', deliverables = [],
            assignee_ids = [], deadline, tags = [], prerequisites = [],
            is_public = false, description = '', attachments = []
        } = req.body;

        // 类型安全：确保字段是正确的类型（防止multipart解析器导致的类型异常）
        const safeTitle = String(title || '').trim();
        
        console.log('[DEBUG] title raw:', typeof title, JSON.stringify(title));
        console.log('[DEBUG] safeTitle:', JSON.stringify(safeTitle));

        if (!safeTitle) return res.status(400).json({ error: '任务名称不能为空' });

        const now = new Date().toISOString();
        const taskId = uuidv4();

        let finalAssignees = assignee_ids;
        if (req.user.role === 'mentor' && assignee_ids.length > 0) {
            finalAssignees = assignee_ids.filter(aid =>
                !!findUser({ id: aid, role: 'student', mentor_id: req.user.id })
            );
        }

        const processedAttachments = Array.isArray(attachments) ? attachments : [];

        const newTask = {
            id: taskId,
            title: safeTitle, description, goal, background, requirements,
            deliverables: JSON.stringify(deliverables),
            publisher_id: req.user.id,
            assignee_ids: JSON.stringify(finalAssignees),
            deadline: deadline || null,
            tags: JSON.stringify(tags),
            is_public: is_public ? 1 : 0,
            attachments: JSON.stringify(processedAttachments),
            status: 'pending',
            claimed_by: null, claim_time: null, reject_reason: null,
            completed_at: null, created_at: now, updated_at: now
        };

        dbData.tasks.push(newTask);

        // 前置任务依赖关系
        if (prerequisites?.length > 0) {
            prerequisites.forEach(preId => {
                if (preId !== taskId && !hasCircularDependency(taskId, preId)) {
                    dbData.task_dependencies.push({
                        id: uuidv4(), task_id: taskId, prerequisite_id: preId, created_at: now
                    });
                }
            });
        }

        // 活动记录
        dbData.task_activities.push({
            id: uuidv4(), task_id: taskId, user_id: req.user.id,
            action: 'create', detail: JSON.stringify({ title: safeTitle, assignees: finalAssignees.length, isPublic: is_public }),
            created_at: now
        });

        saveDB();

        const responseTask = { ...newTask, publisher_name: req.user.nickname };
        res.status(201).json(responseTask);
    } catch (error) {
        const errDetail = '创建任务失败: ' + error.message + '\n' + error.stack + '\nBody: ' + JSON.stringify(req.body)?.substring(0, 500) + '\nUser: ' + JSON.stringify(req.user);
        console.error(errDetail);
        try { fs.writeFileSync(path.join(__dirname, '_task_err.log'), new Date().toISOString() + '\n' + errDetail + '\n\n', { flag: 'a' }); } catch(e2) {}
        res.status(500).json({ error: '创建任务失败: ' + error.message });
    }
});

app.get('/api/tasks', authenticateToken, (req, res) => {
    try {
        const { status, is_public, tag } = req.query;
        const filters = {};
        if (status) filters.status = status;
        if (is_public !== undefined) filters.is_public = is_public === 'true';

        let tasks = getVisibleTasks(req.user, filters);

        if (tag) tasks = tasks.filter(t => JSON.parse(t.tags || '[]').includes(tag));

        tasks = tasks.map(task => ({
            ...task,
            publisher_name: findUser({ id: task.publisher_id })?.nickname || '',
            claimed_by_name: task.claimed_by ? (findUser({ id: task.claimed_by })?.nickname || '') : undefined,
            countdown: getCountdownInfo(task.deadline),
            assignee_ids: JSON.parse(task.assignee_ids || '[]'),
            tags: JSON.parse(task.tags || '[]'),
            attachments: JSON.parse(task.attachments || '[]'),
            submission: task.submission || null,
            _checked: false
        }));

        res.json(tasks);
    } catch (error) { res.status(500).json({ error: '获取任务列表失败' }); }
});

app.get('/api/tasks/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    let task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });

    const visibleTasks = getVisibleTasks(req.user);
    if (!visibleTasks.find(t => t.id === id) && req.user.role !== 'admin')
        return res.status(403).json({ error: '无权访问此任务' });

    const prerequisites = dbData.task_dependencies
        .filter(d => d.task_id === id)
        .map(d => {
            const t = findTask(d.prerequisite_id);
            return t ? { ...d, title: t.title, status: t.status, publisher_name: findUser({ id: t.publisher_id })?.nickname || '' } : null;
        })
        .filter(Boolean);

    task = {
        ...task,
        publisher_name: findUser({ id: task.publisher_id })?.nickname || '',
        claimed_by_name: task.claimed_by ? (findUser({ id: task.claimed_by })?.nickname || '') : undefined,
        countdown: getCountdownInfo(task.deadline),
        assignee_ids: JSON.parse(task.assignee_ids || '[]'),
        tags: JSON.parse(task.tags || '[]'),
        attachments: JSON.parse(task.attachments || '[]'),
        deliverables: JSON.parse(task.deliverables || '[]'),
        submission: task.submission || null,  // 提交的材料数据（JSON字符串，前端按需解析）
        prerequisites
    };

    if (task.assignee_ids.length > 0) {
        task.assignees = task.assignee_ids.map(aid => {
            const u = findUser({ id: aid });
            return u ? { id: u.id, nickname: u.nickname, avatar: u.avatar } : null;
        }).filter(Boolean);
    }

    res.json(task);
});

app.put('/api/tasks/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    if (task.publisher_id !== req.user.id && req.user.role !== 'admin')
        return res.status(403).json({ error: '无权编辑此任务' });

    const { title, description, goal, background, requirements, deliverables, assignee_ids, deadline, tags, is_public, status, attachments } = req.body;
    const now = new Date().toISOString();

    if (title?.trim()) task.title = title.trim();
    if (description !== undefined) task.description = description;
    if (goal !== undefined) task.goal = goal;
    if (background !== undefined) task.background = background;
    if (requirements !== undefined) task.requirements = requirements;
    if (deliverables !== undefined) task.deliverables = JSON.stringify(deliverables);
    if (assignee_ids !== undefined) task.assignee_ids = JSON.stringify(assignee_ids);
    if (deadline !== undefined) task.deadline = deadline || null;
    if (tags !== undefined) task.tags = JSON.stringify(tags);
    if (is_public !== undefined) task.is_public = is_public ? 1 : 0;
    if (attachments !== undefined) task.attachments = JSON.stringify(attachments);
    if (status && ['admin','mentor'].includes(req.user.role)) task.status = status;
    task.updated_at = now;

    saveDB();

    const updatedTask = {
        ...task,
        publisher_name: findUser({ id: task.publisher_id })?.nickname || '',
        countdown: getCountdownInfo(task.deadline),
        assignee_ids: JSON.parse(task.assignee_ids||'[]'),
        tags: JSON.parse(task.tags||'[]')
    };
    res.json(updatedTask);
});

app.delete('/api/tasks/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    if (task.publisher_id !== req.user.id && req.user.role !== 'admin')
        return res.status(403).json({ error: '无权删除此任务' });
    if (['completed', 'review'].includes(task.status))
        return res.status(400).json({ error: '不能删除已完成或正在审核的任务' });
    
    dbData.tasks = dbData.tasks.filter(t => t.id !== id);
    dbData.task_dependencies = dbData.task_dependencies.filter(d => d.task_id !== id && d.prerequisite_id !== id);
    saveDB();
    res.json({ message: '删除成功' });
});

app.post('/api/tasks/:id/complete', authenticateToken, (req, res) => {
    const { id } = req.params;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });

    const assignees = JSON.parse(task.assignee_ids || '[]');
    if (!assignees.includes(req.user.id) && task.claimed_by !== req.user.id)
        return res.status(403).json({ error: '此任务未指派给您' });

    const prerequisites = dbData.task_dependencies
        .filter(d => d.task_id === id)
        .map(d => findTask(d.prerequisite_id))
        .filter(Boolean);
    const incompletePrereqs = prerequisites.filter(p => p.status !== 'completed');

    if (incompletePrereqs.length > 0) {
        return res.status(400).json({
            error: '存在未完成的前置任务',
            incomplete_prerequisites: incompletePrereqs.map(p => ({ id: p.id, title: p.title, status: p.status }))
        });
    }

    if (!['pending', 'in_progress', 'returned'].includes(task.status))
        return res.status(400).json({ error: '当前状态不允许提交完成' });

    // 收集提交材料（文本 + 附件文件）
    let submissionText = req.body.submission_text || '';
    let submissionFiles = [];

    // 处理 multipart/form-data 提交的附件
    if (req.files && Array.isArray(req.files)) {
        const uploadsDir = path.join(__dirname, 'uploads');
        if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

        req.files.forEach(file => {
            const fileName = `sub_${Date.now()}_${file.originalname || 'file'}`;
            const filePath = path.join(uploadsDir, fileName);
            fs.writeFileSync(filePath, file.buffer);
            submissionFiles.push({
                originalName: file.originalname || file.name,
                path: fileName,
                size: file.size,
                uploadedAt: new Date().toISOString()
            });
        });
    }

    const now = new Date().toISOString();
    
    // 构建提交记录
    const submission = {
        text: submissionText,
        files: submissionFiles,
        submitted_by: req.user.id,
        submitted_by_name: req.user.nickname || req.user.username,
        submitted_at: now
    };

    task.status = 'review';
    task.submission = JSON.stringify(submission);  // 保存提交数据
    task.updated_at = now;
    dbData.task_activities.push({ id: uuidv4(), task_id: id, user_id: req.user.id, action: 'submit_complete', created_at: now });
    saveDB();
    res.json({ message: '任务已提交审核', newStatus: 'review' });
});

app.post('/api/tasks/:id/approve', authenticateToken, (req, res) => {
    const { id } = req.params;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    if (task.publisher_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: '无权审核此任务' });
    if (task.status !== 'review') return res.status(400).json({ error: '该任务不在待审核状态' });

    const now = new Date().toISOString();
    task.status = 'completed';
    task.completed_at = now;
    task.updated_at = now;
    dbData.task_activities.push({ id: uuidv4(), task_id: id, user_id: req.user.id, action: 'approve', created_at: now });
    saveDB();
    res.json({ message: '任务已通过', newStatus: 'completed' });
});

app.post('/api/tasks/:id/reject', authenticateToken, (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    if (task.publisher_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: '无权操作此任务' });
    if (task.status !== 'review') return res.status(400).json({ error: '该任务不在待审核状态' });
    if (!reason?.trim()) return res.status(400).json({ error: '请填写退回原因' });

    const now = new Date().toISOString();
    task.status = 'returned';
    task.reject_reason = reason.trim();
    task.updated_at = now;
    dbData.task_activities.push({ id: uuidv4(), task_id: id, user_id: req.user.id, action: 'reject', detail: reason.trim(), created_at: now });
    saveDB();
    res.json({ message: '任务已退回', newStatus: 'returned' });
});

app.get('/api/tasks/:id/dependencies', authenticateToken, (req, res) => {
    const graph = getDependencyGraph(req.params.id);
    if (!graph.current) return res.status(404).json({ error: '任务不存在' });
    res.json(graph);
});

app.post('/api/tasks/batch-update', authenticateToken, (req, res) => {
    const { task_ids, action, data } = req.body;
    if (!task_ids || !Array.isArray(task_ids) || task_ids.length === 0)
        return res.status(400).json({ error: '请选择要操作的任务' });
    if (!action) return res.status(400).json({ error: '请指定操作类型' });

    const results = [];
    for (const taskId of task_ids) {
        const task = findTask(taskId);
        if (!task) { results.push({ taskId, success: false, error: '任务不存在' }); continue; }
        if (task.publisher_id !== req.user.id && req.user.role !== 'admin')
            { results.push({ taskId, success: false, error: '无权操作此任务' }); continue; }

        const now = new Date().toISOString();
        if (action === 'extend_deadline' && (data.days || data.hours)) {
            const currentDeadline = task.deadline ? new Date(task.deadline) : new Date();
            currentDeadline.setDate(currentDeadline.getDate() + (data.days || 0));
            currentDeadline.setHours(currentDeadline.getHours() + (data.hours || 0));
            task.deadline = currentDeadline.toISOString();
            task.updated_at = now;
            results.push({ taskId, success: true, newDeadline: currentDeadline.toISOString() });
        } else if (action === 'reassign' && data.assignee_ids) {
            task.assignee_ids = JSON.stringify(data.assignee_ids);
            task.updated_at = now;
            results.push({ taskId, success: true });
        } else {
            results.push({ taskId, success: false, error: '不支持的操作类型' });
        }
    }
    saveDB();
    res.json({ results });
});

// -------------------- 任务广场API --------------------
app.get('/api/marketplace', authenticateToken, (req, res) => {
    const { status = 'available' } = req.query;
    let tasks = dbData.tasks
        .filter(t => t.is_public === 1)  // 所有公开任务（不再排除自己的）
        .map(t => ({
            ...t,
            publisher_name: findUser({ id: t.publisher_id })?.nickname || '',
            claimed_by_name: t.claimed_by ? (findUser({ id: t.claimed_by })?.nickname || '') : undefined
        }));

    if (status === 'available') tasks = tasks.filter(t => !t.claimed_by);
    else if (status === 'claimed') tasks = tasks.filter(t => t.claimed_by);
    tasks.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json(tasks.map(t => ({
        ...t,
        countdown: getCountdownInfo(t.deadline),
        tags: JSON.parse(t.tags||'[]'),
        attachments: JSON.parse(t.attachments||'[]')
    })));
});

app.post('/api/marketplace/:id/claim', authenticateToken, (req, res) => {
    if (!['student', 'mentor'].includes(req.user.role))
        return res.status(403).json({ error: '只有导师和学员可以领取任务' });
    
    const { id } = req.params;
    const task = findTask(id);
    if (!task) return res.status(404).json({ error: '任务不存在' });
    if (!task.is_public) return res.status(400).json({ error: '该任务未公开到任务广场' });
    if (task.claimed_by) return res.status(400).json({ error: '该任务已被领取' });
    if (task.publisher_id === req.user.id) return res.status(400).json({ error: '不能领取自己发布的任务' });

    const now = new Date().toISOString();
    const currentAssignees = JSON.parse(task.assignee_ids || '[]');
    if (!currentAssignees.includes(req.user.id)) currentAssignees.push(req.user.id);

    task.claimed_by = req.user.id;
    task.claim_time = now;
    task.assignee_ids = JSON.stringify(currentAssignees);
    task.status = task.status === 'pending' ? 'in_progress' : task.status;
    task.updated_at = now;
    dbData.task_activities.push({ id: uuidv4(), task_id: id, user_id: req.user.id, action: 'claim', created_at: now });
    saveDB();
    res.json({ message: '领取成功！任务已添加到你的待处理列表中。' });
});

// -------------------- 标签API --------------------
app.get('/api/tags', (req, res) => {
    const { category, userId } = req.query;
    
    if (userId) {
        const baseCondition = category ? { category } : {};
        const tags = dbData.task_tags.filter(t =>
            t.is_preset === 1 || t.creator_id === userId
        );
        let result = category ? tags.filter(t => t.category === category) : tags;
        res.json(result);
    } else {
        let result = dbData.task_tags.filter(t => t.is_preset === 1 || t.scope === 'public');
        if (category) result = result.filter(t => t.category === category);
        res.json(result);
    }
});

app.post('/api/tags', authenticateToken, (req, res) => {
    if (!['admin', 'mentor'].includes(req.user.role)) return res.status(403).json({ error: '无权限' });
    const { name, color, category } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: '标签名称不能为空' });
    if (!category || !['tech','type','difficulty','auxiliary'].includes(category))
        return res.status(400).json({ error: '无效的标签分类' });
    if (dbData.task_tags.some(t => t.name === name.trim() && t.creator_id === req.user.id))
        return res.status(400).json({ error: '同名标签已存在' });

    dbData.task_tags.push({
        id: uuidv4(), name: name.trim(), color: color||'#6366f1', category,
        is_preset: 0, scope: 'private', creator_id: req.user.id, created_at: new Date().toISOString()
    });
    saveDB();
    res.status(201).json({ message: '创建成功', note: '需刷新页面后生效' });
});

app.put('/api/tags/:id', authenticateToken, (req, res) => {
    const tag = dbData.task_tags.find(t => t.id === req.params.id);
    if (!tag) return res.status(404).json({ error: '不存在' });
    if (tag.is_preset && req.user.role!=='admin') return res.status(403).json({ error: '预设标签不可修改' });
    if (!tag.is_preset && tag.creator_id!==req.user.id && req.user.role!=='admin')
        return res.status(403).json({ error: '无权编辑此标签' });
    tag.name = req.body.name || tag.name;
    tag.color = req.body.color || tag.color;
    saveDB();
    res.json({ message: '更新成功', note: '需刷新页面后生效' });
});

app.delete('/api/tags/:id', authenticateToken, (req, res) => {
    const idx = dbData.task_tags.findIndex(t => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: '不存在' });
    const tag = dbData.task_tags[idx];
    if (tag.is_preset) return res.status(403).json({ error: '预设标签不可删除' });
    if (tag.creator_id!==req.user.id && req.user.role!=='admin')
        return res.status(403).json({ error: '无权删除此标签' });
    dbData.task_tags.splice(idx, 1);
    saveDB();
    res.json({ message: '删除成功', note: '需刷新页面后生效' });
});

// -------------------- 导师API --------------------
app.get('/api/mentor/students', authenticateToken, (req, res) => {
    if (!['mentor','admin'].includes(req.user.role)) return res.status(403).json({ error: '无权限' });
    const students = findUsers({ role: 'student', mentor_id: req.user.id }).map(s => {
        const sTasks = dbData.tasks.filter(t => JSON.parse(t.assignee_ids || '[]').includes(s.id));
        return {
            ...s,
            progress: {
                total: sTasks.length,
                completed: sTasks.filter(t => t.status === 'completed').length,
                reviewing: sTasks.filter(t => t.status === 'review').length,
                expired: sTasks.filter(t => t.status === 'expired').length,
                percentage: sTasks.length > 0 ? ((sTasks.filter(t => t.status === 'completed').length / sTasks.length) * 100).toFixed(1) : 0
            }
        };
    });
    students.sort((a, b) => a.nickname.localeCompare(b.nickname, 'zh'));
    res.json(students);
});

// -------------------- 学员API --------------------
app.get('/api/student/dashboard', authenticateToken, (req, res) => {
    if (req.user.role !== 'student') return res.status(403).json({ error: '无权限' });
    const allTasks = dbData.tasks.filter(t =>
        JSON.parse(t.assignee_ids || '[]').includes(req.user.id) ||
        (t.is_public === 1 && t.claimed_by === req.user.id)
    );
    allTasks.sort((a, b) => a.deadline && b.deadline ? new Date(a.deadline) - new Date(b.deadline) : 0);

    const stats = { pending: 0, completed: 0, expired: 0, nearDeadline: 0, returned: 0 };
    const now = new Date();

    allTasks.forEach(task => {
        if (task.deadline) {
            const hoursLeft = (new Date(task.deadline) - now) / (1000*60*60);
            if (hoursLeft < 0 && task.status !== 'completed') stats.expired++;
            else if (hoursLeft > 0 && hoursLeft <= 2 && task.status !== 'completed') stats.nearDeadline++;
        }
        switch (task.status) {
            case 'pending': case 'in_progress': stats.pending++; break;
            case 'completed': stats.completed++; break;
            case 'expired': stats.expired++; break;
            case 'returned': stats.returned++; stats.pending++; break;
        }
    });

    // 周历数据
    const weekData = [];
    const today = new Date();
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay() + 1);
    const dayNames = ['周一','周二','周三','周四','周五','周六','周日'];

    for (let i = 0; i < 7; i++) {
        const date = new Date(startOfWeek);
        date.setDate(startOfWeek.getDate() + i);
        const dateStr = date.toISOString().split('T')[0];
        const dayTasks = allTasks
            .filter(t => t.deadline && new Date(t.deadline).toDateString() === date.toDateString() && t.status !== 'completed')
            .map(t => ({
                id: t.id,
                title: t.title.substring(0,20)+(t.title.length>20?'...':''),
                status: t.status,
                time: t.deadline ? new Date(t.deadline).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : ''
            }));
        weekData.push({
            date: dateStr,
            dayName: dayNames[i],
            isToday: date.toDateString()===today.toDateString(),
            tasks: dayTasks,
            fullDate: `${date.getMonth()+1}/${date.getDate()}`
        });
    }

    res.json({
        stats, weekData,
        recentTasks: allTasks.slice(0, 5).map(t => ({...t, countdown: getCountdownInfo(t.deadline)}))
    });
});

// -------------------- SPA Fallback (必须在所有 API 路由之后) --------------------
app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: '接口不存在', path: req.originalUrl });
    }
    res.sendFile(path.join(STATIC_DIR, 'index.html'));
});

// -------------------- 全局错误处理 --------------------
app.use((err, req, res, next) => {
    console.error(`\n🔴 [${new Date().toLocaleString()}] 服务器内部错误!`);
    console.error(`   方法: ${req.method}`);
    console.error(`   路径: ${req.originalUrl}`);
    console.error(`   错误: ${err.message || err}`);
    if (err.stack) console.error(`   堆栈:\n${err.stack}\n`);
    res.status(500).json({ error: '服务器内部错误', detail: err.message, path: req.originalUrl });
});


/**
 * ==================== 启动服务器 ====================
 */

try {
    initDatabase();
    migrateDatabase();
    
    app.listen(PORT, HOST, () => {
        console.log('');
        console.log('='.repeat(50));
        console.log('  AICamp Minitask空间 - 独立版 v2');
        console.log('  使用 JSON 文件存储（兼容所有 Node.js 版本）');
        console.log('='.repeat(50));
        console.log(`  地址: http://localhost:${PORT}`);
        console.log('  管理员账号: cccyt2026 / cccyt2026');
        console.log('  数据文件: ' + DATA_FILE);
        console.log('='.repeat(50));
        console.log('');
        console.log('按 Ctrl+C 可停止服务器');
    });
} catch(err) {
    console.error('启动失败:', err.message);
    process.exit(1);
}
