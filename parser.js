/* jshint esversion: 11 */
/* globals marked, hljs */

// 全局变量
let conversationsData = [];
let filteredConversations = [];
let projects = [];
let currentView = 'projects'; // 'projects' or 'conversations'
let editingProjectId = null;

// DOM 元素
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const statsSection = document.getElementById('statsSection');
const filterSection = document.getElementById('filterSection');
const viewToggle = document.getElementById('viewToggle');
const projectsSection = document.getElementById('projectsSection');
const conversationsSection = document.getElementById('conversationsSection');
const projectsList = document.getElementById('projectsList');
const conversationsList = document.getElementById('conversationsList');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const detailModal = document.getElementById('detailModal');
const closeModal = document.getElementById('closeModal');
const modalBody = document.getElementById('modalBody');
const projectModal = document.getElementById('projectModal');
const closeProjectModal = document.getElementById('closeProjectModal');
const projectModalBody = document.getElementById('projectModalBody');
const editProjectModal = document.getElementById('editProjectModal');
const closeEditProjectModal = document.getElementById('closeEditProjectModal');
const addProjectBtn = document.getElementById('addProjectBtn');
const saveProjectBtn = document.getElementById('saveProjectBtn');
const cancelProjectBtn = document.getElementById('cancelProjectBtn');
const projectNameInput = document.getElementById('projectNameInput');
const projectDescInput = document.getElementById('projectDescInput');
const conversationCheckboxes = document.getElementById('conversationCheckboxes');

// 事件监听
fileInput.addEventListener('change', handleFileSelect);
searchInput.addEventListener('input', handleSearch);
sortSelect.addEventListener('change', handleSort);
closeModal.addEventListener('click', closeDetailModal);
closeProjectModal.addEventListener('click', closeProjectDetailModal);
closeEditProjectModal.addEventListener('click', closeEditProjectDialog);
addProjectBtn.addEventListener('click', openAddProjectDialog);
saveProjectBtn.addEventListener('click', saveProject);
cancelProjectBtn.addEventListener('click', closeEditProjectDialog);

detailModal.addEventListener('click', (e) => {
    if (e.target === detailModal) {
        closeDetailModal();
    }
});

projectModal.addEventListener('click', (e) => {
    if (e.target === projectModal) {
        closeProjectDetailModal();
    }
});

editProjectModal.addEventListener('click', (e) => {
    if (e.target === editProjectModal) {
        closeEditProjectDialog();
    }
});

// 视图切换
document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const view = btn.getAttribute('data-view');
        switchView(view);
    });
});

// 处理文件选择
function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;

    fileInfo.innerHTML = `<div class="loading">正在加载文件: ${file.name}...</div>`;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            parseConversations(data);
            fileInfo.innerHTML = `<span style="color: #10b981;">✓ 文件加载成功: ${file.name}</span>`;
        } catch (error) {
            fileInfo.innerHTML = `<span style="color: #ef4444;">✗ 文件解析失败: ${error.message}</span>`;
            console.error('Parse error:', error);
        }
    };
    reader.onerror = function() {
        fileInfo.innerHTML = `<span style="color: #ef4444;">✗ 文件读取失败</span>`;
    };
    reader.readAsText(file);
}

// 解析对话数据
function parseConversations(data) {
    conversationsData = [];

    // 支持不同的数据格式
    if (Array.isArray(data)) {
        conversationsData = data;
    } else if (data.conversations) {
        conversationsData = data.conversations;
    } else if (typeof data === 'object') {
        // 如果是对象，尝试提取对话
        for (let key in data) {
            if (Array.isArray(data[key])) {
                conversationsData = data[key];
                break;
            }
        }
    }

    // 处理每个对话
    conversationsData = conversationsData.map((conv, index) => {
        const processed = {
            id: conv.id || `conv_${index}`,
            title: conv.title || conv.name || `对话 ${index + 1}`,
            create_time: conv.create_time || conv.created_at || conv.timestamp || Date.now() / 1000,
            update_time: conv.update_time || conv.updated_at || conv.create_time || Date.now() / 1000,
            messages: [],
            mapping: conv.mapping || {}
        };

        // 解析消息
        if (conv.mapping) {
            processed.messages = extractMessagesFromMapping(conv.mapping);
        } else if (Array.isArray(conv.messages)) {
            processed.messages = conv.messages;
        } else if (conv.conversation && Array.isArray(conv.conversation)) {
            processed.messages = conv.conversation;
        }

        return processed;
    });

    filteredConversations = [...conversationsData];

    // 从 localStorage 加载项目数据
    loadProjects();

    // 尝试从对话数据中自动提取项目信息
    autoExtractProjects();

    displayStats();
    switchView(currentView);
    viewToggle.style.display = 'flex';
    statsSection.style.display = 'block';
    filterSection.style.display = 'block';
}

