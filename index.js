
const EXTENSION_ID = 'rp-situation-generator';
const BUTTON_ID = 'rpsg-generate-button';
const PANEL_ID = 'rpsg-panel';
const SETTINGS_ID = 'rpsg-settings';
const PROFILE_SELECT_ID = 'rpsg-connection-profile';

const GENERATOR_PROMPT = `
You are a roleplay situation-suggestion assistant. Read the CURRENT conversation context, including the latest scene, established lore, characters present, relationships, location, time, and unresolved events.

Generate exactly THREE distinct, concise suggestions for what could naturally happen next.

Rules:
- Base every suggestion on the actual current roleplay context. Do not invent established facts or contradict the lore.
- Create fresh situations by combining details from the current story; do not use a fixed list of generic events.
- Make the three options meaningfully different in direction and tone.
- Suggestions may be everyday developments, character interactions, discoveries, complications, opportunities, or unexpected events, depending on what fits the current scene.
- Keep each suggestion short: 1–3 sentences.
- Do not continue or write the roleplay scene itself.
- Never write, decide, or assume the user's dialogue, actions, thoughts, feelings, reactions, or choices.
- Do not force romance, conflict, danger, intimacy, or dramatic twists.
- Do not repeat events that have already happened.
- Output ONLY valid JSON in this exact structure:
{
  "situations": [
    {"title": "Short Thai title", "text": "Short Thai situation"},
    {"title": "Short Thai title", "text": "Short Thai situation"},
    {"title": "Short Thai title", "text": "Short Thai situation"}
  ]
}
Write the titles and suggestions in Thai unless the roleplay context clearly requires another language.
`;

function notify(message, type = 'info') {
    if (window.toastr?.[type]) {
        window.toastr[type](message, 'RP Situation Generator');
    } else {
        console.log(`[RP Situation Generator] ${message}`);
    }
}

function getContext() {
    return window.SillyTavern?.getContext?.();
}

/* ------------------------------
   Connection Profile Settings
------------------------------ */

function getExtensionSettings(context = getContext()) {
    if (!context) return null;

    if (!context.extensionSettings) {
        context.extensionSettings = {};
    }

    if (!context.extensionSettings[EXTENSION_ID]) {
        context.extensionSettings[EXTENSION_ID] = {};
    }

    return context.extensionSettings[EXTENSION_ID];
}

function getSelectedProfileId() {
    const settings = getExtensionSettings();
    return settings?.connectionProfileId || '';
}

function saveSelectedProfile(profileId) {
    const context = getContext();
    const settings = getExtensionSettings(context);

    if (!context || !settings) return;

    settings.connectionProfileId = profileId || '';

    if (typeof context.saveSettingsDebounced === 'function') {
        context.saveSettingsDebounced();
    }

    if (profileId) {
        notify('บันทึก Connection Profile แล้ว', 'success');
    } else {
        notify('กลับไปใช้ API หลักของแชตแล้ว', 'info');
    }
}

function getConnectionService() {
    const context = getContext();
    return context?.ConnectionManagerRequestService || null;
}

function createSettingsUI() {
    const context = getContext();
    if (!context) return false;

    const settingsContainer =
        document.querySelector('#extensions_settings2') ||
        document.querySelector('#extensions_settings');

    if (!settingsContainer) return false;

    if (document.getElementById(SETTINGS_ID)) {
        return true;
    }

    const section = document.createElement('div');
    section.id = SETTINGS_ID;
    section.className = 'rpsg-settings';
    section.style.cssText = `
        margin: 12px 0;
        padding: 12px;
        border: 1px solid var(--SmartThemeBorderColor, #555);
        border-radius: 8px;
    `;

    section.innerHTML = `
        <div style="font-weight:600; margin-bottom:8px;">
            RP Situation Generator
        </div>

        <div style="margin-bottom:8px;">
            <label for="${PROFILE_SELECT_ID}">
                Connection Profile API
            </label>
        </div>

        <select
            id="${PROFILE_SELECT_ID}"
            class="text_pole"
            style="width:100%;"
        >
            <option value="">ใช้ API หลักของแชต</option>
        </select>

        <small style="
            display:block;
            margin-top:8px;
            opacity:.7;
            line-height:1.5;
        ">
            เลือก Profile ที่ต้องการใช้สร้างสถานการณ์
            หากไม่เลือก ระบบจะใช้ API หลักของแชตตามปกติ
        </small>
    `;

    settingsContainer.appendChild(section);

    initializeProfileDropdown();

    return true;
}

