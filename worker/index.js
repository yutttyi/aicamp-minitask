/**
 * AICamp Minitask空间 - Cloudflare Workers 全栈后端
 * 
 * 部署架构：
 * - Workers: 无服务器 API (免费 10万请求/天)
 * - D1: SQLite 数据库 (免费 5GB)
 * - R2: 文件对象存储 (免费 10GB，用于附件上传)
 * 
 * 使用方式:
 *   npx wrangler dev          # 本地开发
 *   npx wrangler deploy       # 部署到 Cloudflare
 */

// ==================== 工具函数 ====================

/** 安全JSON解析 */
function safeJSONParse(val, fallback) {
    fallback = fallback !== undefined ? fallback : null;
    if (!val) return fallback;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch(e) { return val; }
    }
    return val;
}

function jsonResponse(res, status, data) {
    res.status = status;
    res.headers.set('Content-Type', 'application/json; charset=utf-8');
    res.headers.set('Access-Control-Allow-Origin', '*');
    res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return new Response(JSON.stringify(data), {
        status,
        headers: res.headers
    });
}

function jsonError(res, status, message) {
    return jsonResponse(res, status, { error: message });
}

function uuid() {
    return crypto.randomUUID();
}

async function hashPassword(password) {
    // Workers 中使用 Web Crypto 的 SHA-256 + 简单哈希（生产环境应使用 bcrypt）
    const encoder = new TextEncoder();
    const data = encoder.encode(password + '_aicamp_salt_2026');
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function comparePassword(password, hashed) {
    const inputHash = await hashPassword(password);
    return inputHash === hashed;
}

async function signJWT(payload, secret) {
    // 简易 JWT 实现（Workers 兼容）
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload_b64 = btoa(JSON.stringify({ ...payload, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000) + 7*24*3600 }));
    const signature = await hmacSHA256(`${header}.${payload_b64}`, secret);
    return `${header}.${payload_b64}.${signature}`;
}

async function verifyJWT(token, secret) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const [headerB64, payloadB64, signature] = parts;
        const expectedSig = await hmacSHA256(`${headerB64}.${payloadB64}`, secret);
        if (signature !== expectedSig) return null;
        const payload = JSON.parse(atob(payloadB64));
        if (payload.exp < Math.floor(Date.now()/1000)) return null;
        return payload;
    } catch(e) {
        return null;
    }
}