// 从 mapping 结构中提取消息
function extractMessagesFromMapping(mapping) {
    const messages = [];
    const messageMap = {};

    // 构建消息映射
    for (let key in mapping) {
        const node = mapping[key];
        if (node.message) {
            messageMap[key] = {
                id: node.id || key,
                parent: node.parent,
                message: node.message
            };
        }
    }

    // 找到根节点并遍历
    function traverse(nodeId) {
        const node = messageMap[nodeId];
        if (!node || !node.message) return;

        const msg = node.message;
        if (msg.content && msg.content.parts && msg.content.parts.length > 0) {
            messages.push({
                role: msg.author?.role || 'unknown',
                content: msg.content.parts.join('\n'),
                create_time: msg.create_time || 0,
                metadata: msg.metadata || {}
            });
        }

        // 查找子节点
        for (let key in messageMap) {
            if (messageMap[key].parent === nodeId) {
                traverse(key);
            }
        }
    }

    // 找到根节点
    for (let key in messageMap) {
        if (!messageMap[key].parent || !messageMap[messageMap[key].parent]) {
            traverse(key);
            break;
        }
    }

    return messages;
}

// 显示统计信息
function displayStats() {
    const totalConversations = conversationsData.length;
    const totalMessages = conversationsData.reduce((sum, conv) => sum + conv.messages.length, 0);
    const totalProjects = projects.length;

    // 计算日期范围
    let minDate = Infinity;
    let maxDate = -Infinity;
    conversationsData.forEach(conv => {
        if (conv.create_time < minDate) minDate = conv.create_time;
        if (conv.update_time > maxDate) maxDate = conv.update_time;
    });

    const dateRange = minDate !== Infinity
        ? `${formatDate(minDate)} ~ ${formatDate(maxDate)}`
        : '-';

    document.getElementById('totalProjects').textContent = totalProjects;
    document.getElementById('totalConversations').textContent = totalConversations;
    document.getElementById('totalMessages').textContent = totalMessages;
    document.getElementById('dateRange').textContent = dateRange;
}

// 显示对话列表
function displayConversations() {
    if (filteredConversations.length === 0) {
        conversationsList.innerHTML = '<div class="no-results">没有找到匹配的对话</div>';
        return;
    }

    conversationsList.innerHTML = filteredConversations.map(conv => {
        const messageCount = conv.messages.length;
        const date = formatDate(conv.create_time);
        const preview = getConversationPreview(conv);

        return `
            <div class="conversation-card" onclick="showConversationDetail('${conv.id}')">
                <div class="conversation-title">${escapeHtml(conv.title)}</div>
                <div class="conversation-meta">
                    <span>📅 ${date}</span>
                    <span>💬 ${messageCount} 条消息</span>
                </div>
                <div class="conversation-preview">${escapeHtml(preview)}</div>
            </div>
        `;
    }).join('');
}

// 获取对话预览
function getConversationPreview(conv) {
    if (conv.messages.length === 0) return '暂无消息';

    // 找到第一条用户消息
    const firstUserMsg = conv.messages.find(msg => msg.role === 'user');
    if (firstUserMsg && firstUserMsg.content) {
        return firstUserMsg.content.substring(0, 150) + (firstUserMsg.content.length > 150 ? '...' : '');
    }

    return conv.messages[0].content?.substring(0, 150) || '暂无内容';
}