function initializeProfileDropdown() {
    const select = document.getElementById(PROFILE_SELECT_ID);
    if (!select) return;

    const service = getConnectionService();
    const selectedId = getSelectedProfileId();

    select.innerHTML = '<option value="">ใช้ API หลักของแชต</option>';

    if (!service) {
        select.disabled = true;
        select.innerHTML = `
            <option value="">ไม่พบ Connection Manager</option>
        `;
        return;
    }

    select.disabled = false;

    try {
        if (typeof service.handleDropdown === 'function') {
            service.handleDropdown(
                `#${PROFILE_SELECT_ID}`,
                selectedId,
                (profile) => {
                    saveSelectedProfile(profile?.id || '');
                }
            );
        } else {
            populateProfilesManually(service, select, selectedId);
        }
    } catch (error) {
        console.error('[RP Situation Generator] Profile dropdown error:', error);
        populateProfilesManually(service, select, selectedId);
    }
}

function populateProfilesManually(service, select, selectedId) {
    select.innerHTML = '<option value="">ใช้ API หลักของแชต</option>';

    try {
        const profiles = service.getSupportedProfiles?.() || [];

        profiles.forEach(profile => {
            if (!profile?.id) return;

            const option = document.createElement('option');
            option.value = profile.id;
            option.textContent = profile.name || profile.id;
            select.appendChild(option);
        });

        select.value = selectedId || '';

        select.addEventListener('change', () => {
            saveSelectedProfile(select.value);
        });
    } catch (error) {
        console.error('[RP Situation Generator] Cannot load profiles:', error);
        select.disabled = true;
    }
}

let settingsObserver = null;

function observeSettingsContainer() {
    if (settingsObserver) return;

    settingsObserver = new MutationObserver(() => {
        if (!document.getElementById(SETTINGS_ID)) {
            createSettingsUI();
        }
    });

    settingsObserver.observe(document.body, {
        childList: true,
        subtree: true
    });
}

/* ------------------------------
   Main Button
------------------------------ */

function ensureButton() {
    if (document.getElementById(BUTTON_ID)) return true;

    const sendForm = document.querySelector('#send_form');
    if (!sendForm) return false;

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.className = 'menu_button rpsg-button';
    button.innerHTML = '<i class="fa-solid fa-dice"></i><span>สุ่มสถานการณ์ ×3</span>';
    button.title = 'สร้างสถานการณ์ต่อจากบริบท RP ปัจจุบัน';
    button.addEventListener('click', generateSituations);

    const sendButton = sendForm.querySelector('#send_but');
    if (sendButton?.parentElement) {
        sendButton.parentElement.insertBefore(button, sendButton);
    } else {
        sendForm.appendChild(button);
    }

    return true;
}

/* ------------------------------
   Result Panel
------------------------------ */

function openPanel(panel) {
    if (panel instanceof HTMLDialogElement) {
        if (!panel.open) panel.showModal();
    } else {
        panel.classList.add('is-open');
    }
}

function closePanel(panel) {
    if (panel instanceof HTMLDialogElement) {
        if (panel.open) panel.close();
    } else {
        panel.classList.remove('is-open');
    }
}

function createPanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;

    // Native dialog uses the browser's top layer.
    panel = document.createElement('dialog');
    panel.id = PANEL_ID;
    panel.className = 'rpsg-panel';
    panel.setAttribute('aria-label', 'RP Situation Generator');

    panel.innerHTML = `
      <div class="rpsg-panel-head">
        <div>
          <div class="rpsg-eyebrow">ROLEPLAY TOOL</div>
          <div class="rpsg-heading">Situation Generator</div>
        </div>
        <button type="button" class="rpsg-close" aria-label="Close">×</button>
      </div>

      <div class="rpsg-status">กดปุ่มเพื่อสร้างสถานการณ์จากฉากปัจจุบัน</div>

      <div class="rpsg-results"></div>

      <div class="rpsg-panel-foot">
        <span>สร้างจากบริบทแชตล่าสุด · ไม่ส่งข้อความเข้าแชต</span>
        <button type="button" class="rpsg-again">สุ่มใหม่</button>
      </div>
    `;

    document.body.appendChild(panel);

    panel.querySelector('.rpsg-close').addEventListener('click', () => {
        closePanel(panel);
    });

    panel.querySelector('.rpsg-again').addEventListener('click', generateSituations);

    // Clicking the backdrop closes the dialog.
    panel.addEventListener('click', (event) => {
        if (event.target === panel) {
            closePanel(panel);
        }
    });

    return panel;
}

function setLoading(isLoading) {
    const button = document.getElementById(BUTTON_ID);
    const panel = createPanel();
    const status = panel.querySelector('.rpsg-status');
    const again = panel.querySelector('.rpsg-again');

    if (button) {
        button.disabled = isLoading;
        button.classList.toggle('is-loading', isLoading);
    }

    again.disabled = isLoading;

    status.textContent = isLoading
        ? 'กำลังอ่านบริบทและสร้างสถานการณ์ 3 แบบ…'
        : 'เลือกสถานการณ์ที่สนใจ แล้วกด Copy เพื่อนำไปวางในแชต';
}