async function hmacSHA256(message, secret) {
    const key = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(secret),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ==================== D1 查询工具 ====================

async function queryOne(env, sql, params = []) {
    const result = await env.DB.prepare(sql).bind(...params).first();
    return result || null;
}

async function queryAll(env, sql, params = []) {
    const result = await env.DB.prepare(sql).bind(...params).all();
    return result.results || [];
}

async function run(env, sql, params = []) {
    await env.DB.prepare(sql).bind(...params).run();
}

// ==================== 认证中间件 ====================

async function authenticate(req, env) {
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.split(' ')[1];
    if (!token) return null;
    return verifyJWT(token, env.JWT_SECRET || 'aicamp-minitask-cf-deploy-2026');
}

// ==================== 工具业务函数 ====================

async function findUser(env, condition) {
    let where = [], params = [];
    Object.entries(condition).forEach(([k, v]) => {
        where.push(`${k} = ?`);
        params.push(v);
    });
    return queryOne(env, `SELECT * FROM users WHERE ${where.join(' AND ')}`, params);
}

async function findTask(env, id) {
    return queryOne(env, 'SELECT * FROM tasks WHERE id = ?', [id]);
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

async function getVisibleTasks(env, user, filters = {}) {
    let sql = `
        SELECT t.*,
               (SELECT nickname FROM users WHERE id=t.publisher_id) as publisher_name,
               CASE WHEN t.claimed_by IS NOT NULL THEN (
                   SELECT nickname FROM users WHERE id=t.claimed_by
               ) END as claimed_by_name
        FROM tasks t
        WHERE 1=1
    `;
    const params = [];

    if (user.role === 'mentor') {
        sql += ` AND (t.publisher_id = ? OR t.assignee_ids LIKE ? OR t.is_public = 1)`;
        params.push(user.id, `"${user.id}"%`);
    } else if (user.role === 'student') {
        sql += ` AND (t.assignee_ids LIKE ? OR (t.is_public = 1 AND t.claimed_by = ?))`;
        params.push(`%"${user.id}"%`, user.id);
    }

    if (filters.status) {
        sql += ` AND t.status = ?`;
        params.push(filters.status);
    }
    if (filters.is_public !== undefined) {
        sql += ` AND t.is_public = ?`;
        params.push(filters.is_public ? 1 : 0);
    }

    sql += ` ORDER BY t.created_at DESC`;
    return queryAll(env, sql, params);
}

function hasCircularDependency(tasksDeps, taskId, prerequisiteId) {
    const visited = new Set();
    const stack = [prerequisiteId];

    while (stack.length > 0) {
        const current = stack.pop();
        if (current === taskId) return true;
        if (visited.has(current)) continue;
        visited.add(current);

        const prereqs = tasksDeps.filter(d => d.task_id === current).map(d => d.prerequisite_id);
        prereqs.forEach(p => stack.push(p));
    }
    return false;
}

// ==================== 路由处理器 ====================

const handlers = {

    /** CORS 预检 */
    async OPTIONS(req, env, ctx) {
        const res = { headers: new Headers() };
        res.headers.set('Access-Control-Allow-Origin', '*');
        res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.headers.set('Access-Control-Allow-Headers', 'Content-Type,Authorization');
        res.headers.set('Access-Control-Max-Age', '86400');
        return new Response(null, { status: 204, headers: res.headers });
    },

    // ==================== 认证API ====================
    
    '/api/auth/login': async (req, env, ctx) => {
        const body = await req.json();
        const { username, password } = body || {};
        
        if (!username || !password) return jsonError(400, '请输入用户名和密码');

        const user = await findUser(env, { username });
        if (!user || !(await comparePassword(password, user.password))) {
            return jsonError(401, '用户名或密码错误');
        }

        const token = await signJWT(
            { id: user.id, username: user.username, role: user.role, nickname: user.nickname },
            env.JWT_SECRET || 'aicamp-minitask-cf-deploy-2026'
        );

        return jsonResponse(200, {
            token,
            user: { id: user.id, username: user.username, nickname: user.nickname, role: user.role, mentor_id: user.mentor_id }
        });
    },

    '/api/auth/me': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const dbUser = await findUser(env, { id: user.id });
        if (!dbUser) return jsonError(404, '用户不存在');

        const { password, ...safeUser } = dbUser;
        return jsonResponse(200, safeUser);
    },

    // ==================== 管理员API ====================
    
    '/api/admin/stats': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user || user.role !== 'admin') return jsonError(403, '无权限访问');

        const stats = {
            totalMentors: (await queryOne(env, "SELECT COUNT(*) as count FROM users WHERE role='mentor'")).count,
            totalStudents: (await queryOne(env, "SELECT COUNT(*) as count FROM users WHERE role='student'")).count,
            totalTasks: (await queryOne(env, 'SELECT COUNT(*) as count FROM tasks')).count,
            inProgressTasks: (await queryOne(env, "SELECT COUNT(*) as count FROM tasks WHERE status IN ('pending','in_progress')")).count,
            completedTasks: (await queryOne(env, "SELECT COUNT(*) as count FROM tasks WHERE status='completed'")).count
        };
        return jsonResponse(200, stats);
    },

    '/api/admin/mentors': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user || user.role !== 'admin') return jsonError(403, '无权限访问');

        const mentors = await queryAll(env, `SELECT id, username, nickname, avatar, created_at FROM users WHERE role='mentor' ORDER BY created_at DESC`);
        const result = [];
        for (const m of mentors) {
            const sc = (await queryOne(env, "SELECT COUNT(*) as count FROM users WHERE role='student' AND mentor_id=?", [m.id])).count;
            const tc = (await queryOne(env, 'SELECT COUNT(*) as count FROM tasks WHERE publisher_id=?', [m.id])).count;
            result.push({ ...m, student_count: sc, task_count: tc });
        }
        return jsonResponse(200, result);
    },

    '/api/admin/students': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user || user.role !== 'admin') return jsonError(403, '无权限访问');

        const students = await queryAll(env, `SELECT s.*, m.nickname as mentor_name FROM users s LEFT JOIN users m ON s.mentor_id=m.id WHERE s.role='student' ORDER BY s.created_at DESC`);
        return jsonResponse(200, students);
    },

    // ==================== 任务API ====================

    '/api/tasks': {
        GET: async (req, env, ctx) => {
            const user = await authenticate(req, env);
            if (!user) return jsonError(401, '未提供认证令牌');

            const url = new URL(req.url);
            const { status, is_public, tag } = url.searchParams;
            const filters = {};
            if (status) filters.status = status;
            if (is_public !== undefined) filters.is_public = is_public === 'true';

            let tasks = await getVisibleTasks(env, user, filters);

            if (tag) tasks = tasks.filter(t => safeJSONParse(t.tags, []).includes(tag));

            tasks = tasks.map(task => ({
                ...task,
                countdown: getCountdownInfo(task.deadline),
                assignee_ids: safeJSONParse(task.assignee_ids, []),
                tags: safeJSONParse(task.tags, []),
                attachments: safeJSONParse(task.attachments, []),
                submission: task.submission || null,
                _checked: false
            }));

            return jsonResponse(200, tasks);
        },
        POST: async (req, env, ctx) => {
            const user = await authenticate(req, env);
            if (!user) return jsonError(401, '未提供认证令牌');
            if (!['admin', 'mentor'].includes(user.role)) return jsonError(403, '只有导师和管理员可以发布任务');

            const body = await req.json();
            const { title, goal = '', background = '', requirements = '', deliverables = [],
                assignee_ids = [], deadline, tags = [], prerequisites = [],
                is_public = false, description = '', attachments = [] } = body;

            if (!title?.trim()) return jsonError(400, '任务名称不能为空');

            const taskId = uuid();
            const now = new Date().toISOString();

            run(env, `
                INSERT INTO tasks (id, title, description, goal, background, requirements, deliverables,
                    publisher_id, assignee_ids, deadline, tags, is_public, attachments, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            `, [
                taskId, title.trim(), description, goal, background, requirements,
                JSON.stringify(deliverables), user.id, JSON.stringify(assignee_ids),
                deadline || null, JSON.stringify(tags), is_public ? 1 : 0,
                JSON.stringify(attachments), now, now
            ]);

            // 前置任务依赖
            if (prerequisites?.length > 0) {
                const allDeps = await queryAll(env, 'SELECT * FROM task_dependencies');
                for (const preId of prerequisites) {
                    if (preId !== taskId && !hasCircularDependency(allDeps, taskId, preId)) {
                        run(env, 'INSERT INTO task_dependencies (id, task_id, prerequisite_id, created_at) VALUES (?, ?, ?, ?)',
                            [uuid(), taskId, preId, now]);
                    }
                }
            }

            // 活动记录
            run(env, 'INSERT INTO task_activities (id, task_id, user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                [uuid(), taskId, user.id, 'create', JSON.stringify({ title, assignees: assignee_ids.length }), now]);

            const newTask = await findTask(env, taskId);
            return jsonResponse(201, { ...newTask, publisher_name: user.nickname });
        }
    },

    '/api/tasks/:id': async (req, env, ctx) => {
        const url = new URL(req.url);
        const pathParts = url.pathname.split('/');
        const id = pathParts[pathParts.length - 1];
        
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const method = req.method;

        if (method === 'GET') {
            const task = await findTask(env, id);
            if (!task) return jsonError(404, '任务不存在');

            const visibleTasks = await getVisibleTasks(env, user);
            if (!visibleTasks.find(t => t.id === id) && user.role !== 'admin')
                return jsonError(403, '无权访问此任务');

            const prerequisites = await queryAll(env, `
                SELECT td.*, t.title, t.status, u.nickname as publisher_name
                FROM task_dependencies td JOIN tasks t ON td.prerequisite_id=t.id LEFT JOIN users u ON t.publisher_id=u.id
                WHERE td.task_id=?`, [id]);

            return jsonResponse(200, {
                ...task,
                publisher_name: (await findUser(env, { id: task.publisher_id }))?.nickname || '',
                claimed_by_name: task.claimed_by ? (await findUser(env, { id: task.claimed_by }))?.nickname || '' : undefined,
                countdown: getCountdownInfo(task.deadline),
                assignee_ids: safeJSONParse(task.assignee_ids, []),
                tags: safeJSONParse(task.tags, []),
                attachments: safeJSONParse(task.attachments, []),
                deliverables: safeJSONParse(task.deliverables, []),
                submission: task.submission || null,
                prerequisites
            });
        }

        if (method === 'PUT') {
            const task = await findTask(env, id);
            if (!task) return jsonError(404, '任务不存在');
            if (task.publisher_id !== user.id && user.role !== 'admin')
                return jsonError(403, '无权编辑此任务');

            const body = await req.json();
            const { title, description, goal, background, requirements, deliverables,
                assignee_ids, deadline, tags, is_public, status, attachments } = body;

            const updates = ['updated_at=?'];
            const values = [new Date().toISOString()];

            if (title?.trim()) { updates.push('title=?'); values.push(title.trim()); }
            if (description !== undefined) { updates.push('description=?'); values.push(description); }
            if (goal !== undefined) { updates.push('goal=?'); values.push(goal); }
            if (background !== undefined) { updates.push('background=?'); values.push(background); }
            if (requirements !== undefined) { updates.push('requirements=?'); values.push(requirements); }
            if (deliverables !== undefined) { updates.push('deliverables=?'); values.push(JSON.stringify(deliverables)); }
            if (assignee_ids !== undefined) { updates.push('assignee_ids=?'); values.push(JSON.stringify(assignee_ids)); }
            if (deadline !== undefined) { updates.push('deadline=?'); values.push(deadline || null); }
            if (tags !== undefined) { updates.push('tags=?'); values.push(JSON.stringify(tags)); }
            if (is_public !== undefined) { updates.push('is_public=?'); values.push(is_public ? 1 : 0); }
            if (attachments !== undefined) { updates.push('attachments=?'); values.push(JSON.stringify(attachments)); }
            if (status && ['admin','mentor'].includes(user.role)) { updates.push('status=?'); values.push(status); }

            values.push(id);
            await run(env, `UPDATE tasks SET ${updates.join(', ')} WHERE id=?`, values);

            const updatedTask = await findTask(env, id);
            return jsonResponse(200, { ...updatedTask,
                publisher_name: (await findUser(env, { id: updatedTask.publisher_id }))?.nickname || '',
                countdown: getCountdownInfo(updatedTask.deadline),
                assignee_ids: safeJSONParse(updatedTask.assignee_ids, []),
                tags: safeJSONParse(updatedTask.tags, [])
            });
        }

        if (method === 'DELETE') {
            const task = await findTask(env, id);
            if (!task) return jsonError(404, '任务不存在');
            if (task.publisher_id !== user.id && user.role !== 'admin')
                return jsonError(403, '无权删除此任务');
            if (['completed', 'review'].includes(task.status))
                return jsonError(400, '不能删除已完成或正在审核的任务');

            await run(env, 'DELETE FROM tasks WHERE id=?', [id]);
            await run(env, 'DELETE FROM task_dependencies WHERE task_id=? OR prerequisite_id=?', [id, id]);
            return jsonResponse(200, { message: '删除成功' });
        }
    },

    // ==================== 任务操作API ====================

    '/api/tasks/:id/complete': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const url = new URL(req.url);
        const id = url.pathname.split('/').pop();
        const task = await findTask(env, id);
        if (!task) return jsonError(404, '任务不存在');

        const assignees = safeJSONParse(task.assignee_ids, []);
        const isAssigned = assignees.includes(user.id) || task.claimed_by === user.id;
        if (!isAssigned) return jsonError(403, '此任务未指派给您');

        const prerequisites = await queryAll(env,
            'SELECT t.id, t.title, t.status FROM task_dependencies td JOIN tasks t ON td.prerequisite_id=t.id WHERE td.task_id=?', [id]);
        const incompletePrereqs = prerequisites.filter(p => p.status !== 'completed');
        if (incompletePrereqs.length > 0)
            return jsonResponse(400, { error: '存在未完成的前置任务', incomplete_prerequisites: incompletePrereqs });

        if (!['pending', 'in_progress', 'returned'].includes(task.status))
            return jsonError(400, '当前状态不允许提交完成');

        const body = await req.json() || {};
        const submissionText = body.submission_text || '';
        const submissionFiles = body.files || [];

        // 构建提交记录
        const submission = {
            text: submissionText,
            files: submissionFiles,
            submitted_by: user.id,
            submitted_by_name: user.nickname || user.username,
            submitted_at: new Date().toISOString()
        };

        const now = new Date().toISOString();
        await run(env, "UPDATE tasks SET status='review', submission=?, updated_at=? WHERE id=?",
            [JSON.stringify(submission), now, id]);
        await run(env, 'INSERT INTO task_activities (id, task_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)',
            [uuid(), id, user.id, 'submit_complete', now]);

        return jsonResponse(200, { message: '任务已提交审核', newStatus: 'review' });
    },

    '/api/tasks/:id/approve': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const url = new URL(req.url);
        const id = url.pathname.split('/').pop();
        const task = await findTask(env, id);
        if (!task) return jsonError(404, '任务不存在');
        if (task.publisher_id !== user.id && user.role !== 'admin') return jsonError(403, '无权审核此任务');
        if (task.status !== 'review') return jsonError(400, '该任务不在待审核状态');

        const now = new Date().toISOString();
        await run(env, "UPDATE tasks SET status='completed', completed_at=?, updated_at=? WHERE id=?", [now, now, id]);
        await run(env, 'INSERT INTO task_activities (id, task_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)',
            [uuid(), id, user.id, 'approve', now]);

        return jsonResponse(200, { message: '任务已通过', newStatus: 'completed' });
    },

    '/api/tasks/:id/reject': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const url = new URL(req.url);
        const id = url.pathname.split('/').pop();
        const body = await req.json() || {};
        const { reason } = body;
        const task = await findTask(env, id);
        if (!task) return jsonError(404, '任务不存在');
        if (task.publisher_id !== user.id && user.role !== 'admin') return jsonError(403, '无权操作此任务');
        if (task.status !== 'review') return jsonError(400, '该任务不在待审核状态');
        if (!reason?.trim()) return jsonError(400, '请填写退回原因');

        const now = new Date().toISOString();
        await run(env, "UPDATE tasks SET status='returned', reject_reason=?, updated_at=? WHERE id=?", [reason.trim(), now, id]);
        await run(env, 'INSERT INTO task_activities (id, task_id, user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [uuid(), id, user.id, 'reject', reason.trim(), now]);

        return jsonResponse(200, { message: '任务已退回', newStatus: 'returned' });
    },

    '/api/tasks/:id/dependencies': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const url = new URL(req.url);
        const id = url.pathname.split('/').pop();
        const currentTask = await findTask(env, id);
        if (!currentTask) return jsonError(404, '任务不存在');

        const allDeps = await queryAll(env, 'SELECT * FROM task_dependencies');

        function getPrerequisites(tid, depth = 0, visited = new Set()) {
            if (visited.has(tid) || depth > 5) return [];
            visited.add(tid);
            return allDeps.filter(d => d.task_id === tid).map(dep => {
                const t = findTaskSync(id === tid ? null : null, dep.prerequisite_id, allDeps); // simplified
                return { ...dep, depth, children: getPrerequisites(dep.prerequisite_id, depth + 1, new Set(visited)) };
            }).filter(Boolean);
        }

        function getDependents(tid, depth = 0, visited = new Set()) {
            if (visited.has(tid) || depth > 5) return [];
            visited.add(tid);
            return allDeps.filter(d => d.prerequisite_id === tid).map(dep => ({
                ...dep, dependent_id: dep.task_id, depth,
                children: getDependents(dep.task_id, depth + 1, new Set(visited))
            }));
        }

        return jsonResponse(200, { current: currentTask, prerequisites: getPrerequisites(id), dependents: getDependents(id) });
    },

    // ==================== 任务广场API ====================

    '/api/marketplace': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        const url = new URL(req.url);
        const { status = 'available' } = url.searchParams;

        let sql = `
            SELECT t.*,
                   (SELECT nickname FROM users WHERE id=t.publisher_id) as publisher_name,
                   CASE WHEN t.claimed_by IS NOT NULL THEN ((SELECT nickname FROM users WHERE id=t.claimed_by)) END as claimed_by_name
            FROM tasks t WHERE t.is_public=1
        `;

        if (status === 'available') sql += ' AND t.claimed_by IS NULL';
        else if (status === 'claimed') sql += ' AND t.claimed_by IS NOT NULL';
        sql += ' ORDER BY t.created_at DESC';

        const tasks = await queryAll(env, sql);
        return jsonResponse(200, tasks.map(t => ({
            ...t,
            countdown: getCountdownInfo(t.deadline),
            tags: safeJSONParse(t.tags, []),
            attachments: safeJSONParse(t.attachments, [])
        })));
    },

    '/api/marketplace/:id/claim': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');
        if (!['student', 'mentor'].includes(user.role)) return jsonError(403, '只有导师和学员可以领取任务');

        const url = new URL(req.url);
        const id = url.pathname.split('/').pop();
        const task = await findTask(env, id);
        if (!task) return jsonError(404, '任务不存在');
        if (!task.is_public) return jsonError(400, '该任务未公开到任务广场');
        if (task.claimed_by) return jsonError(400, '该任务已被领取');
        if (task.publisher_id === user.id) return jsonError(400, '不能领取自己发布的任务');

        const now = new Date().toISOString();
        const currentAssignees = safeJSONParse(task.assignee_ids, []);
        if (!currentAssignees.includes(user.id)) currentAssignees.push(user.id);

        await run(env, `UPDATE tasks SET claimed_by=?, claim_time=?, assignee_ids=?, status=CASE WHEN status='pending' THEN 'in_progress' ELSE status END, updated_at=? WHERE id=?`,
            [user.id, now, JSON.stringify(currentAssignees), now, id]);
        await run(env, 'INSERT INTO task_activities (id, task_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)',
            [uuid(), id, user.id, 'claim', now]);

        return jsonResponse(200, { message: '领取成功！任务已添加到你的待处理列表中。' });
    },

    // ==================== 标签API ====================

    '/api/tags': {
        GET: async (req, env, ctx) => {
            const url = new URL(req.url);
            const { category, userId } = url.searchParams;
            
            if (userId) {
                const baseSQL = category ? ' AND category=?' : '';
                const params = category ? [category, userId] : [userId];
                const tags = await queryAll(env,
                    `SELECT * FROM task_tags WHERE (is_preset=1 OR creator_id=?)${baseSQL} ORDER BY is_preset DESC, name`,
                    params);
                return jsonResponse(200, tags);
            } else {
                const tags = await queryAll(env,
                    category ? 'SELECT * FROM task_tags WHERE (is_preset=1 OR scope=\'public\') AND category=? ORDER BY name'
                             : 'SELECT * FROM task_tags WHERE (is_preset=1 OR scope=\'public\') ORDER BY category, is_preset DESC, name',
                    category ? [category] : []);
                return jsonResponse(200, tags);
            }
        },
        POST: async (req, env, ctx) => {
            const user = await authenticate(req, env);
            if (!user) return jsonError(401, '未提供认证令牌');
            if (!['admin', 'mentor'].includes(user.role)) return jsonError(403, '无权限');

            const body = await req.json();
            const { name, color, category } = body;
            if (!name?.trim()) return jsonError(400, '标签名称不能为空');
            if (!category || !['tech','type','difficulty','auxiliary'].includes(category))
                return jsonError(400, '无效的标签分类');

            const existing = await queryOne(env, 'SELECT id FROM task_tags WHERE name=? AND creator_id=?', [name.trim(), user.id]);
            if (existing) return jsonError(400, '同名标签已存在');

            await run(env, `INSERT INTO task_tags (id, name, color, category, is_preset, scope, creator_id) VALUES (?, ?, ?, ?, 0, 'private', ?)`,
                [uuid(), name.trim(), color||'#6366f1', category, user.id]);
            return jsonResponse(201, { message: '创建成功' });
        }
    },

    // ==================== 导师API ====================

    '/api/mentor/students': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user || !['mentor','admin'].includes(user.role)) return jsonError(403, '无权限');

        const students = await queryAll(env, `SELECT * FROM users WHERE role='student' AND mentor_id=? ORDER BY nickname`, [user.id]);
        return jsonResponse(200, students.map(s => ({ ...s })));
    },

    // ==================== 学员API ====================

    '/api/student/dashboard': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user || user.role !== 'student') return jsonError(403, '无权限');

        const allTasks = await queryAll(env,
            `SELECT * FROM tasks WHERE assignee_ids LIKE ? OR (is_public=1 AND claimed_by=?) ORDER BY deadline ASC`,
            [`%"${user.id}"%`, user.id]);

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

        return jsonResponse(200, { stats, weekData: [], recentTasks: allTasks.slice(0,5) });
    },

    // ==================== R2 文件上传API ====================
    
    '/api/upload': async (req, env, ctx) => {
        const user = await authenticate(req, env);
        if (!user) return jsonError(401, '未提供认证令牌');

        // 解析 multipart form-data
        const formData = await req.formData();
        const file = formData.get('file');
        if (!file) return jsonError(400, '请选择要上传的文件');

        const ext = file.name.split('.').pop() || 'bin';
        const key = `uploads/${Date.now()}_${Math.random().toString(36).slice(2,8)}.${ext}`;

        // 上传到 R2
        await env.BUCKET.put(key, await file.arrayBuffer(), {
            httpMetadata: { contentType: file.type },
            customMetadata: { uploadedBy: user.id, originalName: file.name }
        });

        // 返回可访问的 URL
        const publicUrl = `https://pub-${env.ACCOUNT_ID}.r2.dev/${key}`;
        return jsonResponse(200, { url: publicUrl, path: key, originalName: file.name, size: file.size });
    }
};