// 显示对话详情
function showConversationDetail(convId) {
    const conv = conversationsData.find(c => c.id === convId);
    if (!conv) return;

    const messagesHtml = conv.messages.map(msg => {
        const role = msg.role || 'unknown';
        const content = msg.content || '';
        const time = msg.create_time ? formatDateTime(msg.create_time) : '';

        let roleText = '';
        switch(role) {
            case 'user': roleText = '👤 用户'; break;
            case 'assistant': roleText = '🤖 助手'; break;
            case 'system': roleText = '⚙️ 系统'; break;
            default: roleText = role;
        }

        // 渲染 Markdown
        const renderedContent = role === 'assistant' ? renderMarkdown(content) : escapeHtml(content);

        return `
            <div class="message ${role}">
                <div class="message-role">${roleText}</div>
                <div class="message-content ${role === 'assistant' ? 'markdown-content' : ''}">${renderedContent}</div>
                ${time ? `<div class="message-time">${time}</div>` : ''}
            </div>
        `;
    }).join('');

    // 构建基础字段信息 - 只显示非空字段
    const knownFields = ['id', 'title', 'create_time', 'update_time', 'messages', 'mapping',
        'moderation_results', 'current_node', 'plugin_ids', 'conversation_id', 'conversation_template_id',
        'gizmo_id', 'gizmo_type', 'is_archived', 'is_starred', 'safe_urls', 'blocked_urls',
        'default_model_slug', 'conversation_origin', 'is_read_only', 'voice', 'async_status',
        'disabled_tool_ids', 'is_do_not_remember', 'memory_scope', 'context_scopes',
        'sugar_item_id', 'sugar_item_visible', 'is_study_mode', 'owner'];
    const allFields = Object.keys(conv);
    const otherFields = allFields.filter(key => !knownFields.includes(key));

    // 辅助函数：检查值是否为空
    const isEmpty = (value) => {
        if (value === null || value === undefined || value === '') return true;
        if (typeof value === 'object') {
            if (Array.isArray(value)) return value.length === 0;
            return Object.keys(value).length === 0;
        }
        return false;
    };

    // 辅助函数：格式化字段值显示
    const formatFieldValue = (value) => {
        if (typeof value === 'boolean') {
            return value ? '<span class="field-true">✓ 是</span>' : '<span class="field-false">✗ 否</span>';
        } else if (typeof value === 'object') {
            if (Array.isArray(value)) {
                return `<span class="field-json">[${value.length} 项] ${escapeHtml(JSON.stringify(value, null, 2))}</span>`;
            }
            return `<span class="field-json">${escapeHtml(JSON.stringify(value, null, 2))}</span>`;
        } else {
            return escapeHtml(String(value));
        }
    };

    // 辅助函数：添加字段行（仅当值非空时）
    const addFieldRow = (label, fieldName, value, formatter = null) => {
        if (isEmpty(value)) return '';
        const displayValue = formatter ? formatter(value) : formatFieldValue(value);
        return `
        <div class="field-row">
            <span class="field-label">${label} (${fieldName}):</span>
            <span class="field-value">${displayValue}</span>
        </div>
        `;
    };

    let fieldRows = `
        <div class="field-row">
            <span class="field-label">对话ID (id):</span>
            <span class="field-value">${escapeHtml(conv.id)}</span>
        </div>
        <div class="field-row">
            <span class="field-label">标题 (title):</span>
            <span class="field-value">${escapeHtml(conv.title)}</span>
        </div>
        <div class="field-row">
            <span class="field-label">创建时间 (create_time):</span>
            <span class="field-value">${formatDateTime(conv.create_time)} (${conv.create_time})</span>
        </div>
        <div class="field-row">
            <span class="field-label">更新时间 (update_time):</span>
            <span class="field-value">${formatDateTime(conv.update_time)} (${conv.update_time})</span>
        </div>
        <div class="field-row">
            <span class="field-label">消息数量:</span>
            <span class="field-value">${conv.messages.length} 条</span>
        </div>
    `;

    // 只显示非空的可选字段
    fieldRows += addFieldRow('会话ID', 'conversation_id', conv.conversation_id);

    if (conv.mapping && Object.keys(conv.mapping).length > 0) {
        fieldRows += `
        <div class="field-row">
            <span class="field-label">映射节点数 (mapping):</span>
            <span class="field-value">${Object.keys(conv.mapping).length} 个节点</span>
        </div>
        `;
    }

    fieldRows += addFieldRow('当前节点', 'current_node', conv.current_node);
    fieldRows += addFieldRow('模型', 'default_model_slug', conv.default_model_slug);
    fieldRows += addFieldRow('Gizmo ID', 'gizmo_id', conv.gizmo_id);
    fieldRows += addFieldRow('Gizmo 类型', 'gizmo_type', conv.gizmo_type);
    fieldRows += addFieldRow('会话模板ID', 'conversation_template_id', conv.conversation_template_id);
    fieldRows += addFieldRow('会话来源', 'conversation_origin', conv.conversation_origin);

    // 布尔值字段（只在非空时显示）
    if (conv.is_archived !== null && conv.is_archived !== undefined) {
        fieldRows += addFieldRow('是否归档', 'is_archived', conv.is_archived);
    }
    if (conv.is_starred !== null && conv.is_starred !== undefined) {
        fieldRows += addFieldRow('是否收藏', 'is_starred', conv.is_starred);
    }
    if (conv.is_read_only !== null && conv.is_read_only !== undefined) {
        fieldRows += addFieldRow('是否只读', 'is_read_only', conv.is_read_only);
    }
    if (conv.is_do_not_remember !== null && conv.is_do_not_remember !== undefined) {
        fieldRows += addFieldRow('是否不记忆', 'is_do_not_remember', conv.is_do_not_remember);
    }
    if (conv.is_study_mode !== null && conv.is_study_mode !== undefined) {
        fieldRows += addFieldRow('是否学习模式', 'is_study_mode', conv.is_study_mode);
    }

    // 数组和对象字段
    fieldRows += addFieldRow('插件IDs', 'plugin_ids', conv.plugin_ids);
    fieldRows += addFieldRow('禁用工具IDs', 'disabled_tool_ids', conv.disabled_tool_ids);
    fieldRows += addFieldRow('语音', 'voice', conv.voice);
    fieldRows += addFieldRow('异步状态', 'async_status', conv.async_status);
    fieldRows += addFieldRow('审核结果', 'moderation_results', conv.moderation_results);
    fieldRows += addFieldRow('安全URLs', 'safe_urls', conv.safe_urls);
    fieldRows += addFieldRow('屏蔽URLs', 'blocked_urls', conv.blocked_urls);
    fieldRows += addFieldRow('记忆范围', 'memory_scope', conv.memory_scope);
    fieldRows += addFieldRow('上下文范围', 'context_scopes', conv.context_scopes);
    fieldRows += addFieldRow('Sugar项目ID', 'sugar_item_id', conv.sugar_item_id);

    if (conv.sugar_item_visible !== null && conv.sugar_item_visible !== undefined) {
        fieldRows += addFieldRow('Sugar项目可见', 'sugar_item_visible', conv.sugar_item_visible);
    }

    fieldRows += addFieldRow('所有者', 'owner', conv.owner);

    // 添加其他未知字段（只显示非空值）
    const nonEmptyOtherFields = otherFields.filter(key => !isEmpty(conv[key]));
    if (nonEmptyOtherFields.length > 0) {
        fieldRows += '<div class="field-row field-separator"><span class="field-label">--- 其他字段 ---</span></div>';
        nonEmptyOtherFields.forEach(key => {
            fieldRows += `
            <div class="field-row">
                <span class="field-label">${escapeHtml(key)}:</span>
                <span class="field-value">${formatFieldValue(conv[key])}</span>
            </div>
            `;
        });
    }

    const fieldInfo = `
        <div class="conversation-fields">
            <div class="field-header">📋 对话基础信息</div>
            ${fieldRows}
        </div>
    `;

    modalBody.innerHTML = `
        <div class="modal-header">
            <h2 class="modal-title">${escapeHtml(conv.title)}</h2>
            <div class="modal-meta">
                <span>📅 创建时间: ${formatDateTime(conv.create_time)}</span>
                <span>📝 更新时间: ${formatDateTime(conv.update_time)}</span>
                <span>💬 消息数: ${conv.messages.length}</span>
            </div>
        </div>
        ${fieldInfo}
        <div class="messages-container">
            ${messagesHtml || '<div class="no-results">此对话暂无消息</div>'}
        </div>
    `;

    // 高亮代码块
    if (typeof hljs !== 'undefined') {
        modalBody.querySelectorAll('pre code').forEach((block) => {
            hljs.highlightElement(block);
        });
    }

    detailModal.style.display = 'flex';
}