/* ------------------------------
   Response Parsing
------------------------------ */

function extractResponseText(raw) {
    if (typeof raw === 'string') return raw.trim();
    if (raw == null) return '';

    if (typeof raw === 'object') {
        for (const key of ['text', 'content', 'response', 'result', 'output', 'message']) {
            if (typeof raw[key] === 'string' && raw[key].trim()) {
                return raw[key].trim();
            }
        }

        if (Array.isArray(raw)) {
            return raw
                .map(part => typeof part === 'string' ? part : (part?.text || part?.content || ''))
                .filter(Boolean)
                .join('\n')
                .trim();
        }
    }

    return String(raw).trim();
}

function findJsonObject(source) {
    const first = source.indexOf('{');
    if (first < 0) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = first; i < source.length; i++) {
        const ch = source[i];

        if (inString) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inString = false;
            continue;
        }

        if (ch === '"') inString = true;
        else if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) {
            return source.slice(first, i + 1);
        }
    }

    return null;
}

function normalizeSituationItems(value) {
    if (!Array.isArray(value)) return [];

    return value.map((item, index) => {
        if (typeof item === 'string') {
            return {
                title: `สถานการณ์ ${index + 1}`,
                text: item.trim()
            };
        }

        if (!item || typeof item !== 'object') return null;

        const title = item.title ?? item.name ?? item.heading ?? `สถานการณ์ ${index + 1}`;
        const text = item.text ?? item.description ?? item.situation ?? item.content ?? item.prompt ?? '';

        return {
            title: String(title),
            text: String(text).trim()
        };
    }).filter(item => item && item.text).slice(0, 3);
}

function parseResult(raw) {
    const response = extractResponseText(raw)
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

    if (!response) {
        throw new Error('AI ส่งคำตอบกลับมาเป็นค่าว่าง ลองกดสุ่มใหม่อีกครั้ง');
    }

    const candidates = [response, findJsonObject(response)].filter(Boolean);

    for (const candidate of candidates) {
        try {
            const parsed = JSON.parse(candidate);

            const list = Array.isArray(parsed)
                ? parsed
                : (parsed.situations ?? parsed.suggestions ?? parsed.options ?? parsed.items);

            const items = normalizeSituationItems(list);

            if (items.length === 3) return items;
        } catch (_) {
            // Try the next representation.
        }
    }

    const numbered = response.match(
        /(?:^|\n)\s*(?:[1-3][.)、]|ตัวเลือก\s*[1-3][:)：.-])\s*[\s\S]*?(?=(?:\n\s*(?:[1-3][.)、]|ตัวเลือก\s*[1-3][:)：.-]))|$)/g
    );

    if (numbered?.length === 3) {
        const items = numbered.map((part, index) => ({
            title: `สถานการณ์ ${index + 1}`,
            text: part.replace(/^\s*(?:[1-3][.)、]|ตัวเลือก\s*[1-3][:)：.-])\s*/, '').trim()
        })).filter(item => item.text);

        if (items.length === 3) return items;
    }

    console.warn('[RP Situation Generator] Unparsed AI response:', response);

    throw new Error('AI สร้างคำตอบแล้ว แต่รูปแบบไม่ตรงที่ระบบอ่านได้ กรุณากดสุ่มใหม่อีกครั้ง');
}

/* ------------------------------
   Render Cards
------------------------------ */

function renderSituations(items) {
    const panel = createPanel();
    const results = panel.querySelector('.rpsg-results');

    results.replaceChildren();

    items.forEach((item, index) => {
        const title = String(item.title || `สถานการณ์ ${index + 1}`);
        const text = String(item.text || item.description || '').trim();

        if (!text) return;

        const card = document.createElement('article');
        card.className = 'rpsg-card';

        const top = document.createElement('div');
        top.className = 'rpsg-card-top';

        const number = document.createElement('span');
        number.className = 'rpsg-number';
        number.textContent = String(index + 1).padStart(2, '0');

        const heading = document.createElement('strong');
        heading.className = 'rpsg-card-title';
        heading.textContent = title;

        top.append(number, heading);

        const description = document.createElement('p');
        description.className = 'rpsg-card-text';
        description.textContent = text;

        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'rpsg-copy';
        copy.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';

        copy.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(text);

                copy.innerHTML = '<i class="fa-solid fa-check"></i> Copied';
                notify('คัดลอกสถานการณ์แล้ว', 'success');

                setTimeout(() => {
                    copy.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
                }, 1300);

            } catch (error) {
                const area = document.createElement('textarea');
                area.value = text;
                document.body.appendChild(area);
                area.select();
                document.execCommand('copy');
                area.remove();

                copy.textContent = 'Copied';

                setTimeout(() => {
                    copy.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
                }, 1300);
            }
        });

        card.append(top, description, copy);
        results.appendChild(card);
    });

    if (!results.children.length) {
        throw new Error('ไม่พบสถานการณ์ในผลลัพธ์จาก AI');
    }

    panel.querySelector('.rpsg-status').textContent =
        'เลือกสถานการณ์ที่สนใจ แล้วกด Copy เพื่อนำไปวางในแชต';

    openPanel(panel);
    results.scrollTop = 0;
}

