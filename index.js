import { extension_settings } from "../../../extensions.js";
import { saveSettingsDebounced } from "../../../../script.js";
import { ConnectionManagerRequestService } from "../../shared.js";

const EXTENSION_ID = 'rp-situation-generator';
const BUTTON_ID = 'rpsg-generate-button';
const PANEL_ID = 'rpsg-panel';
const BACKDROP_ID = 'rpsg-backdrop';

const DEFAULT_SETTINGS = {
    connectionProfileId: ''
};

let settings = null;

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
    {"title": "Short Thai title", "text": "Short Thai situation suggestion"},
    {"title": "Short Thai title", "text": "Short Thai situation suggestion"},
    {"title": "Short Thai title", "text": "Short Thai situation suggestion"}
  ]
}
Write the titles and suggestions in Thai unless the roleplay context clearly requires another language.
`;

function initializeSettings() {
    if (!extension_settings[EXTENSION_ID]) {
        extension_settings[EXTENSION_ID] = { ...DEFAULT_SETTINGS };
    }

    settings = extension_settings[EXTENSION_ID];

    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (settings[key] === undefined) {
            settings[key] = value;
        }
    }
}

function saveSettings() {
    saveSettingsDebounced();
}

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

function closePanel() {
    const panel = document.getElementById(PANEL_ID);
    const backdrop = document.getElementById(BACKDROP_ID);

    panel?.classList.remove('is-open');
    backdrop?.classList.remove('is-open');

    panel?.style.setProperty('display', 'none', 'important');
    backdrop?.style.setProperty('display', 'none', 'important');

    document.body.classList.remove('rpsg-modal-open');
}

function openPanel(panel = createPanel()) {
    let backdrop = document.getElementById(BACKDROP_ID);

    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = BACKDROP_ID;
        backdrop.className = 'rpsg-backdrop';
        backdrop.addEventListener('click', closePanel);
        document.body.appendChild(backdrop);
    }

    if (panel.parentElement !== document.body) {
        document.body.appendChild(panel);
    }

    backdrop.classList.add('is-open');
    panel.classList.add('is-open');

    backdrop.style.setProperty('display', 'block', 'important');
    panel.style.setProperty('display', 'flex', 'important');

    document.body.classList.add('rpsg-modal-open');
}

function createPanel() {
    let backdrop = document.getElementById(BACKDROP_ID);

    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = BACKDROP_ID;
        backdrop.className = 'rpsg-backdrop';
        backdrop.addEventListener('click', closePanel);
        document.body.appendChild(backdrop);
    }

    let panel = document.getElementById(PANEL_ID);

    if (panel) {
        if (panel.parentElement !== document.body) {
            document.body.appendChild(panel);
        }

        return panel;
    }

    panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.className = 'rpsg-panel';

    panel.innerHTML = `
        <div class="rpsg-panel-head">
            <div>
                <div class="rpsg-eyebrow">ROLEPLAY TOOL</div>
                <div class="rpsg-heading">Situation Generator</div>
            </div>
            <button type="button" class="rpsg-close" aria-label="Close" title="ปิดหน้าต่าง">×</button>
        </div>

        <div class="rpsg-profile-area">
            <label class="rpsg-profile-label" for="rpsg-profile-select">
                API Connection Profile
            </label>
            <select id="rpsg-profile-select" class="rpsg-profile-select">
                <option value="">กำลังโหลดโปรไฟล์...</option>
            </select>
            <div class="rpsg-profile-hint">
                เลือก API สำหรับสุ่มสถานการณ์โดยไม่เปลี่ยน API หลักของแชต
            </div>
        </div>

        <div class="rpsg-status">กดปุ่มเพื่อสร้างสถานการณ์จากฉากปัจจุบัน</div>

        <div class="rpsg-results"></div>

        <div class="rpsg-panel-foot">
            <span>สร้างจากบริบทแชตล่าสุด · ไม่ส่งข้อความเข้าแชต</span>
            <button type="button" class="rpsg-again">สุ่มใหม่</button>
        </div>
    `;

    document.body.appendChild(panel);

    panel.querySelector('.rpsg-close').addEventListener('click', closePanel);
    panel.querySelector('.rpsg-again').addEventListener('click', generateSituations);

    const profileSelect = panel.querySelector('#rpsg-profile-select');

    profileSelect.addEventListener('change', () => {
        settings.connectionProfileId = profileSelect.value;
        saveSettings();

        const selected = profileSelect.options[profileSelect.selectedIndex];

        notify(
            profileSelect.value
                ? `เลือกโปรไฟล์ ${selected?.textContent || ''} แล้ว`
                : 'เปลี่ยนกลับไปใช้ API หลักของแชตแล้ว',
            'success'
        );
    });

    refreshProfiles();

    return panel;
}

/* =========================
   CONNECTION PROFILE
========================= */

function refreshProfiles() {
    const select = document.querySelector('#rpsg-profile-select');
    if (!select) return;

    const previousValue = settings.connectionProfileId || '';

    select.replaceChildren();

    const mainOption = document.createElement('option');
    mainOption.value = '';
    mainOption.textContent = 'ใช้ API หลักของแชต';
    select.appendChild(mainOption);

    try {
        const profiles = ConnectionManagerRequestService.getSupportedProfiles();

        if (!Array.isArray(profiles) || profiles.length === 0) {
            const option = document.createElement('option');
            option.disabled = true;
            option.textContent = 'ไม่พบ Connection Profile';
            select.appendChild(option);
            select.value = '';
            return;
        }

        profiles.forEach(profile => {
            if (!profile?.id) return;

            const option = document.createElement('option');
            option.value = profile.id;
            option.textContent = profile.name || profile.id;

            select.appendChild(option);
        });

        const exists = [...select.options].some(
            option => option.value === previousValue
        );

        if (exists) {
            select.value = previousValue;
        } else {
            select.value = '';
            settings.connectionProfileId = '';
            saveSettings();
        }

    } catch (error) {
        console.error('[RP Situation Generator] Profile loading error:', error);

        const option = document.createElement('option');
        option.disabled = true;
        option.textContent = 'Connection Manager ไม่พร้อมใช้งาน';
        select.appendChild(option);

        select.value = '';
    }
}

async function generateWithSelectedAPI(prompt) {
    const profileId = settings.connectionProfileId;

    // Use the main SillyTavern API if no profile is selected.
    if (!profileId) {
        const context = getContext();

        if (typeof context?.generateQuietPrompt !== 'function') {
            throw new Error('ไม่พบ generateQuietPrompt ใน SillyTavern');
        }

        return await context.generateQuietPrompt({
            quietPrompt: prompt
        });
    }

    // Use the selected Connection Profile independently.
    const profile = ConnectionManagerRequestService.getProfile(profileId);

    if (!profile) {
        throw new Error('ไม่พบ Connection Profile ที่เลือก กรุณาเลือกโปรไฟล์ใหม่');
    }

    if (!ConnectionManagerRequestService.isProfileSupported(profile)) {
        throw new Error('โปรไฟล์นี้ไม่รองรับการส่งคำขอ กรุณาเลือกโปรไฟล์อื่น');
    }

    return await ConnectionManagerRequestService.sendRequest(
        profileId,
        [{ role: 'user', content: prompt }],
        2048,
        {
            stream: false,
            extractData: true,
            includePreset: true,
            includeInstruct: true
        }
    );
}

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        closePanel();
    }
});

function setLoading(isLoading) {
    const button = document.getElementById(BUTTON_ID);
    const panel = createPanel();
    const status = panel.querySelector('.rpsg-status');
    const again = panel.querySelector('.rpsg-again');
    const profileSelect = panel.querySelector('#rpsg-profile-select');

    if (button) {
        button.disabled = isLoading;
        button.classList.toggle('is-loading', isLoading);
    }

    again.disabled = isLoading;
    profileSelect.disabled = isLoading;

    status.textContent = isLoading
        ? 'กำลังอ่านบริบทและสร้างสถานการณ์ 3 แบบ…'
        : 'เลือกสถานการณ์ที่สนใจ แล้วกด Copy เพื่อนำไปวางในแชต';
}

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
            return raw.map(part =>
                typeof part === 'string'
                    ? part
                    : (part?.text || part?.content || '')
            ).filter(Boolean).join('\n').trim();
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

    const numbered = response.match(/(?:^|\n)\s*(?:[1-3][.)、]|ตัวเลือก\s*[1-3][:)：.-])\s*([\s\S]*?)(?=(?:\n\s*(?:[1-3][.)、]|ตัวเลือก\s*[1-3][:)：.-]))|$)/g);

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

    const panel = createPanel();

    openPanel(panel);
    panel.querySelector('.rpsg-results').replaceChildren();

    setLoading(true);

    try {
        const raw = await generateWithSelectedAPI(GENERATOR_PROMPT);

        console.debug(
            '[RP Situation Generator] Generation returned:',
            typeof raw,
            raw
        );

        const situations = parseResult(raw);

        if (situations.length !== 3) {
            throw new Error(
                `AI สร้างมา ${situations.length} รายการ ต้องการ 3 รายการพอดี ลองกดสุ่มใหม่`
            );
        }

        renderSituations(situations);

    } catch (error) {
        console.error('[RP Situation Generator]', error);

        const detail = error?.cause?.message || error?.message || 'เกิดข้อผิดพลาดระหว่างสร้างสถานการณ์';

        panel.querySelector('.rpsg-status').textContent = detail;
        notify(detail, 'error');

    } finally {
        setLoading(false);
    }
}

function initialize() {
    initializeSettings();

    if (ensureButton()) return;

    const observer = new MutationObserver(() => {
        if (ensureButton()) {
            observer.disconnect();
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    setTimeout(() => observer.disconnect(), 30000);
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
