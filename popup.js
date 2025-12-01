let data = [];
let selectedItems = []; 
let currentCatIndex = 0; 
let editingState = null; 
let editingCategoryIndex = null; // 新增：用于存储当前正在编辑的分类索引

// 1. 初始化
document.addEventListener('DOMContentLoaded', () => {
    loadData(); 
    loadAppState(); 
    
    setupTabs();
    setupEventListeners();
    
    updateCategorySelect();
    renderGenerateView(); 
    renderManageView();   
    
    const outputEl = document.getElementById('finalOutput');
    if (selectedItems.length > 0 && !outputEl.value) {
        generateText();
    }
});

// --- 数据持久化 ---
function loadData() {
    const storedData = localStorage.getItem('textToolData');
    if (storedData) {
        try { data = JSON.parse(storedData); } catch (e) { data = []; }
    }
}

function saveData() {
    localStorage.setItem('textToolData', JSON.stringify(data));
    if (currentCatIndex >= data.length) {
        currentCatIndex = Math.max(0, data.length - 1);
    }
    saveAppState();
    refreshUI();
}

function saveAppState() {
    const appState = {
        currentCatIndex: currentCatIndex,
        selectedItems: selectedItems,
        outputText: document.getElementById('finalOutput').value || ''
    };
    localStorage.setItem('textToolAppState', JSON.stringify(appState));
}

function loadAppState() {
    const storedState = localStorage.getItem('textToolAppState');
    if (storedState) {
        try {
            const state = JSON.parse(storedState);
            if (typeof state.currentCatIndex === 'number' && state.currentCatIndex < data.length) {
                currentCatIndex = state.currentCatIndex;
            } else {
                currentCatIndex = 0;
            }
            if (Array.isArray(state.selectedItems)) {
                selectedItems = state.selectedItems;
            }
            if (state.outputText !== undefined) {
                document.getElementById('finalOutput').value = state.outputText;
            }
        } catch (e) { console.error(e); }
    }
}

function refreshUI() {
    renderGenerateView(); 
    renderManageView();   
    updateCategorySelect();
}

// 3. Tab 切换
function setupTabs() {
    const tabs = document.querySelectorAll('.tab');
    const panels = document.querySelectorAll('.content');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            panels.forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(tab.dataset.target).classList.add('active');
        });
    });
}