// 关闭详情弹窗
function closeDetailModal() {
    detailModal.style.display = 'none';
}

// 搜索处理
function handleSearch() {
    const query = searchInput.value.toLowerCase().trim();

    if (!query) {
        filteredConversations = [...conversationsData];
    } else {
        filteredConversations = conversationsData.filter(conv => {
            // 搜索标题
            if (conv.title.toLowerCase().includes(query)) return true;

            // 搜索消息内容
            return conv.messages.some(msg =>
                msg.content && msg.content.toLowerCase().includes(query)
            );
        });
    }

    handleSort();
}

// 排序处理
function handleSort() {
    const sortType = sortSelect.value;

    filteredConversations.sort((a, b) => {
        switch(sortType) {
            case 'date-desc':
                return b.create_time - a.create_time;
            case 'date-asc':
                return a.create_time - b.create_time;
            case 'messages-desc':
                return b.messages.length - a.messages.length;
            case 'messages-asc':
                return a.messages.length - b.messages.length;
            default:
                return 0;
        }
    });

    displayConversations();
}

// 格式化日期
function formatDate(timestamp) {
    if (!timestamp) return '-';
    const date = new Date(timestamp * 1000);
    return date.toLocaleDateString('zh-CN');
}

// 格式化日期时间
function formatDateTime(timestamp) {
    if (!timestamp) return '-';
    const date = new Date(timestamp * 1000);
    return date.toLocaleString('zh-CN');
}