// ==================== 路由匹配器 ====================

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const pathname = url.pathname;

        // OPTIONS 预检请求
        if (request.method === 'OPTIONS') {
            return handlers.OPTIONS(request, env, ctx);
        }

        console.log(`[${new Date().toISOString()}] ${request.method} ${pathname}`);

        // 动态路由匹配
        let matchedHandler = null;

        // 精确匹配静态路由
        for (const [path, handler] of Object.entries(handlers)) {
            if (typeof handler === 'function' && matchRoute(pathname, path)) {
                matchedHandler = handler;
                break;
            }
        }

        // 如果没有精确匹配，尝试动态路由
        if (!matchedHandler) {
            // /api/tasks/:id 变体
            if (pathname.match(/^\/api\/tasks\/[^/]+$/)) matchedHandler = handlers['/api/tasks/:id'];
            else if (pathname.endsWith('/complete')) matchedHandler = handlers['/api/tasks/:id/complete'];
            else if (pathname.endsWith('/approve')) matchedHandler = handlers['/api/tasks/:id/approve'];
            else if (pathname.endsWith('/reject')) matchedHandler = handlers['/api/tasks/:id/reject'];
            else if (pathname.endsWith('/dependencies')) matchedHandler = handlers['/api/tasks/:id/dependencies'];
            else if (pathname.startsWith('/api/marketplace/') && !pathname.endsWith('/claim')) {
                // /api/marketplace/:id/claim
                matchedHandler = handlers['/api/marketplace/:id/claim'];
            }
            
            // 带 METHOD 分发的路由
            if (matchedHandler && typeof handlers[Object.keys(handlers).find(k => handlers[k] === matchedHandler)] === 'object') {
                const objHandler = handlers[Object.keys(handlers).find(k => handlers[k] === matchedHandler)];
                if (objHandler && objHandler[request.method]) {
                    return objHandler[request.method](request, env, ctx);
                }
            }
        }

        // 处理带方法分发的路由
        const staticRoutes = ['/api/tasks'];
        for (const route of staticRoutes) {
            if (matchRoute(pathname, route) && typeof handlers[route] === 'object') {
                const methodHandler = handlers[route][request.method];
                if (methodHandler) {
                    return methodHandler(request, env, ctx);
                }
            }
        }

        if (matchedHandler && typeof matchedHandler === 'function') {
            try {
                return matchedHandler(request, env, ctx);
            } catch(e) {
                console.error('处理请求出错:', e);
                return jsonError(500, '服务器内部错误: ' + e.message);
            }
        }

        // 标签的 PUT/DELETE 动态路由
        if (pathname.startsWith('/api/tags/') && pathname.split('/').length === 4) {
            const tagId = pathname.split('/')[3];
            if (request.method === 'PUT') {
                // TODO: 实现标签更新
            }
            if (request.method === 'DELETE') {
                // TODO: 实现标签删除
            }
        }

        return jsonError(404, '接口不存在: ' + pathname);
    }
};

/** 简单的路由匹配（支持 :param 占位符） */
function matchRoute(actualPath, patternPath) {
    const patternParts = patternPath.split('/');
    const actualParts = actualPath.split('/');
    if (patternParts.length !== actualParts.length) return false;
    
    for (let i = 0; i < patternParts.length; i++) {
        if (patternParts[i].startsWith(':')) continue; // 动态参数跳过
        if (patternParts[i] !== actualParts[i]) return false;
    }
    return true;
}