// 4. 事件绑定
function setupEventListeners() {
    document.getElementById('finalOutput').addEventListener('input', () => {
        saveAppState();
    });

    // --- 核心修改：添加/更新分类 按钮逻辑 ---
    document.getElementById('addCatBtn').addEventListener('click', () => {
        const input = document.getElementById('newCategoryName');
        const name = input.value.trim();
        if (!name) return;

        // 检查重名：排除自己（如果是编辑模式）
        const existingIndex = data.findIndex(c => c.name === name);
        if (existingIndex !== -1) {
            // 如果存在重名，且不是当前正在编辑的这个分类 -> 报错
            if (editingCategoryIndex === null || existingIndex !== editingCategoryIndex) {
                showToast('分类已存在', true);
                return;
            }
        }

        if (editingCategoryIndex !== null) {
            // --- 更新模式 ---
            data[editingCategoryIndex].name = name;
            showToast('分类名称已修改');
            cancelEditingCategory();
        } else {
            // --- 新建模式 ---
            data.push({ name: name, items: [] });
            currentCatIndex = data.length - 1;
            showToast('分类添加成功');
            input.value = ''; // 只有新建时才清空，编辑时由cancel处理
        }
        
        saveData();
    });

    document.getElementById('cancelCatEditBtn').addEventListener('click', cancelEditingCategory);

    document.getElementById('addItemBtn').addEventListener('click', () => {
        const select = document.getElementById('categorySelect');
        const labelInput = document.getElementById('labelName');
        const contentInput = document.getElementById('labelText');
        
        const targetCatIndex = parseInt(select.value);
        const label = labelInput.value.trim();
        const content = contentInput.value.trim();

        if (isNaN(targetCatIndex) || !label || !content) {
            showToast('请填写完整信息', true);
            return;
        }

        if (editingState) {
            if (editingState.catIndex === targetCatIndex) {
                data[targetCatIndex].items[editingState.itemIndex] = { label, content };
            } else {
                data[editingState.catIndex].items.splice(editingState.itemIndex, 1);
                data[targetCatIndex].items.push({ label, content });
            }
            showToast('修改已保存');
            cancelEditing(); 
        } else {
            data[targetCatIndex].items.push({ label, content });
            showToast('添加成功');
            labelInput.value = '';
            contentInput.value = '';
        }
        saveData();
    });

    document.getElementById('cancelEditBtn').addEventListener('click', cancelEditing);

    document.getElementById('clearBtn').addEventListener('click', () => {
        selectedItems = [];
        document.getElementById('finalOutput').value = '';
        saveAppState(); 
        renderGenerateView(); 
    });

    document.getElementById('copyBtn').addEventListener('click', () => {
        const output = document.getElementById('finalOutput');
        output.select();
        navigator.clipboard.writeText(output.value).then(() => {
            showToast('已复制');
        });
    });
    
    document.getElementById('insertBtn').addEventListener('click', () => {
        const text = document.getElementById('finalOutput').value;
        if (!text) {
            showToast('内容为空', true);
            return;
        }

        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            if (tabs.length === 0) return;
            const tabId = tabs[0].id;
            
            chrome.scripting.executeScript({
                target: { tabId: tabId, allFrames: true }, 
                func: insertTextToPageEnhanced, 
                args: [text]
            }).then(() => {
                showToast('已填入');
            }).catch(err => {
                // 忽略错误
            });
        });
    });

    document.getElementById('clearAllBtn').addEventListener('click', () => {
        if(confirm('⚠️ 确定要清空所有数据吗？此操作无法撤销。')) {
            data = [];
            selectedItems = [];
            currentCatIndex = 0;
            document.getElementById('finalOutput').value = '';
            cancelEditing(); 
            cancelEditingCategory();
            saveData(); 
            showToast('已清空');
        }
    });

    document.getElementById('exportBtn').addEventListener('click', () => {
        if (data.length === 0) return showToast('没有数据可导出', true);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
    });

    const fileInput = document.getElementById('fileInput');
    document.getElementById('importBtn').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const json = JSON.parse(ev.target.result);
                if (Array.isArray(json) && confirm('导入将覆盖现有数据，确定吗？')) {
                    data = json;
                    currentCatIndex = 0; 
                    selectedItems = [];  
                    cancelEditing(); 
                    cancelEditingCategory();
                    saveData(); 
                    showToast('导入成功');
                }
            } catch (err) {
                showToast('文件格式错误', true);
            }
            fileInput.value = '';
        };
        reader.readAsText(file);
    });
}

// --- 分类编辑相关函数 ---
function startEditingCategory(index) {
    editingCategoryIndex = index;
    const cat = data[index];
    document.getElementById('newCategoryName').value = cat.name;
    document.getElementById('addCatBtn').innerText = '保存';
    document.getElementById('cancelCatEditBtn').style.display = 'block';
    document.getElementById('newCategoryName').focus();
}

function cancelEditingCategory() {
    editingCategoryIndex = null;
    document.getElementById('newCategoryName').value = '';
    document.getElementById('addCatBtn').innerText = '建分类';
    document.getElementById('cancelCatEditBtn').style.display = 'none';
    renderManageView(); // 刷新以移除可能的高亮（如果有）
}

function startEditing(catIndex, itemIndex) {
    editingState = { catIndex, itemIndex };
    
    const item = data[catIndex].items[itemIndex];
    document.getElementById('categorySelect').value = catIndex;
    document.getElementById('labelName').value = item.label;
    document.getElementById('labelText').value = item.content;
    
    document.getElementById('addItemBtn').innerText = '保存修改';
    document.getElementById('cancelEditBtn').style.display = 'block';
    
    // 滚动到编辑区
    // document.querySelector('.manage-card').scrollIntoView({ behavior: 'smooth' }); // 可选
    
    renderManageView();
}