// HTML 转义
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Markdown 渲染
function renderMarkdown(text) {
    if (!text) return '';
    if (typeof marked !== 'undefined') {
        try {
            // 预处理文本：合并多余的连续空行（3个及以上空行合并为2个）
            text = text.replace(/\n{3,}/g, '\n\n');

            // 配置 marked - 关闭 breaks 以避免每个换行都变成 <br>
            marked.setOptions({
                breaks: false,  // 关闭自动换行，只有双换行才会分段
                gfm: true,      // 启用 GitHub 风格 Markdown
                headerIds: false,
                mangle: false
            });
            return marked.parse(text);
        } catch (e) {
            console.error('Markdown 渲染失败:', e);
            return escapeHtml(text);
        }
    }
    return escapeHtml(text);
}

// ========== 项目管理功能 ==========

// 加载项目数据
function loadProjects() {
    const saved = localStorage.getItem('chatgpt_projects');
    if (saved) {
        try {
            projects = JSON.parse(saved);
        } catch (e) {
            console.error('加载项目数据失败:', e);
            projects = [];
        }
    }
}

// 保存项目数据
function saveProjectsToStorage() {
    localStorage.setItem('chatgpt_projects', JSON.stringify(projects));
}

// 自动从对话数据中提取项目信息
function autoExtractProjects() {
    // ⚠️ 重要说明：
    // OpenAI 在 2024 年推出的 Projects 功能属于前端 UI 层的组织方式
    // 导出的 JSON 数据中不包含 project_id 或项目关联信息
    // 所有对话在导出时都是平铺的，无项目层级结构

    // 只有在用户已有手动创建的项目时才跳过自动提取
    if (projects.length > 0) {
        console.log('已存在手动创建的项目，跳过自动提取');
        return;
    }

    // 方法 A：通过对话标题提取项目名称
    // 支持格式：[项目名] 主题、项目名-主题、项目名：主题
    smartGroupByTitle();
}

