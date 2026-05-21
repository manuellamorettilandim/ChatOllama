document.addEventListener('DOMContentLoaded', () => {
    // --- STYLING MARKED (CUSTOM CODE BLOCKS) ---
    const renderer = new marked.Renderer();
    renderer.code = function(code, language) {
        const langName = language || 'text';
        const id = 'code-' + Math.random().toString(36).substring(2, 11);
        return `
            <div class="code-block-container">
                <div class="code-block-header">
                    <span class="code-lang">${langName}</span>
                    <button class="copy-code-btn" onclick="copyToClipboard('${id}', this)">
                        <i class="fa-regular fa-copy"></i> Copiar
                    </button>
                </div>
                <pre><code class="language-${langName}" id="${id}">${escapeHtml(code)}</code></pre>
            </div>
        `;
    };
    
    marked.setOptions({
        renderer: renderer,
        breaks: true,
        gfm: true
    });

    function escapeHtml(text) {
        return text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    // Expose clipboard copy globally
    window.copyToClipboard = function(id, button) {
        const codeElement = document.getElementById(id);
        if (!codeElement) return;
        
        const text = codeElement.innerText;
        navigator.clipboard.writeText(text).then(() => {
            const originalHtml = button.innerHTML;
            button.innerHTML = '<i class="fa-solid fa-check" style="color: #10b981;"></i> Copiado!';
            setTimeout(() => {
                button.innerHTML = originalHtml;
            }, 2000);
        }).catch(err => {
            console.error('Erro ao copiar código:', err);
        });
    };

    // --- STATE MANAGEMENT ---
    let chats = JSON.parse(localStorage.getItem('ollama_chats')) || [];
    let currentChatId = localStorage.getItem('ollama_current_chat_id') || null;
    let currentModel = localStorage.getItem('ollama_model') || 'qwen2.5:0.5b';
    let systemPrompt = localStorage.getItem('ollama_system_prompt') || 'Você é um assistente virtual prestativo, inteligente e muito amigável.';
    let isGenerating = false;

    // --- DOM ELEMENTS ---
    const sidebar = document.getElementById('sidebar');
    const menuBtn = document.getElementById('menu-btn');
    const closeSidebarBtn = document.getElementById('close-sidebar-btn');
    const newChatBtn = document.getElementById('new-chat-btn');
    const chatList = document.getElementById('chat-list');
    const currentChatTitle = document.getElementById('current-chat-title');
    const currentModelBadge = document.getElementById('current-model-badge');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const messagesContainer = document.getElementById('messages-container');
    const welcomeContainer = document.getElementById('welcome-container');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const statusIndicator = document.getElementById('status-indicator');
    const statusText = document.getElementById('status-text');
    
    // Settings Modal elements
    const settingsModal = document.getElementById('settings-modal');
    const settingsTriggerBtn = document.getElementById('settings-trigger-btn');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
    const saveSettingsBtn = document.getElementById('save-settings-btn');
    const modelSelectInput = document.getElementById('model-select');
    const systemPromptInput = document.getElementById('system-prompt');
    const suggestionCards = document.querySelectorAll('.suggestion-card');

    // --- INITIALIZATION ---
    function init() {
        currentModelBadge.textContent = currentModel;
        modelSelectInput.value = currentModel;
        systemPromptInput.value = systemPrompt;
        
        loadChats();
        
        if (!currentChatId && chats.length > 0) {
            currentChatId = chats[0].id;
        }
        
        if (currentChatId) {
            selectChat(currentChatId);
        } else {
            showWelcomeScreen();
        }
        
        checkServerStatus();
        // Poll status every 10 seconds
        setInterval(checkServerStatus, 10000);
        
        adjustTextareaHeight();
    }

    // --- OLLAMA STATUS CHECK ---
    let useDirectOllama = false;

    async function checkServerStatus() {
        // 1. Tenta verificar se o nosso backend em Flask está online e conectado
        try {
            const response = await fetch('/api/status');
            if (response.ok) {
                const data = await response.json();
                if (data.status === 'connected') {
                    statusIndicator.className = 'status-indicator connected';
                    statusText.textContent = 'Ollama Conectado (Flask)';
                    useDirectOllama = false;
                    return;
                }
            }
        } catch (e) {
            // Se falhar, tenta fallback direto para o Ollama
        }

        // 2. Fallback: Tenta conectar direto no Ollama local na porta 11434
        try {
            const response = await fetch('http://localhost:11434/');
            if (response.ok) {
                statusIndicator.className = 'status-indicator connected';
                statusText.textContent = 'Ollama Conectado (Direto)';
                useDirectOllama = true;
                return;
            }
        } catch (e) {
            // Ambos offline
        }

        statusIndicator.className = 'status-indicator disconnected';
        statusText.textContent = 'Ollama Offline';
    }

    // --- CHAT ACTIONS & SIDEBAR ---
    function saveChatsToLocalStorage() {
        localStorage.setItem('ollama_chats', JSON.stringify(chats));
        localStorage.setItem('ollama_current_chat_id', currentChatId);
    }

    function loadChats() {
        chatList.innerHTML = '';
        chats.forEach(chat => {
            const chatItem = document.createElement('div');
            chatItem.className = `chat-item ${chat.id === currentChatId ? 'active' : ''}`;
            chatItem.dataset.id = chat.id;
            
            chatItem.innerHTML = `
                <i class="fa-regular fa-message"></i>
                <span class="chat-item-name">${escapeHtml(chat.title)}</span>
                <button class="delete-chat-btn" title="Excluir Conversa">
                    <i class="fa-solid fa-trash"></i>
                </button>
            `;
            
            chatItem.addEventListener('click', (e) => {
                if (e.target.closest('.delete-chat-btn')) {
                    e.stopPropagation();
                    deleteChat(chat.id);
                } else {
                    selectChat(chat.id);
                    // Close sidebar on mobile after choosing chat
                    if (window.innerWidth <= 768) {
                        sidebar.classList.remove('open');
                    }
                }
            });
            
            chatList.appendChild(chatItem);
        });
    }

    function selectChat(id) {
        currentChatId = id;
        saveChatsToLocalStorage();
        
        // Highlight active chat in list
        document.querySelectorAll('.chat-item').forEach(item => {
            item.classList.toggle('active', item.dataset.id === id);
        });
        
        const activeChat = chats.find(c => c.id === id);
        if (activeChat) {
            currentChatTitle.textContent = activeChat.title;
            renderMessages(activeChat.messages);
        } else {
            showWelcomeScreen();
        }
    }

    function createNewChat(initialTitle = 'Nova Conversa') {
        const newId = 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
        const newChatObj = {
            id: newId,
            title: initialTitle,
            messages: []
        };
        
        chats.unshift(newChatObj); // Add to the top of list
        currentChatId = newId;
        currentChatTitle.textContent = initialTitle;
        
        saveChatsToLocalStorage();
        loadChats();
        showWelcomeScreen();
        
        return newChatObj;
    }

    function deleteChat(id) {
        chats = chats.filter(c => c.id !== id);
        
        if (currentChatId === id) {
            currentChatId = chats.length > 0 ? chats[0].id : null;
        }
        
        saveChatsToLocalStorage();
        loadChats();
        
        if (currentChatId) {
            selectChat(currentChatId);
        } else {
            showWelcomeScreen();
        }
    }

    function showWelcomeScreen() {
        welcomeContainer.style.display = 'flex';
        // Clear non-welcome message elements
        const messageElements = messagesContainer.querySelectorAll('.message-wrapper');
        messageElements.forEach(el => el.remove());
        currentChatTitle.textContent = 'Nova Conversa';
    }

    // --- MESSAGE RENDERING ---
    function renderMessages(messages) {
        // Clear all except welcome container
        const messageElements = messagesContainer.querySelectorAll('.message-wrapper');
        messageElements.forEach(el => el.remove());
        
        if (!messages || messages.length === 0) {
            welcomeContainer.style.display = 'flex';
            return;
        }
        
        welcomeContainer.style.display = 'none';
        
        // Filter out system messages from visual display
        messages.forEach(msg => {
            if (msg.role !== 'system') {
                appendMessageToUI(msg.role, msg.content);
            }
        });
        
        scrollToBottom();
    }

    function appendMessageToUI(role, content, isError = false) {
        welcomeContainer.style.display = 'none';
        
        const wrapper = document.createElement('div');
        wrapper.className = `message-wrapper ${role}`;
        
        const card = document.createElement('div');
        card.className = `message-card ${isError ? 'error' : ''}`;
        
        if (role === 'user') {
            card.textContent = content; // Text representation for security
        } else {
            // Render Markdown
            card.innerHTML = marked.parse(content);
            // Highlight code blocks
            card.querySelectorAll('pre code').forEach((block) => {
                hljs.highlightElement(block);
            });
        }
        
        wrapper.appendChild(card);
        messagesContainer.appendChild(wrapper);
        scrollToBottom();
        
        return card; // Return card element so we can stream into it
    }

    function scrollToBottom() {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    // --- STREAMING CHAT LOGIC ---
    async function sendMessage(text) {
        if (!text || text.trim() === '' || isGenerating) return;
        
        isGenerating = true;
        chatInput.value = '';
        adjustTextareaHeight();
        chatInput.disabled = true;
        sendBtn.disabled = true;
        
        // If there's no current chat, create one
        let activeChat = chats.find(c => c.id === currentChatId);
        if (!activeChat) {
            activeChat = createNewChat();
        }
        
        // Append user message to state
        activeChat.messages.push({ role: 'user', content: text });
        appendMessageToUI('user', text);
        
        // If it's the first message, update chat title
        if (activeChat.title === 'Nova Conversa') {
            const truncatedTitle = text.length > 25 ? text.substring(0, 25) + '...' : text;
            activeChat.title = truncatedTitle;
            currentChatTitle.textContent = truncatedTitle;
            loadChats();
        }
        
        // Save current user message
        saveChatsToLocalStorage();
        
        // Add assistant typing indicator placeholder
        const assistantWrapper = document.createElement('div');
        assistantWrapper.className = 'message-wrapper assistant';
        
        const assistantCard = document.createElement('div');
        assistantCard.className = 'message-card';
        assistantCard.innerHTML = `
            <div class="typing-indicator">
                <span class="typing-dot"></span>
                <span class="typing-dot"></span>
                <span class="typing-dot"></span>
            </div>
        `;
        assistantWrapper.appendChild(assistantCard);
        messagesContainer.appendChild(assistantWrapper);
        scrollToBottom();
        
        // Construct standard messages array including system prompt if set
        const payloadMessages = [];
        if (systemPrompt && systemPrompt.trim() !== '') {
            payloadMessages.push({ role: 'system', content: systemPrompt });
        }
        
        // Append conversation history
        activeChat.messages.forEach(msg => {
            payloadMessages.push(msg);
        });
        
        let assistantResponseBuffer = '';
        let hasError = false;
        
        try {
            let fetchUrl = '/api/chat';
            let fetchBody = {
                model: currentModel,
                messages: payloadMessages
            };

            // Se estiver usando Ollama direto, manda para a porta 11434 e força o stream no JSON
            if (useDirectOllama) {
                fetchUrl = 'http://localhost:11434/api/chat';
                fetchBody.stream = true;
            }

            const response = await fetch(fetchUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(fetchBody)
            });
            
            if (!response.ok) {
                throw new Error(`Erro na API (${response.status})`);
            }
            
            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let chunkBuffer = '';
            
            // Remove typing loader since data started arriving
            assistantCard.innerHTML = '';
            
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                chunkBuffer += decoder.decode(value, { stream: true });
                const lines = chunkBuffer.split('\n');
                
                // Keep the last partial line in the buffer
                chunkBuffer = lines.pop();
                
                for (const line of lines) {
                    if (line.trim() === '') continue;
                    
                    try {
                        const parsed = JSON.parse(line);
                        
                        if (parsed.error) {
                            hasError = true;
                            assistantResponseBuffer = parsed.error;
                            assistantCard.classList.add('error');
                            assistantCard.innerHTML = marked.parse(assistantResponseBuffer);
                            break;
                        }
                        
                        if (parsed.message && parsed.message.content) {
                            assistantResponseBuffer += parsed.message.content;
                            // Re-render markdown as it streams
                            assistantCard.innerHTML = marked.parse(assistantResponseBuffer);
                            
                            // Highlight completed code blocks only to save performance
                            assistantCard.querySelectorAll('pre code').forEach((block) => {
                                hljs.highlightElement(block);
                            });
                        }
                        
                        scrollToBottom();
                    } catch (err) {
                        console.error('Falha ao decodificar JSON chunk:', err, line);
                    }
                }
                
                if (hasError) break;
            }
            
            // Process any remaining text in the buffer
            if (chunkBuffer.trim() !== '' && !hasError) {
                try {
                    const parsed = JSON.parse(chunkBuffer);
                    if (parsed.message && parsed.message.content) {
                        assistantResponseBuffer += parsed.message.content;
                        assistantCard.innerHTML = marked.parse(assistantResponseBuffer);
                        assistantCard.querySelectorAll('pre code').forEach((block) => {
                            hljs.highlightElement(block);
                        });
                        scrollToBottom();
                    }
                } catch(e) {}
            }
            
        } catch (error) {
            console.error('Erro na requisição streaming:', error);
            hasError = true;
            assistantCard.classList.add('error');
            assistantResponseBuffer = `Falha de comunicação: ${error.message}. Verifique a conexão com o servidor local.`;
            assistantCard.innerHTML = marked.parse(assistantResponseBuffer);
        } finally {
            isGenerating = false;
            chatInput.disabled = false;
            chatInput.focus();
            
            if (!hasError && assistantResponseBuffer.trim() !== '') {
                // Save assistant message to state
                activeChat.messages.push({ role: 'assistant', content: assistantResponseBuffer });
                saveChatsToLocalStorage();
            }
            
            // Re-evaluate sending capacity
            evaluateSendButton();
        }
    }

    // --- INTERACTIVE ACTIONS ---
    function evaluateSendButton() {
        const text = chatInput.value.trim();
        sendBtn.disabled = text === '' || isGenerating;
    }

    function adjustTextareaHeight() {
        chatInput.style.height = 'auto';
        chatInput.style.height = `${chatInput.scrollHeight}px`;
    }

    // --- EVENT LISTENERS ---
    chatInput.addEventListener('input', () => {
        adjustTextareaHeight();
        evaluateSendButton();
    });

    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            const text = chatInput.value.trim();
            sendMessage(text);
        }
    });

    sendBtn.addEventListener('click', () => {
        const text = chatInput.value.trim();
        sendMessage(text);
    });

    newChatBtn.addEventListener('click', () => {
        createNewChat();
        if (window.innerWidth <= 768) {
            sidebar.classList.remove('open');
        }
        chatInput.focus();
    });

    clearChatBtn.addEventListener('click', () => {
        if (currentChatId) {
            const activeChat = chats.find(c => c.id === currentChatId);
            if (activeChat) {
                activeChat.messages = [];
                saveChatsToLocalStorage();
                renderMessages([]);
            }
        }
    });

    // Sidebar Toggles (Mobile support)
    menuBtn.addEventListener('click', () => {
        sidebar.classList.add('open');
    });

    closeSidebarBtn.addEventListener('click', () => {
        sidebar.classList.remove('open');
    });

    // Close sidebar on background click if mobile
    messagesContainer.addEventListener('click', () => {
        if (window.innerWidth <= 768) {
            sidebar.classList.remove('open');
        }
    });

    // Suggestion Cards listeners
    suggestionCards.forEach(card => {
        card.addEventListener('click', () => {
            const promptText = card.getAttribute('data-prompt');
            chatInput.value = promptText;
            adjustTextareaHeight();
            evaluateSendButton();
            sendMessage(promptText);
        });
    });

    // Modal Events
    settingsTriggerBtn.addEventListener('click', () => {
        settingsModal.classList.add('open');
    });

    const closeModal = () => {
        settingsModal.classList.remove('open');
        // Revert inputs to current state
        modelSelectInput.value = currentModel;
        systemPromptInput.value = systemPrompt;
    };

    closeModalBtn.addEventListener('click', closeModal);
    cancelSettingsBtn.addEventListener('click', closeModal);
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) {
            closeModal();
        }
    });

    saveSettingsBtn.addEventListener('click', () => {
        const newModel = modelSelectInput.value.trim();
        const newSystem = systemPromptInput.value.trim();
        
        if (newModel === '') {
            alert('Por favor, informe o modelo.');
            return;
        }
        
        currentModel = newModel;
        systemPrompt = newSystem;
        
        localStorage.setItem('ollama_model', currentModel);
        localStorage.setItem('ollama_system_prompt', systemPrompt);
        
        currentModelBadge.textContent = currentModel;
        
        settingsModal.classList.remove('open');
    });

    // Start App
    init();
});