function cancelEditing() {
    editingState = null;
    
    document.getElementById('labelName').value = '';
    document.getElementById('labelText').value = '';
    
    document.getElementById('addItemBtn').innerText = '添加一条文案';
    document.getElementById('cancelEditBtn').style.display = 'none';
    
    renderManageView();
}

// --- 终极注入函数 ---
function insertTextToPageEnhanced(text) {
    function getShadowActiveElement(root) {
        let el = root.activeElement;
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement;
        }
        return el;
    }

    const el = getShadowActiveElement(document);
    if (!el) return;

    if (el.tagName === 'IFRAME') {
        return;
    }

    el.focus();
    const isInput = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';

    if (!isInput && el.isContentEditable) {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            clipboardData: dataTransfer
        });
        el.dispatchEvent(pasteEvent);
        return;
    }

    if (isInput) {
        const start = el.selectionStart || 0;
        const end = el.selectionEnd || 0;
        const originalVal = el.value;
        const newVal = originalVal.substring(0, start) + text + originalVal.substring(end);

        const valueSetter = Object.getOwnPropertyDescriptor(el, 'value')?.set;
        const prototype = Object.getPrototypeOf(el);
        const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

        if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
            prototypeValueSetter.call(el, newVal);
        } else if (valueSetter) {
            valueSetter.call(el, newVal);
        } else {
            el.value = newVal;
        }

        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        
        try {
            el.selectionStart = el.selectionEnd = start + text.length;
        } catch(e) {}
    }
}

// 5. 渲染视图 A：生成页
function renderGenerateView() {
    const navContainer = document.getElementById('categoryNavContainer');
    const contentContainer = document.getElementById('renderArea');
    
    navContainer.innerHTML = '';
    contentContainer.innerHTML = '';

    if (data.length === 0) {
        navContainer.style.display = 'none';
        contentContainer.innerHTML = '<div style="text-align:center; color:#94a3b8; margin-top:40px; font-size:12px;">暂无数据<br>请前往“管理”页添加</div>';
        return;
    }
    
    navContainer.style.display = 'flex';

    data.forEach((cat, index) => {
        const navItem = document.createElement('div');
        
        let classes = 'nav-item';
        const hasSelection = selectedItems.some(sel => sel.catIndex === index);
        
        if (index === currentCatIndex) {
            classes += ' active'; 
        } else if (hasSelection) {
            classes += ' has-selection'; 
        }
        
        navItem.className = classes;
        navItem.innerText = cat.name;
        
        navItem.addEventListener('click', () => {
            currentCatIndex = index;
            saveAppState(); 
            renderGenerateView();
        });
        navContainer.appendChild(navItem);
    });

    const activeCat = data[currentCatIndex];
    if (activeCat) {
        const tagsWrapper = document.createElement('div');
        tagsWrapper.className = 'tags-wrapper';

        if (activeCat.items.length === 0) {
            tagsWrapper.innerHTML = '<div style="width:100%; text-align:center; color:#cbd5e1; margin-top:20px;">(该分类下暂无标签)</div>';
        } else {
            activeCat.items.forEach((item, itemIndex) => {
                const btn = document.createElement('button');
                btn.className = 'chip-btn';
                btn.innerText = item.label;
                btn.title = item.content;
                
                const isSelected = selectedItems.some(
                    sel => sel.catIndex === currentCatIndex && sel.itemIndex === itemIndex
                );
                if (isSelected) {
                    btn.classList.add('active');
                }
                
                btn.addEventListener('click', () => {
                    toggleSelection(currentCatIndex, itemIndex);
                });
                
                tagsWrapper.appendChild(btn);
            });
        }
        contentContainer.appendChild(tagsWrapper);
    }
}