// 通过标题关键词智能分组
function smartGroupByTitle() {
    // 方法 A：从标题中提取项目名称
    // 支持多种格式：
    // 1. [项目名] 主题内容
    // 2. 【项目名】 主题内容
    // 3. 项目名-主题内容
    // 4. 项目名：主题内容
    // 5. 项目名 - 主题内容

    const titleGroups = new Map();
    const ungroupedConvs = [];

    conversationsData.forEach(conv => {
        const title = conv.title || '';
        let projectName = null;

        // 尝试各种格式匹配
        // 格式1: [项目名] 或 【项目名】
        const bracketMatch = title.match(/^[\[【]([^\]】]+)[\]】]\s*/);
        if (bracketMatch) {
            projectName = bracketMatch[1].trim();
        }
        // 格式2: 项目名 - 主题 或 项目名-主题
        else {
            const dashMatch = title.match(/^([^-：:]+)\s*[-：:]\s*/);
            if (dashMatch) {
                const candidate = dashMatch[1].trim();
                // 只有在候选项目名长度合理时才采用（避免误判）
                if (candidate.length >= 2 && candidate.length <= 30) {
                    projectName = candidate;
                }
            }
        }

        // 如果提取到项目名，加入分组
        if (projectName && projectName.length >= 2) {
            if (!titleGroups.has(projectName)) {
                titleGroups.set(projectName, []);
            }
            titleGroups.get(projectName).push(conv.id);
        } else {
            ungroupedConvs.push(conv.id);
        }
    });

    // 只保留包含 2 个以上对话的分组（避免过度分组）
    const validGroups = Array.from(titleGroups.entries()).filter(([_, convIds]) => convIds.length >= 2);

    if (validGroups.length > 0) {
        console.log('通过标题智能分组识别到 ' + validGroups.length + ' 个项目');

        validGroups.forEach(([projectName, convIds]) => {
            projects.push({
                id: 'smart_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                name: projectName,
                description: '根据对话标题自动识别（格式：[项目名] 或 项目名-主题）',
                conversationIds: convIds,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                isAuto: true
            });
        });

        // 如果有未分组的对话且数量不少，创建一个"未分类"项目
        if (ungroupedConvs.length >= 2) {
            projects.push({
                id: 'ungrouped_' + Date.now(),
                name: '未分类对话',
                description: '标题中未包含项目标识的对话',
                conversationIds: ungroupedConvs,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                isAuto: true
            });
        }

        saveProjectsToStorage();

        fileInfo.innerHTML += '<div style="color: #10b981; margin-top: 10px;">✓ 智能识别到 ' +
            validGroups.length + ' 个项目分组（基于标题模式）' +
            (ungroupedConvs.length >= 2 ? '<br>✓ 创建了"未分类对话"项目包含 ' + ungroupedConvs.length + ' 个对话' : '') +
            '</div>';
    } else if (conversationsData.length > 0) {
        // 如果无法识别任何项目，提示用户
        fileInfo.innerHTML += '<div style="color: #f59e0b; margin-top: 10px;">' +
            '⚠️ 未能从标题中识别项目结构<br>' +
            '提示：如需按项目组织对话，请在标题中使用格式：<br>' +
            '• [项目名] 主题<br>' +
            '• 项目名-主题<br>' +
            '或者点击"新建项目"手动组织对话' +
            '</div>';
    }
}