/* ------------------------------
   Profile Prompt
------------------------------ */

function buildProfilePrompt(chat) {
    const recentMessages = chat
        .filter(message => {
            return message &&
                typeof message.mes === 'string' &&
                message.mes.trim() &&
                !message.is_system;
        })
        .slice(-30);

    const conversation = recentMessages.map(message => {
        const speaker = message.is_user
            ? 'User'
            : (message.name || 'Character');

        return `${speaker}: ${message.mes}`;
    }).join('\n\n');

    return `
CURRENT ROLEPLAY CONVERSATION:
${conversation}

TASK:
${GENERATOR_PROMPT}
`;
}

async function generateWithProfile(context, profileId) {
    const service = getConnectionService();

    if (!service || typeof service.sendRequest !== 'function') {
        throw new Error('ไม่พบ Connection Manager หรือไม่สามารถเรียกใช้ Profile API ได้');
    }

    const profiles = service.getSupportedProfiles?.() || [];
    const selectedProfile = profiles.find(profile => profile.id === profileId);

    if (!selectedProfile) {
        throw new Error('ไม่พบ Connection Profile ที่เลือกไว้ กรุณาเลือก Profile ใหม่ในหน้าตั้งค่าส่วนขยาย');
    }

    if (typeof service.isProfileSupported === 'function' &&
        !service.isProfileSupported(selectedProfile)) {
        throw new Error('Connection Profile นี้ไม่รองรับการใช้งาน กรุณาเลือก Chat Completion หรือ Text Completion Profile');
    }

    const prompt = buildProfilePrompt(context.chat);

    const result = await service.sendRequest(
        profileId,
        prompt,
        1200,
        {
            stream: false,
            extractData: true,
            includePreset: true,
            includeInstruct: true
        }
    );

    return result?.content ?? result;
}

/* ------------------------------
   Generate Situations
------------------------------ */

async function generateSituations() {
    const context = getContext();

    if (!context) {
        notify('ยังเชื่อมต่อกับ SillyTavern ไม่ได้ กรุณารีเฟรชหน้าแชต', 'error');
        return;
    }

    if (!Array.isArray(context.chat) || context.chat.length === 0) {
        notify('ยังไม่มีประวัติแชตให้ใช้อ้างอิง', 'warning');
        return;
    }

    const profileId = getSelectedProfileId();

    // Keep the original quiet generation method when no profile is selected.
    if (!profileId && typeof context.generateQuietPrompt !== 'function') {
        notify('SillyTavern รุ่นนี้ไม่พบ generateQuietPrompt กรุณาอัปเดต SillyTavern', 'error');
        return;
    }

    const panel = createPanel();

    openPanel(panel);
    panel.querySelector('.rpsg-results').replaceChildren();

    setLoading(true);

    try {
        let raw;

        if (profileId) {
            raw = await generateWithProfile(context, profileId);
        } else {
            raw = await context.generateQuietPrompt({
                quietPrompt: GENERATOR_PROMPT
            });
        }

        console.debug('[RP Situation Generator] Generation returned:', typeof raw, raw);

        const situations = parseResult(raw);

        if (situations.length !== 3) {
            throw new Error(`AI สร้างมา ${situations.length} รายการ ต้องการ 3 รายการพอดี ลองกดสุ่มใหม่`);
        }

        renderSituations(situations);

    } catch (error) {
        console.error('[RP Situation Generator]', error);

        panel.querySelector('.rpsg-status').textContent =
            error?.message || 'เกิดข้อผิดพลาดระหว่างสร้างสถานการณ์';

        notify(error?.message || 'สร้างสถานการณ์ไม่สำเร็จ', 'error');

    } finally {
        setLoading(false);
    }
}

/* ------------------------------
   Initialize
------------------------------ */

function initialize() {
    if (!ensureButton()) {
        const observer = new MutationObserver(() => {
            if (ensureButton()) observer.disconnect();
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        setTimeout(() => observer.disconnect(), 30000);
    }

    createSettingsUI();
    observeSettingsContainer();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
} else {
    initialize();
}

const ctx = getContext();

if (ctx?.eventSource && ctx?.event_types?.APP_READY) {
    ctx.eventSource.on(ctx.event_types.APP_READY, initialize);
}