function toggleSelection(catIndex, itemIndex) {
    const existingIndex = selectedItems.findIndex(
        sel => sel.catIndex === catIndex && sel.itemIndex === itemIndex
    );

    if (existingIndex !== -1) {
        selectedItems.splice(existingIndex, 1);
    } else {
        selectedItems.push({ catIndex, itemIndex });
    }

    saveAppState(); 
    renderGenerateView();
    generateText();
}

function generateText() {
    const output = document.getElementById('finalOutput');
    if (selectedItems.length === 0) {
    } else {
        const textParts = selectedItems.map(sel => {
            const cat = data[sel.catIndex];
            if (cat && cat.items[sel.itemIndex]) {
                return cat.items[sel.itemIndex].content;
            }
            return '';
        });
        output.value = textParts.join(''); 
    }
    saveAppState();
    output.scrollTop = output.scrollHeight;
}

// 6. 渲染视图 B：管理页 (含分类编辑按钮)
function renderManageView() {
    const container = document.getElementById('manageListArea');
    container.innerHTML = '';

    if (data.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:#cbd5e1; padding:20px;">列表为空</div>';
        return;
    }

    data.forEach((cat, catIndex) => {
        const catRow = document.createElement('div');
        catRow.className = 'manage-cat-row';
        catRow.innerHTML = `<span>${cat.name}</span>`;
        
        // 按钮组
        const btnGroup = document.createElement('div');
        btnGroup.style.display = 'flex';
        btnGroup.style.gap = '4px';

        // --- 新增：分类编辑按钮 ---
        const editCatBtn = document.createElement('button');
        editCatBtn.className = 'secondary icon-btn';
        editCatBtn.style.color = '#3b82f6';
        editCatBtn.style.backgroundColor = '#eff6ff';
        editCatBtn.style.border = '1px solid #dbeafe';
        editCatBtn.innerHTML = '✎';
        editCatBtn.title = '修改分类名称';
        editCatBtn.onclick = () => {
            startEditingCategory(catIndex);
        };

        const upBtn = document.createElement('button');
        upBtn.className = 'secondary icon-btn';
        upBtn.innerHTML = '↑';
        if (catIndex === 0) {
            upBtn.disabled = true;
            upBtn.style.opacity = '0.3';
            upBtn.style.cursor = 'default';
        } else {
            upBtn.onclick = () => moveCategory(catIndex, -1);
        }

        const downBtn = document.createElement('button');
        downBtn.className = 'secondary icon-btn';
        downBtn.innerHTML = '↓';
        if (catIndex === data.length - 1) {
            downBtn.disabled = true;
            downBtn.style.opacity = '0.3';
            downBtn.style.cursor = 'default';
        } else {
            downBtn.onclick = () => moveCategory(catIndex, 1);
        }

        const delCatBtn = document.createElement('button');
        delCatBtn.className = 'danger icon-btn';
        delCatBtn.innerText = '删';
        delCatBtn.onclick = () => {
            if (confirm(`删除分类 "${cat.name}" 及旗下所有内容？`)) {
                if (editingCategoryIndex === catIndex) cancelEditingCategory(); // 退出编辑状态
                data.splice(catIndex, 1);
                if (currentCatIndex >= data.length) {
                    currentCatIndex = Math.max(0, data.length - 1);
                }
                saveData(); 
            }
        };

        btnGroup.appendChild(editCatBtn); // 加入编辑按钮
        btnGroup.appendChild(upBtn);
        btnGroup.appendChild(downBtn);
        btnGroup.appendChild(delCatBtn);
        catRow.appendChild(btnGroup);
        container.appendChild(catRow);

        if (cat.items.length === 0) {
            const emptyTip = document.createElement('div');
            emptyTip.innerText = '暂无条目';
            emptyTip.style.padding = '4px 8px 8px 20px';
            emptyTip.style.color = '#cbd5e1';
            emptyTip.style.fontSize = '11px';
            container.appendChild(emptyTip);
        } else {
            cat.items.forEach((item, itemIndex) => {
                const itemRow = document.createElement('div');
                itemRow.className = 'manage-item-row';
                
                if (editingState && editingState.catIndex === catIndex && editingState.itemIndex === itemIndex) {
                    itemRow.classList.add('editing');
                }
                
                const infoDiv = document.createElement('div');
                infoDiv.style.display = 'flex';
                infoDiv.style.alignItems = 'center';
                infoDiv.style.overflow = 'hidden';
                
                const labelSpan = document.createElement('span');
                labelSpan.innerText = item.label;
                labelSpan.style.fontWeight = 'bold';
                labelSpan.style.fontSize = '12px';
                
                const previewSpan = document.createElement('span');
                previewSpan.className = 'item-preview';
                previewSpan.innerText = item.content;
                
                infoDiv.appendChild(labelSpan);
                infoDiv.appendChild(previewSpan);

                const itemBtnGroup = document.createElement('div');
                itemBtnGroup.style.display = 'flex';
                itemBtnGroup.style.gap = '4px';

                const editBtn = document.createElement('button');
                editBtn.className = 'secondary icon-btn';
                editBtn.style.color = '#3b82f6';
                editBtn.style.backgroundColor = '#eff6ff';
                editBtn.style.border = '1px solid #dbeafe';
                editBtn.innerHTML = '✎'; 
                editBtn.onclick = () => {
                    startEditing(catIndex, itemIndex);
                };

                const delItemBtn = document.createElement('button');
                delItemBtn.className = 'outline icon-btn';
                delItemBtn.style.color = '#ef4444';
                delItemBtn.style.borderColor = '#fee2e2';
                delItemBtn.innerHTML = '&times;';
                delItemBtn.onclick = () => {
                    if (confirm(`删除标签 "${item.label}"？`)) {
                        data[catIndex].items.splice(itemIndex, 1);
                        if (editingState && editingState.catIndex === catIndex && editingState.itemIndex === itemIndex) {
                            cancelEditing(); 
                        }
                        saveData();
                    }
                };

                itemBtnGroup.appendChild(editBtn);
                itemBtnGroup.appendChild(delItemBtn);

                itemRow.appendChild(infoDiv);
                itemRow.appendChild(itemBtnGroup);
                container.appendChild(itemRow);
            });
        }
    });
}