// 切换视图
function switchView(view) {
    currentView = view;

    // 更新按钮状态
    document.querySelectorAll('.view-btn').forEach(btn => {
        if (btn.getAttribute('data-view') === view) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    // 显示对应视图
    if (view === 'projects') {
        projectsSection.style.display = 'block';
        conversationsSection.style.display = 'none';
        displayProjects();
    } else {
        projectsSection.style.display = 'none';
        conversationsSection.style.display = 'block';
        displayConversations();
    }
}

// 显示项目列表
function displayProjects() {
    if (projects.length === 0) {
        projectsList.innerHTML = '<div class="no-results">暂无项目，点击"新建项目"开始组织你的对话</div>';
        return;
    }

    projectsList.innerHTML = projects.map(project => {
        const convCount = project.conversationIds.length;
        const totalMessages = project.conversationIds.reduce((sum, convId) => {
            const conv = conversationsData.find(c => c.id === convId);
            return sum + (conv ? conv.messages.length : 0);
        }, 0);

        // 获取最新更新时间
        let latestUpdate = 0;
        project.conversationIds.forEach(convId => {
            const conv = conversationsData.find(c => c.id === convId);
            if (conv && conv.update_time > latestUpdate) {
                latestUpdate = conv.update_time;
            }
        });

        return `
            <div class="project-card">
                <div class="project-header">
                    <div>
                        <div class="project-title">${escapeHtml(project.name)}</div>
                        ${project.description ? `<div class="project-desc">${escapeHtml(project.description)}</div>` : ''}
                    </div>
                    <div class="project-actions">
                        <button class="project-action-btn" onclick="editProject('${project.id}')">✏️ 编辑</button>
                        <button class="project-action-btn delete" onclick="deleteProject('${project.id}')">🗑️ 删除</button>
                    </div>
                </div>
                
                <div class="project-stats">
                    <span>💬 ${convCount} 个对话</span>
                    <span>📝 ${totalMessages} 条消息</span>
                    <span>📅 ${formatDateTime(latestUpdate)}</span>
                </div>
                
                ${convCount > 0 ? `
                    <div class="project-conversations">
                        <div class="project-conversations-title">包含的对话:</div>
                        <div class="project-conv-list">
                            ${project.conversationIds.map(convId => {
                                const conv = conversationsData.find(c => c.id === convId);
                                if (!conv) return '';
                                return `
                                    <div class="project-conv-item" onclick="showConversationDetail('${conv.id}')">
                                        <div class="project-conv-title">${escapeHtml(conv.title)}</div>
                                        <div class="project-conv-meta">${conv.messages.length} 条消息</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

// 打开新建项目对话框
function openAddProjectDialog() {
    editingProjectId = null;
    projectNameInput.value = '';
    projectDescInput.value = '';

    // 显示对话列表复选框
    conversationCheckboxes.innerHTML = conversationsData.map(conv => `
        <div class="checkbox-item">
            <input type="checkbox" id="conv_${conv.id}" value="${conv.id}">
            <label for="conv_${conv.id}">${escapeHtml(conv.title)}</label>
        </div>
    `).join('');

    document.querySelector('#editProjectModal h2').textContent = '新建项目';
    editProjectModal.style.display = 'flex';
}

// 编辑项目
function editProject(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    editingProjectId = projectId;
    projectNameInput.value = project.name;
    projectDescInput.value = project.description || '';

    // 显示对话列表复选框
    conversationCheckboxes.innerHTML = conversationsData.map(conv => `
        <div class="checkbox-item">
            <input type="checkbox" id="conv_${conv.id}" value="${conv.id}" 
                ${project.conversationIds.includes(conv.id) ? 'checked' : ''}>
            <label for="conv_${conv.id}">${escapeHtml(conv.title)}</label>
        </div>
    `).join('');

    document.querySelector('#editProjectModal h2').textContent = '编辑项目';
    editProjectModal.style.display = 'flex';
}

// 保存项目
function saveProject() {
    const name = projectNameInput.value.trim();
    if (!name) {
        alert('请输入项目名称');
        return;
    }

    const description = projectDescInput.value.trim();
    const selectedConvIds = Array.from(conversationCheckboxes.querySelectorAll('input[type="checkbox"]:checked'))
        .map(cb => cb.value);

    if (editingProjectId) {
        // 编辑现有项目
        const project = projects.find(p => p.id === editingProjectId);
        if (project) {
            project.name = name;
            project.description = description;
            project.conversationIds = selectedConvIds;
            project.updatedAt = Date.now();
        }
    } else {
        // 新建项目
        const newProject = {
            id: 'proj_' + Date.now(),
            name: name,
            description: description,
            conversationIds: selectedConvIds,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        projects.push(newProject);
    }

    saveProjectsToStorage();
    displayStats();
    displayProjects();
    closeEditProjectDialog();
}

// 删除项目
function deleteProject(projectId) {
    if (!confirm('确定要删除这个项目吗？（对话不会被删除）')) {
        return;
    }

    projects = projects.filter(p => p.id !== projectId);
    saveProjectsToStorage();
    displayStats();
    displayProjects();
}

// 关闭项目编辑对话框
function closeEditProjectDialog() {
    editProjectModal.style.display = 'none';
    editingProjectId = null;
}

// 关闭项目详情弹窗
function closeProjectDetailModal() {
    projectModal.style.display = 'none';
}

// 初始化
console.log('ChatGPT 对话分析器已加载');