function moveCategory(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= data.length) return;
    [data[index], data[targetIndex]] = [data[targetIndex], data[index]];

    selectedItems.forEach(item => {
        if (item.catIndex === index) {
            item.catIndex = targetIndex;
        } else if (item.catIndex === targetIndex) {
            item.catIndex = index;
        }
    });
    
    if (editingState) {
        if (editingState.catIndex === index) {
            editingState.catIndex = targetIndex;
        } else if (editingState.catIndex === targetIndex) {
            editingState.catIndex = index;
        }
    }
    
    // 如果正在编辑分类，更新索引
    if (editingCategoryIndex === index) {
        editingCategoryIndex = targetIndex;
    } else if (editingCategoryIndex === targetIndex) {
        editingCategoryIndex = index;
    }

    if (currentCatIndex === index) {
        currentCatIndex = targetIndex;
    } else if (currentCatIndex === targetIndex) {
        currentCatIndex = index;
    }
    saveData();
}

function updateCategorySelect() {
    const select = document.getElementById('categorySelect');
    const currentVal = select.value; 

    select.innerHTML = '<option value="">选择分类...</option>';
    data.forEach((cat, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.innerText = cat.name;
        select.appendChild(option);
    });

    if (editingState) {
        select.value = editingState.catIndex;
    } else if (currentVal !== "" && data[currentVal]) {
        select.value = currentVal;
    } else if (data.length > 0) {
        select.value = currentCatIndex;
    }
}

function showToast(msg, isError = false) {
    const toast = document.getElementById('toast');
    toast.innerText = msg;
    toast.style.background = isError ? '#ef4444' : '#10b981';
    toast.style.display = 'block';
    setTimeout(() => { toast.style.display = 'none'; }, 2000);
}