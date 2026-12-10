// Spillburg Holdings Master Portal - Client Application (Executive Light Theme)
let currentUser = null;
let authToken = localStorage.getItem('spillburg_token') || '';

// ================= AUTOMATIC AUTH RECOVERY & FETCH INTERCEPTOR =================
const _rawFetch = window.fetch.bind(window);
let isReauthenticating = false;
let reauthQueue = [];

function showPortalToast(message, type = 'success', duration = 3500) {
  let toast = document.getElementById('portalToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'portalToast';
    toast.className = 'fixed top-5 left-1/2 -translate-x-1/2 z-[70] hidden px-4 py-2.5 rounded-full text-xs font-semibold shadow-xl flex items-center gap-2 transition-all transform duration-300';
    document.body.appendChild(toast);
  }
  const isErr = type === 'error';
  toast.className = `fixed top-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full text-xs font-semibold shadow-xl flex items-center gap-2 transition-all transform duration-300 ${isErr ? 'bg-rose-600 text-white shadow-rose-600/30' : 'bg-emerald-600 text-white shadow-emerald-600/30'}`;
  toast.innerHTML = `<i data-lucide="${isErr ? 'alert-circle' : 'check-circle'}" class="w-4 h-4"></i><span>${escapeHtml(message)}</span>`;
  toast.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();

  if (window._portalToastTimer) clearTimeout(window._portalToastTimer);
  window._portalToastTimer = setTimeout(() => {
    if (toast) toast.classList.add('hidden');
  }, duration);
}

function promptReauthentication() {
  return new Promise((resolve, reject) => {
    reauthQueue.push({ resolve, reject });
    if (!isReauthenticating) {
      isReauthenticating = true;
      showReauthModal();
    }
  });
}

function resolveReauthQueue(newToken) {
  isReauthenticating = false;
  const queue = [...reauthQueue];
  reauthQueue = [];
  queue.forEach(item => {
    try { item.resolve(newToken); } catch (e) { }
  });
}

function rejectReauthQueue(err) {
  isReauthenticating = false;
  const queue = [...reauthQueue];
  reauthQueue = [];
  queue.forEach(item => {
    try { item.reject(err); } catch (e) { }
  });
}

function showReauthModal() {
  const modal = document.getElementById('reauthModal');
  if (!modal) return;

  const user = currentUser || {
    username: localStorage.getItem('spillburg_last_user') || 'director',
    fullName: 'Executive User',
    role: 'director'
  };

  const nameEl = document.getElementById('reauthFullName');
  const userEl = document.getElementById('reauthUsername');
  const badgeEl = document.getElementById('reauthRoleBadge');
  const avatarEl = document.getElementById('reauthAvatar');
  const pwdInput = document.getElementById('reauthPassword');
  const errBox = document.getElementById('reauthErrorBox');

  if (nameEl) nameEl.textContent = user.fullName || user.username || 'User';
  if (userEl) userEl.textContent = `@${user.username || 'user'}`;
  if (badgeEl) badgeEl.textContent = (user.role || 'staff').toUpperCase();
  if (avatarEl) avatarEl.textContent = (user.fullName || user.username || 'U')[0].toUpperCase();
  if (errBox) errBox.classList.add('hidden');
  if (pwdInput) pwdInput.value = '';

  modal.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
  setTimeout(() => { if (pwdInput) pwdInput.focus(); }, 120);
}

function hideReauthModal() {
  const modal = document.getElementById('reauthModal');
  if (modal) modal.classList.add('hidden');
}

function toggleReauthPassword() {
  const pwdInput = document.getElementById('reauthPassword');
  const icon = document.getElementById('toggleReauthPasswordIcon');
  if (!pwdInput) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    if (icon) icon.setAttribute('data-lucide', 'eye-off');
  } else {
    pwdInput.type = 'password';
    if (icon) icon.setAttribute('data-lucide', 'eye');
  }
  if (window.lucide) lucide.createIcons();
}

async function handleReauthSubmit(e) {
  if (e) e.preventDefault();
  const pwdInput = document.getElementById('reauthPassword');
  const password = pwdInput ? pwdInput.value : '';
  const errBox = document.getElementById('reauthErrorBox');
  const errMsg = document.getElementById('reauthErrorMsg');
  const submitBtn = document.getElementById('reauthSubmitBtn');

  if (!password) return;
  if (errBox) errBox.classList.add('hidden');

  const username = (currentUser && currentUser.username) || localStorage.getItem('spillburg_last_user') || 'director';

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-80', 'cursor-not-allowed');
    submitBtn.innerHTML = `<span>Unlocking...</span><i data-lucide="loader" class="w-4 h-4 animate-spin"></i>`;
    if (window.lucide) lucide.createIcons();
  }

  try {
    const res = await _rawFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success && data.token) {
      authToken = data.token;
      localStorage.setItem('spillburg_token', authToken);
      localStorage.setItem('spillburg_last_user', username);
      document.cookie = `token=${encodeURIComponent(authToken)}; path=/; max-age=86400; SameSite=Lax`;
      if (data.user) currentUser = data.user;

      hideReauthModal();
      showPortalToast('Session unlocked! Resuming your action...', 'success');
      resolveReauthQueue(authToken);
    } else {
      if (errBox && errMsg) {
        errMsg.textContent = data.error || 'Incorrect password. Please try again.';
        errBox.classList.remove('hidden');
      }
      if (pwdInput) {
        pwdInput.focus();
        pwdInput.select();
      }
    }
  } catch (err) {
    if (errBox && errMsg) {
      errMsg.textContent = 'Connection error. Please try again.';
      errBox.classList.remove('hidden');
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-80', 'cursor-not-allowed');
      submitBtn.innerHTML = `<span>Unlock &amp; Resume Action</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
      if (window.lucide) lucide.createIcons();
    }
  }
}

function cancelReauthAndLogout() {
  hideReauthModal();
  rejectReauthQueue(new Error('User cancelled re-authentication'));
  handleLogout();
}

// Global fetch wrapper with auto-reauth and retry
window.fetch = async function (resource, config) {
  config = config || {};
  const url = typeof resource === 'string' ? resource : (resource && resource.url ? resource.url : '');
  const isAuthRequest = url.includes('/api/auth/login') || url.includes('/api/auth/logout');
  const isBackgroundStatus = url.includes('/api/system/status');

  // If re-authentication is in progress, wait for it unless it is an auth call
  if (isReauthenticating && !isAuthRequest) {
    try {
      await new Promise((resolve, reject) => reauthQueue.push({ resolve, reject }));
    } catch (e) {
      return _rawFetch(resource, config);
    }
  }

  // Ensure authorization header is synchronized
  if (authToken) {
    if (config.headers) {
      if (config.headers instanceof Headers) {
        if (!config.headers.has('Authorization')) {
          config.headers.set('Authorization', `Bearer ${authToken}`);
        }
      } else if (Array.isArray(config.headers)) {
        if (!config.headers.some(([k]) => k.toLowerCase() === 'authorization')) {
          config.headers.push(['Authorization', `Bearer ${authToken}`]);
        }
      } else if (typeof config.headers === 'object') {
        if (!config.headers['Authorization'] && !config.headers['authorization']) {
          config.headers['Authorization'] = `Bearer ${authToken}`;
        }
      }
    } else {
      config.headers = { 'Authorization': `Bearer ${authToken}` };
    }
  }

  let response = await _rawFetch(resource, config);

  // Check for 401 Unauthorized
  if (response.status === 401 && !isAuthRequest && !isBackgroundStatus) {
    const isWorkspaceVisible = !document.getElementById('portalWorkspace')?.classList.contains('hidden');
    if (isWorkspaceVisible) {
      try {
        const newToken = await promptReauthentication();
        if (newToken) {
          // Clone config and set updated Authorization header
          let retryHeaders = {};
          if (config.headers) {
            if (config.headers instanceof Headers) {
              retryHeaders = new Headers(config.headers);
              retryHeaders.set('Authorization', `Bearer ${newToken}`);
            } else if (Array.isArray(config.headers)) {
              retryHeaders = config.headers.filter(([k]) => k.toLowerCase() !== 'authorization');
              retryHeaders.push(['Authorization', `Bearer ${newToken}`]);
            } else if (typeof config.headers === 'object') {
              retryHeaders = { ...config.headers, 'Authorization': `Bearer ${newToken}` };
            }
          } else {
            retryHeaders = { 'Authorization': `Bearer ${newToken}` };
          }
          const retryConfig = { ...config, headers: retryHeaders };
          return await _rawFetch(resource, retryConfig);
        }
      } catch (err) {
        console.warn('Auto-reauth retry cancelled:', err);
      }
    }
  }

  return response;
};


// App State
let operationsTasks = [];
let customerRecords = [];
let financialRecords = [];
let usersList = [];
let operationsRequesterDirectory = [];
let operationsStats = {};
let customerStats = {};
let currentView = 'dashboard';
let customerCupboardFilter = 'All';
let customerViewMode = 'table'; // 'table' or 'boxes'
let operationsViewMode = 'table'; // 'table' or 'kanban'
let operationsUserFilter = 'me'; // 'me', 'all', or specific userId
let operationsMonthFilter = 'all'; // legacy/pill active key
let operationsYearFilter = 'all'; // legacy/pill active key
let operationsStatusFilter = []; // array of selected status names, e.g. ['Pending', 'In Progress']. Empty = all.
let operationsPrioritiesFilter = []; // array of selected priority names, e.g. ['Critical', 'High']. Empty = all.
let operationsWorkstreamsFilter = []; // array of selected workstreams. Empty = all.
let operationsYearsFilter = []; // array of selected years, e.g. ['2026']. Empty = all.
let operationsMonthsFilter = []; // array of selected month keys (jan..dec). Empty = all.
let operationsRequestersFilter = []; // array of selected requesters. Empty = all.

// Canonical requester normalization & linking to created portal users
const CANONICAL_REQUESTER_ALIASES = {
  'mr shameel': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },
  'mr shaameel': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },
  'shameel': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },
  'shaameel': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },
  'mohamed shaameel mohideen': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },
  'mohamed shameel mohideen': { name: 'Mr. Shameel', userId: 'usr_dir_shameel' },

  'mr hameez': { name: 'Mr. Hameez', userId: 'usr_dir_hameez' },
  'hameez': { name: 'Mr. Hameez', userId: 'usr_dir_hameez' },
  'mohamed hussain kariapper hameez': { name: 'Mr. Hameez', userId: 'usr_dir_hameez' },

  'miss hemanthi': { name: 'Miss Hemanthi', userId: 'usr_staff_hemanthi' },
  'ms hemanthi': { name: 'Miss Hemanthi', userId: 'usr_staff_hemanthi' },
  'mrs hemanthi': { name: 'Miss Hemanthi', userId: 'usr_staff_hemanthi' },
  'hemanthi': { name: 'Miss Hemanthi', userId: 'usr_staff_hemanthi' },

  'muhammad zaharan': { name: 'Muhammad Zaharan', userId: 'usr_admin_zaharan' },
  'zaharan': { name: 'Muhammad Zaharan', userId: 'usr_admin_zaharan' },

  'mr azad': { name: 'Mr. Azad', userId: null },
  'mr gehan': { name: 'Mr. Gehan', userId: null },
  'mr firzan': { name: 'Mr. Firzan', userId: null }
};

function normalizeRequesterKey(val) {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr)\.\s*/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getKnownPortalUsers() {
  const byId = new Map();
  const addU = (u) => {
    if (!u || !u.id) return;
    if (!byId.has(u.id)) byId.set(u.id, u);
  };
  if (Array.isArray(usersList)) usersList.forEach(addU);
  if (Array.isArray(operationsRequesterDirectory)) operationsRequesterDirectory.forEach(addU);
  if (currentUser && currentUser.id) addU(currentUser);
  return Array.from(byId.values());
}

function resolveRequesterInfo(rawName) {
  const cleaned = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { name: '', user: null, userId: null };

  const key = normalizeRequesterKey(cleaned);
  // Keep 'Self' distinct from any user (do not merge into Zaharan or another user)
  if (key === 'self') return { name: 'Self', user: null, userId: null };

  const portalUsers = getKnownPortalUsers();

  const alias = CANONICAL_REQUESTER_ALIASES[key];
  if (alias) {
    let linkedUser = null;
    if (alias.userId) {
      linkedUser = portalUsers.find(u => u.id === alias.userId) || null;
    }
    if (!linkedUser) {
      const canonKey = normalizeRequesterKey(alias.name);
      linkedUser = portalUsers.find(u =>
        normalizeRequesterKey(u.fullName) === canonKey ||
        normalizeRequesterKey(u.username) === canonKey
      ) || null;
    }
    return {
      name: alias.name,
      user: linkedUser,
      userId: linkedUser ? linkedUser.id : alias.userId
    };
  }

  // Dynamically connect to any created portal user by fullName or username
  const matchedUser = portalUsers.find(u => {
    const fnKey = normalizeRequesterKey(u.fullName);
    const unKey = normalizeRequesterKey(u.username);
    return (fnKey && fnKey === key) || (unKey && unKey === key);
  });
  if (matchedUser) {
    const fnAlias = CANONICAL_REQUESTER_ALIASES[normalizeRequesterKey(matchedUser.fullName)];
    return {
      name: fnAlias ? fnAlias.name : String(matchedUser.fullName || matchedUser.username || cleaned).trim(),
      user: matchedUser,
      userId: matchedUser.id
    };
  }

  return { name: cleaned, user: null, userId: null };
}

function normalizeRequesterName(rawName) {
  return resolveRequesterInfo(rawName).name;
}

function getDeduplicatedRequesterNames(tasks) {
  const map = new Map();
  (tasks || []).forEach(t => {
    const canon = normalizeRequesterName(t && t.requestedBy);
    if (canon) {
      const lk = canon.toLowerCase();
      if (!map.has(lk)) map.set(lk, canon);
    }
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

// Payroll & Remittance State
let payrollData = null;
let activePayrollPeriod = null;
let selectedPayrollCompanyId = null;
let currentPayrollSubTab = 'sheet'; // 'sheet', 'letter', 'slips', 'staff'
let activePayslipEmployeeId = null;
let bankLetterheadEnabled = true;
let staffCostLetterheadEnabled = true;
let payrollLaunchPeriodSelected = false;
let payslipPrintLayout = '2_per_page'; // '1_per_page' or '2_per_page'

function parsePeriodDateValue(p) {
  if (!p) return 0;
  if (p.createdAt && typeof p.createdAt === 'string') {
    const t = new Date(p.createdAt).getTime();
    if (!isNaN(t) && t > 0) return t;
  }
  if (p.letterDate && typeof p.letterDate === 'string') {
    const parts = p.letterDate.split(/[.\-\/]/);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m, d).getTime();
      } else {
        const d = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const y = parseInt(parts[2], 10);
        if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m, d).getTime();
      }
    }
  }
  if (p.month && typeof p.month === 'string') {
    const t = Date.parse(p.month + ' 1');
    if (!isNaN(t) && t > 0) return t;
  }
  return 0;
}

function getLatestCreatedPayrollPeriod(periods) {
  if (!periods || !Array.isArray(periods) || periods.length === 0) return null;
  if (periods.length === 1) return periods[0];
  const copy = [...periods];
  copy.sort((a, b) => {
    const valA = parsePeriodDateValue(a);
    const valB = parsePeriodDateValue(b);
    if (valA !== valB) {
      return valB - valA;
    }
    const idxA = periods.indexOf(a);
    const idxB = periods.indexOf(b);
    return idxB - idxA;
  });
  return copy[0] || periods[periods.length - 1];
}

function toggleBankLetterhead(enabled) {
  bankLetterheadEnabled = !!enabled;
  const sheet = document.querySelector('.bank-letter-sheet');
  if (sheet) {
    sheet.classList.toggle('no-letterhead', !bankLetterheadEnabled);
  }
}

function toggleStaffCostLetterhead(enabled) {
  staffCostLetterheadEnabled = !!enabled;
  const sheet = document.querySelector('.staff-cost-sheet');
  if (sheet) {
    sheet.classList.toggle('no-letterhead', !staffCostLetterheadEnabled);
    const activeLhUrl = getActiveLetterheadUrl();
    sheet.style.backgroundImage = staffCostLetterheadEnabled ? `url('${activeLhUrl}')` : 'none';
    sheet.style.padding = staffCostLetterheadEnabled ? '190px 52px 145px 52px' : '38px 52px 50px 52px';
  }
}

// Universal Table Sorting State
const tableSortState = {
  operations: { col: 'no', asc: true },
  customer: { col: 'No', asc: true },
  financial: { col: 'entityName', asc: true },
  users: { col: 'fullName', asc: true }
};

// ================= DATE FORMATTING & CALENDAR UTILITIES =================
// Official Corporate Spillburg Standard: "22-Sep-2026" (DD-MMM-YYYY)
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CALENDAR_MONTHS = [
  { key: 'jan', name: 'January', num: 1 },
  { key: 'feb', name: 'February', num: 2 },
  { key: 'mar', name: 'March', num: 3 },
  { key: 'apr', name: 'April', num: 4 },
  { key: 'may', name: 'May', num: 5 },
  { key: 'jun', name: 'June', num: 6 },
  { key: 'jul', name: 'July', num: 7 },
  { key: 'aug', name: 'August', num: 8 },
  { key: 'sep', name: 'September', num: 9 },
  { key: 'oct', name: 'October', num: 10 },
  { key: 'nov', name: 'November', num: 11 },
  { key: 'dec', name: 'December', num: 12 }
];
const MONTH_MAP = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

function formatDisplayDate(val) {
  if (!val || (typeof val !== 'string' && typeof val !== 'number' && !(val instanceof Date))) {
    return '';
  }
  const str = String(val).trim();
  if (!str || str === '-' || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') {
    return '';
  }

  // Already DD-MMM-YYYY or D-MMM-YYYY (e.g. 22-Sep-2026 or 3-Sep-2026)
  const m1 = str.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const day = parseInt(m1[1], 10);
    const monKey = m1[2].toLowerCase();
    const year = parseInt(m1[3], 10);
    if (MONTH_MAP[monKey] !== undefined) {
      return `${String(day).padStart(2, '0')}-${MONTH_NAMES[MONTH_MAP[monKey]]}-${year}`;
    }
  }

  // ISO or slash YYYY-MM-DD or YYYY/MM/DD (with optional time or timezone)
  const m2 = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m2) {
    const year = parseInt(m2[1], 10);
    const mon = parseInt(m2[2], 10) - 1;
    const day = parseInt(m2[3], 10);
    if (mon >= 0 && mon < 12 && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')}-${MONTH_NAMES[mon]}-${year}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const m3 = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m3) {
    const day = parseInt(m3[1], 10);
    const mon = parseInt(m3[2], 10) - 1;
    const year = parseInt(m3[3], 10);
    if (mon >= 0 && mon < 12 && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')}-${MONTH_NAMES[mon]}-${year}`;
    }
  }

  // Fallback to JS Date object
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const day = str.includes('Z') || str.includes('T') ? d.getUTCDate() : d.getDate();
    const mon = str.includes('Z') || str.includes('T') ? d.getUTCMonth() : d.getMonth();
    const year = str.includes('Z') || str.includes('T') ? d.getUTCFullYear() : d.getFullYear();
    return `${String(day).padStart(2, '0')}-${MONTH_NAMES[mon]}-${year}`;
  }

  return str;
}

// Convert any date format to YYYY-MM-DD for ISO needs
function toISODateString(val) {
  if (!val) return '';
  const str = String(val).trim();
  const m1 = str.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const d = parseInt(m1[1], 10);
    const m = MONTH_MAP[m1[2].toLowerCase()];
    const y = parseInt(m1[3], 10);
    if (m !== undefined) {
      return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const m2 = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m2) {
    return `${m2[1]}-${String(m2[2]).padStart(2, '0')}-${String(m2[3]).padStart(2, '0')}`;
  }
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }
  return '';
}

// Parse date to chronological millisecond timestamp for precise sorting
function parseDateTimestamp(val) {
  if (!val) return 0;
  const str = String(val).trim();
  const m1 = str.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const d = parseInt(m1[1], 10);
    const m = MONTH_MAP[m1[2].toLowerCase()];
    const y = parseInt(m1[3], 10);
    if (m !== undefined) return Date.UTC(y, m, d);
  }
  const m2 = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m2) {
    return Date.UTC(parseInt(m2[1], 10), parseInt(m2[2], 10) - 1, parseInt(m2[3], 10));
  }
  const parsed = Date.parse(str);
  return isNaN(parsed) ? 0 : parsed;
}

function getTodayFormatted() {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[d.getMonth()];
  const year = d.getFullYear();
  return `${day}-${mon}-${year}`;
}

// Extract month information from a task's taskedDate
function extractTaskMonthInfo(taskedDateStr) {
  if (!taskedDateStr) return null;
  const str = String(taskedDateStr).trim();
  if (!str || str === '-' || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') return null;

  // Pattern: DD-MMM-YYYY or D-MMM-YYYY (e.g. 03-Sep-2026, 3-Sep-2026)
  const m1 = str.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const monKey = m1[2].toLowerCase();
    const monIdx = MONTH_MAP[monKey];
    if (monIdx !== undefined) {
      return {
        monthKey: monKey,
        monthIndex: monIdx,
        monthName: FULL_MONTH_NAMES[monIdx],
        year: m1[3],
        monthYearKey: `${monKey}-${m1[3]}`.toLowerCase(),
        monthYearLabel: `${FULL_MONTH_NAMES[monIdx]} ${m1[3]}`
      };
    }
  }

  // Pattern: YYYY-MM-DD or YYYY/MM/DD
  const m2 = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m2) {
    const year = m2[1];
    const monIdx = parseInt(m2[2], 10) - 1;
    if (monIdx >= 0 && monIdx < 12) {
      const monKey = MONTH_NAMES[monIdx].toLowerCase();
      return {
        monthKey: monKey,
        monthIndex: monIdx,
        monthName: FULL_MONTH_NAMES[monIdx],
        year: year,
        monthYearKey: `${monKey}-${year}`.toLowerCase(),
        monthYearLabel: `${FULL_MONTH_NAMES[monIdx]} ${year}`
      };
    }
  }

  // Pattern: DD/MM/YYYY or DD-MM-YYYY
  const m3 = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m3) {
    const year = m3[3];
    const monIdx = parseInt(m3[2], 10) - 1;
    if (monIdx >= 0 && monIdx < 12) {
      const monKey = MONTH_NAMES[monIdx].toLowerCase();
      return {
        monthKey: monKey,
        monthIndex: monIdx,
        monthName: FULL_MONTH_NAMES[monIdx],
        year: year,
        monthYearKey: `${monKey}-${year}`.toLowerCase(),
        monthYearLabel: `${FULL_MONTH_NAMES[monIdx]} ${year}`
      };
    }
  }

  // Fallback via JS Date
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const monIdx = str.includes('Z') || str.includes('T') ? d.getUTCMonth() : d.getMonth();
    const year = String(str.includes('Z') || str.includes('T') ? d.getUTCFullYear() : d.getFullYear());
    const monKey = MONTH_NAMES[monIdx].toLowerCase();
    return {
      monthKey: monKey,
      monthIndex: monIdx,
      monthName: FULL_MONTH_NAMES[monIdx],
      year: year,
      monthYearKey: `${monKey}-${year}`.toLowerCase(),
      monthYearLabel: `${FULL_MONTH_NAMES[monIdx]} ${year}`
    };
  }

  return null;
}

function matchesOperationsMonthFilter(task, filterVal) {
  if (!filterVal || filterVal.toLowerCase() === 'all') return true;
  const f = filterVal.toLowerCase().trim();
  const info = extractTaskMonthInfo(task.taskedDate);
  if (!info) {
    return f === 'unspecified' || f === 'none';
  }
  return info.monthKey === f ||
    info.monthName.toLowerCase() === f ||
    info.monthYearKey === f ||
    f.startsWith(info.monthKey) ||
    info.monthName.toLowerCase().startsWith(f);
}

function getOperationsMonthLabel(monthKey) {
  if (!monthKey || monthKey === 'all') return 'All Months';
  const found = CALENDAR_MONTHS.find(m => m.key === monthKey.toLowerCase());
  return found ? found.name : monthKey;
}

function extractTaskYear(taskedDateStr) {
  if (!taskedDateStr) return null;
  const str = String(taskedDateStr).trim();
  if (!str || str === '-' || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') return null;
  const info = extractTaskMonthInfo(str);
  if (info && info.year) return String(info.year);
  const m = str.match(/\b(20\d\d)\b/);
  return m ? m[1] : null;
}

function matchesOperationsYearFilter(task, filterVal) {
  if (!filterVal || filterVal.toLowerCase() === 'all') return true;
  const f = filterVal.toLowerCase().trim();
  const yr = extractTaskYear(task.taskedDate);
  if (!yr) {
    return f === 'unspecified' || f === 'none';
  }
  return yr.toLowerCase() === f;
}

function getOperationsYearLabel(yearVal) {
  if (!yearVal || yearVal === 'all') return 'All Years';
  return `Year ${yearVal}`;
}

// Attach Flatpickr calendar picker with emerald styling and DD-MMM-YYYY format
function attachCalendarPicker(el, options = {}) {
  if (!el) return null;
  if (window.flatpickr) {
    if (el._flatpickr) {
      try { el._flatpickr.destroy(); } catch (err) { }
    }
    const currentVal = el.value || options.defaultDate || '';
    const formatted = formatDisplayDate(currentVal);
    if (formatted) el.value = formatted;

    const fp = window.flatpickr(el, {
      dateFormat: 'd-M-Y',
      defaultDate: formatted || undefined,
      allowInput: true,
      monthSelectorType: 'dropdown',
      animate: true,
      onOpen: function (selectedDates, dateStr, instance) {
        if (instance.calendarContainer) {
          instance.calendarContainer.style.zIndex = '99999';
        }
      },
      onChange: function (selectedDates, dateStr) {
        if (options.onChange) options.onChange(dateStr, selectedDates);
      },
      ...options
    });
    return fp;
  }
  return null;
}

// Auto-initialize all datepickers inside a container
function initAllDatePickers(container) {
  const root = container || document;
  const inputs = root.querySelectorAll('input[data-calendar="true"], input.date-picker-input');
  inputs.forEach(inp => {
    if (inp.value) {
      inp.value = formatDisplayDate(inp.value);
    }
    attachCalendarPicker(inp);
  });
}

function toggleTableSort(tableKey, col) {
  if (tableSortState[tableKey].col === col) {
    tableSortState[tableKey].asc = !tableSortState[tableKey].asc;
  } else {
    tableSortState[tableKey].col = col;
    tableSortState[tableKey].asc = true;
  }
}

function getSortHeaderIcon(tableKey, col) {
  if (tableSortState[tableKey].col !== col) {
    return `<span class="inline-block text-slate-300 ml-1 text-[11px] group-hover:text-slate-400">⇅</span>`;
  }
  return `<span class="inline-block text-emerald-600 font-bold ml-1 text-[11px]">${tableSortState[tableKey].asc ? '▲' : '▼'}</span>`;
}

function sortGenericRecords(list, col, asc) {
  return [...list].sort((a, b) => {
    let valA = a[col] ?? '';
    let valB = b[col] ?? '';

    if (typeof valA === 'object' && valA !== null) valA = JSON.stringify(valA);
    if (typeof valB === 'object' && valB !== null) valB = JSON.stringify(valB);

    valA = String(valA).trim();
    valB = String(valB).trim();

    // Check if chronological date
    const timeA = parseDateTimestamp(valA);
    const timeB = parseDateTimestamp(valB);
    if (timeA > 0 && timeB > 0 && (valA.includes('-') || valA.includes('/') || valB.includes('-') || valB.includes('/'))) {
      return asc ? timeA - timeB : timeB - timeA;
    }

    // Check if numeric (including currency like "Rs. 1,520.00" or numbers)
    const cleanA = valA.replace(/[^0-9.-]+/g, '');
    const cleanB = valB.replace(/[^0-9.-]+/g, '');
    const numA = parseFloat(cleanA);
    const numB = parseFloat(cleanB);
    const isNumA = cleanA !== '' && !isNaN(numA);
    const isNumB = cleanB !== '' && !isNaN(numB);

    if (isNumA && isNumB) {
      return asc ? numA - numB : numB - numA;
    }

    const cmp = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
    return asc ? cmp : -cmp;
  });
}

function handleSort(tableKey, col) {
  toggleTableSort(tableKey, col);
  if (tableKey === 'operations') {
    handleOperationsFilter();
  } else if (tableKey === 'customer') {
    handleCustomerFilter();
  } else if (tableKey === 'financial') {
    handleFinancialFilter();
  } else if (tableKey === 'users') {
    handleUsersFilter();
  }
}

// ================= STICKY / FLOATING BOTTOM HORIZONTAL SCROLLBAR CONTROLLER =================
let stickyScrollbarEl = null;
let stickyScrollTrackEl = null;
let stickyScrollContentEl = null;
let stickyScrollPercentEl = null;
let stickyScrollLeftBtn = null;
let stickyScrollRightBtn = null;
let activeScrollTableContainer = null;
let isSyncingStickyScroll = false;
let stickyScrollRafId = null;

function initStickyBottomScrollbar() {
  stickyScrollbarEl = document.getElementById('stickyBottomScrollbar');
  if (!stickyScrollbarEl) return;

  stickyScrollTrackEl = document.getElementById('stickyScrollTrack');
  stickyScrollContentEl = document.getElementById('stickyScrollContent');
  stickyScrollPercentEl = document.getElementById('stickyScrollPercent');
  stickyScrollLeftBtn = document.getElementById('stickyScrollLeftBtn');
  stickyScrollRightBtn = document.getElementById('stickyScrollRightBtn');

  // Synchronize scroll from floating scrollbar -> active table
  if (stickyScrollTrackEl) {
    stickyScrollTrackEl.addEventListener('scroll', () => {
      if (isSyncingStickyScroll || !activeScrollTableContainer) return;
      isSyncingStickyScroll = true;
      activeScrollTableContainer.scrollLeft = stickyScrollTrackEl.scrollLeft;
      updateStickyPercent();
      requestAnimationFrame(() => { isSyncingStickyScroll = false; });
    }, { passive: true });

    // Handle mousewheel on floating scrollbar (convert vertical wheel to horizontal scroll)
    stickyScrollTrackEl.addEventListener('wheel', (e) => {
      if (!activeScrollTableContainer) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        activeScrollTableContainer.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  // Smooth nudge buttons
  if (stickyScrollLeftBtn) {
    stickyScrollLeftBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!activeScrollTableContainer) return;
      activeScrollTableContainer.scrollBy({ left: -300, behavior: 'smooth' });
    });
  }

  if (stickyScrollRightBtn) {
    stickyScrollRightBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!activeScrollTableContainer) return;
      activeScrollTableContainer.scrollBy({ left: 300, behavior: 'smooth' });
    });
  }

  // Listeners for window scroll, resize, and #mainContent scroll
  window.addEventListener('scroll', scheduleStickyScrollbarUpdate, { passive: true });
  window.addEventListener('resize', scheduleStickyScrollbarUpdate, { passive: true });

  const mainContent = document.getElementById('mainContent');
  if (mainContent) {
    mainContent.addEventListener('scroll', scheduleStickyScrollbarUpdate, { passive: true });

    // Observer to re-calculate whenever table DOM contents change or new views render
    if (window.MutationObserver) {
      const observer = new MutationObserver(() => {
        scheduleStickyScrollbarUpdate();
      });
      observer.observe(mainContent, { childList: true, subtree: true });
    }
  }

  scheduleStickyScrollbarUpdate();
}

function scheduleStickyScrollbarUpdate() {
  if (stickyScrollRafId) cancelAnimationFrame(stickyScrollRafId);
  stickyScrollRafId = requestAnimationFrame(updateStickyScrollbar);
}

function updateStickyPercent() {
  if (!activeScrollTableContainer) return;
  const maxScroll = activeScrollTableContainer.scrollWidth - activeScrollTableContainer.clientWidth;
  const currentScroll = activeScrollTableContainer.scrollLeft;

  if (stickyScrollPercentEl) {
    if (maxScroll <= 0) {
      stickyScrollPercentEl.textContent = '0%';
    } else {
      const pct = Math.min(100, Math.max(0, Math.round((currentScroll / maxScroll) * 100)));
      stickyScrollPercentEl.textContent = `${pct}%`;
    }
  }

  if (stickyScrollLeftBtn) {
    const atLeft = currentScroll <= 2;
    stickyScrollLeftBtn.style.opacity = atLeft ? '0.4' : '1';
    stickyScrollLeftBtn.style.pointerEvents = atLeft ? 'none' : 'auto';
  }
  if (stickyScrollRightBtn) {
    const atRight = currentScroll >= maxScroll - 2;
    stickyScrollRightBtn.style.opacity = atRight ? '0.4' : '1';
    stickyScrollRightBtn.style.pointerEvents = atRight ? 'none' : 'auto';
  }
}

function updateStickyScrollbar() {
  if (!stickyScrollbarEl) return;

  // 1. Hide if not in portal workspace (e.g. login screen)
  const portalWorkspace = document.getElementById('portalWorkspace');
  if (!portalWorkspace || portalWorkspace.classList.contains('hidden')) {
    hideStickyScrollbar();
    return;
  }

  // 2. Hide if modal or photo lightbox is open
  const modalBackdrop = document.getElementById('modalBackdrop');
  const photoLightbox = document.getElementById('photoLightbox');
  if ((modalBackdrop && !modalBackdrop.classList.contains('hidden')) ||
    (photoLightbox && !photoLightbox.classList.contains('hidden'))) {
    hideStickyScrollbar();
    return;
  }

  // 3. Find candidate table containers with horizontal scroll
  const containers = Array.from(document.querySelectorAll('.sticky-scrollable-table, .overflow-x-auto'))
    .filter(el => {
      return el.querySelector('table') && el.offsetParent !== null && el.clientWidth > 0;
    });

  if (!containers.length) {
    hideStickyScrollbar();
    return;
  }

  const vHeight = window.innerHeight;
  let targetContainer = null;
  let targetRect = null;

  for (const c of containers) {
    // Has meaningful horizontal overflow (> 4px)
    if (c.scrollWidth <= c.clientWidth + 4) continue;

    const r = c.getBoundingClientRect();
    // Conditions for sticky floating scrollbar:
    // a. The top of the table has started entering the viewport (r.top < vHeight - 40)
    // b. The bottom of the table is currently off-screen below the viewport (r.bottom > vHeight)
    // c. The table is still partially visible (not scrolled past the top: r.bottom > 80)
    if (r.top < vHeight - 40 && r.bottom > vHeight && r.bottom > 80) {
      targetContainer = c;
      targetRect = r;
      break;
    }
  }

  if (!targetContainer) {
    hideStickyScrollbar();
    return;
  }

  // 4. Bind listeners to active table
  if (activeScrollTableContainer !== targetContainer) {
    if (activeScrollTableContainer) {
      activeScrollTableContainer.removeEventListener('scroll', handleTableScroll);
    }
    activeScrollTableContainer = targetContainer;
    activeScrollTableContainer.addEventListener('scroll', handleTableScroll, { passive: true });
  }

  // 5. Update track inner width
  if (stickyScrollContentEl) {
    stickyScrollContentEl.style.width = `${targetContainer.scrollWidth}px`;
  }

  // 6. Synchronize current scroll position
  if (stickyScrollTrackEl && !isSyncingStickyScroll) {
    isSyncingStickyScroll = true;
    stickyScrollTrackEl.scrollLeft = targetContainer.scrollLeft;
    isSyncingStickyScroll = false;
  }
  updateStickyPercent();

  // 7. Calculate position and width matching the active table
  const pad = 12;
  const left = Math.max(pad, targetRect.left + pad);
  const maxWidth = targetRect.width - (2 * pad);
  const width = Math.max(180, Math.min(maxWidth, window.innerWidth - left - pad));

  stickyScrollbarEl.style.left = `${left}px`;
  stickyScrollbarEl.style.width = `${width}px`;

  // Responsive bottom placement (clear mobile bottom nav if screen < 768px)
  const isMobile = window.innerWidth < 768;
  stickyScrollbarEl.style.bottom = isMobile ? '76px' : '12px';

  // 8. Make visible
  stickyScrollbarEl.classList.remove('hidden');
}

function handleTableScroll() {
  if (isSyncingStickyScroll || !activeScrollTableContainer || !stickyScrollTrackEl) return;
  isSyncingStickyScroll = true;
  stickyScrollTrackEl.scrollLeft = activeScrollTableContainer.scrollLeft;
  updateStickyPercent();
  requestAnimationFrame(() => { isSyncingStickyScroll = false; });
}

function hideStickyScrollbar() {
  if (stickyScrollbarEl && !stickyScrollbarEl.classList.contains('hidden')) {
    stickyScrollbarEl.classList.add('hidden');
  }
  if (activeScrollTableContainer) {
    activeScrollTableContainer.removeEventListener('scroll', handleTableScroll);
    activeScrollTableContainer = null;
  }
}

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', async () => {
  initStickyBottomScrollbar();
  if (authToken) {
    const ok = await checkAuth();
    if (ok) {
      showPortalWorkspace();
      await loadInitialData();
      switchView('dashboard');
      return;
    }
  }
  // Launch to Login / Register Screen by default
  showAuthScreen();
});

// ================= AUTHENTICATION & RBAC =================
function showAuthScreen() {
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('portalWorkspace').classList.add('hidden');
  const lastUser = localStorage.getItem('spillburg_last_user');
  const userInp = document.getElementById('loginUsername');
  if (userInp && !userInp.value && lastUser) {
    userInp.value = lastUser;
  }
  if (window.lucide) lucide.createIcons();
}

function showPortalWorkspace() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('portalWorkspace').classList.remove('hidden');
  updateUserUI();
  initStickyBottomScrollbar();
  scheduleStickyScrollbarUpdate();
  refreshCloudSyncIndicator();
  if (!window._cloudSyncTimer) {
    window._cloudSyncTimer = setInterval(refreshCloudSyncIndicator, 25000);
  }
  if (window.lucide) lucide.createIcons();
}

function showAuthError(msg) {
  const errBox = document.getElementById('authErrorBox');
  const errMsg = document.getElementById('authErrorMsg');
  if (errMsg && errBox) {
    errMsg.textContent = msg;
    errBox.classList.remove('hidden');
  }
  if (window.lucide) lucide.createIcons();
}

function toggleLoginPassword() {
  const pwdInput = document.getElementById('loginPassword');
  const icon = document.getElementById('togglePasswordIcon');
  if (!pwdInput) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    if (icon) icon.setAttribute('data-lucide', 'eye-off');
  } else {
    pwdInput.type = 'password';
    if (icon) icon.setAttribute('data-lucide', 'eye');
  }
  if (window.lucide) lucide.createIcons();
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const submitBtn = document.getElementById('loginSubmitBtn');
  const errBox = document.getElementById('authErrorBox');
  if (errBox) errBox.classList.add('hidden');

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-80', 'cursor-not-allowed');
    submitBtn.innerHTML = `<span>Signing In...</span><i data-lucide="loader" class="w-4 h-4 animate-spin"></i>`;
    if (window.lucide) lucide.createIcons();
  }

  try {
    await loginAs(username, password);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-80', 'cursor-not-allowed');
      submitBtn.innerHTML = `<span>Sign In to Portal</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
      if (window.lucide) lucide.createIcons();
    }
  }
}

async function checkAuth() {
  if (!authToken) return false;
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      if (currentUser && currentUser.username) {
        localStorage.setItem('spillburg_last_user', currentUser.username);
      }
      return true;
    }
  } catch (e) {
    console.warn('Auth check failed:', e);
  }
  return false;
}

async function loginAs(username, password) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success) {
      authToken = data.token;
      localStorage.setItem('spillburg_token', authToken);
      if (data.user && data.user.username) {
        localStorage.setItem('spillburg_last_user', data.user.username);
      }
      document.cookie = `token=${encodeURIComponent(authToken)}; path=/; max-age=86400; SameSite=Lax`;
      currentUser = data.user;
      showPortalWorkspace();
      try {
        await loadInitialData();
        switchView(currentView || 'dashboard');
      } catch (uiErr) {
        console.error('Failed to initialize portal dashboard after login:', uiErr);
      }
      return true;
    } else {
      showAuthError(data.error || 'Invalid credentials');
      return false;
    }
  } catch (e) {
    showAuthError('Unable to connect to portal server. Please ensure the server is running.');
    return false;
  }
}

async function handleLogout() {
  if (authToken) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
    } catch (e) { }
  }
  localStorage.removeItem('spillburg_token');
  document.cookie = 'token=; path=/; max-age=0; SameSite=Lax';
  authToken = '';
  currentUser = null;
  operationsTasks = [];
  customerRecords = [];
  financialRecords = [];
  showAuthScreen();
}

function updateUserUI() {
  if (!currentUser) return;

  document.getElementById('userNameDisplay').textContent = currentUser.fullName || currentUser.username;

  const roleBadge = document.getElementById('userRoleBadge');
  const avatar = document.getElementById('userAvatar');

  avatar.textContent = (currentUser.fullName || currentUser.username)[0].toUpperCase();

  const role = currentUser.role.toLowerCase();
  if (role === 'director') {
    roleBadge.textContent = 'DIRECTOR · FULL ACCESS';
    roleBadge.className = 'text-[10px] font-semibold leading-none text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200';
    avatar.className = 'w-6 h-6 rounded-full bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center font-bold text-xs';
  } else if (role === 'admin') {
    roleBadge.textContent = 'ADMIN · ACCESS CONTROLLER';
    roleBadge.className = 'text-[10px] font-semibold leading-none text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200';
    avatar.className = 'w-6 h-6 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-800 flex items-center justify-center font-bold text-xs';
  } else {
    // Staff
    const opsPerm = currentUser.permissions?.operations || 'viewer';
    roleBadge.textContent = `STAFF · ${opsPerm.toUpperCase()}`;
    roleBadge.className = 'text-[10px] font-semibold leading-none text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200';
    avatar.className = 'w-6 h-6 rounded-full bg-indigo-100 border border-indigo-300 text-indigo-800 flex items-center justify-center font-bold text-xs';
  }

  // Restrict navigation buttons based on user permissions
  const navPayroll = document.getElementById('nav-payroll');
  if (navPayroll) {
    if (canView('payroll')) {
      navPayroll.classList.remove('hidden');
    } else {
      navPayroll.classList.add('hidden');
    }
  }
  const navAi = document.getElementById('nav-spillburg-ai');
  const navMobileAi = document.getElementById('nav-mobile-spillburg-ai');
  if (canView('spillburg_ai')) {
    if (navAi) navAi.classList.remove('hidden');
    if (navMobileAi) navMobileAi.classList.remove('hidden');
  } else {
    if (navAi) navAi.classList.add('hidden');
    if (navMobileAi) navMobileAi.classList.add('hidden');
  }
  if (false) {
    if (false) {
    }
  }

  if (window.lucide) lucide.createIcons();
}

function canEdit(module) {
  if (!currentUser) return false;
  const perm = currentUser.permissions?.[module];
  if (perm === 'none') return false;
  if (['director', 'admin'].includes(currentUser.role)) return true;
  return perm === 'editor' || perm === 'full';
}

function canView(module) {
  if (!currentUser) return false;
  if (module === 'spillburg_ai') {
    const aiPerm = (currentUser.permissions?.spillburg_ai || 'allowed').toLowerCase();
    return !['none', 'disallowed', 'false', '0'].includes(aiPerm);
  }
  if (!currentUser) return false;
  const perm = currentUser.permissions?.[module];
  if (perm === 'none') return false;
  if (['director', 'admin'].includes(currentUser.role)) return true;
  return ['viewer', 'editor', 'full'].includes(perm);
}

function isAdmin() {
  return currentUser && (currentUser.role === 'admin' || currentUser.role === 'director' || currentUser.permissions?.user_management === 'full');
}

// ================= DATA LOADING =================
async function loadInitialData() {
  if (!authToken) return;
  try {
    const headers = { 'Authorization': `Bearer ${authToken}` };

    const opsUrl = operationsUserFilter && operationsUserFilter !== 'me' ? `/api/operations?forUser=${encodeURIComponent(operationsUserFilter)}` : '/api/operations';
    const statsUrl = operationsUserFilter && operationsUserFilter !== 'me' ? `/api/operations/stats?forUser=${encodeURIComponent(operationsUserFilter)}` : '/api/operations/stats';

    const canLoadUsers = isAdmin() || (currentUser && ['director', 'admin'].includes(currentUser.role));

    const [opsRes, custRes, finRes, statsRes, uData] = await Promise.all([
      fetch(opsUrl, { headers }).then(r => r.ok ? r.json() : { tasks: [] }),
      fetch('/api/customer-files', { headers }).then(r => r.ok ? r.json() : { records: [] }),
      fetch('/api/financial-files', { headers }).then(r => r.ok ? r.json() : { records: [] }),
      fetch(statsUrl, { headers }).then(r => r.ok ? r.json() : {}),
      canLoadUsers ? fetch('/api/users', { headers }).then(r => r.ok ? r.json() : { users: [] }).catch(() => ({ users: [] })) : Promise.resolve({ users: [] })
    ]);

    if (uData && Array.isArray(uData.users) && uData.users.length > 0) {
      usersList = uData.users;
    }
    if (opsRes && Array.isArray(opsRes.requesterDirectory)) {
      operationsRequesterDirectory = opsRes.requesterDirectory;
    }

    operationsTasks = (opsRes.tasks || []).map(t => {
      const reqInfo = resolveRequesterInfo(t.requestedBy);
      return {
        ...t,
        requestedBy: reqInfo.name || t.requestedBy || '',
        requestedByUserId: t.requestedByUserId || reqInfo.userId || null,
        taskedDate: formatDisplayDate(t.taskedDate),
        completedDate: formatDisplayDate(t.completedDate)
      };
    });
    customerRecords = (custRes.records || []).map(r => ({
      ...r,
      'Date of Incorporation': formatDisplayDate(r['Date of Incorporation'])
    }));
    financialRecords = (finRes.records || []).map(r => ({
      ...r,
      dateOfIncorp: formatDisplayDate(r.dateOfIncorp)
    }));
    operationsStats = statsRes || {};

    // Update sidebar counters
    document.getElementById('navOpsCount').textContent = operationsTasks.length;
    document.getElementById('navCustomerCount').textContent = customerRecords.length;
    document.getElementById('navFinCount').textContent = financialRecords.length;

    if (canView('payroll')) {
      try {
        const payRes = await fetch('/api/payroll', { headers });
        if (payRes.ok) {
          payrollData = await payRes.json();
          const latestSummary = getLatestCreatedPayrollPeriod(payrollData.periods);
          if (payrollData.activePeriod && (!latestSummary || payrollData.activePeriod.id === latestSummary.id)) {
            activePayrollPeriod = payrollData.activePeriod;
          } else if (latestSummary) {
            try {
              const pRes = await fetch(`/api/payroll/period?id=${encodeURIComponent(latestSummary.id)}`, { headers });
              if (pRes.ok) {
                const pData = await pRes.json();
                activePayrollPeriod = pData.period;
              } else {
                activePayrollPeriod = payrollData.activePeriod || null;
              }
            } catch (pErr) {
              activePayrollPeriod = payrollData.activePeriod || null;
            }
          } else {
            activePayrollPeriod = payrollData.activePeriod || null;
          }

          if (activePayrollPeriod && activePayrollPeriod.companyId) {
            selectedPayrollCompanyId = activePayrollPeriod.companyId;
          }
          const countEl = document.getElementById('navPayrollCount');
          if (countEl && activePayrollPeriod) {
            const empCount = (Array.isArray(activePayrollPeriod.employees) && activePayrollPeriod.employees.length) || activePayrollPeriod.employeeCount || 0;
            countEl.textContent = empCount;
          }
        }
      } catch (payErr) {
        console.warn('Failed to load payroll data:', payErr);
      }
    }
  } catch (e) {
    console.error('Initial data load failed:', e);
  }
}

// ================= HEADER QUICK RELOAD =================
async function handleHeaderReload(btn, event) {
  if (event && event.shiftKey) {
    window.location.reload();
    return;
  }
  const icon = btn ? btn.querySelector('i') : null;
  if (icon) icon.classList.add('animate-spin');
  try {
    if (authToken) {
      await loadInitialData();
      if (typeof currentView !== 'undefined' && currentView) {
        await switchView(currentView);
      }
      const syncText = document.getElementById('cloudSyncText');
      if (syncText) {
        const origSync = syncText.textContent;
        syncText.textContent = 'Refreshed Just Now';
        setTimeout(() => { if (syncText) syncText.textContent = origSync; }, 3000);
      }
    } else {
      window.location.reload();
    }
  } catch (err) {
    console.error('Error refreshing portal:', err);
    window.location.reload();
  } finally {
    setTimeout(() => {
      if (icon) icon.classList.remove('animate-spin');
      if (window.lucide) lucide.createIcons();
    }, 500);
  }
}

// ================= VIEW SWITCHING ================
async function switchView(viewName) {
  currentView = viewName;

  // Update sidebar buttons styling for Light Theme
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.className = 'nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition text-left text-slate-600 hover:bg-slate-50 hover:text-slate-900';
  });
  const activeBtn = document.getElementById(`nav-${viewName}`);
  if (activeBtn) {
    activeBtn.className = 'nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition text-left bg-emerald-50 text-emerald-700 border border-emerald-200';
  }

  const container = document.getElementById('mainContent');
  container.innerHTML = '';

  switch (viewName) {
    case 'dashboard':
      renderDashboard(container);
      break;
    case 'operations':
      if (isAdmin() && (!usersList || usersList.length === 0)) {
        try {
          const uRes = await fetch('/api/users', { headers: { 'Authorization': `Bearer ${authToken}` } });
          if (uRes.ok) {
            const uData = await uRes.json();
            if (uData.users) usersList = uData.users;
          }
        } catch (e) { }
      }
      renderOperations(container);
      break;
    case 'customer-files':
      renderCustomerFiles(container);
      break;
    case 'financial-files':
      renderFinancialFiles(container);
      break;
    case 'payroll':
      if (!canView('payroll')) {
        container.innerHTML = `
          <div class="p-12 text-center bg-white rounded-2xl border border-red-200 space-y-3 max-w-lg mx-auto my-12 shadow-sm">
            <div class="w-14 h-14 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto">
              <i data-lucide="lock" class="w-7 h-7"></i>
            </div>
            <h3 class="text-base font-bold text-slate-900">Payroll Access Restricted</h3>
            <p class="text-xs text-slate-600 leading-relaxed">Your account does not have authorization to view or manage corporate payroll records and bank remittance files. Please contact an Administrator or Director to update your permissions.</p>
          </div>
        `;
        if (window.lucide) lucide.createIcons();
      } else {
        await renderPayroll(container);
      }
      break;
    case 'access-control':
      await renderAccessControl(container);
      break;
    case 'spillburg-ai':
    case 'know-it-all':
      await renderSpillburgAI(container);
      break;
    case 'know-it-all-legacy':
      renderDashboard(container);
      openKnowItAllModal();
      break;
    default:
      renderDashboard(container);
  }

  if (window.lucide) lucide.createIcons();
  initAllDatePickers(container);
  scheduleStickyScrollbarUpdate();
}

// ================= 1. EXECUTIVE DASHBOARD (LIGHT THEME) =================
function renderDashboard(container) {
  const totalOps = operationsTasks.length;
  const completedOps = operationsTasks.filter(t => t.status === 'Completed').length;
  const inProgressOps = operationsTasks.filter(t => t.status === 'In Progress').length;
  const pendingOps = operationsTasks.filter(t => t.status === 'Pending').length;
  const pctOps = totalOps ? Math.round((completedOps / totalOps) * 100) : 0;

  const totalCust = customerRecords.length;
  const origCust = customerRecords.filter(r => (r.Type || '').toLowerCase().includes('original')).length;
  const copyCust = customerRecords.filter(r => (r.Type || '').toLowerCase().includes('copy')).length;
  const totalFin = financialRecords.length;

  // Active Payroll Metrics for Dashboard Integration
  const p = activePayrollPeriod;
  const payTotals = p?.totals || {};
  const payComp = (payrollData?.companies || []).find(c => c.id === p?.companyId) || (payrollData?.companies?.[0]) || { name: 'APADMI SL (PRIVATE) LIMITED', code: 'APADMI' };
  const payEmpCount = p?.employees?.length || 0;

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      
      <!-- Welcome Hero Banner -->
      <div class="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 text-white p-6 md:p-8 shadow-lg">
        <div class="relative z-10 max-w-3xl space-y-3">
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-semibold text-emerald-100">
            <span class="w-2 h-2 rounded-full bg-emerald-300 animate-ping"></span>
            Enterprise Portal Active
          </div>
          <h1 class="font-display text-2xl md:text-3xl font-bold tracking-tight">
            Welcome, <span>${currentUser ? currentUser.fullName : 'Executive'}</span>
          </h1>
          <p class="text-sm md:text-base text-emerald-100/90 leading-relaxed">
            Spillburg Holdings enterprise portal integrating your personalized Operations Tracker, 
            Customer File archives (<span class="font-mono text-xs bg-black/20 px-1.5 py-0.5 rounded">Customer_Files_Active.accdb</span>), 
            digitized client tax registers, and corporate dual-currency staff payroll cycles.
          </p>
          <div class="pt-2 flex flex-wrap items-center gap-3">
            <button onclick="switchView('operations')" class="px-4 py-2 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 font-semibold text-xs md:text-sm flex items-center gap-2 transition shadow-md">
              <i data-lucide="check-square" class="w-4 h-4 text-emerald-600"></i> My Operations Tracker
            </button>
            ${canView('payroll') ? `
              <button onclick="switchView('payroll')" class="px-4 py-2 rounded-xl bg-white text-teal-800 hover:bg-teal-50 font-semibold text-xs md:text-sm flex items-center gap-2 transition shadow-md">
                <i data-lucide="banknote" class="w-4 h-4 text-teal-600"></i> Corporate Payroll
              </button>
            ` : ''}
            <button onclick="switchView('customer-files')" class="px-4 py-2 rounded-xl bg-emerald-900/40 hover:bg-emerald-900/60 text-white border border-white/20 font-medium text-xs md:text-sm flex items-center gap-2 transition">
              <i data-lucide="folder-archive" class="w-4 h-4 text-amber-300"></i> Customer Files DB
            </button>
            <button onclick="switchView('financial-files')" class="px-4 py-2 rounded-xl bg-emerald-900/40 hover:bg-emerald-900/60 text-white border border-white/20 font-medium text-xs md:text-sm flex items-center gap-2 transition">
              <i data-lucide="file-spreadsheet" class="w-4 h-4 text-emerald-300"></i> Financial Files DB
            </button>
            ${canView('spillburg_ai') ? `<button onclick="switchView('spillburg-ai')" class="px-4 py-2 rounded-xl bg-purple-900/50 hover:bg-purple-900/70 text-white border border-purple-300/30 font-medium text-xs md:text-sm flex items-center gap-2 transition group shadow-md"><i data-lucide="sparkles" class="w-4 h-4 text-purple-300 group-hover:rotate-12 transition-transform"></i><span>SpillburgAI</span><span class="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-400/20 text-purple-200 border border-purple-300/30 font-semibold">Live AI</span></button>` : ''}<button class="hidden"
              <i data-lucide="brain" class="w-4 h-4 text-purple-300 group-hover:rotate-12 transition-transform"></i>
              <span>Know It All</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-400/20 text-purple-200 border border-purple-300/30 font-semibold">To be done later</span>
            </button>
          </div>
        </div>
      </div>

      <!-- KPI Overview Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        
        <!-- Ops Card (Personal) -->
        <div class="glass-card p-5 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">My Operations</span>
            <div class="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
              <i data-lucide="activity" class="w-4 h-4"></i>
            </div>
          </div>
          <div class="mt-4">
            <div class="text-3xl font-display font-bold text-slate-900">${completedOps} <span class="text-sm font-normal text-slate-500">/ ${totalOps} Done</span></div>
            <div class="mt-2 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div class="bg-blue-600 h-full rounded-full transition-all duration-500" style="width: ${pctOps}%"></div>
            </div>
          </div>
          <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
            <span>${pendingOps} Pending &middot; ${inProgressOps} Active</span>
            <span class="text-blue-600 font-bold">${pctOps}%</span>
          </div>
        </div>

        <!-- Corporate Payroll Card -->
        ${canView('payroll') ? `
          <div onclick="switchView('payroll')" class="glass-card p-5 bg-white border border-slate-200 hover:border-teal-400 rounded-2xl flex flex-col justify-between shadow-sm cursor-pointer transition group">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-teal-700 transition">Corporate Payroll</span>
              <div class="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center border border-teal-200 group-hover:scale-110 transition-transform">
                <i data-lucide="banknote" class="w-4 h-4"></i>
              </div>
            </div>
            <div class="mt-4">
              <div class="text-2xl font-display font-bold text-slate-900 truncate">
                Rs ${formatMoney(payTotals.sumNetSalaryLkr || 5214427, 0)}
              </div>
              <div class="mt-1 text-xs text-slate-500 truncate flex items-center gap-1.5">
                <span class="font-semibold text-teal-700">${escapeHtml(p?.month || 'September 2026')}</span>
                <span>&bull;</span>
                <span>${payEmpCount || 17} Staff</span>
              </div>
            </div>
            <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
              <span class="truncate">Rate: 1 GBP = ${formatMoney(p?.exchangeRate || 440, 0)} LKR</span>
              <span class="text-teal-700 font-bold group-hover:underline">Open &rarr;</span>
            </div>
          </div>
        ` : `
          <!-- Customer Files Card (Fallback if no payroll perms) -->
          <div class="glass-card p-5 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between shadow-sm">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Customer Files</span>
              <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
                <i data-lucide="folder-archive" class="w-4 h-4"></i>
              </div>
            </div>
            <div class="mt-4">
              <div class="text-3xl font-display font-bold text-slate-900">${totalCust} <span class="text-sm font-normal text-slate-500">Active Files</span></div>
              <div class="mt-1 text-xs text-slate-500">Across Cupboards 1, 2 & 3</div>
            </div>
            <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
              <span class="text-emerald-700 font-semibold">${origCust} Originals</span>
              <span class="text-blue-700 font-semibold">${copyCust} Copies</span>
            </div>
          </div>
        `}

        <!-- Customer Files Card -->
        <div class="glass-card p-5 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Customer Files</span>
            <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
              <i data-lucide="folder-archive" class="w-4 h-4"></i>
            </div>
          </div>
          <div class="mt-4">
            <div class="text-3xl font-display font-bold text-slate-900">${totalCust} <span class="text-sm font-normal text-slate-500">Active Files</span></div>
            <div class="mt-1 text-xs text-slate-500">Across Cupboards 1, 2 & 3</div>
          </div>
          <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
            <span class="text-emerald-700 font-semibold">${origCust} Originals</span>
            <span class="text-blue-700 font-semibold">${copyCust} Copies</span>
          </div>
        </div>

        <!-- Financial Files Card -->
        <div class="glass-card p-5 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Financial Register</span>
            <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
              <i data-lucide="file-spreadsheet" class="w-4 h-4"></i>
            </div>
          </div>
          <div class="mt-4">
            <div class="text-3xl font-display font-bold text-slate-900">${totalFin} <span class="text-sm font-normal text-slate-500">Entities</span></div>
            <div class="mt-1 text-xs text-slate-500">Digitized from 44 Notebook Photos</div>
          </div>
          <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
            <span>TINs, IRD PINs & SSIDs</span>
            <span class="text-emerald-600 font-bold">100% Synced</span>
          </div>
        </div>

        <!-- Access / Role Card -->
        <div class="glass-card p-5 bg-white border border-slate-200 rounded-2xl flex flex-col justify-between shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Your Access Level</span>
            <div class="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200">
              <i data-lucide="shield-check" class="w-4 h-4"></i>
            </div>
          </div>
          <div class="mt-4">
            <div class="text-xl font-display font-bold text-slate-900 uppercase">${currentUser ? currentUser.role : 'Staff'}</div>
            <div class="mt-1 text-xs text-slate-500">${currentUser ? currentUser.title : 'Team Member'}</div>
          </div>
          <div class="mt-3 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2 font-medium">
            <span>Editor: ${canEdit('operations') ? 'Ops' : ''} ${canEdit('payroll') ? 'Pay' : ''} ${canEdit('customer_files') ? 'Cust' : ''} ${canEdit('financial_files') ? 'Fin' : ''}</span>
            <span class="text-purple-600 font-bold">${currentUser && currentUser.role === 'admin' ? 'Superuser' : 'Verified'}</span>
          </div>
        </div>

      </div>

      <!-- Corporate Payroll Executive Summary Widget -->
      ${canView('payroll') ? `
        <div class="bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 p-6 rounded-2xl text-white shadow-lg space-y-4 border border-slate-700/60 relative overflow-hidden">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="flex items-start sm:items-center gap-3.5">
              <div class="w-11 h-11 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 font-bold text-lg shadow-inner shrink-0">
                <i data-lucide="landmark" class="w-6 h-6"></i>
              </div>
              <div>
                <div class="flex items-center flex-wrap gap-2">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-teal-300 bg-teal-950 px-2 py-0.5 rounded border border-teal-700/60">Corporate Payroll Management</span>
                  <span class="text-xs text-slate-300 font-semibold">${escapeHtml(payComp.name)} (${escapeHtml(payComp.code || 'CO')})</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    Cycle: ${escapeHtml(p?.month || 'September 2026')} [${escapeHtml(p?.status || 'Finalized')}]
                  </span>
                </div>
                <h3 class="text-lg font-bold font-display tracking-tight text-white mt-1">
                  Salary Sheet &amp; Bank Remittance Overview
                </h3>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button onclick="switchView('payroll')" class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs flex items-center gap-1.5 transition shadow-sm">
                <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>
                <span>Open Salary Sheet</span>
              </button>
              <button onclick="switchView('payroll'); setTimeout(() => switchPayrollSubTab('letter'), 150);" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium text-xs flex items-center gap-1.5 transition">
                <i data-lucide="file-text" class="w-3.5 h-3.5 text-amber-300"></i>
                <span>Bank Letter</span>
              </button>
              <button onclick="openManagePeriodsModal('${payComp.id}')" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium text-xs flex items-center gap-1.5 transition">
                <i data-lucide="calendar-range" class="w-3.5 h-3.5 text-teal-300"></i>
                <span>Manage Cycles</span>
              </button>
            </div>
          </div>

          <!-- Key Financial Metrics Bar -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-700/60 text-xs">
            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">Net Remittance (Bank Transfer)</span>
              <span class="text-lg sm:text-xl font-bold font-display text-emerald-300 block mt-0.5">
                Rs ${formatMoney(payTotals.sumNetSalaryLkr || 5214427, 2)}
              </span>
              <span class="text-[10px] text-slate-400">${payEmpCount || 17} Staff Members</span>
            </div>

            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">Contracted Base (GBP)</span>
              <span class="text-lg sm:text-xl font-bold font-display text-blue-300 block mt-0.5">
                &pound; ${formatMoney(payTotals.sumEarnedGbp || 13874.71, 2)}
              </span>
              <span class="text-[10px] text-slate-400">@ 1 GBP = Rs ${formatMoney(p?.exchangeRate || 440, 2)}</span>
            </div>

            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">Statutory EPF &amp; ETF</span>
              <span class="text-lg sm:text-xl font-bold font-display text-amber-300 block mt-0.5">
                Rs ${formatMoney((payTotals.sumEpf8Lkr || 468645.6) + (payTotals.sumEpf12Lkr || 702968.4) + (payTotals.sumEtf3Lkr || 175742.1), 2)}
              </span>
              <span class="text-[10px] text-slate-400">Total Statutory Liabilities</span>
            </div>

            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
              <span class="text-slate-400 block text-[10px] uppercase font-semibold">Debit Account &amp; Branch</span>
              <span class="font-mono text-xs font-bold text-teal-300 truncate block mt-0.5">
                ${escapeHtml((p && p.debitAccountNo) || payComp.debitAccountNo || '1001 5000 7554')}
              </span>
              <span class="text-[10px] text-slate-400 truncate block">${escapeHtml((p && p.bankName) || payComp.bankName || 'Nations Trust Bank')} (${escapeHtml((p && p.bankBranch) || payComp.bankBranch || 'Borella')})</span>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Dedicated Know It All Section (In Development) -->
      <div class="bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white p-5 rounded-2xl border border-purple-200 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div class="flex items-start gap-3.5">
          <div class="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <i data-lucide="brain" class="w-5 h-5"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h3 class="font-display font-bold text-base text-slate-900">SpillburgAI — Corporate Intelligence &amp; Task Automation Chatbot</h3>
              <span class="text-[10px] font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-2 py-0.5 rounded border border-purple-200">
                Live &middot; Permission-Scoped AI
              </span>
            </div>
            <p class="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Chat with Spillburg Holdings' live databases (scoped to your role &amp; module permissions), or paste daily team work reports (e.g. Ravi's ROC &amp; bank logs) to automatically generate, edit, and approve Operations Tracker tasks.
            </p>
          </div>
        </div>
        <button onclick="switchView('spillburg-ai')" class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shrink-0 transition flex items-center gap-2 shadow-sm">
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Launch SpillburgAI
        </button><button class="hidden"
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Preview Scope
        </button>
      </div>

      <!-- Quick Operational Shortcuts -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        <div class="p-5 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
          <div class="flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-200">
              <i data-lucide="list-plus" class="w-5 h-5"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-slate-900">Personal Tasks</h3>
              <p class="text-xs text-slate-500">Track and manage your daily deliverables</p>
            </div>
          </div>
          <button onclick="switchView('operations')" class="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition">
            Open My Tracker &rarr;
          </button>
        </div>

        ${canView('payroll') ? `
          <div class="p-5 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
            <div class="flex items-center gap-3">
              <div class="p-2.5 rounded-xl bg-teal-50 text-teal-600 border border-teal-200">
                <i data-lucide="banknote" class="w-5 h-5"></i>
              </div>
              <div>
                <h3 class="font-semibold text-sm text-slate-900">Corporate Payroll</h3>
                <p class="text-xs text-slate-500">Staff salaries, EPF/ETF &amp; bank letters</p>
              </div>
            </div>
            <button onclick="switchView('payroll')" class="w-full py-2 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold rounded-xl border border-teal-200 transition">
              Open Payroll &rarr;
            </button>
          </div>
        ` : ''}

        <div class="p-5 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
          <div class="flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
              <i data-lucide="archive" class="w-5 h-5"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-slate-900">Archive Cupboards</h3>
              <p class="text-xs text-slate-500">Locate physical boxes & file folders</p>
            </div>
          </div>
          <button onclick="switchView('customer-files')" class="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition">
            Search File Registry &rarr;
          </button>
        </div>

        <div class="p-5 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
          <div class="flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
              <i data-lucide="camera" class="w-5 h-5"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-slate-900">Physical Photos</h3>
              <p class="text-xs text-slate-500">Inspect original handwritten registers</p>
            </div>
          </div>
          <button onclick="switchView('financial-files')" class="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition">
            View Register Photos &rarr;
          </button>
        </div>

      </div>

    </div>
  `;
}

// ================= 2. OPERATIONS TRACKER (UNIQUE PER USER) =================
function getOperationsUserFilterOptions(currentFilter, isReport = false) {
  let html = `
    <option value="me" ${currentFilter === 'me' ? 'selected' : ''}>👤 My Personal Tasks</option>
    <option value="all" ${currentFilter === 'all' ? 'selected' : ''}>${isReport ? '👥 All Team Tasks (Company-wide)' : '👥 All Team Tasks'}</option>
  `;

  // Collect all unique users from usersList, default accounts, and operationsTasks
  const userMap = new Map();

  if (Array.isArray(usersList)) {
    usersList.forEach(u => {
      if (u && u.id) {
        userMap.set(u.id, {
          id: u.id,
          username: u.username || '',
          fullName: u.fullName || u.username || u.id,
          role: u.role || 'staff'
        });
      }
    });
  }

  // Fallback default system accounts if usersList is still loading
  const defaultAccounts = [
    { id: 'usr_dir_master', username: 'director', fullName: 'Executive Director', role: 'director' },
    { id: 'usr_admin_master', username: 'admin', fullName: 'System Administrator', role: 'admin' },
    { id: 'usr_admin_zaharan', username: 'zaharan', fullName: 'Muhammad Zaharan', role: 'admin' },
    { id: 'usr_dir_shameel', username: 'shameel', fullName: 'Mohamed Shaameel Mohideen', role: 'director' },
    { id: 'usr_dir_hameez', username: 'hameez', fullName: 'Mohamed Hussain Kariapper Hameez', role: 'director' },
    { id: 'usr_staff_hemanthi', username: 'staff_hemanthi', fullName: 'Miss Hemanthi', role: 'staff' },
    { id: 'usr_staff_insaaf', username: 'staff_insaaf', fullName: 'Insaaf', role: 'staff' },
    { id: 'usr_staff_editor', username: 'staff_editor', fullName: 'Staff Member (Editor)', role: 'staff' },
    { id: 'usr_staff_viewer', username: 'staff_viewer', fullName: 'Staff Member (Viewer)', role: 'staff' },
    { id: 'usr_bcc9abca', username: 'staff_bilal', fullName: 'Bilal Mohideen', role: 'staff' },
    { id: 'usr_6b04a953', username: 'ravi', fullName: 'Ravindralal Mahinda Wijeweera', role: 'staff' }
  ];

  defaultAccounts.forEach(da => {
    if (!userMap.has(da.id)) {
      userMap.set(da.id, da);
    }
  });

  // Also include any user appearing in operationsTasks
  if (Array.isArray(operationsTasks)) {
    operationsTasks.forEach(t => {
      if (t.userId && !userMap.has(t.userId)) {
        userMap.set(t.userId, {
          id: t.userId,
          username: t.ownerUsername || '',
          fullName: t.assignedTo || t.ownerUsername || t.userId,
          role: 'staff'
        });
      }
    });
  }

  const sortedUsers = Array.from(userMap.values()).sort((a, b) => {
    return (a.fullName || '').localeCompare(b.fullName || '');
  });

  sortedUsers.forEach(u => {
    const isSelected = currentFilter === u.id || (currentFilter && currentFilter.toLowerCase() === (u.username || '').toLowerCase());
    html += `<option value="${escapeHtml(u.id)}" ${isSelected ? 'selected' : ''}>${escapeHtml(u.fullName)}</option>`;
  });

  return html;
}

function renderOperations(container) {
  const isDirectorOrAdmin = currentUser && ['director', 'admin'].includes(currentUser.role);

  // Resolve display name for the currently filtered user (if specific user selected)
  let selectedUserName = 'Filtered User';
  if (operationsUserFilter === 'all') {
    selectedUserName = 'All Team Members';
  } else if (operationsUserFilter === 'me') {
    selectedUserName = currentUser ? currentUser.fullName : 'You';
  } else {
    const foundU = (usersList || []).find(u => u.id === operationsUserFilter || u.username === operationsUserFilter);
    if (foundU) {
      selectedUserName = foundU.fullName || foundU.username;
    } else {
      const foundT = (operationsTasks || []).find(t => t.userId === operationsUserFilter || t.ownerUsername === operationsUserFilter);
      if (foundT && foundT.assignedTo) {
        selectedUserName = foundT.assignedTo;
      }
    }
  }

  // Calculate Tracker Status Row exactly matching Google Sheet / Screenshot 2
  const total = operationsTasks.length;
  const pending = operationsTasks.filter(t => (t.status || '').toLowerCase() === 'pending').length;
  const inProgress = operationsTasks.filter(t => (t.status || '').toLowerCase() === 'in progress').length;
  const completed = operationsTasks.filter(t => (t.status || '').toLowerCase() === 'completed').length;
  const onHold = operationsTasks.filter(t => (t.status || '').toLowerCase() === 'on hold').length;
  const progressPct = total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';

  // Extract unique workstreams and requesters for dynamic filters
  const workstreams = [...new Set(operationsTasks.map(t => t.workstream).filter(Boolean))].sort();
  const requesters = getDeduplicatedRequesterNames(operationsTasks);

  // Compute task counts per year and month based on taskedDate
  const yearCounts = {};
  const monthCounts = {};
  operationsTasks.forEach(t => {
    const yr = extractTaskYear(t.taskedDate);
    if (yr) {
      yearCounts[yr] = (yearCounts[yr] || 0) + 1;
    }
    const info = extractTaskMonthInfo(t.taskedDate);
    if (info) {
      monthCounts[info.monthKey] = (monthCounts[info.monthKey] || 0) + 1;
    }
  });

  const availableYears = Object.keys(yearCounts).sort().reverse();
  if (availableYears.length === 0) availableYears.push('2026');

  const monthOptions = CALENDAR_MONTHS.map(m => ({
    ...m,
    count: monthCounts[m.key] || 0
  }));

  const allStatusList = ['Pending', 'In Progress', 'Completed', 'On Hold'];
  const allPriorityList = ['Critical', 'High', 'Medium', 'Low'];
  const isAllStatusesActive = operationsStatusFilter.length === 0 || operationsStatusFilter.length === allStatusList.length;
  let statusSummaryLabel = 'All Statuses';
  if (!isAllStatusesActive) {
    if (operationsStatusFilter.length === 1) statusSummaryLabel = operationsStatusFilter[0];
    else if (operationsStatusFilter.length === 1 && operationsStatusFilter[0] === '__none__') statusSummaryLabel = 'No Status';
    else statusSummaryLabel = operationsStatusFilter.join(', ');
  }
  const activeStatusCount = isAllStatusesActive ? allStatusList.length : (operationsStatusFilter.length === 1 && operationsStatusFilter[0] === '__none__' ? 0 : operationsStatusFilter.length);
  const isPendingChecked = isAllStatusesActive || operationsStatusFilter.some(s => s.toLowerCase() === 'pending');
  const isInProgressChecked = isAllStatusesActive || operationsStatusFilter.some(s => s.toLowerCase() === 'in progress');
  const isCompletedChecked = isAllStatusesActive || operationsStatusFilter.some(s => s.toLowerCase() === 'completed');
  const isOnHoldChecked = isAllStatusesActive || operationsStatusFilter.some(s => s.toLowerCase() === 'on hold');

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      
      <!-- Top Action Bar -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="font-display font-bold text-xl text-slate-900">Operations Tracker</h2>
            <span class="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
              ${operationsUserFilter === 'all' ? 'All Team Tasks' : (operationsUserFilter === 'me' ? 'My Personal Tasks' : `${escapeHtml(selectedUserName)}'s Tasks`)}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-1">
            ${operationsUserFilter === 'all' ? 'Viewing combined tasks across all company personnel' : (operationsUserFilter === 'me' ? `Personal task log for ${currentUser ? currentUser.fullName : 'You'}` : `Viewing deliverables assigned to ${escapeHtml(selectedUserName)}`)} &middot; Live synchronized with Google Sheet
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <!-- Filter for Director/Admin to switch between personal and team trackers -->
          ${isDirectorOrAdmin ? `
            <div class="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
              <span class="text-slate-500 font-medium">Viewing:</span>
              <select onchange="changeOperationsUserFilter(this.value)" class="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer">
                ${getOperationsUserFilterOptions(operationsUserFilter)}
              </select>
            </div>
          ` : ''}

          <!-- View Toggle: Table vs Kanban -->
          <div class="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 text-xs">
            <button onclick="setOperationsViewMode('table')" class="px-3 py-1.5 rounded-lg transition font-medium ${operationsViewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="table" class="w-3.5 h-3.5 inline mr-1"></i> Table
            </button>
            <button onclick="setOperationsViewMode('kanban')" class="px-3 py-1.5 rounded-lg transition font-medium ${operationsViewMode === 'kanban' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="kanban" class="w-3.5 h-3.5 inline mr-1"></i> Kanban
            </button>
          </div>

          <!-- Report Generation Button -->
          <button onclick="openOperationsReportModal()" class="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="file-text" class="w-4 h-4"></i> Generate Report
          </button>

          <!-- Add Task Button -->
          <button onclick="openAddOperationModal()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-sm transition flex items-center gap-1.5 ${!canEdit('operations') ? 'permission-locked' : ''}">
            <i data-lucide="plus" class="w-4 h-4"></i> Add Task
          </button>
        </div>
      </div>

      <!-- Tracker Status Summary Row (Screenshot 2 Match) -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <!-- Total -->
        <div onclick="selectAllOpsFilter('status', true)" class="cursor-pointer hover:border-slate-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between" title="Show all statuses">
          <div>
            <div class="text-[11px] font-semibold uppercase text-slate-500 tracking-wider">Total Tasks</div>
            <div id="opsKpiTotal" class="text-2xl font-bold font-display text-slate-900 mt-0.5">${total}</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs"><i data-lucide="layers" class="w-4 h-4"></i></div>
        </div>
        <!-- Pending -->
        <div id="opsKpiCard_Pending" onclick="toggleSingleOpsStatusFromCard('Pending')" class="cursor-pointer hover:border-amber-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === 'pending' ? 'border-amber-500 ring-2 ring-amber-300' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter by Pending">
          <div>
            <div class="text-[11px] font-semibold uppercase text-amber-600 tracking-wider">Pending</div>
            <div id="opsKpiPending" class="text-2xl font-bold font-display text-amber-600 mt-0.5">${pending}</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-xs"><i data-lucide="clock" class="w-4 h-4"></i></div>
        </div>
        <!-- In Progress -->
        <div id="opsKpiCard_In_Progress" onclick="toggleSingleOpsStatusFromCard('In Progress')" class="cursor-pointer hover:border-blue-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === 'in progress' ? 'border-blue-500 ring-2 ring-blue-300' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter by In Progress">
          <div>
            <div class="text-[11px] font-semibold uppercase text-blue-600 tracking-wider">In Progress</div>
            <div id="opsKpiInProgress" class="text-2xl font-bold font-display text-blue-600 mt-0.5">${inProgress}</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-xs"><i data-lucide="loader" class="w-4 h-4"></i></div>
        </div>
        <!-- Completed -->
        <div id="opsKpiCard_Completed" onclick="toggleSingleOpsStatusFromCard('Completed')" class="cursor-pointer hover:border-emerald-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === 'completed' ? 'border-emerald-500 ring-2 ring-emerald-300' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter by Completed">
          <div>
            <div class="text-[11px] font-semibold uppercase text-emerald-600 tracking-wider">Completed</div>
            <div id="opsKpiCompleted" class="text-2xl font-bold font-display text-emerald-600 mt-0.5">${completed}</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-xs"><i data-lucide="check-circle-2" class="w-4 h-4"></i></div>
        </div>
        <!-- On Hold -->
        <div id="opsKpiCard_On_Hold" onclick="toggleSingleOpsStatusFromCard('On Hold')" class="cursor-pointer hover:border-purple-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === 'on hold' ? 'border-purple-500 ring-2 ring-purple-300' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter by On Hold">
          <div>
            <div class="text-[11px] font-semibold uppercase text-purple-600 tracking-wider">On Hold</div>
            <div id="opsKpiOnHold" class="text-2xl font-bold font-display text-purple-600 mt-0.5">${onHold}</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-xs"><i data-lucide="pause-circle" class="w-4 h-4"></i></div>
        </div>
        <!-- Progress % -->
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div class="text-[11px] font-semibold uppercase text-teal-600 tracking-wider">Completion</div>
            <div id="opsKpiCompletion" class="text-2xl font-bold font-display text-teal-600 mt-0.5">${progressPct}%</div>
          </div>
          <div class="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center font-bold text-xs"><i data-lucide="trending-up" class="w-4 h-4"></i></div>
        </div>
      </div>

      <!-- Date Filter Pills Bar (Year & Month Quick Switcher) -->
      <div class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
        <!-- Year Switcher Row -->
        <div class="flex items-center gap-1.5 overflow-x-auto w-full pb-1 sm:pb-0 scrollbar-thin">
          <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1 shrink-0 mr-1.5">
            <i data-lucide="calendar-days" class="w-3.5 h-3.5 text-blue-600"></i>
            <span>Tasked Year:</span>
          </span>
          <button onclick="setOperationsYearFilter('all')" data-year="all" class="ops-year-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${operationsYearsFilter.length === 0 ? 'bg-blue-600 text-white shadow-xs font-bold' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200'}">
            All Years (<span id="ops_pill_count_year_all">${total}</span>)
          </button>
          ${availableYears.map(yr => `
            <button onclick="setOperationsYearFilter('${yr}')" data-year="${yr}" class="ops-year-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${operationsYearsFilter.includes(yr) ? 'bg-blue-600 text-white shadow-xs font-bold' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200'}">
              ${yr} <span id="ops_pill_count_year_${yr}" class="ml-1 px-1.5 py-0.5 rounded-full text-[10px] ${operationsYearsFilter.includes(yr) ? 'bg-blue-700 text-white' : 'bg-blue-100 text-blue-700 font-bold'}">${yearCounts[yr] || 0}</span>
            </button>
          `).join('')}
        </div>

        <!-- Month Switcher Row -->
        <div class="border-t border-slate-100 pt-2 flex items-center gap-1.5 overflow-x-auto w-full pb-1 sm:pb-0 scrollbar-thin">
          <span class="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1 shrink-0 mr-1.5">
            <i data-lucide="calendar" class="w-3.5 h-3.5 text-emerald-600"></i>
            <span>Tasked Month:</span>
          </span>
          <button onclick="setOperationsMonthFilter('all')" data-month="all" class="ops-month-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${operationsMonthsFilter.length === 0 ? 'bg-emerald-600 text-white shadow-xs font-bold' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200'}">
            All Months (<span id="ops_pill_count_month_all">${total}</span>)
          </button>
          ${monthOptions.map(m => `
            <button onclick="setOperationsMonthFilter('${m.key}')" data-month="${m.key}" class="ops-month-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${operationsMonthsFilter.includes(m.key) ? 'bg-emerald-600 text-white shadow-xs font-bold' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200'}">
              ${m.name} <span id="ops_pill_count_month_${m.key}" class="ml-1 px-1.5 py-0.5 rounded-full text-[10px] ${operationsMonthsFilter.includes(m.key) ? 'bg-emerald-700 text-white' : 'bg-emerald-100 text-emerald-700 font-bold'}">${m.count || 0}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Search & Dynamic Checklist Filters Bar -->
      <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <!-- Search Row -->
        <div class="relative w-full">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none"></i>
          <input type="text" id="opsSearchInput" oninput="handleOperationsFilter()" placeholder="Search tasks, deliverables, requesters, workstreams, notes, costs, tags, numbers..." class="w-full pl-10 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition shadow-2xs">
          <button id="opsSearchClearBtn" type="button" onclick="clearOpsSearch()" class="hidden absolute right-3 top-2 text-slate-400 hover:text-slate-600 font-bold text-sm" title="Clear search">&times;</button>
        </div>

        <!-- 6 Responsive Dynamic Checklist Filters -->
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          <!-- 1. Status Filter Dropdown -->
          <div class="relative" id="opsStatusDropdownContainer">
            <button type="button" id="opsStatusDropdownBtn" onclick="toggleOpsFilterDropdown('status'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="check-square" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
                <span id="opsStatusDropdownLabel" class="truncate font-semibold text-slate-800">${escapeHtml(statusSummaryLabel)}</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsStatusDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">${activeStatusCount}</span>
                <i data-lucide="chevron-down" id="opsStatusChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsStatusDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[220px] max-w-[280px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Status</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('status', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('status', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${allStatusList.map(st => {
    const isChecked = isAllStatusesActive || operationsStatusFilter.some(s => s.toLowerCase() === st.toLowerCase());
    const safeKey = getOpsItemSafeKey('status', st);
    const dotColor = st === 'Pending' ? 'bg-amber-500' : (st === 'In Progress' ? 'bg-blue-500' : (st === 'Completed' ? 'bg-emerald-500' : 'bg-purple-500'));
    const badgeColor = st === 'Pending' ? 'bg-amber-100 text-amber-800' : (st === 'In Progress' ? 'bg-blue-100 text-blue-800' : (st === 'Completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'));
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${st}">
                      <div class="flex items-center gap-2">
                        <input type="checkbox" id="ops_cb_status_${safeKey}" data-type="status" data-val="${encodeURIComponent(st)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
                        <span class="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <span class="w-2 h-2 rounded-full ${dotColor}"></span>
                          <span>${st}</span>
                        </span>
                      </div>
                      <span id="ops_count_status_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md ${badgeColor}">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>

          <!-- 2. Priority Filter Dropdown -->
          <div class="relative" id="opsPriorityDropdownContainer">
            <button type="button" id="opsPriorityDropdownBtn" onclick="toggleOpsFilterDropdown('priority'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="alert-circle" class="w-3.5 h-3.5 text-amber-600 shrink-0"></i>
                <span id="opsPriorityDropdownLabel" class="truncate font-semibold text-slate-800">All Priorities</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsPriorityDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">4</span>
                <i data-lucide="chevron-down" id="opsPriorityChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsPriorityDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[220px] max-w-[280px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Priority</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('priority', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('priority', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${allPriorityList.map(pri => {
    const isChecked = operationsPrioritiesFilter.length === 0 || operationsPrioritiesFilter.some(p => p.toLowerCase() === pri.toLowerCase());
    const safeKey = getOpsItemSafeKey('priority', pri);
    const dotColor = pri === 'Critical' ? 'bg-rose-500' : (pri === 'High' ? 'bg-amber-500' : (pri === 'Medium' ? 'bg-blue-500' : 'bg-slate-400'));
    const badgeColor = pri === 'Critical' ? 'bg-rose-100 text-rose-800' : (pri === 'High' ? 'bg-amber-100 text-amber-800' : (pri === 'Medium' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'));
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${pri}">
                      <div class="flex items-center gap-2">
                        <input type="checkbox" id="ops_cb_priority_${safeKey}" data-type="priority" data-val="${encodeURIComponent(pri)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
                        <span class="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <span class="w-2 h-2 rounded-full ${dotColor}"></span>
                          <span>${pri}</span>
                        </span>
                      </div>
                      <span id="ops_count_priority_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md ${badgeColor}">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>

          <!-- 3. Workstream Filter Dropdown -->
          <div class="relative" id="opsWorkstreamDropdownContainer">
            <button type="button" id="opsWorkstreamDropdownBtn" onclick="toggleOpsFilterDropdown('workstream'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="layers" class="w-3.5 h-3.5 text-indigo-600 shrink-0"></i>
                <span id="opsWorkstreamDropdownLabel" class="truncate font-semibold text-slate-800">All Workstreams</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsWorkstreamDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">${workstreams.length}</span>
                <i data-lucide="chevron-down" id="opsWorkstreamChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsWorkstreamDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[240px] max-w-[300px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Workstream</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('workstream', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('workstream', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              ${workstreams.length > 5 ? `
                <div class="px-1 pb-1">
                  <input type="text" oninput="filterChecklistMenuItems(this)" placeholder="Filter workstreams..." class="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-none">
                </div>
              ` : ''}
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${workstreams.map(ws => {
    const isChecked = operationsWorkstreamsFilter.length === 0 || operationsWorkstreamsFilter.some(w => w.toLowerCase() === ws.toLowerCase());
    const safeKey = getOpsItemSafeKey('workstream', ws);
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${escapeHtml(ws)}">
                      <div class="flex items-center gap-2 truncate pr-2">
                        <input type="checkbox" id="ops_cb_workstream_${safeKey}" data-type="workstream" data-val="${encodeURIComponent(ws)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0">
                        <span class="font-medium text-slate-800 truncate" title="${escapeHtml(ws)}">${escapeHtml(ws)}</span>
                      </div>
                      <span id="ops_count_workstream_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 shrink-0">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>

          <!-- 4. Tasked Year Filter Dropdown -->
          <div class="relative" id="opsYearDropdownContainer">
            <button type="button" id="opsYearDropdownBtn" onclick="toggleOpsFilterDropdown('year'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="calendar-days" class="w-3.5 h-3.5 text-blue-600 shrink-0"></i>
                <span id="opsYearDropdownLabel" class="truncate font-semibold text-slate-800">All Years</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsYearDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">${availableYears.length}</span>
                <i data-lucide="chevron-down" id="opsYearChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsYearDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[200px] max-w-[260px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Tasked Year</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('year', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('year', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${availableYears.map(yr => {
    const isChecked = operationsYearsFilter.length === 0 || operationsYearsFilter.includes(yr);
    const safeKey = getOpsItemSafeKey('year', yr);
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${yr}">
                      <div class="flex items-center gap-2">
                        <input type="checkbox" id="ops_cb_year_${safeKey}" data-type="year" data-val="${encodeURIComponent(yr)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
                        <span class="font-medium text-slate-800">Year ${yr}</span>
                      </div>
                      <span id="ops_count_year_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>

          <!-- 5. Tasked Month Filter Dropdown -->
          <div class="relative" id="opsMonthDropdownContainer">
            <button type="button" id="opsMonthDropdownBtn" onclick="toggleOpsFilterDropdown('month'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="calendar" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
                <span id="opsMonthDropdownLabel" class="truncate font-semibold text-slate-800">All Months</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsMonthDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">12</span>
                <i data-lucide="chevron-down" id="opsMonthChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsMonthDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute sm:right-0 sm:left-auto left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[220px] max-w-[280px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Tasked Month</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('month', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('month', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${CALENDAR_MONTHS.map(m => {
    const isChecked = operationsMonthsFilter.length === 0 || operationsMonthsFilter.includes(m.key.toLowerCase());
    const safeKey = getOpsItemSafeKey('month', m.key);
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${m.name}">
                      <div class="flex items-center gap-2">
                        <input type="checkbox" id="ops_cb_month_${safeKey}" data-type="month" data-val="${encodeURIComponent(m.key)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
                        <span class="font-medium text-slate-800">${m.name}</span>
                      </div>
                      <span id="ops_count_month_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>

          <!-- 6. Requester Filter Dropdown -->
          <div class="relative" id="opsRequesterDropdownContainer">
            <button type="button" id="opsRequesterDropdownBtn" onclick="toggleOpsFilterDropdown('requester'); event.stopPropagation();" 
              class="w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer">
              <div class="flex items-center gap-1.5 truncate">
                <i data-lucide="user" class="w-3.5 h-3.5 text-teal-600 shrink-0"></i>
                <span id="opsRequesterDropdownLabel" class="truncate font-semibold text-slate-800">All Requesters</span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span id="opsRequesterDropdownCount" class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">${requesters.length}</span>
                <i data-lucide="chevron-down" id="opsRequesterChevron" class="w-3.5 h-3.5 text-slate-400 transition-transform duration-150"></i>
              </div>
            </button>
            <div id="opsRequesterDropdownMenu" onclick="event.stopPropagation();" class="hidden ops-dropdown-menu absolute right-0 left-auto top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 min-w-[240px] max-w-[300px] space-y-1.5">
              <div class="flex items-center justify-between pb-1.5 border-b border-slate-100 px-1 text-[11px]">
                <span class="font-bold text-slate-800">Requested By</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="selectAllOpsFilter('requester', true); event.stopPropagation();" class="text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer">All</button>
                  <span class="text-slate-300">|</span>
                  <button type="button" onclick="selectAllOpsFilter('requester', false); event.stopPropagation();" class="text-slate-500 hover:text-slate-700 font-semibold cursor-pointer">Clear</button>
                </div>
              </div>
              ${requesters.length > 5 ? `
                <div class="px-1 pb-1">
                  <input type="text" oninput="filterChecklistMenuItems(this)" placeholder="Filter requesters..." class="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-none">
                </div>
              ` : ''}
              <div class="space-y-1 max-h-56 overflow-y-auto">
                ${requesters.map(r => {
    const isChecked = operationsRequestersFilter.length === 0 || operationsRequestersFilter.some(req => req.toLowerCase() === r.toLowerCase());
    const safeKey = getOpsItemSafeKey('requester', r);
    const reqInfo = resolveRequesterInfo(r);
    const tooltipText = reqInfo.user && reqInfo.user.fullName && reqInfo.user.fullName.toLowerCase() !== r.toLowerCase()
      ? `${r} (${reqInfo.user.fullName})`
      : r;
    return `
                    <label class="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs transition select-none ops-checklist-item" data-name="${escapeHtml(r)}">
                      <div class="flex items-center gap-2 truncate pr-2">
                        <input type="checkbox" id="ops_cb_requester_${safeKey}" data-type="requester" data-val="${encodeURIComponent(r)}" onchange="handleOpsFilterCheckboxFromEl(this)" ${isChecked ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0">
                        <span class="font-medium text-slate-800 truncate" title="${escapeHtml(tooltipText)}">${escapeHtml(r)}</span>
                      </div>
                      <span id="ops_count_requester_${safeKey}" class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-700 shrink-0">0</span>
                    </label>
                  `;
  }).join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom Filter Metadata & Actions Row -->
        <div class="flex flex-wrap items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-100 gap-2">
          <div class="flex items-center gap-3 flex-wrap">
            <span id="opsActiveFilterBadge" class="hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <i data-lucide="filter" class="w-3 h-3 text-emerald-600"></i>
              <span id="opsActiveFilterText">Filtered</span>
              <button onclick="resetOperationsFilters()" class="ml-1 text-slate-400 hover:text-red-500 font-bold" title="Reset all filters">&times;</button>
            </span>
          </div>

          <div class="flex items-center gap-2">
            <span id="opsFilteredCountBadge" class="font-semibold text-slate-600">Showing all ${total} tasks</span>
            <span class="text-slate-300 hidden sm:inline">|</span>
            <span class="text-slate-400 hidden sm:inline">Click any column header to sort (&Delta;/&nabla;)</span>
          </div>
        </div>
      </div>

      <!-- Container for Table or Kanban -->
      <div id="operationsContainer">
        ${operationsViewMode === 'table' ? renderOperationsTable(getFilteredOperations()) : renderOperationsKanban(getFilteredOperations())}
      </div>

    </div>
  `;

  // Initialize and synchronize all dynamic checklist dropdowns, dynamic counts, and KPI cards
  updateAllOpsFilterDropdownsUI();
  updateOpsDynamicCounts();
  updateOpsKpiCards(getFilteredOperations());
  updateOperationsFilterBadges(getFilteredOperations().length);
}

// ================= DYNAMIC CHECKLIST FILTER SYSTEM =================
const OPS_FILTER_TYPES = ['status', 'priority', 'workstream', 'year', 'month', 'requester'];

function getOpsItemSafeKey(type, val) {
  if (type === 'month') return String(val).toLowerCase();
  return String(val).toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function handleOpsFilterCheckboxFromEl(el) {
  const type = el.getAttribute('data-type');
  const val = decodeURIComponent(el.getAttribute('data-val') || '');
  handleOpsFilterCheckboxChange(type, val, el.checked);
}

function taskMatchesOpsFilters(t, excludeType = null) {
  if (!t) return false;

  // Search query
  const q = (document.getElementById('opsSearchInput')?.value || '').toLowerCase().trim();
  if (q) {
    const matchSearch = (t.title || '').toLowerCase().includes(q) ||
      (t.notes || '').toLowerCase().includes(q) ||
      (t.workstream || '').toLowerCase().includes(q) ||
      (t.requestedBy || '').toLowerCase().includes(q) ||
      (t.estimatedCost || '').toLowerCase().includes(q) ||
      (t.priority || '').toLowerCase().includes(q) ||
      (t.status || '').toLowerCase().includes(q) ||
      (t.assignedTo || '').toLowerCase().includes(q) ||
      String(t.no || '').toLowerCase().includes(q);
    if (!matchSearch) return false;
  }

  // 1. Status Filter
  if (excludeType !== 'status') {
    if (operationsStatusFilter.length === 1 && operationsStatusFilter[0] === '__none__') return false;
    if (operationsStatusFilter.length > 0) {
      const st = (t.status || 'Pending').toLowerCase();
      if (!operationsStatusFilter.some(s => s.toLowerCase() === st)) return false;
    }
  }

  // 2. Priority Filter
  if (excludeType !== 'priority') {
    if (operationsPrioritiesFilter.length === 1 && operationsPrioritiesFilter[0] === '__none__') return false;
    if (operationsPrioritiesFilter.length > 0) {
      const pri = (t.priority || 'Medium').toLowerCase();
      if (!operationsPrioritiesFilter.some(p => p.toLowerCase() === pri)) return false;
    }
  }

  // 3. Workstream Filter
  if (excludeType !== 'workstream') {
    if (operationsWorkstreamsFilter.length === 1 && operationsWorkstreamsFilter[0] === '__none__') return false;
    if (operationsWorkstreamsFilter.length > 0) {
      const ws = (t.workstream || '').toLowerCase();
      if (!operationsWorkstreamsFilter.some(w => w.toLowerCase() === ws)) return false;
    }
  }

  // 4. Tasked Year Filter
  if (excludeType !== 'year') {
    if (operationsYearsFilter.length === 1 && operationsYearsFilter[0] === '__none__') return false;
    if (operationsYearsFilter.length > 0) {
      const yr = extractTaskYear(t.taskedDate);
      if (!yr || !operationsYearsFilter.some(y => String(y).toLowerCase() === yr.toLowerCase())) return false;
    }
  }

  // 5. Tasked Month Filter
  if (excludeType !== 'month') {
    if (operationsMonthsFilter.length === 1 && operationsMonthsFilter[0] === '__none__') return false;
    if (operationsMonthsFilter.length > 0) {
      const mInfo = extractTaskMonthInfo(t.taskedDate);
      if (!mInfo || !operationsMonthsFilter.some(m => m.toLowerCase() === mInfo.monthKey.toLowerCase())) return false;
    }
  }

  // 6. Requester Filter
  if (excludeType !== 'requester') {
    if (operationsRequestersFilter.length === 1 && operationsRequestersFilter[0] === '__none__') return false;
    if (operationsRequestersFilter.length > 0) {
      const req = normalizeRequesterName(t.requestedBy).toLowerCase();
      if (!operationsRequestersFilter.some(r => normalizeRequesterName(r).toLowerCase() === req)) return false;
    }
  }

  return true;
}

function getOpsFilterAllOptions(type) {
  if (type === 'status') {
    return ['Pending', 'In Progress', 'Completed', 'On Hold'];
  } else if (type === 'priority') {
    return ['Critical', 'High', 'Medium', 'Low'];
  } else if (type === 'workstream') {
    return [...new Set(operationsTasks.map(t => t.workstream).filter(Boolean))].sort();
  } else if (type === 'year') {
    const yrs = [...new Set(operationsTasks.map(t => extractTaskYear(t.taskedDate)).filter(Boolean))].sort().reverse();
    return yrs.length > 0 ? yrs : ['2026'];
  } else if (type === 'month') {
    return CALENDAR_MONTHS.map(m => m.key);
  } else if (type === 'requester') {
    return getDeduplicatedRequesterNames(operationsTasks);
  }
  return [];
}

function getOpsFilterState(type) {
  if (type === 'status') return operationsStatusFilter;
  if (type === 'priority') return operationsPrioritiesFilter;
  if (type === 'workstream') return operationsWorkstreamsFilter;
  if (type === 'year') return operationsYearsFilter;
  if (type === 'month') return operationsMonthsFilter;
  if (type === 'requester') return operationsRequestersFilter;
  return [];
}

function setOpsFilterState(type, val) {
  if (type === 'status') operationsStatusFilter = val;
  else if (type === 'priority') operationsPrioritiesFilter = val;
  else if (type === 'workstream') operationsWorkstreamsFilter = val;
  else if (type === 'year') operationsYearsFilter = val;
  else if (type === 'month') operationsMonthsFilter = val;
  else if (type === 'requester') operationsRequestersFilter = val;
}

function toggleOpsFilterDropdown(type, force) {
  const cap = type.charAt(0).toUpperCase() + type.slice(1);
  const menu = document.getElementById(`ops${cap}DropdownMenu`);
  const chevron = document.getElementById(`ops${cap}Chevron`);
  if (!menu) return;
  const isCurrentlyOpen = !menu.classList.contains('hidden');
  const open = typeof force === 'boolean' ? force : !isCurrentlyOpen;

  if (open) {
    // When opening this dropdown, close all other dropdowns
    OPS_FILTER_TYPES.forEach(t => {
      if (t !== type) {
        const otherCap = t.charAt(0).toUpperCase() + t.slice(1);
        const otherMenu = document.getElementById(`ops${otherCap}DropdownMenu`);
        const otherChevron = document.getElementById(`ops${otherCap}Chevron`);
        if (otherMenu) otherMenu.classList.add('hidden');
        if (otherChevron) otherChevron.style.transform = 'rotate(0deg)';
      }
    });

    menu.classList.remove('hidden');
    if (chevron) chevron.style.transform = 'rotate(180deg)';
  } else {
    // When closing, ONLY close this specific dropdown
    menu.classList.add('hidden');
    if (chevron) chevron.style.transform = 'rotate(0deg)';
  }
}

function handleOpsFilterCheckboxChange(type, value, isChecked) {
  const allOptions = getOpsFilterAllOptions(type);
  let currentArr = getOpsFilterState(type);

  if (!Array.isArray(currentArr) || currentArr.length === 0) {
    // If all were active and user unchecks one, initialize filter with all except that one
    currentArr = isChecked ? [...allOptions] : allOptions.filter(opt => opt.toLowerCase() !== value.toLowerCase());
  } else {
    // Clean out __none__ if present
    currentArr = currentArr.filter(opt => opt !== '__none__');
    if (isChecked) {
      if (!currentArr.some(opt => opt.toLowerCase() === value.toLowerCase())) {
        currentArr.push(value);
      }
    } else {
      currentArr = currentArr.filter(opt => opt.toLowerCase() !== value.toLowerCase());
    }
  }

  // If all are selected, normalize to empty array (all active)
  if (currentArr.length === allOptions.length) {
    currentArr = [];
  } else if (currentArr.length === 0) {
    currentArr = ['__none__'];
  }

  setOpsFilterState(type, currentArr);

  // Synchronize legacy variables and pills
  if (type === 'year') {
    operationsYearFilter = currentArr.length === 1 && currentArr[0] !== '__none__' ? currentArr[0] : (currentArr.length === 0 ? 'all' : 'multi');
    updateOperationsYearPills();
  } else if (type === 'month') {
    operationsMonthFilter = currentArr.length === 1 && currentArr[0] !== '__none__' ? currentArr[0] : (currentArr.length === 0 ? 'all' : 'multi');
    updateOperationsMonthPills();
  }

  updateOpsFilterDropdownUI(type);
  handleOperationsFilter();
}

function selectAllOpsFilter(type, selectAll) {
  if (selectAll) {
    setOpsFilterState(type, []);
  } else {
    setOpsFilterState(type, ['__none__']);
  }

  if (type === 'year') {
    operationsYearFilter = selectAll ? 'all' : 'none';
    updateOperationsYearPills();
  } else if (type === 'month') {
    operationsMonthFilter = selectAll ? 'all' : 'none';
    updateOperationsMonthPills();
  }

  updateOpsFilterDropdownUI(type);
  handleOperationsFilter();
}

function toggleSingleOpsStatusFromCard(statusName) {
  if (operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === statusName.toLowerCase()) {
    operationsStatusFilter = [];
  } else {
    operationsStatusFilter = [statusName];
  }
  updateOpsFilterDropdownUI('status');
  handleOperationsFilter();
}

function filterChecklistMenuItems(input) {
  const query = (input.value || '').toLowerCase().trim();
  const menu = input.closest('.ops-dropdown-menu');
  if (!menu) return;
  menu.querySelectorAll('.ops-checklist-item').forEach(item => {
    const text = item.getAttribute('data-name')?.toLowerCase() || item.textContent.toLowerCase();
    item.style.display = !query || text.includes(query) ? 'flex' : 'none';
  });
}

function clearOpsSearch() {
  const input = document.getElementById('opsSearchInput');
  if (input) {
    input.value = '';
    handleOperationsFilter();
  }
}

function updateOpsFilterDropdownUI(type) {
  const cap = type.charAt(0).toUpperCase() + type.slice(1);
  const allOptions = getOpsFilterAllOptions(type);
  const currentArr = getOpsFilterState(type);
  const labelEl = document.getElementById(`ops${cap}DropdownLabel`);
  const badgeEl = document.getElementById(`ops${cap}DropdownCount`);
  const btnEl = document.getElementById(`ops${cap}DropdownBtn`);

  const isAll = currentArr.length === 0 || currentArr.length === allOptions.length;
  const isNone = currentArr.length === 1 && currentArr[0] === '__none__';

  // Checkbox elements
  allOptions.forEach(opt => {
    const safeKey = getOpsItemSafeKey(type, opt);
    const cb = document.getElementById(`ops_cb_${type}_${safeKey}`);
    if (cb) {
      if (isAll) {
        cb.checked = true;
      } else if (isNone) {
        cb.checked = false;
      } else {
        cb.checked = currentArr.some(val => val.toLowerCase() === opt.toLowerCase());
      }
    }
  });

  // Trigger button label & badge
  if (labelEl) {
    let typeName = cap;
    if (type === 'status') typeName = 'Statuses';
    else if (type === 'priority') typeName = 'Priorities';
    else if (type === 'workstream') typeName = 'Workstreams';
    else if (type === 'year') typeName = 'Years';
    else if (type === 'month') typeName = 'Months';
    else if (type === 'requester') typeName = 'Requesters';

    if (isAll) {
      labelEl.textContent = `All ${typeName}`;
      if (badgeEl) badgeEl.textContent = String(allOptions.length);
    } else if (isNone) {
      labelEl.textContent = `No ${cap}`;
      if (badgeEl) badgeEl.textContent = '0';
    } else if (currentArr.length === 1) {
      if (type === 'year') labelEl.textContent = `Year ${currentArr[0]}`;
      else if (type === 'month') {
        const found = CALENDAR_MONTHS.find(m => m.key === currentArr[0].toLowerCase());
        labelEl.textContent = found ? found.name : currentArr[0];
      } else {
        labelEl.textContent = currentArr[0];
      }
      if (badgeEl) badgeEl.textContent = '1';
    } else {
      labelEl.textContent = `${currentArr.length} Selected`;
      if (badgeEl) badgeEl.textContent = String(currentArr.length);
    }
  }

  // Trigger button visual styling
  if (btnEl) {
    if (!isAll && !isNone) {
      btnEl.className = 'w-full bg-emerald-50/70 hover:bg-emerald-100/60 border border-emerald-400 text-emerald-950 font-semibold rounded-xl px-2.5 py-2 text-xs flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer shadow-2xs';
      if (badgeEl) badgeEl.className = 'px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-600 text-white';
    } else if (isNone) {
      btnEl.className = 'w-full bg-rose-50/70 hover:bg-rose-100/60 border border-rose-300 text-rose-900 font-semibold rounded-xl px-2.5 py-2 text-xs flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition cursor-pointer shadow-2xs';
      if (badgeEl) badgeEl.className = 'px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-600 text-white';
    } else {
      btnEl.className = 'w-full bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer';
      if (badgeEl) badgeEl.className = 'px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700';
    }
  }
}

function updateAllOpsFilterDropdownsUI() {
  OPS_FILTER_TYPES.forEach(t => updateOpsFilterDropdownUI(t));
}

// Real-time Dynamic Faceted Counts calculation for all checklist items and pills
function updateOpsDynamicCounts() {
  const allTasks = operationsTasks || [];

  // 1. Status counts (evaluated against tasks matching all other filters EXCEPT status)
  const statusPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'status'));
  ['Pending', 'In Progress', 'Completed', 'On Hold'].forEach(st => {
    const safeKey = getOpsItemSafeKey('status', st);
    const el = document.getElementById(`ops_count_status_${safeKey}`);
    const cb = document.getElementById(`ops_cb_status_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = statusPool.filter(t => (t.status || 'Pending').toLowerCase() === st.toLowerCase()).length;
    if (el) {
      el.textContent = count;
      const baseBadge = st === 'Pending' ? 'bg-amber-100 text-amber-800' :
        (st === 'In Progress' ? 'bg-blue-100 text-blue-800' :
          (st === 'Completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'));
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = `text-[10px] font-bold px-1.5 py-0.5 rounded-md ${baseBadge}`;
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }
  });

  // 2. Priority counts (evaluated against tasks matching all other filters EXCEPT priority)
  const priorityPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'priority'));
  ['Critical', 'High', 'Medium', 'Low'].forEach(pri => {
    const safeKey = getOpsItemSafeKey('priority', pri);
    const el = document.getElementById(`ops_count_priority_${safeKey}`);
    const cb = document.getElementById(`ops_cb_priority_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = priorityPool.filter(t => (t.priority || 'Medium').toLowerCase() === pri.toLowerCase()).length;
    if (el) {
      el.textContent = count;
      const baseBadge = pri === 'Critical' ? 'bg-rose-100 text-rose-800' :
        (pri === 'High' ? 'bg-amber-100 text-amber-800' :
          (pri === 'Medium' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'));
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = `text-[10px] font-bold px-1.5 py-0.5 rounded-md ${baseBadge}`;
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }
  });

  // 3. Workstream counts (evaluated against tasks matching all other filters EXCEPT workstream)
  const workstreamPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'workstream'));
  const workstreams = getOpsFilterAllOptions('workstream');
  workstreams.forEach(ws => {
    const safeKey = getOpsItemSafeKey('workstream', ws);
    const el = document.getElementById(`ops_count_workstream_${safeKey}`);
    const cb = document.getElementById(`ops_cb_workstream_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = workstreamPool.filter(t => (t.workstream || '').toLowerCase() === ws.toLowerCase()).length;
    if (el) {
      el.textContent = count;
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400 shrink-0';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 shrink-0';
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }
  });

  // 4. Year counts (evaluated against tasks matching all other filters EXCEPT year)
  const yearPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'year'));
  const availableYears = getOpsFilterAllOptions('year');
  availableYears.forEach(yr => {
    const safeKey = getOpsItemSafeKey('year', yr);
    const el = document.getElementById(`ops_count_year_${safeKey}`);
    const cb = document.getElementById(`ops_cb_year_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = yearPool.filter(t => extractTaskYear(t.taskedDate) === yr).length;
    if (el) {
      el.textContent = count;
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800';
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }

    // Also update pill badge if present
    const pillBadge = document.getElementById(`ops_pill_count_year_${yr}`);
    if (pillBadge) pillBadge.textContent = count;
  });
  const pillYearAll = document.getElementById('ops_pill_count_year_all');
  if (pillYearAll) pillYearAll.textContent = yearPool.length;

  // 5. Month counts (evaluated against tasks matching all other filters EXCEPT month)
  const monthPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'month'));
  CALENDAR_MONTHS.forEach(m => {
    const safeKey = getOpsItemSafeKey('month', m.key);
    const el = document.getElementById(`ops_count_month_${safeKey}`);
    const cb = document.getElementById(`ops_cb_month_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = monthPool.filter(t => {
      const info = extractTaskMonthInfo(t.taskedDate);
      return info && info.monthKey.toLowerCase() === m.key.toLowerCase();
    }).length;
    if (el) {
      el.textContent = count;
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800';
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }

    // Also update pill badge if present
    const pillBadge = document.getElementById(`ops_pill_count_month_${m.key}`);
    if (pillBadge) pillBadge.textContent = count;
  });
  const pillMonthAll = document.getElementById('ops_pill_count_month_all');
  if (pillMonthAll) pillMonthAll.textContent = monthPool.length;

  // 6. Requester counts (evaluated against tasks matching all other filters EXCEPT requester)
  const requesterPool = allTasks.filter(t => taskMatchesOpsFilters(t, 'requester'));
  const requesters = getOpsFilterAllOptions('requester');
  requesters.forEach(r => {
    const safeKey = getOpsItemSafeKey('requester', r);
    const el = document.getElementById(`ops_count_requester_${safeKey}`);
    const cb = document.getElementById(`ops_cb_requester_${safeKey}`);
    const labelParent = cb ? cb.closest('label') : null;
    const count = requesterPool.filter(t => normalizeRequesterName(t.requestedBy).toLowerCase() === r.toLowerCase()).length;
    if (el) {
      el.textContent = count;
      if (count === 0) {
        el.className = 'text-[10px] font-normal px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-400 shrink-0';
        if (labelParent) labelParent.classList.add('opacity-50');
      } else {
        el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-700 shrink-0';
        if (labelParent) labelParent.classList.remove('opacity-50');
      }
    }
  });
}

// Update top Status Summary Row cards dynamically as filters change
// Evaluated against tasks matching all OTHER filters EXCEPT status so clicking a status card
// filters the task list without zeroing out the other status cards or total/completion metrics.
function updateOpsKpiCards() {
  const list = (operationsTasks || []).filter(t => taskMatchesOpsFilters(t, 'status'));
  const total = list.length;
  const pending = list.filter(t => (t.status || '').toLowerCase() === 'pending').length;
  const inProgress = list.filter(t => (t.status || '').toLowerCase() === 'in progress').length;
  const completed = list.filter(t => (t.status || '').toLowerCase() === 'completed').length;
  const onHold = list.filter(t => (t.status || '').toLowerCase() === 'on hold').length;
  const progressPct = total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';

  const elTotal = document.getElementById('opsKpiTotal');
  const elPending = document.getElementById('opsKpiPending');
  const elInProgress = document.getElementById('opsKpiInProgress');
  const elCompleted = document.getElementById('opsKpiCompleted');
  const elOnHold = document.getElementById('opsKpiOnHold');
  const elCompletion = document.getElementById('opsKpiCompletion');

  if (elTotal) elTotal.textContent = total;
  if (elPending) elPending.textContent = pending;
  if (elInProgress) elInProgress.textContent = inProgress;
  if (elCompleted) elCompleted.textContent = completed;
  if (elOnHold) elOnHold.textContent = onHold;
  if (elCompletion) elCompletion.textContent = `${progressPct}%`;

  // Update highlight rings on KPI status cards
  ['Pending', 'In Progress', 'Completed', 'On Hold'].forEach(name => {
    const card = document.getElementById(`opsKpiCard_${name.replace(/\s+/g, '_')}`);
    if (card) {
      const isCardSelected = operationsStatusFilter.length === 1 && operationsStatusFilter[0].toLowerCase() === name.toLowerCase();
      if (name === 'Pending') card.className = `cursor-pointer hover:border-amber-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${isCardSelected ? 'border-amber-500 ring-2 ring-amber-300' : 'border-slate-200'} shadow-xs flex items-center justify-between`;
      else if (name === 'In Progress') card.className = `cursor-pointer hover:border-blue-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${isCardSelected ? 'border-blue-500 ring-2 ring-blue-300' : 'border-slate-200'} shadow-xs flex items-center justify-between`;
      else if (name === 'Completed') card.className = `cursor-pointer hover:border-emerald-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${isCardSelected ? 'border-emerald-500 ring-2 ring-emerald-300' : 'border-slate-200'} shadow-xs flex items-center justify-between`;
      else if (name === 'On Hold') card.className = `cursor-pointer hover:border-purple-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${isCardSelected ? 'border-purple-500 ring-2 ring-purple-300' : 'border-slate-200'} shadow-xs flex items-center justify-between`;
    }
  });
}

function updateOperationsYearPills() {
  document.querySelectorAll('.ops-year-pill').forEach(btn => {
    const yr = btn.getAttribute('data-year');
    const isActive = (yr === 'all' && operationsYearsFilter.length === 0) || (yr !== 'all' && operationsYearsFilter.includes(yr));
    if (isActive) {
      btn.className = 'ops-year-pill px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition bg-blue-600 text-white shadow-xs';
    } else {
      btn.className = 'ops-year-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200';
    }
  });
}

function updateOperationsMonthPills() {
  document.querySelectorAll('.ops-month-pill').forEach(btn => {
    const m = btn.getAttribute('data-month');
    const isActive = (m === 'all' && operationsMonthsFilter.length === 0) || (m !== 'all' && operationsMonthsFilter.includes(m.toLowerCase()));
    if (isActive) {
      btn.className = 'ops-month-pill px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition bg-emerald-600 text-white shadow-xs';
    } else {
      btn.className = 'ops-month-pill px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200';
    }
  });
}

// Global click outside listener for all checklist filter dropdowns
if (!window._opsFilterDropdownListenerAttached) {
  document.addEventListener('click', (e) => {
    OPS_FILTER_TYPES.forEach(type => {
      const cap = type.charAt(0).toUpperCase() + type.slice(1);
      const container = document.getElementById(`ops${cap}DropdownContainer`);
      if (container && !container.contains(e.target)) {
        toggleOpsFilterDropdown(type, false);
      }
    });
  });
  window._opsFilterDropdownListenerAttached = true;
}

function getFilteredOperations() {
  const filtered = (operationsTasks || []).filter(t => taskMatchesOpsFilters(t, null));
  const sortCol = tableSortState.operations.col;
  const sortAsc = tableSortState.operations.asc;
  return sortGenericRecords(filtered, sortCol, sortAsc);
}

async function changeOperationsUserFilter(val) {
  operationsUserFilter = val;
  await loadInitialData();
  const container = document.getElementById('mainContent');
  renderOperations(container);
  if (window.lucide) lucide.createIcons();
}

function setOperationsViewMode(mode) {
  operationsViewMode = mode;
  const container = document.getElementById('operationsContainer');
  if (container) {
    const filtered = getFilteredOperations();
    container.innerHTML = mode === 'table' ? renderOperationsTable(filtered) : renderOperationsKanban(filtered);
    if (window.lucide) lucide.createIcons();
  }
}

function handleOperationsFilter() {
  const filtered = getFilteredOperations();
  const container = document.getElementById('operationsContainer');
  if (container) {
    container.innerHTML = operationsViewMode === 'table' ? renderOperationsTable(filtered) : renderOperationsKanban(filtered);
    if (window.lucide) lucide.createIcons();
  }

  // Show/hide search clear button
  const clearBtn = document.getElementById('opsSearchClearBtn');
  const searchInput = document.getElementById('opsSearchInput');
  if (clearBtn && searchInput) {
    clearBtn.classList.toggle('hidden', !searchInput.value.trim());
  }

  updateOpsKpiCards(filtered);
  updateOperationsFilterBadges(filtered.length);
  updateOpsDynamicCounts();
}

function updateOperationsFilterBadges(filteredCount) {
  const badge = document.getElementById('opsFilteredCountBadge');
  const activeBadge = document.getElementById('opsActiveFilterBadge');
  const activeText = document.getElementById('opsActiveFilterText');
  const total = operationsTasks.length;

  if (badge) {
    if (filteredCount === total) {
      badge.textContent = `Showing all ${total} tasks`;
    } else {
      badge.innerHTML = `Showing <span class="text-emerald-700 font-bold">${filteredCount}</span> of ${total} tasks`;
    }
  }

  const q = document.getElementById('opsSearchInput')?.value?.trim();
  const isStatusFiltered = operationsStatusFilter.length > 0;
  const isPriorityFiltered = operationsPrioritiesFilter.length > 0;
  const isWorkstreamFiltered = operationsWorkstreamsFilter.length > 0;
  const isRequesterFiltered = operationsRequestersFilter.length > 0;
  const isYearFiltered = operationsYearsFilter.length > 0;
  const isMonthFiltered = operationsMonthsFilter.length > 0;

  const hasFilter = q || isStatusFiltered || isPriorityFiltered || isWorkstreamFiltered || isRequesterFiltered || isYearFiltered || isMonthFiltered;

  if (activeBadge) {
    if (hasFilter) {
      activeBadge.classList.remove('hidden');
      if (activeText) {
        const parts = [];
        if (isStatusFiltered) parts.push(`Status (${operationsStatusFilter.length === 1 ? operationsStatusFilter[0] : `${operationsStatusFilter.length} selected`})`);
        if (isPriorityFiltered) parts.push(`Priority (${operationsPrioritiesFilter.length === 1 ? operationsPrioritiesFilter[0] : `${operationsPrioritiesFilter.length} selected`})`);
        if (isWorkstreamFiltered) parts.push(`Workstream (${operationsWorkstreamsFilter.length === 1 ? operationsWorkstreamsFilter[0] : `${operationsWorkstreamsFilter.length} selected`})`);
        if (isYearFiltered) parts.push(`Year (${operationsYearsFilter.join(', ')})`);
        if (isMonthFiltered) parts.push(`Month (${operationsMonthsFilter.join(', ')})`);
        if (isRequesterFiltered) parts.push(`Requester (${operationsRequestersFilter.length === 1 ? operationsRequestersFilter[0] : `${operationsRequestersFilter.length} selected`})`);
        if (q) parts.push(`"${q}"`);
        activeText.textContent = parts.join(' • ');
      }
    } else {
      activeBadge.classList.add('hidden');
    }
  }
}

function setOperationsMonthFilter(val) {
  if (val === 'all') {
    operationsMonthsFilter = [];
    operationsMonthFilter = 'all';
  } else {
    if (operationsMonthsFilter.length === 1 && operationsMonthsFilter[0].toLowerCase() === val.toLowerCase()) {
      operationsMonthsFilter = [];
      operationsMonthFilter = 'all';
    } else {
      operationsMonthsFilter = [val.toLowerCase()];
      operationsMonthFilter = val.toLowerCase();
    }
  }
  updateOpsFilterDropdownUI('month');
  updateOperationsMonthPills();
  handleOperationsFilter();
}

function setOperationsYearFilter(val) {
  if (val === 'all') {
    operationsYearsFilter = [];
    operationsYearFilter = 'all';
  } else {
    if (operationsYearsFilter.length === 1 && operationsYearsFilter[0] === val) {
      operationsYearsFilter = [];
      operationsYearFilter = 'all';
    } else {
      operationsYearsFilter = [val];
      operationsYearFilter = val;
    }
  }
  updateOpsFilterDropdownUI('year');
  updateOperationsYearPills();
  handleOperationsFilter();
}

function resetOperationsFilters() {
  const searchEl = document.getElementById('opsSearchInput');
  if (searchEl) searchEl.value = '';

  operationsStatusFilter = [];
  operationsPrioritiesFilter = [];
  operationsWorkstreamsFilter = [];
  operationsYearsFilter = [];
  operationsMonthsFilter = [];
  operationsRequestersFilter = [];
  operationsYearFilter = 'all';
  operationsMonthFilter = 'all';

  updateAllOpsFilterDropdownsUI();
  updateOperationsYearPills();
  updateOperationsMonthPills();
  handleOperationsFilter();
}

// 10-Column Operations Tracker Table
function renderOperationsTable(tasks) {
  const isPrivileged = currentUser && ['director', 'admin'].includes(currentUser.role);
  if (!tasks.length) {
    const mLabel = getOperationsMonthLabel(operationsMonthFilter);
    const hasDateFilter = (operationsMonthFilter !== 'all') || (operationsYearFilter !== 'all');
    let filterPeriodDesc = '';
    if (operationsMonthFilter !== 'all' && operationsYearFilter !== 'all') {
      filterPeriodDesc = `${mLabel} ${operationsYearFilter}`;
    } else if (operationsMonthFilter !== 'all') {
      filterPeriodDesc = mLabel;
    } else if (operationsYearFilter !== 'all') {
      filterPeriodDesc = `Year ${operationsYearFilter}`;
    }

    return `
      <div class="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 space-y-3 shadow-sm">
        <div class="w-12 h-12 mx-auto rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-400">
          <i data-lucide="calendar-x" class="w-6 h-6 text-slate-400"></i>
        </div>
        <div class="text-sm font-semibold text-slate-700">
          ${hasDateFilter ? `No tasks found tasked in ${filterPeriodDesc}` : 'No personal tasks recorded yet'}
        </div>
        <p class="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          ${hasDateFilter
        ? `There are no deliverables with a Tasked Date recorded for ${filterPeriodDesc}. You can view tasks from other dates or record a new deliverable.`
        : (isPrivileged ? 'Select "👥 All Team Tasks" in the dropdown above to view company tasks, or click "Add Task" to record an executive deliverable.' : 'Click "Add Task" above to create your first deliverable.')}
        </p>
        <div class="pt-1 flex items-center justify-center gap-2">
          ${hasDateFilter ? `
            <button onclick="resetOperationsFilters()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition flex items-center gap-1.5">
              <i data-lucide="calendar" class="w-3.5 h-3.5"></i> View All Dates
            </button>
          ` : ''}
          <button onclick="openOperationsReportModal()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="file-text" class="w-3.5 h-3.5 text-blue-600"></i> Generate Report
          </button>
          <button onclick="openAddOperationModal()" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 ${!canEdit('operations') ? 'permission-locked' : ''}">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i> Add Task
          </button>
        </div>
      </div>
    `;
  }



  return `
    <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="overflow-x-auto sticky-scrollable-table" data-sticky-scroll="true">
        <table class="w-full text-left text-xs whitespace-nowrap">
          <thead class="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
            <tr>
              <th onclick="handleSort('operations', 'no')" class="py-3 px-3.5 w-12 cursor-pointer select-none hover:bg-slate-100 transition">
                No. ${getSortHeaderIcon('operations', 'no')}
              </th>
              <th onclick="handleSort('operations', 'title')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[220px]">
                Task / Procurement Item ${getSortHeaderIcon('operations', 'title')}
              </th>
              <th onclick="handleSort('operations', 'requestedBy')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Requested By ${getSortHeaderIcon('operations', 'requestedBy')}
              </th>
              <th onclick="handleSort('operations', 'workstream')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Workstream ${getSortHeaderIcon('operations', 'workstream')}
              </th>
              <th onclick="handleSort('operations', 'taskedDate')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Tasked Date ${getSortHeaderIcon('operations', 'taskedDate')}
              </th>
              <th onclick="handleSort('operations', 'completedDate')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Completed Date ${getSortHeaderIcon('operations', 'completedDate')}
              </th>
              <th onclick="handleSort('operations', 'status')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Status ${getSortHeaderIcon('operations', 'status')}
              </th>
              <th onclick="handleSort('operations', 'priority')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Priority ${getSortHeaderIcon('operations', 'priority')}
              </th>
              <th onclick="handleSort('operations', 'estimatedCost')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Estimated Cost (LKR) ${getSortHeaderIcon('operations', 'estimatedCost')}
              </th>
              <th onclick="handleSort('operations', 'notes')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[240px]">
                Notes / Action Details ${getSortHeaderIcon('operations', 'notes')}
              </th>
              <th class="py-3 px-3.5 text-right sticky right-0 bg-slate-50">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${tasks.map(t => `
              <tr class="hover:bg-slate-50/80 transition">
                <td class="py-3 px-3.5 font-mono text-slate-500 font-semibold">${t.no ?? t.id}</td>
                <td class="py-3 px-3.5">
                  <div class="font-semibold text-slate-900">${t.title || 'Untitled Task'}</div>
                  ${t.assignedTo ? `<div class="text-[10px] text-slate-400 mt-0.5">Assigned: ${t.assignedTo}</div>` : ''}
                </td>
                <td class="py-3 px-3.5 text-slate-700 font-medium">${escapeHtml(normalizeRequesterName(t.requestedBy) || '-')}</td>
                <td class="py-3 px-3.5">
                  <span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                    ${t.workstream || 'Operations'}
                  </span>
                </td>
                <td class="py-3 px-3.5 text-slate-600 font-mono text-[11px]">${formatDisplayDate(t.taskedDate) || '-'}</td>
                <td class="py-3 px-3.5 text-slate-600 font-mono text-[11px]">${formatDisplayDate(t.completedDate) || '-'}</td>
                <td class="py-3 px-3.5">
                  ${renderInlineTaskStatusControl(t, false)}
                </td>
                <td class="py-3 px-3.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${getPriorityBadgeClass(t.priority)}">
                    ${t.priority || 'Medium'}
                  </span>
                </td>
                <td class="py-3 px-3.5 font-medium text-slate-800">
                  ${t.estimatedCost ? `<span class="font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200 text-[11px]">${t.estimatedCost}</span>` : '<span class="text-slate-400">-</span>'}
                </td>
                <td class="py-3 px-3.5 max-w-xs whitespace-normal text-slate-600 text-[11px] leading-relaxed">
                  ${t.notes || '<span class="text-slate-400">-</span>'}
                </td>
                <td class="py-3 px-3.5 text-right sticky right-0 bg-white/95 backdrop-blur-xs space-x-1">
                  <button onclick="openEditOperationModal('${t.id}')" title="Edit Task" class="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                  </button>
                  <button onclick="deleteOperationTask('${t.id}')" title="Delete Task" class="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-slate-500 text-[11px] flex items-center justify-between">
        <span>Showing ${tasks.length} of ${operationsTasks.length} tasks</span>
        <span class="font-mono">Sorted by: ${tableSortState.operations.col} (${tableSortState.operations.asc ? 'Ascending' : 'Descending'})</span>
      </div>
    </div>
  `;
}

function renderOperationsKanban(tasks) {
  const columns = ['Pending', 'In Progress', 'Completed', 'On Hold'];

  return `
    <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
      ${columns.map(col => {
    const colTasks = tasks.filter(t => (t.status || 'Pending').toLowerCase() === col.toLowerCase());
    return `
          <div class="bg-slate-100/70 border border-slate-200 rounded-2xl p-4 flex flex-col h-full min-h-[450px]">
            <div class="flex items-center justify-between pb-3 border-b border-slate-200/80 mb-3">
              <span class="font-semibold text-xs uppercase tracking-wider text-slate-700">${col}</span>
              <span class="text-xs bg-white text-slate-600 font-bold px-2 py-0.5 rounded-full border border-slate-200 shadow-xs">${colTasks.length}</span>
            </div>

            <div class="space-y-3 flex-1 overflow-y-auto pr-1">
              ${colTasks.map(t => `
                <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs hover:shadow-md hover:border-slate-300 transition space-y-2.5">
                  <div class="flex items-start justify-between gap-2">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${getPriorityBadgeClass(t.priority)}">
                      ${t.priority || 'Medium'}
                    </span>
                    <div class="flex items-center gap-1">
                      <button onclick="openEditOperationModal('${t.id}')" class="text-slate-400 hover:text-blue-600 p-1">
                        <i data-lucide="edit-2" class="w-3 h-3"></i>
                      </button>
                      <button onclick="deleteOperationTask('${t.id}')" class="text-slate-400 hover:text-red-600 p-1">
                        <i data-lucide="trash-2" class="w-3 h-3"></i>
                      </button>
                    </div>
                  </div>

                  <div class="font-semibold text-xs text-slate-900 leading-snug">${t.title}</div>
                  ${t.notes ? `<p class="text-[11px] text-slate-500 leading-relaxed">${t.notes}</p>` : ''}

                  <div class="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-slate-500 font-mono">
                    ${t.taskedDate ? `<span class="inline-flex items-center gap-1 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200" title="Tasked Date"><i data-lucide="calendar" class="w-3 h-3 text-slate-400"></i> ${formatDisplayDate(t.taskedDate)}</span>` : ''}
                    ${t.completedDate ? `<span class="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200" title="Completed Date"><i data-lucide="check-circle-2" class="w-3 h-3 text-emerald-600"></i> ${formatDisplayDate(t.completedDate)}</span>` : ''}
                  </div>

                  <div class="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100 gap-2">
                    <span class="truncate">${escapeHtml(normalizeRequesterName(t.requestedBy) || 'Self')}</span>
                    <div class="flex items-center gap-1 shrink-0">
                      ${renderInlineTaskStatusControl(t, true)}
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
  }).join('')}
    </div>
  `;
}

function getPriorityBadgeClass(p) {
  switch ((p || '').toLowerCase()) {
    case 'critical': return 'bg-red-50 text-red-700 border border-red-200';
    case 'high': return 'bg-orange-50 text-orange-700 border border-orange-200';
    case 'medium': return 'bg-amber-50 text-amber-700 border border-amber-200';
    case 'low': return 'bg-slate-100 text-slate-700 border border-slate-200';
    default: return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

function getStatusBadgeClass(s) {
  switch ((s || '').toLowerCase()) {
    case 'completed': return 'badge-completed';
    case 'in progress': return 'badge-in-progress';
    case 'pending': return 'badge-pending';
    case 'on hold': return 'badge-on-hold';
    default: return 'badge-pending';
  }
}

const OPS_INLINE_STATUS_OPTIONS = ['Pending', 'In Progress', 'Completed', 'On Hold'];
let _pendingCompleteStatusCtx = null;

function canEditOperationTask(t) {
  if (!canEdit('operations')) return false;
  const isPrivileged = currentUser && ['director', 'admin'].includes(currentUser.role);
  if (isPrivileged) return true;
  if (!t || !t.userId) return true;
  return String(t.userId) === String(currentUser?.id);
}

function getOffsetDateFormatted(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[d.getMonth()];
  const year = d.getFullYear();
  return `${day}-${mon}-${year}`;
}

function renderInlineTaskStatusControl(t, compact = false) {
  const rawStatus = (t.status || 'Pending').trim() || 'Pending';
  const matchedStd = OPS_INLINE_STATUS_OPTIONS.find(st => st.toLowerCase() === rawStatus.toLowerCase());
  const currentStatus = matchedStd || rawStatus;
  const options = matchedStd ? OPS_INLINE_STATUS_OPTIONS : [currentStatus, ...OPS_INLINE_STATUS_OPTIONS];

  if (!canEditOperationTask(t)) {
    return `
      <span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${getStatusBadgeClass(currentStatus)}">
        ${escapeHtml(currentStatus)}
      </span>
    `;
  }

  const sizeClass = compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]';
  return `
    <select
      data-task-id="${escapeHtml(String(t.id))}"
      data-prev-status="${escapeHtml(currentStatus)}"
      onchange="handleInlineTaskStatusChange(this.dataset.taskId, this)"
      onclick="event.stopPropagation()"
      title="Change task status"
      aria-label="Task status for ${escapeHtml(t.title || 'task')}"
      class="ops-inline-status-select ${sizeClass} rounded-full font-semibold cursor-pointer ${getStatusBadgeClass(currentStatus)}"
    >
      ${options.map(st => `<option value="${escapeHtml(st)}" ${st.toLowerCase() === currentStatus.toLowerCase() ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
    </select>
  `;
}

function applyStatusSelectBadgeClass(selectEl, status) {
  if (!selectEl) return;
  selectEl.classList.remove('badge-pending', 'badge-in-progress', 'badge-completed', 'badge-on-hold');
  selectEl.classList.add(getStatusBadgeClass(status));
}

function handleInlineTaskStatusChange(taskId, selectEl) {
  if (!selectEl) return;
  const newStatus = selectEl.value;
  const prevStatus = selectEl.dataset.prevStatus || 'Pending';
  if (newStatus === prevStatus) return;

  if (newStatus === 'Completed') {
    openCompleteTaskDateModal(taskId, prevStatus, selectEl);
    return;
  }

  applyStatusSelectBadgeClass(selectEl, newStatus);
  selectEl.disabled = true;
  quickUpdateTaskStatus(taskId, newStatus, '', { selectEl, prevStatus });
}

function setQuickCompleteDatePreset(dateStr) {
  const inp = document.getElementById('mQuickCompleteDate');
  if (!inp) return;
  const formatted = formatDisplayDate(dateStr);
  inp.value = formatted;
  if (inp._flatpickr) {
    inp._flatpickr.setDate(formatted, false, 'd-M-Y');
  }
  const errEl = document.getElementById('mQuickCompleteDateErr');
  if (errEl) errEl.classList.add('hidden');
}

function openCompleteTaskDateModal(taskId, prevStatus = null, selectEl = null) {
  const task = operationsTasks.find(t => String(t.id) === String(taskId) || String(t.no) === String(taskId));
  const fallbackPrev = prevStatus || (task ? (task.status || 'Pending') : 'Pending');
  _pendingCompleteStatusCtx = { taskId: String(taskId), prevStatus: fallbackPrev, selectEl };

  const todayStr = getTodayFormatted();
  const yesterdayStr = getOffsetDateFormatted(-1);
  const taskedStr = formatDisplayDate(task?.taskedDate);
  const defaultDate = formatDisplayDate(task?.completedDate) || todayStr;

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
            <i data-lucide="calendar-check-2" class="w-5 h-5"></i>
          </div>
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Mark Task as Completed</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">Select the completion date to record in the Operations Tracker.</p>
          </div>
        </div>
        <button type="button" onclick="cancelCompleteTaskDateModal()" class="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition" title="Cancel">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      ${task ? `
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">#${escapeHtml(String(task.no ?? task.id))}</span>
            ${taskedStr ? `<span class="text-[11px] text-slate-500 font-mono">Tasked: <strong class="text-slate-700">${escapeHtml(taskedStr)}</strong></span>` : ''}
          </div>
          <div class="font-semibold text-slate-900 text-xs leading-snug">${escapeHtml(task.title || 'Untitled Task')}</div>
        </div>
      ` : ''}

      <form id="quickCompleteDateForm" onsubmit="submitCompleteTaskDateModal(event)" class="space-y-4">
        <div>
          <label for="mQuickCompleteDate" class="block font-semibold text-slate-700 mb-1.5">Completed Date *</label>
          <div class="date-picker-wrapper">
            <input type="text" id="mQuickCompleteDate" value="${escapeHtml(defaultDate)}" data-calendar="true" required placeholder="DD-MMM-YYYY"
              class="date-picker-input w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500">
            <i data-lucide="calendar" class="date-picker-icon"></i>
          </div>
          <div id="mQuickCompleteDateErr" class="hidden mt-1.5 text-[11px] text-rose-600 font-medium">
            Please select or enter a valid completion date (e.g. ${escapeHtml(todayStr)}).
          </div>
          <div class="flex flex-wrap items-center gap-1.5 mt-2">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5">Quick Pick:</span>
            <button type="button" onclick="setQuickCompleteDatePreset('${escapeHtml(todayStr)}')"
              class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition cursor-pointer">
              Today (${escapeHtml(todayStr)})
            </button>
            <button type="button" onclick="setQuickCompleteDatePreset('${escapeHtml(yesterdayStr)}')"
              class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-semibold transition cursor-pointer">
              Yesterday (${escapeHtml(yesterdayStr)})
            </button>
            ${taskedStr && taskedStr !== todayStr && taskedStr !== yesterdayStr ? `
              <button type="button" onclick="setQuickCompleteDatePreset('${escapeHtml(taskedStr)}')"
                class="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold transition cursor-pointer">
                Tasked Date (${escapeHtml(taskedStr)})
              </button>
            ` : ''}
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="cancelCompleteTaskDateModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition cursor-pointer">Cancel</button>
          <button type="submit" id="btnConfirmQuickComplete" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="check-circle-2" class="w-4 h-4"></i>
            <span>Confirm Completed</span>
          </button>
        </div>
      </form>
    </div>
  `;

  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
  setTimeout(() => {
    const confirmBtn = document.getElementById('btnConfirmQuickComplete');
    if (confirmBtn) confirmBtn.focus();
  }, 40);
}

function revertPendingCompleteStatusSelect() {
  if (_pendingCompleteStatusCtx && _pendingCompleteStatusCtx.selectEl) {
    const { selectEl, prevStatus } = _pendingCompleteStatusCtx;
    selectEl.value = prevStatus;
    applyStatusSelectBadgeClass(selectEl, prevStatus);
    selectEl.disabled = false;
  }
  _pendingCompleteStatusCtx = null;
}

function cancelCompleteTaskDateModal() {
  revertPendingCompleteStatusSelect();
  closeModal();
}

async function submitCompleteTaskDateModal(e) {
  e.preventDefault();
  if (!_pendingCompleteStatusCtx) {
    closeModal();
    return;
  }
  const inp = document.getElementById('mQuickCompleteDate');
  const errEl = document.getElementById('mQuickCompleteDateErr');
  const rawVal = (inp ? inp.value : '').trim();
  const formattedDate = formatDisplayDate(rawVal);

  if (!formattedDate) {
    if (errEl) errEl.classList.remove('hidden');
    if (inp) inp.focus();
    return;
  }

  const ctx = _pendingCompleteStatusCtx;
  _pendingCompleteStatusCtx = null;

  const btn = document.getElementById('btnConfirmQuickComplete');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Saving...</span>`;
    if (window.lucide) lucide.createIcons();
  }

  const ok = await quickUpdateTaskStatus(ctx.taskId, 'Completed', formattedDate, {
    selectEl: ctx.selectEl,
    prevStatus: ctx.prevStatus
  });

  if (ok) {
    closeModal();
  } else {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4"></i><span>Confirm Completed</span>`;
      if (window.lucide) lucide.createIcons();
    }
    _pendingCompleteStatusCtx = ctx;
  }
}

function handleModalTaskStatusChange(statusEl, completedDateInputId) {
  if (!statusEl || !completedDateInputId) return;
  const dateInp = document.getElementById(completedDateInputId);
  if (!dateInp) return;

  if (statusEl.value === 'Completed') {
    if (!dateInp.value.trim()) {
      const todayStr = getTodayFormatted();
      dateInp.value = todayStr;
      if (dateInp._flatpickr) {
        dateInp._flatpickr.setDate(todayStr, false, 'd-M-Y');
      }
    }
    dateInp.classList.add('ring-2', 'ring-emerald-500/40', 'border-emerald-500');
    dateInp.focus();
    setTimeout(() => {
      dateInp.classList.remove('ring-2', 'ring-emerald-500/40');
    }, 1800);
  }
}

async function quickUpdateTaskStatus(id, newStatus, completedDateOverride = null, opts = {}) {
  if (newStatus === 'Completed' && completedDateOverride === null) {
    openCompleteTaskDateModal(id, opts.prevStatus || null, opts.selectEl || null);
    return false;
  }

  const completedDateVal = newStatus === 'Completed'
    ? formatDisplayDate(completedDateOverride || getTodayFormatted())
    : '';

  try {
    const res = await fetch(`/api/operations/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        status: newStatus,
        completedDate: completedDateVal
      })
    });
    if (res.ok) {
      const task = operationsTasks.find(t => String(t.id) === String(id) || String(t.no) === String(id));
      const taskRef = task ? `#${task.no ?? task.id}` : 'Task';
      await loadInitialData();
      handleOperationsFilter();
      scheduleStickyScrollbarUpdate();
      if (typeof showPortalToast === 'function') {
        const msg = newStatus === 'Completed'
          ? `Task ${taskRef} marked Completed (${completedDateVal})`
          : `Task ${taskRef} status updated to ${newStatus}`;
        showPortalToast(msg, 'success');
      }
      return true;
    } else {
      let errMsg = 'Failed to update task';
      try {
        const err = await res.json();
        errMsg = err.error || errMsg;
      } catch (_) { }
      if (opts.selectEl && opts.prevStatus) {
        opts.selectEl.value = opts.prevStatus;
        applyStatusSelectBadgeClass(opts.selectEl, opts.prevStatus);
        opts.selectEl.disabled = false;
      }
      if (typeof showPortalToast === 'function') {
        showPortalToast(errMsg, 'error');
      } else {
        alert(errMsg);
      }
      return false;
    }
  } catch (e) {
    if (opts.selectEl && opts.prevStatus) {
      opts.selectEl.value = opts.prevStatus;
      applyStatusSelectBadgeClass(opts.selectEl, opts.prevStatus);
      opts.selectEl.disabled = false;
    }
    if (typeof showPortalToast === 'function') {
      showPortalToast('Error updating status', 'error');
    } else {
      alert('Error updating status');
    }
    return false;
  }
}

// ================= 3. CUSTOMER FILES DATABASE (LIGHT THEME) =================
function renderCustomerFiles(container) {
  const totalCount = customerRecords.length;
  const origCount = customerRecords.filter(r => (r.Type || '').toLowerCase().includes('original')).length;
  const copyCount = customerRecords.filter(r => (r.Type || '').toLowerCase().includes('copy')).length;
  const uniqueCompanies = [...new Set(customerRecords.map(r => r['Company Name']).filter(Boolean))].length;

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      
      <!-- Top Action Bar -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="font-display font-bold text-xl text-slate-900">Customer Files Database</h2>
            <span class="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              Active Database: Online
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-1">
            Connected to duplicated live database <span class="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">Customer_Files_Active.accdb</span> (${customerRecords.length} records)
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <!-- View Toggle: Table vs Box Visualizer -->
          <div class="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 text-xs">
            <button onclick="setCustomerViewMode('table')" class="px-3 py-1.5 rounded-lg transition font-medium ${customerViewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="list" class="w-3.5 h-3.5 inline mr-1"></i> Register Table
            </button>
            <button onclick="setCustomerViewMode('boxes')" class="px-3 py-1.5 rounded-lg transition font-medium ${customerViewMode === 'boxes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="box" class="w-3.5 h-3.5 inline mr-1"></i> Cupboard & Boxes
            </button>
          </div>

          <!-- Dual Onboard -->
          <button onclick="openDualOnboardModal()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-sm transition flex items-center gap-1.5 ${!canEdit('customer_files') ? 'permission-locked' : ''}">
            <i data-lucide="user-plus" class="w-4 h-4"></i> Dual Onboarding
          </button>

          <!-- Backup DB -->
          ${currentUser && ['director', 'admin'].includes(currentUser.role) ? `
            <button onclick="backupCustomerDatabase()" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl border border-slate-200 transition flex items-center gap-1.5">
              <i data-lucide="hard-drive-download" class="w-4 h-4 text-emerald-600"></i> Backup
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Physical Archive Counts Banner (Mentioning Number of Original and Copy Files) -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div class="text-[11px] font-semibold uppercase text-slate-500 tracking-wider">Total Physical Files</div>
            <div class="text-2xl font-bold font-display text-slate-900 mt-0.5">${totalCount}</div>
            <div class="text-[10px] text-slate-400 mt-0.5">Across All Cupboards</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs"><i data-lucide="archive" class="w-4 h-4"></i></div>
        </div>
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div class="text-[11px] font-semibold uppercase text-emerald-700 tracking-wider">Original Files</div>
            <div class="text-2xl font-bold font-display text-emerald-700 mt-0.5">${origCount}</div>
            <div class="text-[10px] text-emerald-600 font-medium mt-0.5">Stored in Cupboard 1</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs border border-emerald-200"><i data-lucide="file-check-2" class="w-4 h-4"></i></div>
        </div>
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div class="text-[11px] font-semibold uppercase text-blue-700 tracking-wider">Customer Copies</div>
            <div class="text-2xl font-bold font-display text-blue-700 mt-0.5">${copyCount}</div>
            <div class="text-[10px] text-blue-600 font-medium mt-0.5">Stored in Cupboards 2 & 3</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center font-bold text-xs border border-blue-200"><i data-lucide="copy" class="w-4 h-4"></i></div>
        </div>
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div class="text-[11px] font-semibold uppercase text-purple-700 tracking-wider">Unique Companies</div>
            <div class="text-2xl font-bold font-display text-purple-700 mt-0.5">${uniqueCompanies}</div>
            <div class="text-[10px] text-purple-600 font-medium mt-0.5">Dual-Archived Portfolio</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center font-bold text-xs border border-purple-200"><i data-lucide="building-2" class="w-4 h-4"></i></div>
        </div>
      </div>

      <!-- Cupboards Tabs & Filter Bar -->
      <div class="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div class="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          ${['All', 'Cupboard 1', 'Cupboard 2', 'Cupboard 3'].map(c => `
            <button onclick="setCustomerCupboardFilter('${c}')" class="px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${customerCupboardFilter === c ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'}">
              ${c === 'All' ? `All Cupboards (${totalCount})` : c === 'Cupboard 1' ? `${c} (${origCount} Orig)` : `${c} (Copies)`}
            </button>
          `).join('')}
        </div>

        <div class="flex items-center gap-2 w-full sm:w-96">
          <div class="relative w-full">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5"></i>
            <input type="text" id="custSearchInput" oninput="handleCustomerFilter()" placeholder="Search company, reg no, box, no..." class="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
          </div>
          <select id="custTypeFilter" onchange="handleCustomerFilter()" class="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none">
            <option value="">All Types</option>
            <option value="original">Originals (${origCount})</option>
            <option value="copy">Copies (${copyCount})</option>
          </select>
        </div>
      </div>

      <!-- Container -->
      <div id="customerContentContainer">
        ${customerViewMode === 'table' ? renderCustomerTable(getFilteredCustomerRecords()) : renderCustomerBoxes(getFilteredCustomerRecords())}
      </div>

    </div>
  `;
}

function getFilteredCustomerRecords() {
  const q = (document.getElementById('custSearchInput')?.value || '').toLowerCase();
  const type = (document.getElementById('custTypeFilter')?.value || '').toLowerCase();

  let filtered = customerRecords.filter(r => {
    const compMatch = !q ||
      (r['Company Name'] || '').toLowerCase().includes(q) ||
      (r['Registration No'] || '').toLowerCase().includes(q) ||
      (r['Box No'] || '').toLowerCase().includes(q) ||
      (r['No'] || '').toLowerCase().includes(q) ||
      (r['Category'] || '').toLowerCase().includes(q);
    const cupMatch = customerCupboardFilter === 'All' || (r['Cupboard'] || '').toLowerCase() === customerCupboardFilter.toLowerCase();
    const typeMatch = !type || (r['Type'] || '').toLowerCase().includes(type);
    return compMatch && cupMatch && typeMatch;
  });

  const sortCol = tableSortState.customer.col;
  const sortAsc = tableSortState.customer.asc;
  return sortGenericRecords(filtered, sortCol, sortAsc);
}

function setCustomerViewMode(mode) {
  customerViewMode = mode;
  handleCustomerFilter();
}

function setCustomerCupboardFilter(c) {
  customerCupboardFilter = c;
  handleCustomerFilter();
}

function handleCustomerFilter() {
  const filtered = getFilteredCustomerRecords();
  const container = document.getElementById('customerContentContainer');
  if (container) {
    container.innerHTML = customerViewMode === 'table' ? renderCustomerTable(filtered) : renderCustomerBoxes(filtered);
    if (window.lucide) lucide.createIcons();
  }
}

function renderCustomerTable(records) {
  if (!records.length) {
    return `
      <div class="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 space-y-2 shadow-sm">
        <i data-lucide="folder-x" class="w-10 h-10 mx-auto text-slate-300"></i>
        <div class="text-sm font-semibold text-slate-700">No customer files match your criteria</div>
      </div>
    `;
  }

  const origCount = records.filter(r => (r.Type || '').toLowerCase().includes('original')).length;
  const copyCount = records.filter(r => (r.Type || '').toLowerCase().includes('copy')).length;

  return `
    <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="overflow-x-auto sticky-scrollable-table" data-sticky-scroll="true">
        <table class="w-full text-left text-xs whitespace-nowrap">
          <thead class="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
            <tr>
              <th onclick="handleSort('customer', 'No')" class="py-3 px-3.5 w-12 cursor-pointer select-none hover:bg-slate-100 transition">
                No ${getSortHeaderIcon('customer', 'No')}
              </th>
              <th onclick="handleSort('customer', 'Company Name')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[240px]">
                Company Name ${getSortHeaderIcon('customer', 'Company Name')}
              </th>
              <th onclick="handleSort('customer', 'Registration No')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Registration No ${getSortHeaderIcon('customer', 'Registration No')}
              </th>
              <th onclick="handleSort('customer', 'Date of Incorporation')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Incorporation ${getSortHeaderIcon('customer', 'Date of Incorporation')}
              </th>
              <th onclick="handleSort('customer', 'Cupboard')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Cupboard ${getSortHeaderIcon('customer', 'Cupboard')}
              </th>
              <th onclick="handleSort('customer', 'Box No')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Box No ${getSortHeaderIcon('customer', 'Box No')}
              </th>
              <th onclick="handleSort('customer', 'Type')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Type ${getSortHeaderIcon('customer', 'Type')}
              </th>
              <th onclick="handleSort('customer', 'Category')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Category ${getSortHeaderIcon('customer', 'Category')}
              </th>
              <th class="py-3 px-3.5 text-right sticky right-0 bg-slate-50">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${records.map(r => {
    const isOrig = (r['Type'] || '').toLowerCase().includes('original');
    return `
                <tr class="hover:bg-slate-50/80 transition">
                  <td class="py-3 px-3.5 font-mono text-slate-400 font-medium">${r['No'] || ''}</td>
                  <td class="py-3 px-3.5 font-semibold text-slate-900">${r['Company Name'] || ''}</td>
                  <td class="py-3 px-3.5 text-slate-600 font-mono">${r['Registration No'] || '-'}</td>
                  <td class="py-3 px-3.5 text-slate-600 font-mono text-[11px]">${formatDisplayDate(r['Date of Incorporation']) || '-'}</td>
                  <td class="py-3 px-3.5 text-slate-700 font-medium">${r['Cupboard'] || '-'}</td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] border border-slate-200">
                      ${r['Box No'] || '-'}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${isOrig ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}">
                      ${r['Type'] || 'Standard'}
                    </span>
                  </td>
                  <td class="py-3 px-3.5 text-slate-500 text-[11px]">${r['Category'] || 'Customer Files'}</td>
                  <td class="py-3 px-3.5 text-right sticky right-0 bg-white/95 backdrop-blur-xs space-x-1">
                    <button onclick="openEditCustomerModal('${r['No']}')" title="Edit File" class="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition ${!canEdit('customer_files') ? 'permission-locked' : ''}">
                      <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                    </button>
                    <button onclick="deleteCustomerRecord('${r['No']}')" title="Delete File" class="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition ${!canEdit('customer_files') ? 'permission-locked' : ''}">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  </td>
                </tr>
              `;
  }).join('')}
          </tbody>
        </table>
      </div>
      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-slate-500 text-[11px] flex items-center justify-between">
        <span>Showing ${records.length} of ${customerRecords.length} records (${origCount} Originals &middot; ${copyCount} Copies)</span>
        <span class="font-mono">Sorted by: ${tableSortState.customer.col} (${tableSortState.customer.asc ? 'Ascending' : 'Descending'})</span>
      </div>
    </div>
  `;
}

function renderCustomerBoxes(records) {
  const boxGroups = {};
  for (let r of records) {
    const b = r['Box No'] || 'Unassigned';
    if (!boxGroups[b]) boxGroups[b] = [];
    boxGroups[b].push(r);
  }

  const sortedBoxes = Object.keys(boxGroups).sort((a, b) => {
    const numA = parseInt(a.replace(/\D/g, '')) || 999;
    const numB = parseInt(b.replace(/\D/g, '')) || 999;
    return numA - numB;
  });

  return `
    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      ${sortedBoxes.map(b => {
    const files = boxGroups[b];
    const cup = files[0]?.Cupboard || 'Cupboard';
    return `
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:shadow-md transition space-y-3">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100">
              <div class="flex items-center gap-2">
                <i data-lucide="box" class="w-4 h-4 text-amber-600"></i>
                <span class="font-bold text-sm text-slate-900">${b}</span>
              </div>
              <span class="text-xs text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">${files.length} files</span>
            </div>
            
            <div class="text-[11px] text-slate-500 font-medium">${cup}</div>

            <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              ${files.map(f => `
                <div class="text-xs p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between">
                  <span class="font-medium text-slate-800 truncate" title="${f['Company Name']}">${f['Company Name']}</span>
                  <span class="text-[10px] font-semibold text-slate-400 ml-1 flex-shrink-0">${f['Type']?.includes('Original') ? 'Orig' : 'Copy'}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
  }).join('')}
    </div>
  `;
}

// ================= 4. FINANCIAL FILES DATABASE (LIGHT THEME & PHOTOS) =================
let finStageFilter = '';
let finAssessmentYearFilter = '';
let finMaskPasswords = false;
let finRevealedRowIds = {};

function computeFinancialKpiMetrics(recordsList, targetYear) {
  const list = Array.isArray(recordsList) ? recordsList : (financialRecords || []);
  let total = list.length;
  let irdSubmitted = 0;
  let inProgress = 0;
  let pending = 0;
  let missingCreds = 0;

  list.forEach(r => {
    const chk = getFilingChecklistStats(r, targetYear);
    if (chk.stage === 'IRD Submitted' || chk.completedCount === chk.total) {
      irdSubmitted++;
    } else if (chk.completedCount > 0 || ['Draft Accounts Done', 'Audited', 'Tax Finalized'].includes(chk.stage)) {
      inProgress++;
    } else {
      pending++;
    }

    const hasTin = Boolean((r.tinNo || '').trim() && (r.tinNo || '').trim().toLowerCase() !== 'n/a');
    const hasPin = Boolean((r.irdPin || '').trim() && (r.irdPin || '').trim().toLowerCase() !== 'n/a');
    if (!hasTin || !hasPin) {
      missingCreds++;
    }
  });

  return { total, irdSubmitted, inProgress, pending, missingCreds };
}

function getLinkedCustomerArchiveForFinancial(finRec) {
  if (!finRec || !Array.isArray(customerRecords) || !customerRecords.length) return [];
  const reg = (finRec.regNo || '').trim().toLowerCase().replace(/\s+/g, '');
  const normName = (s) => (s || '').toLowerCase()
    .replace(/\(pvt\)\s*ltd\.?|\(private\)\s*limited|pvt\s*ltd|private\s*limited|[.,]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const targetName = normName(finRec.entityName);

  const matches = [];
  const seenKeys = new Set();
  for (const c of customerRecords) {
    const cReg = (c['Registration No'] || '').trim().toLowerCase().replace(/\s+/g, '');
    const cName = normName(c['Company Name']);
    const regMatch = reg && reg.length >= 4 && cReg && reg === cReg;
    const nameMatch = targetName && targetName.length >= 4 && cName && (targetName === cName || targetName.includes(cName) || cName.includes(targetName));
    if (regMatch || nameMatch) {
      const cup = (c['Cupboard'] || '').trim();
      const box = (c['Box No'] || '').trim();
      const isOrig = (c['Type'] || '').toLowerCase().includes('orig');
      const shortCup = cup.replace(/cupboard\s*/i, 'Cup ');
      const shortType = isOrig ? 'Orig' : 'Copy';
      const key = `${cup}|${box}|${shortType}`;
      if (!seenKeys.has(key) && (cup || box)) {
        seenKeys.add(key);
        matches.push({
          no: c['No'],
          companyName: c['Company Name'] || finRec.entityName,
          cupboard: cup,
          boxNo: box,
          isOrig,
          shortLabel: `${shortCup}${shortCup && box ? ' • ' : ''}${box} (${shortType})`
        });
      }
    }
  }
  return matches.slice(0, 2);
}

function jumpToCustomerArchiveFromFinancial(companyName) {
  switchView('customer-files');
  setTimeout(() => {
    const inp = document.getElementById('custSearchInput');
    if (inp) {
      inp.value = companyName || '';
      handleCustomerFilter();
    }
  }, 80);
}

function copyFinancialCredential(val, label, btnEl) {
  if (!val) return;
  navigator.clipboard.writeText(String(val)).then(() => {
    if (btnEl) {
      const origHtml = btnEl.innerHTML;
      btnEl.innerHTML = `<span class="text-[10px] font-bold text-emerald-600">Copied!</span>`;
      setTimeout(() => {
        btnEl.innerHTML = origHtml;
        if (window.lucide) lucide.createIcons();
      }, 1200);
    }
  }).catch(() => {
    // Fallback copy
    const ta = document.createElement('textarea');
    ta.value = String(val);
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  });
}

function toggleFinancialPasswordMask() {
  finMaskPasswords = !finMaskPasswords;
  finRevealedRowIds = {};
  const btn = document.getElementById('finMaskToggleBtn');
  if (btn) {
    btn.innerHTML = `
      <i data-lucide="${finMaskPasswords ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5 ${finMaskPasswords ? 'text-amber-600' : 'text-slate-500'}"></i>
      <span>${finMaskPasswords ? 'Passwords Masked' : 'Mask Passwords'}</span>
    `;
  }
  handleFinancialFilter();
}

function toggleSingleRowPasswordReveal(id) {
  finRevealedRowIds[id] = !finRevealedRowIds[id];
  handleFinancialFilter();
}

function setFinancialStageFilterFromCard(stageKey) {
  if (finStageFilter === stageKey) {
    finStageFilter = '';
  } else {
    finStageFilter = stageKey;
  }
  const sel = document.getElementById('finStageFilterSelect');
  if (sel) sel.value = finStageFilter;
  handleFinancialFilter();
}

function clearFinancialSearch() {
  const inp = document.getElementById('finSearchInput');
  if (inp) inp.value = '';
  handleFinancialFilter();
}

function resetAllFinancialFilters() {
  finStageFilter = '';
  finAssessmentYearFilter = '';
  const qEl = document.getElementById('finSearchInput');
  const catEl = document.getElementById('finCategoryFilter');
  const stgEl = document.getElementById('finStageFilterSelect');
  const yrEl = document.getElementById('finYearFilterSelect');
  if (qEl) qEl.value = '';
  if (catEl) catEl.value = '';
  if (stgEl) stgEl.value = '';
  if (yrEl) yrEl.value = '';
  handleFinancialFilter();
}

function renderFinancialFiles(container) {
  const categories = [...new Set(financialRecords.map(r => r.category).filter(Boolean))];
  const withPhotos = financialRecords.filter(r => r.photoFile).length;
  const kpi = computeFinancialKpiMetrics(financialRecords, finAssessmentYearFilter || null);

  container.innerHTML = `
    <div class="space-y-5 fade-in">
      
      <!-- Top Action Bar -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="font-display font-bold text-xl text-slate-900">Financial Files Database</h2>
            <span class="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              Live Corporate & Tax Register
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-1">
            Digitized from physical register photos in <span class="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">financial_records_active.json</span> (${financialRecords.length} profiles &middot; ${withPhotos} photo pages linked &middot; Cross-linked to Customer File Archive)
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Mask / Show Passwords Toggle (applies to screen, print, PDF & Excel) -->
          <button type="button" id="finMaskToggleBtn" onclick="toggleFinancialPasswordMask()" title="Mask or reveal IRD & SSID passwords on screen, printouts, PDFs, and Excel exports" class="px-3 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl border border-slate-200 transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="${finMaskPasswords ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5 ${finMaskPasswords ? 'text-amber-600' : 'text-slate-500'}"></i>
            <span>${finMaskPasswords ? 'Passwords Masked' : 'Mask Passwords'}</span>
          </button>

          <!-- Print / Save as PDF Button -->
          <button type="button" onclick="printFinancialRegisterReport()" title="Print or Save as PDF (A4 Landscape Official Tax & Audit Register)" class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print / Save PDF</span>
          </button>

          <!-- Export Excel (.xlsx) Button -->
          <button type="button" onclick="exportFinancialFilesXlsx()" title="Download formatted Microsoft Excel (.xlsx) workbook of current view" class="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>
            <span>Export Excel (.xlsx)</span>
          </button>

          <!-- Export CSV Button -->
          <button type="button" onclick="exportFinancialFilesCsv()" title="Download UTF-8 CSV spreadsheet of current view" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl border border-slate-200 transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="download" class="w-3.5 h-3.5 text-slate-600"></i>
            <span>CSV</span>
          </button>

          <!-- Add Profile Button -->
          <button onclick="openAddFinancialModal()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer ${!canEdit('financial_files') ? 'permission-locked' : ''}">
            <i data-lucide="plus" class="w-4 h-4"></i> Add Entity Profile
          </button>
        </div>
      </div>

      <!-- Interactive Compliance KPI Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <!-- 1. Total Entities -->
        <div id="finKpiCard_all" onclick="setFinancialStageFilterFromCard('')" class="cursor-pointer hover:border-slate-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${finStageFilter === '' ? 'border-slate-800 ring-2 ring-slate-200' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to show all financial profiles">
          <div>
            <div class="text-[11px] font-semibold uppercase text-slate-500 tracking-wider">Total Profiles</div>
            <div id="finKpiTotal" class="text-2xl font-bold font-display text-slate-900 mt-0.5">${kpi.total}</div>
            <div class="text-[10px] text-slate-400 mt-0.5">${withPhotos} with notebook photos</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center"><i data-lucide="building-2" class="w-4 h-4"></i></div>
        </div>

        <!-- 2. IRD Submitted / 7/7 Complete -->
        <div id="finKpiCard_ird_submitted" onclick="setFinancialStageFilterFromCard('ird_submitted')" class="cursor-pointer hover:border-emerald-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${finStageFilter === 'ird_submitted' ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter entities submitted to IRD or 7/7 complete">
          <div>
            <div class="text-[11px] font-semibold uppercase text-emerald-700 tracking-wider">IRD Submitted</div>
            <div id="finKpiSubmitted" class="text-2xl font-bold font-display text-emerald-700 mt-0.5">${kpi.irdSubmitted}</div>
            <div class="text-[10px] text-emerald-600 font-medium mt-0.5">Filed / 7 of 7 Ready</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center"><i data-lucide="check-circle-2" class="w-4 h-4"></i></div>
        </div>

        <!-- 3. Audit / Tax In Progress -->
        <div id="finKpiCard_in_progress" onclick="setFinancialStageFilterFromCard('in_progress')" class="cursor-pointer hover:border-blue-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${finStageFilter === 'in_progress' ? 'border-blue-500 ring-2 ring-blue-200' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter entities in Draft, Audit, or Taxation stage">
          <div>
            <div class="text-[11px] font-semibold uppercase text-blue-700 tracking-wider">In Progress</div>
            <div id="finKpiInProgress" class="text-2xl font-bold font-display text-blue-700 mt-0.5">${kpi.inProgress}</div>
            <div class="text-[10px] text-blue-600 font-medium mt-0.5">Draft / Audit / Tax</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center"><i data-lucide="clipboard-check" class="w-4 h-4"></i></div>
        </div>

        <!-- 4. Pending Action (0/7) -->
        <div id="finKpiCard_pending" onclick="setFinancialStageFilterFromCard('pending')" class="cursor-pointer hover:border-amber-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${finStageFilter === 'pending' ? 'border-amber-500 ring-2 ring-amber-200' : 'border-slate-200'} shadow-xs flex items-center justify-between" title="Click to filter entities pending initial accounts & checklist">
          <div>
            <div class="text-[11px] font-semibold uppercase text-amber-700 tracking-wider">Pending (0/7)</div>
            <div id="finKpiPending" class="text-2xl font-bold font-display text-amber-700 mt-0.5">${kpi.pending}</div>
            <div class="text-[10px] text-amber-600 font-medium mt-0.5">Awaiting Accounts</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center"><i data-lucide="clock" class="w-4 h-4"></i></div>
        </div>

        <!-- 5. Missing TIN / IRD PIN -->
        <div id="finKpiCard_missing_credentials" onclick="setFinancialStageFilterFromCard('missing_credentials')" class="cursor-pointer hover:border-rose-400 hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${finStageFilter === 'missing_credentials' ? 'border-rose-500 ring-2 ring-rose-200' : 'border-slate-200'} shadow-xs flex items-center justify-between col-span-2 sm:col-span-1" title="Click to filter entities missing TIN or IRD Portal PIN">
          <div>
            <div class="text-[11px] font-semibold uppercase text-rose-700 tracking-wider">Missing TIN / PIN</div>
            <div id="finKpiMissing" class="text-2xl font-bold font-display text-rose-700 mt-0.5">${kpi.missingCreds}</div>
            <div class="text-[10px] text-rose-600 font-medium mt-0.5">Needs RAMIS Setup</div>
          </div>
          <div class="w-9 h-9 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center"><i data-lucide="key-round" class="w-4 h-4"></i></div>
        </div>
      </div>

      <!-- Search & Multi-Dimension Filters -->
      <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div class="relative flex-1">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5"></i>
          <input type="text" id="finSearchInput" oninput="handleFinancialFilter()" placeholder="Search entity, Reg No, TIN, IRD PIN, SSID, director, passport, email, phone, or filing notes..." class="w-full pl-9 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
          <button type="button" id="finSearchClearBtn" onclick="clearFinancialSearch()" class="hidden absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-600 font-bold text-sm" title="Clear search">&times;</button>
        </div>

        <div class="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <!-- Category Filter -->
          <select id="finCategoryFilter" onchange="handleFinancialFilter()" class="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:outline-none w-full sm:w-auto">
            <option value="">All Categories (${categories.length})</option>
            ${categories.map(c => `<option value="${c}">${c}</option>`).join('')}
          </select>

          <!-- Compliance Stage / Status Filter -->
          <select id="finStageFilterSelect" onchange="finStageFilter = this.value; handleFinancialFilter();" class="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:outline-none w-full sm:w-auto">
            <option value="" ${finStageFilter === '' ? 'selected' : ''}>All Compliance Stages</option>
            <option value="ird_submitted" ${finStageFilter === 'ird_submitted' ? 'selected' : ''}>IRD Submitted / 7/7 Ready</option>
            <option value="in_progress" ${finStageFilter === 'in_progress' ? 'selected' : ''}>In Progress (Draft / Audit / Tax)</option>
            <option value="tax_finalized" ${finStageFilter === 'tax_finalized' ? 'selected' : ''}>Stage: Tax Finalized</option>
            <option value="audited" ${finStageFilter === 'audited' ? 'selected' : ''}>Stage: Audited</option>
            <option value="draft_done" ${finStageFilter === 'draft_done' ? 'selected' : ''}>Stage: Draft Accounts Done</option>
            <option value="pending" ${finStageFilter === 'pending' ? 'selected' : ''}>Pending Action (0/7)</option>
            <option value="missing_credentials" ${finStageFilter === 'missing_credentials' ? 'selected' : ''}>Missing TIN or IRD PIN</option>
            <option value="has_photo" ${finStageFilter === 'has_photo' ? 'selected' : ''}>With Register Photo</option>
          </select>

          <!-- Assessment Year Filter -->
          <select id="finYearFilterSelect" onchange="finAssessmentYearFilter = this.value; handleFinancialFilter();" class="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:outline-none w-full sm:w-auto" title="View checklist status for a specific Year of Assessment">
            <option value="" ${finAssessmentYearFilter === '' ? 'selected' : ''}>Active Assessment Year</option>
            <option value="2025/2026" ${finAssessmentYearFilter === '2025/2026' ? 'selected' : ''}>Y/A 2025/2026</option>
            <option value="2024/2025" ${finAssessmentYearFilter === '2024/2025' ? 'selected' : ''}>Y/A 2024/2025</option>
            <option value="2023/2024" ${finAssessmentYearFilter === '2023/2024' ? 'selected' : ''}>Y/A 2023/2024</option>
            <option value="2022/2023" ${finAssessmentYearFilter === '2022/2023' ? 'selected' : ''}>Y/A 2022/2023</option>
          </select>

          <button type="button" id="finResetFiltersBtn" onclick="resetAllFinancialFilters()" class="hidden px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold transition shrink-0">
            Reset
          </button>
        </div>
      </div>

      <!-- Financial Table -->
      <div id="financialTableContainer">
        ${renderFinancialTable(getFilteredFinancialRecords())}
      </div>

    </div>
  `;
}

function getFilteredFinancialRecords() {
  const q = (document.getElementById('finSearchInput')?.value || '').toLowerCase().trim();
  const cat = (document.getElementById('finCategoryFilter')?.value || '').toLowerCase().trim();
  const stageKey = finStageFilter || (document.getElementById('finStageFilterSelect')?.value || '');
  const yearFilter = finAssessmentYearFilter || (document.getElementById('finYearFilterSelect')?.value || '');

  let filtered = financialRecords.filter(r => {
    const matchQ = !q ||
      (r.entityName || '').toLowerCase().includes(q) ||
      (r.regNo || '').toLowerCase().includes(q) ||
      (r.tinNo || '').toLowerCase().includes(q) ||
      (r.economicCode || '').toLowerCase().includes(q) ||
      (r.irdPin || '').toLowerCase().includes(q) ||
      (r.irdEmail || '').toLowerCase().includes(q) ||
      (r.ssid || '').toLowerCase().includes(q) ||
      (r.directorName || '').toLowerCase().includes(q) ||
      (r.directorPassportOrId || '').toLowerCase().includes(q) ||
      (r.emails || '').toLowerCase().includes(q) ||
      (r.phones || '').toLowerCase().includes(q) ||
      (r.notes || '').toLowerCase().includes(q) ||
      (r.filingStatus || '').toLowerCase().includes(q);
    if (!matchQ) return false;

    const matchCat = !cat || (r.category || '').toLowerCase().includes(cat);
    if (!matchCat) return false;

    if (stageKey) {
      const chk = getFilingChecklistStats(r, yearFilter || null);
      if (stageKey === 'ird_submitted') {
        if (chk.stage !== 'IRD Submitted' && chk.completedCount !== chk.total) return false;
      } else if (stageKey === 'in_progress') {
        const isSub = chk.stage === 'IRD Submitted' || chk.completedCount === chk.total;
        const isProg = !isSub && (chk.completedCount > 0 || ['Draft Accounts Done', 'Audited', 'Tax Finalized'].includes(chk.stage));
        if (!isProg) return false;
      } else if (stageKey === 'tax_finalized') {
        if (chk.stage !== 'Tax Finalized') return false;
      } else if (stageKey === 'audited') {
        if (chk.stage !== 'Audited') return false;
      } else if (stageKey === 'draft_done') {
        if (chk.stage !== 'Draft Accounts Done') return false;
      } else if (stageKey === 'pending') {
        const isSub = chk.stage === 'IRD Submitted' || chk.completedCount === chk.total;
        const isProg = !isSub && (chk.completedCount > 0 || ['Draft Accounts Done', 'Audited', 'Tax Finalized'].includes(chk.stage));
        if (isSub || isProg) return false;
      } else if (stageKey === 'missing_credentials') {
        const hasTin = Boolean((r.tinNo || '').trim() && (r.tinNo || '').trim().toLowerCase() !== 'n/a');
        const hasPin = Boolean((r.irdPin || '').trim() && (r.irdPin || '').trim().toLowerCase() !== 'n/a');
        if (hasTin && hasPin) return false;
      } else if (stageKey === 'has_photo') {
        if (!r.photoFile) return false;
      }
    }

    return true;
  });

  const sortCol = tableSortState.financial.col;
  const sortAsc = tableSortState.financial.asc;
  return sortGenericRecords(filtered, sortCol, sortAsc);
}

function updateFinancialKpiAndFilterUI() {
  const kpi = computeFinancialKpiMetrics(financialRecords, finAssessmentYearFilter || null);
  const elTot = document.getElementById('finKpiTotal');
  const elSub = document.getElementById('finKpiSubmitted');
  const elProg = document.getElementById('finKpiInProgress');
  const elPend = document.getElementById('finKpiPending');
  const elMiss = document.getElementById('finKpiMissing');
  if (elTot) elTot.textContent = kpi.total;
  if (elSub) elSub.textContent = kpi.irdSubmitted;
  if (elProg) elProg.textContent = kpi.inProgress;
  if (elPend) elPend.textContent = kpi.pending;
  if (elMiss) elMiss.textContent = kpi.missingCreds;

  const cardSpecs = [
    { key: '', id: 'finKpiCard_all', activeCls: 'border-slate-800 ring-2 ring-slate-200', hoverCls: 'hover:border-slate-400' },
    { key: 'ird_submitted', id: 'finKpiCard_ird_submitted', activeCls: 'border-emerald-500 ring-2 ring-emerald-200', hoverCls: 'hover:border-emerald-400' },
    { key: 'in_progress', id: 'finKpiCard_in_progress', activeCls: 'border-blue-500 ring-2 ring-blue-200', hoverCls: 'hover:border-blue-400' },
    { key: 'pending', id: 'finKpiCard_pending', activeCls: 'border-amber-500 ring-2 ring-amber-200', hoverCls: 'hover:border-amber-400' },
    { key: 'missing_credentials', id: 'finKpiCard_missing_credentials', activeCls: 'border-rose-500 ring-2 ring-rose-200 col-span-2 sm:col-span-1', hoverCls: 'hover:border-rose-400 col-span-2 sm:col-span-1' }
  ];
  cardSpecs.forEach(cs => {
    const el = document.getElementById(cs.id);
    if (el) {
      const isAct = finStageFilter === cs.key;
      el.className = `cursor-pointer ${cs.hoverCls} hover:shadow-xs transition bg-white p-3.5 rounded-xl border ${isAct ? cs.activeCls : 'border-slate-200'} shadow-xs flex items-center justify-between`;
    }
  });

  const qVal = (document.getElementById('finSearchInput')?.value || '').trim();
  const catVal = (document.getElementById('finCategoryFilter')?.value || '').trim();
  const clearBtn = document.getElementById('finSearchClearBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !qVal);

  const resetBtn = document.getElementById('finResetFiltersBtn');
  if (resetBtn) {
    const anyFilter = Boolean(qVal || catVal || finStageFilter || finAssessmentYearFilter);
    resetBtn.classList.toggle('hidden', !anyFilter);
  }
}

function handleFinancialFilter() {
  const filtered = getFilteredFinancialRecords();
  const container = document.getElementById('financialTableContainer');
  if (container) {
    container.innerHTML = renderFinancialTable(filtered);
  }
  updateFinancialKpiAndFilterUI();
  if (window.lucide) lucide.createIcons();
}

function renderFinancialTable(records) {
  if (!records.length) {
    return `
      <div class="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 space-y-2 shadow-sm">
        <i data-lucide="file-x" class="w-10 h-10 mx-auto text-slate-300"></i>
        <div class="text-sm font-semibold text-slate-700">No financial records match your search or filter criteria</div>
        <button type="button" onclick="resetAllFinancialFilters()" class="mt-2 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-semibold border border-emerald-200 transition">
          Reset Filters
        </button>
      </div>
    `;
  }

  return `
    <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="overflow-x-auto sticky-scrollable-table" data-sticky-scroll="true">
        <table class="w-full text-left text-xs whitespace-nowrap">
          <thead class="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
            <tr>
              <th onclick="handleSort('financial', 'entityName')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[240px]">
                Entity / Director & Archive ${getSortHeaderIcon('financial', 'entityName')}
              </th>
              <th onclick="handleSort('financial', 'category')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Category ${getSortHeaderIcon('financial', 'category')}
              </th>
              <th onclick="handleSort('financial', 'tinNo')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Tax ID (TIN) ${getSortHeaderIcon('financial', 'tinNo')}
              </th>
              <th onclick="handleSort('financial', 'irdPin')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                IRD RAMIS Credentials ${getSortHeaderIcon('financial', 'irdPin')}
              </th>
              <th onclick="handleSort('financial', 'ssid')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                SSID / PIN ${getSortHeaderIcon('financial', 'ssid')}
              </th>
              <th onclick="handleSort('financial', 'filingStatus')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[240px]">
                Filing Status & Checklist ${getSortHeaderIcon('financial', 'filingStatus')}
              </th>
              <th onclick="handleSort('financial', 'photoFile')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Notebook Photo ${getSortHeaderIcon('financial', 'photoFile')}
              </th>
              <th class="py-3 px-3.5 text-right sticky right-0 bg-slate-50">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${records.map(r => {
    const chk = getFilingChecklistStats(r, finAssessmentYearFilter || null);
    const linkedArchives = getLinkedCustomerArchiveForFinancial(r);
    const isRowMasked = finMaskPasswords && !finRevealedRowIds[r.id];
    const safeTin = (r.tinNo || '').replace(/'/g, "\\'");
    const safeIrdPin = (r.irdPin || '').replace(/'/g, "\\'");
    const safeIrdPwd = (r.irdPassword || '').replace(/'/g, "\\'");
    const safeSsid = (r.ssid || '').replace(/'/g, "\\'");
    const safeSsidPin = (r.ssidPin || '').replace(/'/g, "\\'");

    return `
              <tr class="hover:bg-slate-50/80 transition">
                <td class="py-3 px-3.5">
                  <div class="flex items-center gap-1.5">
                    <span class="font-semibold text-slate-900">${escapeHtml(r.entityName || 'Unnamed')}</span>
                    ${r.regNo ? `<span class="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200">${escapeHtml(r.regNo)}</span>` : ''}
                  </div>
                  <div class="text-[11px] text-slate-500 font-medium flex items-center gap-1.5 flex-wrap mt-0.5">
                    ${r.directorName ? `<span>Director: ${escapeHtml(r.directorName)}${r.directorPassportOrId ? ` <span class="font-mono text-[10px] text-slate-400">(${escapeHtml(r.directorPassportOrId)})</span>` : ''}</span>` : `<span>${escapeHtml(r.category || 'Corporate')}</span>`}
                    ${r.dateOfIncorp ? `<span class="text-slate-300">&bull;</span><span class="text-slate-500 font-mono text-[10px]">Incorp: ${formatDisplayDate(r.dateOfIncorp)}</span>` : ''}
                  </div>
                  ${linkedArchives.length > 0 ? `
                    <div class="flex items-center gap-1.5 flex-wrap mt-1">
                      ${linkedArchives.map(la => `
                        <button type="button" onclick="jumpToCustomerArchiveFromFinancial('${(la.companyName || '').replace(/'/g, "\\'")}')" title="Open physical file location in Customer Files DB (${escapeHtml(la.cupboard)} -> ${escapeHtml(la.boxNo)})" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${la.isOrig ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100' : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100'} transition cursor-pointer">
                          <i data-lucide="archive" class="w-3 h-3"></i>
                          <span>${escapeHtml(la.shortLabel)}</span>
                        </button>
                      `).join('')}
                    </div>
                  ` : ''}
                </td>
                <td class="py-3 px-3.5">
                  <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${r.category === 'Corporate' ? 'bg-blue-50 text-blue-700 border border-blue-200' : (r.category === 'Individual' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-700 border border-slate-200')}">
                    ${escapeHtml(r.category || 'Corporate')}
                  </span>
                </td>
                <td class="py-3 px-3.5">
                  ${r.tinNo ? `
                    <div class="flex items-center gap-1">
                      <span class="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 inline-block text-[11px]">${escapeHtml(r.tinNo)}</span>
                      <button type="button" onclick="copyFinancialCredential('${safeTin}', 'TIN', this)" title="Copy TIN" class="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                      </button>
                    </div>
                  ` : '<span class="text-rose-400 text-[11px] font-medium">Missing TIN</span>'}
                  ${r.economicCode ? `<div class="text-[10px] text-slate-400 mt-0.5 font-mono">Econ Code: ${escapeHtml(r.economicCode)}</div>` : ''}
                </td>
                <td class="py-3 px-3.5 text-slate-600">
                  ${r.irdPin ? `
                    <div class="font-mono text-[11px] flex items-center gap-1">
                      <span>PIN: <span class="text-slate-900 font-semibold">${escapeHtml(r.irdPin)}</span></span>
                      <button type="button" onclick="copyFinancialCredential('${safeIrdPin}', 'IRD PIN', this)" title="Copy IRD PIN" class="p-0.5 rounded text-slate-400 hover:text-emerald-600 transition">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                      </button>
                    </div>
                  ` : ''}
                  ${r.irdPassword ? `
                    <div class="font-mono text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <span>Pwd: <span class="font-semibold text-slate-700">${isRowMasked ? '&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;' : escapeHtml(r.irdPassword)}</span></span>
                      <button type="button" onclick="copyFinancialCredential('${safeIrdPwd}', 'IRD Password', this)" title="Copy IRD Password" class="p-0.5 rounded text-slate-400 hover:text-emerald-600 transition">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                      </button>
                      ${finMaskPasswords ? `
                        <button type="button" onclick="toggleSingleRowPasswordReveal('${r.id}')" title="${isRowMasked ? 'Reveal password' : 'Mask password'}" class="p-0.5 rounded text-slate-400 hover:text-amber-600 transition">
                          <i data-lucide="${isRowMasked ? 'eye' : 'eye-off'}" class="w-3 h-3"></i>
                        </button>
                      ` : ''}
                    </div>
                  ` : ''}
                  ${r.irdEmail ? `<div class="text-[10px] text-slate-400 truncate max-w-[160px]" title="${escapeHtml(r.irdEmail)}">${escapeHtml(r.irdEmail)}</div>` : ''}
                  ${!r.irdPin && !r.irdPassword ? '<span class="text-slate-400">-</span>' : ''}
                </td>
                <td class="py-3 px-3.5 text-slate-600">
                  ${r.ssid ? `
                    <div class="font-mono text-[11px] flex items-center gap-1">
                      <span>SSID: <span class="text-slate-900 font-semibold">${escapeHtml(r.ssid)}</span></span>
                      <button type="button" onclick="copyFinancialCredential('${safeSsid}', 'SSID', this)" title="Copy SSID" class="p-0.5 rounded text-slate-400 hover:text-emerald-600 transition">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                      </button>
                    </div>
                  ` : ''}
                  ${r.ssidPin ? `
                    <div class="font-mono text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <span>PIN: <span class="font-semibold text-slate-700">${isRowMasked ? '&bull;&bull;&bull;&bull;' : escapeHtml(r.ssidPin)}</span></span>
                      <button type="button" onclick="copyFinancialCredential('${safeSsidPin}', 'SSID PIN', this)" title="Copy SSID PIN" class="p-0.5 rounded text-slate-400 hover:text-emerald-600 transition">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                      </button>
                    </div>
                  ` : ''}
                  ${!r.ssid && !r.ssidPin ? '<span class="text-slate-400">-</span>' : ''}
                </td>
                <td class="py-3 px-3.5 min-w-[250px] max-w-xs whitespace-normal">
                  <div class="space-y-1.5">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <button onclick="openFilingChecklistModal('${r.id}', '${finAssessmentYearFilter || ''}')" title="Click to view and edit statutory filing checklist" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition shadow-xs group ${chk.badgeClass}">
                        <i data-lucide="${chk.icon}" class="w-3.5 h-3.5"></i>
                        <span>Checklist: ${chk.badgeText}</span>
                        <i data-lucide="chevron-right" class="w-3 h-3 opacity-60 group-hover:translate-x-0.5 transition-transform"></i>
                      </button>
                      <span class="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                        ${escapeHtml(chk.stage)}
                      </span>
                      <span class="px-1.5 py-0.2 rounded text-[10px] font-mono text-slate-500 bg-slate-50 border border-slate-200">
                        ${escapeHtml(chk.assessmentYear || '2024/2025')}
                      </span>
                    </div>
                    <div class="text-[11px] text-slate-600 line-clamp-2 leading-relaxed" title="${escapeHtml(r.filingStatus || r.notes || '')}">
                      ${r.filingStatus || r.notes ? escapeHtml(r.filingStatus || r.notes) : '<span class="text-slate-400 italic">No filing status recorded</span>'}
                    </div>
                  </div>
                </td>
                <td class="py-3 px-3.5">
                  ${r.photoFile ? `
                    <button onclick="openPhotoLightbox('${r.photoFile}', '${(r.entityName || '').replace(/'/g, "\\'")}')" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold rounded-lg border border-emerald-200 transition flex items-center gap-1.5 text-[11px] shadow-xs">
                      <i data-lucide="image" class="w-3.5 h-3.5 text-emerald-600"></i> View Photo
                    </button>
                  ` : '<span class="text-slate-400 text-[11px]">No Photo</span>'}
                </td>
                <td class="py-3 px-3.5 text-right sticky right-0 bg-white/95 backdrop-blur-xs space-x-0.5">
                  <button onclick="printSingleFinancialEntityDossier('${r.id}')" title="Print / Save PDF Client Tax & Audit Dossier" class="p-1.5 rounded text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition">
                    <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                  </button>
                  <button onclick="openFilingChecklistModal('${r.id}', '${finAssessmentYearFilter || ''}')" title="Statutory Filing Checklist" class="p-1.5 rounded text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition">
                    <i data-lucide="clipboard-check" class="w-3.5 h-3.5 text-emerald-600"></i>
                  </button>
                  <button onclick="openEditFinancialModal('${r.id}')" title="Edit Profile" class="p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition ${!canEdit('financial_files') ? 'permission-locked' : ''}">
                    <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                  </button>
                  <button onclick="deleteFinancialRecord('${r.id}')" title="Delete Profile" class="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 transition ${!canEdit('financial_files') ? 'permission-locked' : ''}">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </td>
              </tr>
            `;
  }).join('')}
          </tbody>
        </table>
      </div>
      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-slate-500 text-[11px] flex flex-wrap items-center justify-between gap-2">
        <span>Showing <strong>${records.length}</strong> of <strong>${financialRecords.length}</strong> financial profiles</span>
        <span class="font-mono">Sorted by: ${tableSortState.financial.col} (${tableSortState.financial.asc ? 'Ascending' : 'Descending'})</span>
      </div>
    </div>
  `;
}

// ================= 4.0.1 FINANCIAL FILES EXPORT (EXCEL .XLSX, CSV) & PRINT / PDF SUITE =================
function buildFinancialFilterSummaryText(recordsCount) {
  const parts = [];
  const q = (document.getElementById('finSearchInput')?.value || '').trim();
  const cat = (document.getElementById('finCategoryFilter')?.value || '').trim();
  if (cat) parts.push(`Category: ${cat}`);
  if (finStageFilter) parts.push(`Stage: ${finStageFilter.replace(/_/g, ' ').toUpperCase()}`);
  if (finAssessmentYearFilter) parts.push(`Y/A: ${finAssessmentYearFilter}`);
  if (q) parts.push(`Search: "${q}"`);
  if (!parts.length) return `All Financial Profiles (${recordsCount} entities)`;
  return `${parts.join(' • ')} (${recordsCount} entities)`;
}

async function exportFinancialFilesXlsx() {
  const records = getFilteredFinancialRecords();
  if (!records.length) {
    alert('No financial records in the current view to export.');
    return;
  }
  const filterSummary = buildFinancialFilterSummaryText(records.length);
  try {
    const res = await fetch('/api/financial-files/export-xlsx', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        recordIds: records.map(r => r.id),
        maskPasswords: finMaskPasswords,
        assessmentYear: finAssessmentYearFilter || '',
        filterSummary
      })
    });
    if (!res.ok) {
      throw new Error('Server returned ' + res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Spillburg_Financial_Tax_Register_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('Error exporting Excel (.xlsx): ' + err.message);
  }
}

function exportFinancialFilesCsv() {
  const records = getFilteredFinancialRecords();
  if (!records.length) {
    alert('No financial records in the current view to export.');
    return;
  }
  const filterSummary = buildFinancialFilterSummaryText(records.length);
  const rows = [];
  rows.push(["SPILLBURG HOLDINGS (PVT) LTD - CORPORATE TAX & FINANCIAL FILES REGISTER"]);
  rows.push([`Scope: ${filterSummary}`, `Generated: ${new Date().toLocaleString()}`, `Password Mode: ${finMaskPasswords ? 'Masked' : 'Full Credentials'}`]);
  rows.push([]);
  rows.push([
    "No.",
    "Entity / Client Name",
    "Category",
    "Registration No",
    "Date of Incorp",
    "Physical Archive (Cupboard / Box)",
    "Tax ID (TIN)",
    "Economic Code",
    "IRD Portal PIN",
    "IRD Password",
    "IRD Email",
    "SSID No",
    "SSID PIN",
    "Director Name",
    "Director Passport / NIC",
    "Phones",
    "Emails",
    "Assessment Year",
    "Compliance Stage",
    "Checklist Ready (X/7)",
    "1. Balance Sheet",
    "2. Profit & Loss (P&L)",
    "3. Quarterly Tax (QT)",
    "4. Cash Flow Statement",
    "5. Accounting Policies",
    "6. Taxation Computation",
    "7. Notes to Accounts",
    "Filing Status / Audit History",
    "General Notes",
    "Register Photo File"
  ]);

  records.forEach((r, idx) => {
    const chk = getFilingChecklist(r, finAssessmentYearFilter || null);
    const stats = getFilingChecklistStats(r, finAssessmentYearFilter || null);
    const archiveStr = getLinkedCustomerArchiveForFinancial(r).map(a => a.shortLabel).join(' | ');
    const irdPwd = finMaskPasswords && r.irdPassword ? '********' : (r.irdPassword || '');
    const ssidPin = finMaskPasswords && r.ssidPin ? '****' : (r.ssidPin || '');
    const fmtItem = (k) => {
      const it = (chk.items && chk.items[k]) ? chk.items[k] : {};
      const st = it.status || (it.checked ? 'Done' : 'Pending');
      return it.date ? `${st} (${it.date})` : st;
    };

    rows.push([
      idx + 1,
      r.entityName || '',
      r.category || 'Corporate',
      r.regNo || '',
      formatDisplayDate(r.dateOfIncorp) || '',
      archiveStr,
      r.tinNo || '',
      r.economicCode || '',
      r.irdPin || '',
      irdPwd,
      r.irdEmail || '',
      r.ssid || '',
      ssidPin,
      r.directorName || '',
      r.directorPassportOrId || '',
      r.phones || '',
      r.emails || '',
      chk.assessmentYear || '2024/2025',
      stats.stage || '',
      `${stats.completedCount}/${stats.total}`,
      fmtItem('balanceSheet'),
      fmtItem('pnl'),
      fmtItem('qt'),
      fmtItem('cashFlow'),
      fmtItem('policies'),
      fmtItem('taxation'),
      fmtItem('notesToAccount'),
      r.filingStatus || '',
      r.notes || '',
      r.photoFile || ''
    ]);
  });

  const csvContent = "\uFEFF" + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Spillburg_Financial_Tax_Register_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function printFinancialRegisterReport() {
  const records = getFilteredFinancialRecords();
  if (!records.length) {
    alert('No financial records in the current view to print.');
    return;
  }
  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the Print / Save as PDF view.');
    return;
  }

  const kpi = computeFinancialKpiMetrics(records, finAssessmentYearFilter || null);
  const filterSummary = buildFinancialFilterSummaryText(records.length);
  const generatedDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const generatedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const prepBy = currentUser ? `${currentUser.fullName || currentUser.username} (${(currentUser.title || currentUser.role || 'Officer').toUpperCase()})` : 'Administrator';

  const rowsHtml = records.map((r, idx) => {
    const chk = getFilingChecklist(r, finAssessmentYearFilter || null);
    const stats = getFilingChecklistStats(r, finAssessmentYearFilter || null);
    const archives = getLinkedCustomerArchiveForFinancial(r).map(a => a.shortLabel).join(', ');
    const pwdDisplay = r.irdPassword ? (finMaskPasswords ? '••••••••' : escapeHtml(r.irdPassword)) : '-';
    const ssidPinDisplay = r.ssidPin ? (finMaskPasswords ? '••••' : escapeHtml(r.ssidPin)) : '-';

    const stageBadgeCls = stats.stage === 'IRD Submitted' || stats.completedCount === 7
      ? 'background:#d1fae5;color:#065f46;border:1px solid #a7f3d0;'
      : (stats.completedCount > 0 ? 'background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe;' : 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;');

    return `
      <tr>
        <td style="text-align:center;font-family:monospace;font-weight:bold;">${idx + 1}</td>
        <td>
          <div style="font-weight:700;color:#0f172a;">${escapeHtml(r.entityName || 'Unnamed')}</div>
          <div style="font-size:8.5px;color:#475569;">
            ${r.regNo ? `Reg: <strong>${escapeHtml(r.regNo)}</strong> &bull; ` : ''}
            ${r.dateOfIncorp ? `Incorp: ${escapeHtml(formatDisplayDate(r.dateOfIncorp))} &bull; ` : ''}
            ${escapeHtml(r.category || 'Corporate')}
          </div>
          ${archives ? `<div style="font-size:8px;color:#047857;margin-top:2px;"><strong>Archive:</strong> ${escapeHtml(archives)}</div>` : ''}
        </td>
        <td>
          <div style="font-family:monospace;font-weight:700;font-size:10px;color:#0f172a;">${escapeHtml(r.tinNo || '-')}</div>
          ${r.economicCode ? `<div style="font-size:8px;color:#64748b;font-family:monospace;">Econ: ${escapeHtml(r.economicCode)}</div>` : ''}
        </td>
        <td style="font-family:monospace;font-size:9px;">
          <div><strong>PIN:</strong> ${escapeHtml(r.irdPin || '-')}</div>
          <div class="pwd-cell" data-raw="${escapeHtml(r.irdPassword || '-')}" data-masked="${r.irdPassword ? '••••••••' : '-'}"><strong>Pwd:</strong> <span class="pwd-val">${pwdDisplay}</span></div>
          ${r.irdEmail ? `<div style="font-size:8px;color:#64748b;word-break:break-all;">${escapeHtml(r.irdEmail)}</div>` : ''}
        </td>
        <td style="font-family:monospace;font-size:9px;">
          <div><strong>SSID:</strong> ${escapeHtml(r.ssid || '-')}</div>
          <div class="pwd-cell" data-raw="${escapeHtml(r.ssidPin || '-')}" data-masked="${r.ssidPin ? '••••' : '-'}"><strong>PIN:</strong> <span class="pwd-val">${ssidPinDisplay}</span></div>
        </td>
        <td>
          <div style="font-weight:600;color:#1e293b;">${escapeHtml(r.directorName || '-')}</div>
          ${r.directorPassportOrId ? `<div style="font-family:monospace;font-size:8.5px;color:#475569;">ID: ${escapeHtml(r.directorPassportOrId)}</div>` : ''}
          ${r.phones ? `<div style="font-size:8px;color:#64748b;">Tel: ${escapeHtml(r.phones)}</div>` : ''}
        </td>
        <td>
          <div style="margin-bottom:3px;">
            <span style="display:inline-block;padding:1.5px 6px;border-radius:4px;font-size:8px;font-weight:700;${stageBadgeCls}">
              ${escapeHtml(stats.stage)} (${stats.completedCount}/7)
            </span>
            <span style="font-size:8px;color:#64748b;font-family:monospace;margin-left:3px;">Y/A ${escapeHtml(chk.assessmentYear || '2024/2025')}</span>
          </div>
          <div style="font-size:8.5px;color:#334155;line-height:1.35;">${escapeHtml(r.filingStatus || r.notes || '-')}</div>
        </td>
      </tr>
    `;
  }).join('');

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Spillburg Financial & Tax Register Report - ${generatedDate}</title>
      <style>
        @page {
          size: A4 landscape;
          margin: 10mm 12mm;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
          color: #0f172a;
          background: #ffffff;
          font-size: 9.5px;
          line-height: 1.35;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .no-print-bar {
          position: sticky;
          top: 0;
          z-index: 100;
          background: #0f172a;
          color: #fff;
          padding: 10px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        }
        @media print {
          .no-print-bar { display: none !important; }
        }
        .page-wrap {
          max-width: 1080px;
          margin: 0 auto;
          padding: 12px 0;
        }
        .hdr-table {
          width: 100%;
          border-bottom: 2px solid #059669;
          padding-bottom: 8px;
          margin-bottom: 10px;
        }
        .kpi-row {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 8px;
          margin-bottom: 12px;
        }
        .kpi-box {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 6px 10px;
        }
        .kpi-lbl { font-size: 8px; text-transform: uppercase; font-weight: 700; color: #475569; }
        .kpi-val { font-size: 14px; font-weight: 700; color: #0f172a; margin-top: 1px; }
        table.reg-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 9px;
        }
        table.reg-table th {
          background: #f1f5f9;
          color: #1e293b;
          font-weight: 700;
          text-align: left;
          padding: 6px 7px;
          border: 1px solid #cbd5e1;
          text-transform: uppercase;
          font-size: 8px;
          letter-spacing: 0.3px;
        }
        table.reg-table td {
          padding: 5px 7px;
          border: 1px solid #e2e8f0;
          vertical-align: top;
        }
        table.reg-table tr:nth-child(even) td { background: #f8fafc; }
        tr { page-break-inside: avoid; }
        .sign-grid {
          margin-top: 20px;
          padding-top: 12px;
          border-top: 1px solid #cbd5e1;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 40px;
          page-break-inside: avoid;
        }
      </style>
    </head>
    <body>
      <div class="no-print-bar">
        <div>
          <strong style="font-size:13px;">Spillburg Holdings — Financial & Tax Register (Print / Save as PDF)</strong>
          <span style="font-size:11px;color:#94a3b8;margin-left:10px;">Tip: Choose "Save as PDF" in the Destination dropdown to save a PDF copy.</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <label style="display:flex;align-items:center;gap:5px;font-size:11px;cursor:pointer;background:#1e293b;padding:5px 10px;border-radius:6px;border:1px solid #334155;">
            <input type="checkbox" id="printMaskToggle" ${finMaskPasswords ? 'checked' : ''} onchange="togglePrintPasswords(this.checked)">
            <span>Mask IRD/SSID Passwords</span>
          </label>
          <button onclick="window.print()" style="background:#059669;color:#fff;border:none;padding:6px 14px;border-radius:6px;font-weight:700;font-size:12px;cursor:pointer;">Print / Save as PDF</button>
          <button onclick="window.close()" style="background:#475569;color:#fff;border:none;padding:6px 12px;border-radius:6px;font-size:12px;cursor:pointer;">Close</button>
        </div>
      </div>

      <div class="page-wrap">
        <table class="hdr-table">
          <tr>
            <td style="width:50px;"><img src="/public/logo.png" style="height:42px;object-fit:contain;" alt="Logo"></td>
            <td>
              <div style="font-size:15px;font-weight:700;color:#0f172a;letter-spacing:0.4px;">SPILLBURG HOLDINGS (PVT) LTD</div>
              <div style="font-size:9.5px;font-weight:700;color:#059669;text-transform:uppercase;letter-spacing:0.8px;">Corporate Tax, IRD RAMIS & Statutory Audit Compliance Register</div>
              <div style="font-size:8.5px;color:#64748b;margin-top:1px;">Scope: ${escapeHtml(filterSummary)}</div>
            </td>
            <td style="text-align:right;font-size:8.5px;color:#475569;">
              <div><strong>Generated:</strong> ${generatedDate} ${generatedTime}</div>
              <div><strong>Prepared By:</strong> ${escapeHtml(prepBy)}</div>
              <div><strong>Office:</strong> Office 14, Cinnamon Lakeside, Colombo 02</div>
            </td>
          </tr>
        </table>

        <div class="kpi-row">
          <div class="kpi-box">
            <div class="kpi-lbl">Total Entities in Report</div>
            <div class="kpi-val">${kpi.total}</div>
          </div>
          <div class="kpi-box" style="background:#ecfdf5;border-color:#6ee7b7;">
            <div class="kpi-lbl" style="color:#047857;">IRD Submitted / 7/7 Ready</div>
            <div class="kpi-val" style="color:#065f46;">${kpi.irdSubmitted}</div>
          </div>
          <div class="kpi-box" style="background:#eff6ff;border-color:#93c5fd;">
            <div class="kpi-lbl" style="color:#1d4ed8;">Audit / Tax In Progress</div>
            <div class="kpi-val" style="color:#1e40af;">${kpi.inProgress}</div>
          </div>
          <div class="kpi-box" style="background:#fffbeb;border-color:#fde68a;">
            <div class="kpi-lbl" style="color:#b45309;">Pending Action (0/7)</div>
            <div class="kpi-val" style="color:#92400e;">${kpi.pending}</div>
          </div>
          <div class="kpi-box" style="background:#fff1f2;border-color:#fecdd3;">
            <div class="kpi-lbl" style="color:#be123c;">Missing TIN / IRD PIN</div>
            <div class="kpi-val" style="color:#9f1239;">${kpi.missingCreds}</div>
          </div>
        </div>

        <table class="reg-table">
          <thead>
            <tr>
              <th style="width:28px;text-align:center;">#</th>
              <th style="width:22%;">Entity / Reg No & Archive</th>
              <th style="width:11%;">Tax ID (TIN)</th>
              <th style="width:15%;">IRD RAMIS Credentials</th>
              <th style="width:11%;">SSID / PIN</th>
              <th style="width:15%;">Director & Contact</th>
              <th style="width:24%;">Statutory Compliance & Filing Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="sign-grid">
          <div>
            <div style="font-size:8.5px;color:#64748b;text-transform:uppercase;">Compiled & Verified By (Accounts & Tax Division):</div>
            <div style="font-weight:700;margin-top:3px;">${escapeHtml(prepBy)}</div>
            <div style="margin-top:24px;border-top:1px dotted #94a3b8;padding-top:3px;font-size:8.5px;color:#475569;">Accountant / Tax Officer Signature & Date</div>
          </div>
          <div>
            <div style="font-size:8.5px;color:#64748b;text-transform:uppercase;">Approved By (Executive Management):</div>
            <div style="font-weight:700;margin-top:3px;">Director — Spillburg Holdings (Pvt) Ltd</div>
            <div style="margin-top:24px;border-top:1px dotted #94a3b8;padding-top:3px;font-size:8.5px;color:#475569;">Authorized Signatory & Corporate Seal</div>
          </div>
        </div>
      </div>

      <script>
        function togglePrintPasswords(masked) {
          document.querySelectorAll('.pwd-cell').forEach(function(cell) {
            var valSpan = cell.querySelector('.pwd-val');
            if (valSpan) {
              valSpan.textContent = masked ? cell.getAttribute('data-masked') : cell.getAttribute('data-raw');
            }
          });
        }
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

function printSingleFinancialEntityDossier(recordId, yearOverride) {
  const r = financialRecords.find(x => String(x.id) === String(recordId));
  if (!r) {
    alert('Financial entity profile not found.');
    return;
  }

  const targetYear = yearOverride || document.getElementById('chkAssessmentYear')?.value || finAssessmentYearFilter || null;
  const chk = getFilingChecklist(r, targetYear);
  const stats = getFilingChecklistStats(r, targetYear);
  const archives = getLinkedCustomerArchiveForFinancial(r).map(a => `${a.cupboard} -> ${a.boxNo} (${a.isOrig ? 'Original' : 'Copy'})`).join(' | ') || 'Not Linked in Customer Archive';

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to print or save the Client Tax Dossier as PDF.');
    return;
  }

  const generatedDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const prepBy = currentUser ? `${currentUser.fullName || currentUser.username}` : 'Spillburg Tax & Audit Team';
  const irdPwdDisp = r.irdPassword ? (finMaskPasswords ? '••••••••' : escapeHtml(r.irdPassword)) : 'Not Recorded';
  const ssidPinDisp = r.ssidPin ? (finMaskPasswords ? '••••' : escapeHtml(r.ssidPin)) : 'Not Recorded';

  const checklistRowsHtml = FILING_CHECKLIST_ITEMS.map((it, idx) => {
    const itemData = (chk.items && chk.items[it.key]) ? chk.items[it.key] : { checked: false, status: 'Pending', date: '', notes: '' };
    const isDone = Boolean(itemData.checked || itemData.status === 'Done');
    return `
      <tr>
        <td style="text-align:center;font-weight:700;">${idx + 1}</td>
        <td>
          <strong>${escapeHtml(it.label)}</strong>
          <div style="font-size:8.5px;color:#64748b;">${escapeHtml(it.subtitle)}</div>
        </td>
        <td style="text-align:center;">
          <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-weight:700;font-size:8.5px;${isDone ? 'background:#d1fae5;color:#065f46;border:1px solid #a7f3d0;' : 'background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;'}">
            ${isDone ? '✓ ' : ''}${escapeHtml(itemData.status || (isDone ? 'Done' : 'Pending'))}
          </span>
        </td>
        <td style="font-family:monospace;text-align:center;">${escapeHtml(formatDisplayDate(itemData.date) || '-')}</td>
        <td>${escapeHtml(itemData.notes || '-')}</td>
      </tr>
    `;
  }).join('');

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Tax & Statutory Compliance Dossier - ${escapeHtml(r.entityName || 'Entity')}</title>
      <style>
        @page { size: A4 portrait; margin: 12mm 14mm; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
          color: #0f172a;
          background: #fff;
          font-size: 10px;
          line-height: 1.4;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .no-print-bar {
          background: #0f172a;
          color: #fff;
          padding: 10px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        @media print { .no-print-bar { display: none !important; } }
        .dossier { max-width: 780px; margin: 0 auto; padding: 10px 0; }
        .sec-title {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: #065f46;
          border-left: 3px solid #059669;
          padding-left: 7px;
          margin: 12px 0 6px 0;
          letter-spacing: 0.4px;
        }
        .info-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 10px 12px;
        }
        .info-row { display: flex; justify-content: space-between; border-bottom: 1px dashed #e2e8f0; padding-bottom: 3px; }
        .info-lbl { color: #64748b; font-weight: 600; }
        .info-val { color: #0f172a; font-weight: 700; font-family: monospace; }
        .stage-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        .stage-card {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 7px 9px;
          background: #f8fafc;
        }
        .stage-card.done { background: #ecfdf5; border-color: #6ee7b7; }
        table.chk-table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
        table.chk-table th {
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          padding: 6px 8px;
          text-align: left;
          font-size: 8.5px;
          text-transform: uppercase;
        }
        table.chk-table td { border: 1px solid #e2e8f0; padding: 5px 8px; }
      </style>
    </head>
    <body>
      <div class="no-print-bar">
        <div>
          <strong>Client Tax & Statutory Compliance Dossier — ${escapeHtml(r.entityName || '')}</strong>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <label style="display:flex;align-items:center;gap:5px;font-size:11px;cursor:pointer;background:#1e293b;padding:4px 10px;border-radius:6px;">
            <input type="checkbox" ${finMaskPasswords ? 'checked' : ''} onchange="document.querySelectorAll('.pwd-span').forEach(el => el.textContent = this.checked ? el.dataset.masked : el.dataset.raw)">
            <span>Mask Passwords</span>
          </label>
          <button onclick="window.print()" style="background:#059669;color:#fff;border:none;padding:6px 14px;border-radius:6px;font-weight:700;cursor:pointer;">Print / Save as PDF</button>
          <button onclick="window.close()" style="background:#475569;color:#fff;border:none;padding:6px 12px;border-radius:6px;cursor:pointer;">Close</button>
        </div>
      </div>

      <div class="dossier">
        <table style="width:100%;border-bottom:2px solid #059669;padding-bottom:8px;margin-bottom:10px;">
          <tr>
            <td style="width:52px;"><img src="/public/logo.png" style="height:44px;object-fit:contain;" alt="Logo"></td>
            <td>
              <div style="font-size:15px;font-weight:700;">SPILLBURG HOLDINGS (PVT) LTD</div>
              <div style="font-size:9.5px;font-weight:700;color:#059669;text-transform:uppercase;letter-spacing:0.6px;">Client Tax & Statutory Audit Compliance Dossier</div>
            </td>
            <td style="text-align:right;font-size:9px;color:#475569;">
              <div><strong>Assessment Year:</strong> ${escapeHtml(chk.assessmentYear || '2024/2025')}</div>
              <div><strong>Date Printed:</strong> ${generatedDate}</div>
              <div><strong>Checklist Readiness:</strong> ${stats.completedCount}/7 (${stats.percent}%)</div>
            </td>
          </tr>
        </table>

        <!-- Entity Banner -->
        <div style="background:#0f172a;color:#fff;padding:10px 14px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <div>
            <div style="font-size:14px;font-weight:700;">${escapeHtml(r.entityName || 'Unnamed Entity')}</div>
            <div style="font-size:9.5px;color:#cbd5e1;margin-top:2px;">
              Category: <strong>${escapeHtml(r.category || 'Corporate')}</strong> &bull;
              Reg No: <strong>${escapeHtml(r.regNo || 'N/A')}</strong> &bull;
              Incorp Date: <strong>${escapeHtml(formatDisplayDate(r.dateOfIncorp) || 'N/A')}</strong>
            </div>
            <div style="font-size:9px;color:#6ee7b7;margin-top:2px;">Physical File Archive: ${escapeHtml(archives)}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:9px;text-transform:uppercase;color:#94a3b8;">Current Pipeline Stage</div>
            <div style="font-size:12px;font-weight:700;color:#34d399;margin-top:2px;">${escapeHtml(stats.stage)}</div>
          </div>
        </div>

        <div class="sec-title">1. IRD RAMIS, Tax Identification & Director Credentials</div>
        <div class="info-grid">
          <div class="info-row"><span class="info-lbl">Taxpayer Identification (TIN):</span><span class="info-val">${escapeHtml(r.tinNo || 'Not Assigned')}</span></div>
          <div class="info-row"><span class="info-lbl">Economic Activity Code:</span><span class="info-val">${escapeHtml(r.economicCode || 'N/A')}</span></div>
          <div class="info-row"><span class="info-lbl">IRD RAMIS Portal PIN:</span><span class="info-val">${escapeHtml(r.irdPin || 'Not Recorded')}</span></div>
          <div class="info-row"><span class="info-lbl">IRD RAMIS Password:</span><span class="info-val pwd-span" data-raw="${escapeHtml(r.irdPassword || 'Not Recorded')}" data-masked="${r.irdPassword ? '••••••••' : 'Not Recorded'}">${irdPwdDisp}</span></div>
          <div class="info-row"><span class="info-lbl">SSID Number:</span><span class="info-val">${escapeHtml(r.ssid || 'N/A')}</span></div>
          <div class="info-row"><span class="info-lbl">SSID PIN:</span><span class="info-val pwd-span" data-raw="${escapeHtml(r.ssidPin || 'Not Recorded')}" data-masked="${r.ssidPin ? '••••' : 'Not Recorded'}">${ssidPinDisp}</span></div>
          <div class="info-row"><span class="info-lbl">Director / Principal:</span><span class="info-val" style="font-family:Arial,sans-serif;">${escapeHtml(r.directorName || 'N/A')}</span></div>
          <div class="info-row"><span class="info-lbl">Passport / NIC No:</span><span class="info-val">${escapeHtml(r.directorPassportOrId || 'N/A')}</span></div>
          <div class="info-row"><span class="info-lbl">IRD / Contact Email:</span><span class="info-val" style="font-size:8.5px;">${escapeHtml(r.irdEmail || r.emails || 'N/A')}</span></div>
          <div class="info-row"><span class="info-lbl">Contact Phones:</span><span class="info-val">${escapeHtml(r.phones || 'N/A')}</span></div>
        </div>

        <div class="sec-title">2. 4-Stage Statutory Compliance Workflow (${escapeHtml(chk.assessmentYear || '2024/2025')})</div>
        <div class="stage-grid">
          <div class="stage-card ${chk.stages?.draftAccounts?.status === 'Completed' ? 'done' : ''}">
            <div style="font-size:8px;color:#64748b;font-weight:700;text-transform:uppercase;">Stage 1 • Draft Accounts</div>
            <div style="font-weight:700;font-size:10.5px;margin-top:2px;">${escapeHtml(chk.stages?.draftAccounts?.status || 'Pending')}</div>
            <div style="font-size:8.5px;color:#475569;margin-top:2px;">Date: ${escapeHtml(formatDisplayDate(chk.stages?.draftAccounts?.date) || '-')}</div>
            <div style="font-size:8px;color:#64748b;">${escapeHtml(chk.stages?.draftAccounts?.notes || '')}</div>
          </div>
          <div class="stage-card ${chk.stages?.audit?.status === 'Completed' ? 'done' : ''}">
            <div style="font-size:8px;color:#64748b;font-weight:700;text-transform:uppercase;">Stage 2 • Audit Process</div>
            <div style="font-weight:700;font-size:10.5px;margin-top:2px;">${escapeHtml(chk.stages?.audit?.status || 'Pending')}</div>
            <div style="font-size:8.5px;color:#475569;margin-top:2px;">Signed: ${escapeHtml(formatDisplayDate(chk.stages?.audit?.date) || '-')}</div>
            <div style="font-size:8px;color:#64748b;">Auditor: ${escapeHtml(chk.stages?.audit?.auditor || '-')}</div>
          </div>
          <div class="stage-card ${chk.stages?.taxation?.status === 'Completed' ? 'done' : ''}">
            <div style="font-size:8px;color:#64748b;font-weight:700;text-transform:uppercase;">Stage 3 • Taxation</div>
            <div style="font-weight:700;font-size:10.5px;margin-top:2px;">${escapeHtml(chk.stages?.taxation?.status || 'Pending')}</div>
            <div style="font-size:8.5px;color:#475569;margin-top:2px;">Date: ${escapeHtml(formatDisplayDate(chk.stages?.taxation?.date) || '-')}</div>
            <div style="font-size:8px;color:#64748b;">Type: ${escapeHtml(chk.stages?.taxation?.taxType || 'CIT / ITR')}</div>
          </div>
          <div class="stage-card ${['Completed', 'Acknowledged'].includes(chk.stages?.irdSubmission?.status) ? 'done' : ''}">
            <div style="font-size:8px;color:#64748b;font-weight:700;text-transform:uppercase;">Stage 4 • IRD Submission</div>
            <div style="font-weight:700;font-size:10.5px;margin-top:2px;">${escapeHtml(chk.stages?.irdSubmission?.status || 'Pending')}</div>
            <div style="font-size:8.5px;color:#475569;margin-top:2px;">Filed: ${escapeHtml(formatDisplayDate(chk.stages?.irdSubmission?.date) || '-')}</div>
            <div style="font-size:8px;color:#64748b;">Ref: ${escapeHtml(chk.stages?.irdSubmission?.refNo || '-')}</div>
          </div>
        </div>

        <div class="sec-title">3. Statutory Financial Deliverables Checklist (7 Core Components)</div>
        <table class="chk-table">
          <thead>
            <tr>
              <th style="width:30px;text-align:center;">#</th>
              <th style="width:36%;">Statutory Deliverable</th>
              <th style="width:16%;text-align:center;">Status</th>
              <th style="width:15%;text-align:center;">Date</th>
              <th style="width:28%;">Reference / Audit Notes</th>
            </tr>
          </thead>
          <tbody>
            ${checklistRowsHtml}
          </tbody>
        </table>

        <div class="sec-title">4. Filing Status Log & Compliance Notes</div>
        <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;background:#f8fafc;min-height:44px;">
          <div><strong>Filing History:</strong> ${escapeHtml(r.filingStatus || 'No filing history recorded.')}</div>
          ${r.notes ? `<div style="margin-top:4px;color:#475569;"><strong>Register Notes:</strong> ${escapeHtml(r.notes)}</div>` : ''}
          ${chk.customNotes ? `<div style="margin-top:4px;color:#475569;"><strong>Internal Compliance Notes:</strong> ${escapeHtml(chk.customNotes)}</div>` : ''}
        </div>

        <div style="margin-top:24px;padding-top:10px;border-top:1px solid #cbd5e1;display:grid;grid-template-columns:1fr 1fr;gap:40px;font-size:9px;">
          <div>
            <div style="color:#64748b;text-transform:uppercase;font-size:8px;">Prepared By:</div>
            <div style="font-weight:700;margin-top:2px;">${escapeHtml(prepBy)}</div>
            <div style="margin-top:22px;border-top:1px dotted #94a3b8;padding-top:3px;">Tax / Accounts Officer Signature & Date</div>
          </div>
          <div>
            <div style="color:#64748b;text-transform:uppercase;font-size:8px;">Reviewed & Approved By:</div>
            <div style="font-weight:700;margin-top:2px;">Director / Partner — Spillburg Holdings (Pvt) Ltd</div>
            <div style="margin-top:22px;border-top:1px dotted #94a3b8;padding-top:3px;">Authorized Signature & Stamp</div>
          </div>
        </div>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}


// Lightbox for Photos (with Token Query and Graceful Fallback)
function openPhotoLightbox(photoFile, caption) {
  const modal = document.getElementById('photoLightbox');
  const img = document.getElementById('lightboxImg');
  const cap = document.getElementById('lightboxCaption');

  const tokenParam = authToken ? `?token=${encodeURIComponent(authToken)}` : '';
  img.src = `/api/financial-files/photos/${encodeURIComponent(photoFile)}${tokenParam}`;
  img.alt = caption || 'Physical Register Notebook Page';
  img.onerror = function () {
    this.onerror = null;
    cap.innerHTML = `
      <div class="text-red-400 font-semibold">Could not load photo: ${photoFile}</div>
      <div class="text-slate-400 text-[11px] mt-1">Please verify the image exists in financial_files_db/</div>
    `;
  };
  cap.innerHTML = `
    <span class="font-semibold text-white">Physical Register Notebook Capture &mdash; ${caption}</span>
    <span class="text-slate-400 font-mono text-[11px] block mt-0.5">${photoFile}</span>
  `;
  modal.classList.remove('hidden');
  hideStickyScrollbar();
  if (window.lucide) lucide.createIcons();
}

function closePhotoLightbox() {
  const modal = document.getElementById('photoLightbox');
  modal.classList.add('hidden');
  scheduleStickyScrollbarUpdate();
}

// ================= 5. ACCESS CONTROL CENTER (LIGHT THEME) =================
// ================= 5. ACCESS CONTROL CENTER (LIGHT THEME) =================
async function renderAccessControl(container) {
  if (!isAdmin()) {
    container.innerHTML = `
      <div class="p-12 text-center bg-white rounded-2xl border border-red-200 space-y-3 shadow-sm fade-in">
        <i data-lucide="shield-alert" class="w-12 h-12 mx-auto text-red-500"></i>
        <h2 class="text-lg font-bold text-slate-900">Restricted Administrator Area</h2>
        <p class="text-xs text-slate-500 max-w-md mx-auto">Only users with Administrator or Director privileges can modify user credentials and permissions.</p>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  try {
    const res = await fetch('/api/users', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    usersList = data.users || [];
  } catch (e) {
    usersList = [];
  }

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="font-display font-bold text-xl text-slate-900">Access Control & Staff Directory</h2>
            <span class="text-xs font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
              Admin Exclusive
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-1">
            Grant or take access, assign granular module permissions (Editor vs. Viewer), and manage staff accounts (${usersList.length} accounts).
          </p>
        </div>

        <button onclick="openAddUserModal()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-sm transition flex items-center gap-1.5">
          <i data-lucide="user-plus" class="w-4 h-4"></i> Create User Account
        </button>
      </div>

      <!-- Search & Filters -->
      <div class="flex flex-col sm:flex-row items-center gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div class="relative flex-1 w-full">
          <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-2.5"></i>
          <input type="text" id="userSearchInput" oninput="handleUsersFilter()" placeholder="Search staff by name, username, designation, email..." class="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500">
        </div>
        <select id="userRoleFilter" onchange="handleUsersFilter()" class="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none w-full sm:w-auto">
          <option value="">All Roles</option>
          <option value="admin">Administrator</option>
          <option value="director">Director</option>
          <option value="staff">Staff Member</option>
        </select>
        <div class="text-[11px] text-slate-400 hidden lg:block shrink-0">
          Click any column to sort (&Delta;/&nabla;)
        </div>
      </div>

      <!-- Users Table Container -->
      <div id="usersTableContainer">
        ${renderUsersTable(getFilteredUsers())}
      </div>

      <!-- Data Persistence & Cloud Deployment Safeguards Card -->
      <div class="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
              <i data-lucide="hard-drive-download" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="font-display font-bold text-sm text-slate-900">Data Persistence & Deployment Safeguards</h3>
              <p class="text-[11px] text-slate-500">Protect user passwords, operations tasks, and payroll records across cloud rebuilds and git updates.</p>
            </div>
          </div>
          <div id="persistenceStatusBadge" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 self-start sm:self-auto">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Live Data Sync: Active</span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <div class="text-[10px] uppercase font-bold text-slate-400 tracking-wider">1-Click Full Backup</div>
              <div class="text-xs font-semibold text-slate-700 mt-1">Download System Snapshot</div>
              <p class="text-[11px] text-slate-500 mt-1">Exports all 9 user accounts, changed passwords, 38+ operations tasks, and statutory payroll sheets into a single JSON file.</p>
            </div>
            <button onclick="downloadSystemBackup()" class="mt-3 w-full py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-xs rounded-lg shadow-sm transition flex items-center justify-center gap-1.5">
              <i data-lucide="download" class="w-3.5 h-3.5 text-emerald-600"></i> Download Backup (.json)
            </button>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <div class="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Instant Restoration</div>
              <div class="text-xs font-semibold text-slate-700 mt-1">Restore from Backup</div>
              <p class="text-[11px] text-slate-500 mt-1">Instantly applies your saved backup. Automatically creates a safety rollback snapshot before overwriting.</p>
            </div>
            <label class="mt-3 w-full py-2 px-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs rounded-lg shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer">
              <i data-lucide="upload" class="w-3.5 h-3.5"></i> Restore Backup File
              <input type="file" id="systemRestoreFileInput" accept=".json" class="hidden" onchange="handleSystemRestoreFile(event)">
            </label>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <div class="text-[10px] uppercase font-bold text-emerald-600 tracking-wider flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Real-Time Auto-Save</div>
              <div class="text-xs font-semibold text-slate-700 mt-1">Automatic Cloud Sync</div>
              <p class="text-[11px] text-slate-500 mt-1">Every edit by any user is automatically saved to disk and pushed to GitHub in the background. Users never need to manually backup.</p>
            </div>
            <button id="gitSyncBtn" onclick="triggerManualGitSync()" class="mt-3 w-full py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-xs rounded-lg shadow-sm transition flex items-center justify-center gap-1.5">
              <i data-lucide="cloud-upload" class="w-3.5 h-3.5 text-blue-600"></i> Force Sync to GitHub
            </button>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <div class="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Deployment Shield</div>
              <div class="text-xs font-semibold text-slate-700 mt-1">Cloud Sync Guide</div>
              <p class="text-[11px] text-slate-500 mt-1">How Render free-tier auto-boot sync and GitHub API integration keep portal data permanent across all container cycles.</p>
            </div>
            <button onclick="showPersistenceGuideModal()" class="mt-3 w-full py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-xs rounded-lg shadow-sm transition flex items-center justify-center gap-1.5">
              <i data-lucide="info" class="w-3.5 h-3.5 text-blue-600"></i> View Setup Guide
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  if (window.lucide) lucide.createIcons();
}

function getFilteredUsers() {
  const q = (document.getElementById('userSearchInput')?.value || '').toLowerCase();
  const role = (document.getElementById('userRoleFilter')?.value || '').toLowerCase();

  let filtered = usersList.filter(u => {
    const matchQ = !q ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.title || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q);
    const matchRole = !role || (u.role || '').toLowerCase() === role;
    return matchQ && matchRole;
  });

  const sortCol = tableSortState.users.col;
  const sortAsc = tableSortState.users.asc;
  return sortGenericRecords(filtered, sortCol, sortAsc);
}

function handleUsersFilter() {
  const filtered = getFilteredUsers();
  const container = document.getElementById('usersTableContainer');
  if (container) {
    container.innerHTML = renderUsersTable(filtered);
    if (window.lucide) lucide.createIcons();
  }
}

function renderUsersTable(users) {
  if (!users.length) {
    return `
      <div class="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 space-y-2 shadow-sm">
        <i data-lucide="users" class="w-10 h-10 mx-auto text-slate-300"></i>
        <div class="text-sm font-semibold text-slate-700">No user accounts found</div>
      </div>
    `;
  }

  return `
    <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="overflow-x-auto sticky-scrollable-table" data-sticky-scroll="true">
        <table class="w-full text-left text-xs whitespace-nowrap">
          <thead class="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
            <tr>
              <th onclick="handleSort('users', 'fullName')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition min-w-[200px]">
                User &amp; Username ${getSortHeaderIcon('users', 'fullName')}
              </th>
              <th onclick="handleSort('users', 'role')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Role ${getSortHeaderIcon('users', 'role')}
              </th>
              <th onclick="handleSort('users', 'title')" class="py-3 px-3.5 cursor-pointer select-none hover:bg-slate-100 transition">
                Designation ${getSortHeaderIcon('users', 'title')}
              </th>
              <th class="py-3 px-3.5">Operations</th>
              <th class="py-3 px-3.5">Customer DB</th>
              <th class="py-3 px-3.5">Financial DB</th>
              <th class="py-3 px-3.5">Payroll</th>
              <th class="py-3 px-3.5">User Mgmt</th>
              <th class="py-3 px-3.5">SpillburgAI</th>
              <th class="py-3 px-3.5 text-right sticky right-0 bg-slate-50 min-w-[140px]">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${users.map(u => {
    const isSelf = currentUser && u.id === currentUser.id;
    const isRootAdmin = u.username === 'admin';
    return `
                <tr class="hover:bg-slate-50/80 transition">
                  <td class="py-3 px-3.5">
                    <div class="font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>${u.fullName || u.username}</span>
                      ${isSelf ? '<span class="text-[9px] px-1 py-0.2 bg-emerald-100 text-emerald-800 rounded font-semibold">You</span>' : ''}
                    </div>
                    <div class="text-[11px] text-slate-500 font-mono">@${u.username} &middot; <span class="text-slate-400">${u.email || 'No email'}</span>${u.createdAt ? ` &middot; <span class="text-slate-400">Joined ${formatDisplayDate(u.createdAt)}</span>` : ''}</div>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.role === 'director' ? 'bg-amber-50 text-amber-800 border border-amber-200' : (u.role === 'admin' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-indigo-50 text-indigo-800 border border-indigo-200')}">
                      ${u.role}
                    </span>
                  </td>
                  <td class="py-3 px-3.5 text-slate-600 font-medium">${u.title || 'Staff Member'}</td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${['editor', 'full'].includes(u.permissions?.operations) || ['director', 'admin'].includes(u.role) ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}">
                      ${['director', 'admin'].includes(u.role) ? 'Full' : (u.permissions?.operations || 'none')}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${['editor', 'full'].includes(u.permissions?.customer_files) || ['director', 'admin'].includes(u.role) ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}">
                      ${['director', 'admin'].includes(u.role) ? 'Full' : (u.permissions?.customer_files || 'none')}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${['editor', 'full'].includes(u.permissions?.financial_files) || ['director', 'admin'].includes(u.role) ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}">
                      ${['director', 'admin'].includes(u.role) ? 'Full' : (u.permissions?.financial_files || 'none')}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${['editor', 'full'].includes(u.permissions?.payroll) || ['director', 'admin'].includes(u.role) ? 'bg-teal-50 text-teal-700 border border-teal-200' : (u.permissions?.payroll === 'viewer' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-rose-50 text-rose-700 border border-rose-200')}">
                      ${['director', 'admin'].includes(u.role) ? 'Full' : (u.permissions?.payroll || 'none')}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${u.permissions?.user_management === 'full' || ['director', 'admin'].includes(u.role) ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-slate-100 text-slate-500'}">
                      ${['director', 'admin'].includes(u.role) ? 'Full' : (u.permissions?.user_management || 'none')}
                    </span>
                  </td>
                  <td class="py-3 px-3.5">
                    <button type="button" onclick="toggleUserSpillburgAiAccess('${u.id}')" title="Click to toggle SpillburgAI access (Allow / Disallow)" class="px-2.5 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${!['none', 'disallowed'].includes((u.permissions?.spillburg_ai || 'allowed').toLowerCase()) ? 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100' : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'}">
                      ${!['none', 'disallowed'].includes((u.permissions?.spillburg_ai || 'allowed').toLowerCase()) ? '✓ Allowed' : '✕ Disallowed'}
                    </button>
                  </td>
                  <td class="hidden"><span>
                    </span>
                  </td>
                  <td class="py-3 px-3.5 text-right sticky right-0 bg-white/95 backdrop-blur-xs min-w-[140px] whitespace-nowrap">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <button onclick="openEditUserModal('${u.id}')" title="Edit Permissions & Details" class="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800 border border-blue-200 shadow-2xs transition">
                        <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                        <span>Edit</span>
                      </button>
                      ${!isSelf && !isRootAdmin ? `
                        <button onclick="deleteUserAccount('${u.id}')" title="Revoke User Access" class="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800 border border-red-200 shadow-2xs transition">
                          <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                          <span>Revoke</span>
                        </button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
  }).join('')}
          </tbody>
        </table>
      </div>
      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-slate-500 text-[11px] flex items-center justify-between">
        <span>Showing ${users.length} of ${usersList.length} accounts</span>
        <span class="font-mono">Sorted by: ${tableSortState.users.col} (${tableSortState.users.asc ? 'Ascending' : 'Descending'})</span>
      </div>
    </div>
  `;
}


// ================= 6. AUTOMATED PAYROLL & REMITTANCE SYSTEM =================

// Currency & Text Formatters
function formatGBP(val) {
  return '£ ' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLKR(val) {
  return Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLKRCurrency(val) {
  return 'LKR ' + formatLKR(val);
}

function numberToWordsRupees(num) {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Rupees Zero Only';

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertHundreds(val) {
    let str = '';
    if (val >= 100) {
      str += ones[Math.floor(val / 100)] + ' Hundred ';
      val %= 100;
    }
    if (val >= 20) {
      str += tens[Math.floor(val / 10)] + ' ';
      val %= 10;
    }
    if (val > 0) {
      str += ones[val] + ' ';
    }
    return str.trim();
  }

  let words = '';
  let rem = n;

  if (rem >= 1000000000) {
    words += convertHundreds(Math.floor(rem / 1000000000)) + ' Billion ';
    rem %= 1000000000;
  }
  if (rem >= 1000000) {
    words += convertHundreds(Math.floor(rem / 1000000)) + ' Million ';
    rem %= 1000000;
  }
  if (rem >= 1000) {
    words += convertHundreds(Math.floor(rem / 1000)) + ' Thousand ';
    rem %= 1000;
  }
  if (rem > 0) {
    words += convertHundreds(rem) + ' ';
  }

  return 'Rupees ' + words.trim() + ' Only';
}


// ================= MODAL CONTROLS & CRUD OPERATIONS =================
function closeModal() {
  if (_pendingCompleteStatusCtx) {
    revertPendingCompleteStatusSelect();
  }
  const b = document.getElementById('modalBackdrop');
  b.classList.add('hidden');
  scheduleStickyScrollbarUpdate();
}

// ================= OPERATIONS DROPDOWN & CREATE NEW HELPERS =================
function getAvailableRequesters() {
  const map = new Map();
  const addName = (val) => {
    const canon = normalizeRequesterName(val);
    if (canon) {
      const lk = canon.toLowerCase();
      if (!map.has(lk)) map.set(lk, canon);
    }
  };
  (operationsTasks || []).forEach(t => {
    if (t.requestedBy && typeof t.requestedBy === 'string') addName(t.requestedBy);
  });
  if (currentUser && currentUser.fullName) addName(currentUser.fullName);
  getKnownPortalUsers().forEach(u => {
    if (u && u.fullName) addName(u.fullName);
  });
  // Standard corporate defaults (keeping 'Self' separate from user names)
  ['Muhammad Zaharan', 'Mr. Hameez', 'Mr. Shameel', 'Mr. Azad', 'Miss Hemanthi', 'Self', 'Executive Director'].forEach(addName);
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

function getAvailableWorkstreams() {
  const set = new Set();
  (operationsTasks || []).forEach(t => {
    if (t.workstream && typeof t.workstream === 'string') {
      const v = t.workstream.trim();
      if (v) set.add(v);
    }
  });
  // Standard corporate defaults
  ['Office Operations', 'Procurement', 'Designing & Editing', 'Digital Marketing', 'R&D', 'Workspace', 'IT & Infrastructure', 'Secretarial & Legal', 'Personal Tasks'].forEach(d => set.add(d));
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function handleSelectOrCreateNew(selectEl, containerId, inputId) {
  const container = document.getElementById(containerId);
  const input = document.getElementById(inputId);
  if (!container || !input) return;

  if (selectEl.value === '__CREATE_NEW__') {
    container.classList.remove('hidden');
    input.focus();
    if (window.lucide) lucide.createIcons();
  } else {
    container.classList.add('hidden');
    input.value = '';
  }
}

function cancelCreateNew(selectId, containerId, inputId) {
  const selectEl = document.getElementById(selectId);
  const container = document.getElementById(containerId);
  const input = document.getElementById(inputId);
  if (container) container.classList.add('hidden');
  if (input) input.value = '';
  if (selectEl) {
    for (let opt of selectEl.options) {
      if (opt.value !== '__CREATE_NEW__' && opt.value !== '') {
        selectEl.value = opt.value;
        break;
      }
    }
  }
}

function getSelectedOrCreatedValue(selectId, customInputId, defaultVal = '') {
  const selectEl = document.getElementById(selectId);
  const inputEl = document.getElementById(customInputId);
  if (selectEl && selectEl.value === '__CREATE_NEW__') {
    const customVal = inputEl ? inputEl.value.trim() : '';
    return customVal || defaultVal;
  }
  if (inputEl && inputEl.value.trim() && (!selectEl || selectEl.value === '__CREATE_NEW__')) {
    return inputEl.value.trim();
  }
  if (selectEl && selectEl.value) {
    return selectEl.value.trim();
  }
  return defaultVal;
}

function openAddOperationModal() {
  if (!canEdit('operations')) {
    alert('You have Viewer access only on Operations Tracker.');
    return;
  }
  const defaultRequester = normalizeRequesterName(currentUser ? currentUser.fullName : 'Muhammad Zaharan');
  const todayStr = getTodayFormatted();
  const availableRequesters = getAvailableRequesters();
  const availableWorkstreams = getAvailableWorkstreams();

  const isPrivileged = isAdmin() || (currentUser && ['director', 'admin'].includes(currentUser.role));
  let ownerOptionsHtml = '';
  if (isPrivileged) {
    const userMap = new Map();
    if (Array.isArray(usersList)) {
      usersList.forEach(u => {
        if (u && u.id) userMap.set(u.id, { id: u.id, fullName: u.fullName || u.username || u.id });
      });
    }
    const defaultAccounts = [
      { id: 'usr_dir_master', fullName: 'Executive Director' },
      { id: 'usr_admin_master', fullName: 'System Administrator' },
      { id: 'usr_admin_zaharan', fullName: 'Muhammad Zaharan' },
      { id: 'usr_dir_shameel', fullName: 'Mohamed Shaameel Mohideen' },
      { id: 'usr_dir_hameez', fullName: 'Mohamed Hussain Kariapper Hameez' },
      { id: 'usr_staff_hemanthi', fullName: 'Miss Hemanthi' },
      { id: 'usr_staff_insaaf', fullName: 'Insaaf' },
      { id: 'usr_staff_editor', fullName: 'Staff Member (Editor)' },
      { id: 'usr_staff_viewer', fullName: 'Staff Member (Viewer)' },
      { id: 'usr_bcc9abca', fullName: 'Bilal Mohideen' }
    ];
    defaultAccounts.forEach(da => {
      if (!userMap.has(da.id)) userMap.set(da.id, da);
    });

    const sortedUsers = Array.from(userMap.values()).sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    let selectedOwnerId = (currentUser ? currentUser.id : 'usr_admin_zaharan');
    if (operationsUserFilter && operationsUserFilter !== 'all' && operationsUserFilter !== 'me') {
      selectedOwnerId = operationsUserFilter;
    }

    ownerOptionsHtml = sortedUsers.map(u =>
      `<option value="${escapeHtml(u.id)}" ${u.id === selectedOwnerId ? 'selected' : ''}>${escapeHtml(u.fullName)}</option>`
    ).join('');
  }

  const requesterOptionsHtml = availableRequesters.map(r =>
    `<option value="${r.replace(/"/g, '&quot;')}" ${r.toLowerCase() === defaultRequester.toLowerCase() ? 'selected' : ''}>${r.replace(/</g, '&lt;')}</option>`
  ).join('');

  const defaultWorkstream = 'Office Operations';
  const workstreamOptionsHtml = availableWorkstreams.map(w =>
    `<option value="${w.replace(/"/g, '&quot;')}" ${w.toLowerCase() === defaultWorkstream.toLowerCase() ? 'selected' : ''}>${w.replace(/</g, '&lt;')}</option>`
  ).join('');

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Add New Operation Task</h3>
          <p class="text-[11px] text-slate-500">Track a new deliverable across all 10 corporate operations columns.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitAddOperation(event)" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Task / Procurement Item *</label>
          <input type="text" id="mOpsTitle" required placeholder="e.g. Purchase Heavy-duty Stapler & Pins" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        ${isPrivileged ? `
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Assign To / Deliverable Workspace *</span>
              <span class="text-[10px] font-normal text-slate-400">User's workspace where this item is tracked</span>
            </label>
            <select id="mOpsOwnerUser" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${ownerOptionsHtml}
            </select>
          </div>
        ` : ''}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Requested By</span>
              <span class="text-[10px] font-normal text-slate-400">Dropdown or Create New</span>
            </label>
            <select id="mOpsRequestedBy" onchange="handleSelectOrCreateNew(this, 'mOpsRequestedByCustomContainer', 'mOpsRequestedByCustom')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${requesterOptionsHtml}
              <option value="__CREATE_NEW__" class="font-bold text-emerald-600 bg-emerald-50">➕ + Create New Requester...</option>
            </select>
            <div id="mOpsRequestedByCustomContainer" class="hidden mt-1.5 flex items-center gap-1.5">
              <div class="relative flex-1">
                <input type="text" id="mOpsRequestedByCustom" placeholder="Enter new requester name..." class="w-full pl-7 pr-3 py-1.5 bg-emerald-50/50 border border-emerald-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 shadow-xs">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-600 absolute left-2 top-2"></i>
              </div>
              <button type="button" onclick="cancelCreateNew('mOpsRequestedBy', 'mOpsRequestedByCustomContainer', 'mOpsRequestedByCustom')" class="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 text-[11px] font-medium transition" title="Cancel & choose from list">Cancel</button>
            </div>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Workstream</span>
              <span class="text-[10px] font-normal text-slate-400">Dropdown or Create New</span>
            </label>
            <select id="mOpsWorkstream" onchange="handleSelectOrCreateNew(this, 'mOpsWorkstreamCustomContainer', 'mOpsWorkstreamCustom')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${workstreamOptionsHtml}
              <option value="__CREATE_NEW__" class="font-bold text-emerald-600 bg-emerald-50">➕ + Create New Workstream...</option>
            </select>
            <div id="mOpsWorkstreamCustomContainer" class="hidden mt-1.5 flex items-center gap-1.5">
              <div class="relative flex-1">
                <input type="text" id="mOpsWorkstreamCustom" placeholder="Enter new workstream name..." class="w-full pl-7 pr-3 py-1.5 bg-emerald-50/50 border border-emerald-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 shadow-xs">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-600 absolute left-2 top-2"></i>
              </div>
              <button type="button" onclick="cancelCreateNew('mOpsWorkstream', 'mOpsWorkstreamCustomContainer', 'mOpsWorkstreamCustom')" class="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 text-[11px] font-medium transition" title="Cancel & choose from list">Cancel</button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Tasked Date</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mOpsTaskedDate" value="${todayStr}" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Completed Date</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mOpsCompletedDate" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Status *</label>
            <select id="mOpsStatus" onchange="handleModalTaskStatusChange(this, 'mOpsCompletedDate')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Pending" selected>Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="On Hold">On Hold</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Priority</label>
            <select id="mOpsPriority" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium" selected>Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Estimated Cost (LKR)</label>
            <input type="text" id="mOpsCost" placeholder="e.g. 25,000 LKR" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
            <label class="block font-semibold text-slate-700">Notes / Action Details</label>
            <div class="flex items-center gap-1.5">
              <button type="button" id="btnUndoOpsNotes" onclick="undoGeneratedTaskNotes('mOpsNotes', 'btnUndoOpsNotes')" class="hidden px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer" title="Restore previous notes">
                <span>↩ Undo</span>
              </button>
              <button type="button" onclick="appendTaskUpdatePrefix('mOpsNotes')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer" title="Insert 'Update - ' or 'Notes - ' line">
                <span>+ Update Line</span>
              </button>
              <button type="button" id="btnGenOpsNotes" onclick="generateTaskNotes('mOpsTitle', 'mOpsNotes', 'mOpsWorkstream', 'mOpsRequestedBy', 'btnGenOpsNotes', 'btnUndoOpsNotes')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold text-[11px] flex items-center gap-1 transition shadow-2xs cursor-pointer" title="Generate or polish notes in Zaharan's concise tracker style">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-600"></i>
                <span>⚡ Generate Notes</span>
              </button>
            </div>
          </div>
          <textarea id="mOpsNotes" rows="3" placeholder="Write rough keywords or click ⚡ Generate Notes..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"></textarea>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Task</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

async function submitAddOperation(e) {
  e.preventDefault();
  const rawRequestedBy = getSelectedOrCreatedValue('mOpsRequestedBy', 'mOpsRequestedByCustom', 'Executive');
  const reqInfo = resolveRequesterInfo(rawRequestedBy);
  const requestedBy = reqInfo.name || rawRequestedBy;
  const workstream = getSelectedOrCreatedValue('mOpsWorkstream', 'mOpsWorkstreamCustom', 'Office Operations');

  if (document.getElementById('mOpsRequestedBy')?.value === '__CREATE_NEW__' && !requestedBy) {
    alert('Please enter a name for the new Requester, or cancel to choose an existing one.');
    document.getElementById('mOpsRequestedByCustom')?.focus();
    return;
  }
  if (document.getElementById('mOpsWorkstream')?.value === '__CREATE_NEW__' && !workstream) {
    alert('Please enter a name for the new Workstream, or cancel to choose an existing one.');
    document.getElementById('mOpsWorkstreamCustom')?.focus();
    return;
  }

  const payload = {
    title: document.getElementById('mOpsTitle').value.trim(),
    requestedBy: requestedBy,
    requestedByUserId: reqInfo.userId || null,
    workstream: workstream,
    taskedDate: formatDisplayDate(document.getElementById('mOpsTaskedDate').value) || getTodayFormatted(),
    completedDate: formatDisplayDate(document.getElementById('mOpsCompletedDate').value),
    status: document.getElementById('mOpsStatus').value,
    priority: document.getElementById('mOpsPriority').value,
    estimatedCost: document.getElementById('mOpsCost').value.trim(),
    notes: document.getElementById('mOpsNotes').value.trim()
  };

  const ownerSelect = document.getElementById('mOpsOwnerUser');
  if (ownerSelect && ownerSelect.value) {
    payload.userId = ownerSelect.value;
  }

  try {
    const res = await fetch('/api/operations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderOperations(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Failed to add task');
    }
  } catch (err) {
    alert('Error saving task');
  }
}

function openEditOperationModal(taskId) {
  const task = operationsTasks.find(t => String(t.id) === String(taskId) || String(t.no) === String(taskId));
  if (!task) return;

  const currentRequester = normalizeRequesterName(task.requestedBy || 'Muhammad Zaharan');
  const currentWorkstream = (task.workstream || 'Office Operations').trim();

  const availableRequesters = getAvailableRequesters();
  const availableWorkstreams = getAvailableWorkstreams();

  const isPrivileged = isAdmin() || (currentUser && ['director', 'admin'].includes(currentUser.role));
  let editOwnerOptionsHtml = '';
  if (isPrivileged) {
    const userMap = new Map();
    if (Array.isArray(usersList)) {
      usersList.forEach(u => {
        if (u && u.id) userMap.set(u.id, { id: u.id, fullName: u.fullName || u.username || u.id });
      });
    }
    const defaultAccounts = [
      { id: 'usr_dir_master', fullName: 'Executive Director' },
      { id: 'usr_admin_master', fullName: 'System Administrator' },
      { id: 'usr_admin_zaharan', fullName: 'Muhammad Zaharan' },
      { id: 'usr_dir_shameel', fullName: 'Mohamed Shaameel Mohideen' },
      { id: 'usr_dir_hameez', fullName: 'Mohamed Hussain Kariapper Hameez' },
      { id: 'usr_staff_hemanthi', fullName: 'Miss Hemanthi' },
      { id: 'usr_staff_insaaf', fullName: 'Insaaf' },
      { id: 'usr_staff_editor', fullName: 'Staff Member (Editor)' },
      { id: 'usr_staff_viewer', fullName: 'Staff Member (Viewer)' },
      { id: 'usr_bcc9abca', fullName: 'Bilal Mohideen' }
    ];
    defaultAccounts.forEach(da => {
      if (!userMap.has(da.id)) userMap.set(da.id, da);
    });

    const sortedUsers = Array.from(userMap.values()).sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    const taskOwnerId = task.userId || (currentUser ? currentUser.id : 'usr_admin_zaharan');

    editOwnerOptionsHtml = sortedUsers.map(u =>
      `<option value="${escapeHtml(u.id)}" ${u.id === taskOwnerId ? 'selected' : ''}>${escapeHtml(u.fullName)}</option>`
    ).join('');
  }

  if (currentRequester && !availableRequesters.some(r => r.toLowerCase() === currentRequester.toLowerCase())) {
    availableRequesters.unshift(currentRequester);
  }
  if (currentWorkstream && !availableWorkstreams.some(w => w.toLowerCase() === currentWorkstream.toLowerCase())) {
    availableWorkstreams.unshift(currentWorkstream);
  }

  const editRequesterOptionsHtml = availableRequesters.map(r =>
    `<option value="${r.replace(/"/g, '&quot;')}" ${r.toLowerCase() === currentRequester.toLowerCase() ? 'selected' : ''}>${r.replace(/</g, '&lt;')}</option>`
  ).join('');

  const editWorkstreamOptionsHtml = availableWorkstreams.map(w =>
    `<option value="${w.replace(/"/g, '&quot;')}" ${w.toLowerCase() === currentWorkstream.toLowerCase() ? 'selected' : ''}>${w.replace(/</g, '&lt;')}</option>`
  ).join('');

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Edit Operation Task</h3>
            <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold text-xs border border-slate-200">
              No. ${task.no ?? task.id}
            </span>
          </div>
          <p class="text-[11px] text-slate-500">Update task status, priority, completed date, or cost estimates.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitEditOperation(event, '${task.id}')" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Task / Procurement Item *</label>
          <input type="text" id="mEditOpsTitle" required value="${task.title || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        ${isPrivileged ? `
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Assign To / Deliverable Workspace</span>
              <span class="text-[10px] font-normal text-slate-400">User's workspace where this item is tracked</span>
            </label>
            <select id="mEditOpsOwnerUser" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${editOwnerOptionsHtml}
            </select>
          </div>
        ` : ''}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Requested By</span>
              <span class="text-[10px] font-normal text-slate-400">Dropdown or Create New</span>
            </label>
            <select id="mEditOpsReq" onchange="handleSelectOrCreateNew(this, 'mEditOpsReqCustomContainer', 'mEditOpsReqCustom')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${editRequesterOptionsHtml}
              <option value="__CREATE_NEW__" class="font-bold text-emerald-600 bg-emerald-50">➕ + Create New Requester...</option>
            </select>
            <div id="mEditOpsReqCustomContainer" class="hidden mt-1.5 flex items-center gap-1.5">
              <div class="relative flex-1">
                <input type="text" id="mEditOpsReqCustom" placeholder="Enter new requester name..." class="w-full pl-7 pr-3 py-1.5 bg-emerald-50/50 border border-emerald-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 shadow-xs">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-600 absolute left-2 top-2"></i>
              </div>
              <button type="button" onclick="cancelCreateNew('mEditOpsReq', 'mEditOpsReqCustomContainer', 'mEditOpsReqCustom')" class="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 text-[11px] font-medium transition" title="Cancel & choose from list">Cancel</button>
            </div>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>Workstream</span>
              <span class="text-[10px] font-normal text-slate-400">Dropdown or Create New</span>
            </label>
            <select id="mEditOpsWorkstream" onchange="handleSelectOrCreateNew(this, 'mEditOpsWorkstreamCustomContainer', 'mEditOpsWorkstreamCustom')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 cursor-pointer">
              ${editWorkstreamOptionsHtml}
              <option value="__CREATE_NEW__" class="font-bold text-emerald-600 bg-emerald-50">➕ + Create New Workstream...</option>
            </select>
            <div id="mEditOpsWorkstreamCustomContainer" class="hidden mt-1.5 flex items-center gap-1.5">
              <div class="relative flex-1">
                <input type="text" id="mEditOpsWorkstreamCustom" placeholder="Enter new workstream name..." class="w-full pl-7 pr-3 py-1.5 bg-emerald-50/50 border border-emerald-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 shadow-xs">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-600 absolute left-2 top-2"></i>
              </div>
              <button type="button" onclick="cancelCreateNew('mEditOpsWorkstream', 'mEditOpsWorkstreamCustomContainer', 'mEditOpsWorkstreamCustom')" class="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 text-[11px] font-medium transition" title="Cancel & choose from list">Cancel</button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Tasked Date</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mEditOpsTaskedDate" value="${formatDisplayDate(task.taskedDate)}" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Completed Date</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mEditOpsCompletedDate" value="${formatDisplayDate(task.completedDate)}" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Status *</label>
            <select id="mEditOpsStatus" onchange="handleModalTaskStatusChange(this, 'mEditOpsCompletedDate')" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Pending" ${task.status === 'Pending' ? 'selected' : ''}>Pending</option>
              <option value="In Progress" ${task.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
              <option value="Completed" ${task.status === 'Completed' ? 'selected' : ''}>Completed</option>
              <option value="On Hold" ${task.status === 'On Hold' ? 'selected' : ''}>On Hold</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Priority</label>
            <select id="mEditOpsPriority" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Critical" ${task.priority === 'Critical' ? 'selected' : ''}>Critical</option>
              <option value="High" ${task.priority === 'High' ? 'selected' : ''}>High</option>
              <option value="Medium" ${task.priority === 'Medium' ? 'selected' : ''}>Medium</option>
              <option value="Low" ${task.priority === 'Low' ? 'selected' : ''}>Low</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Estimated Cost (LKR)</label>
            <input type="text" id="mEditOpsCost" value="${task.estimatedCost || ''}" placeholder="e.g. 25,000 LKR" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div>
          <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
            <label class="block font-semibold text-slate-700">Notes / Action Details</label>
            <div class="flex items-center gap-1.5">
              <button type="button" id="btnUndoEditOpsNotes" onclick="undoGeneratedTaskNotes('mEditOpsNotes', 'btnUndoEditOpsNotes')" class="hidden px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer" title="Restore previous notes">
                <span>↩ Undo</span>
              </button>
              <button type="button" onclick="appendTaskUpdatePrefix('mEditOpsNotes')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer" title="Insert 'Update - ' or 'Notes - ' line">
                <span>+ Update Line</span>
              </button>
              <button type="button" id="btnEditGenOpsNotes" onclick="generateTaskNotes('mEditOpsTitle', 'mEditOpsNotes', 'mEditOpsWorkstream', 'mEditOpsReq', 'btnEditGenOpsNotes', 'btnUndoEditOpsNotes')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold text-[11px] flex items-center gap-1 transition shadow-2xs cursor-pointer" title="Generate or polish notes in Zaharan's concise tracker style">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-600"></i>
                <span>⚡ Generate Notes</span>
              </button>
            </div>
          </div>
          <textarea id="mEditOpsNotes" rows="3" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">${task.notes || ''}</textarea>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Changes</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

async function submitEditOperation(e, taskId) {
  e.preventDefault();
  const rawRequestedBy = getSelectedOrCreatedValue('mEditOpsReq', 'mEditOpsReqCustom', 'Executive');
  const reqInfo = resolveRequesterInfo(rawRequestedBy);
  const requestedBy = reqInfo.name || rawRequestedBy;
  const workstream = getSelectedOrCreatedValue('mEditOpsWorkstream', 'mEditOpsWorkstreamCustom', 'Office Operations');

  if (document.getElementById('mEditOpsReq')?.value === '__CREATE_NEW__' && !requestedBy) {
    alert('Please enter a name for the new Requester, or cancel to choose an existing one.');
    document.getElementById('mEditOpsReqCustom')?.focus();
    return;
  }
  if (document.getElementById('mEditOpsWorkstream')?.value === '__CREATE_NEW__' && !workstream) {
    alert('Please enter a name for the new Workstream, or cancel to choose an existing one.');
    document.getElementById('mEditOpsWorkstreamCustom')?.focus();
    return;
  }

  const payload = {
    title: document.getElementById('mEditOpsTitle').value.trim(),
    requestedBy: requestedBy,
    requestedByUserId: reqInfo.userId || null,
    workstream: workstream,
    taskedDate: formatDisplayDate(document.getElementById('mEditOpsTaskedDate').value),
    completedDate: formatDisplayDate(document.getElementById('mEditOpsCompletedDate').value),
    priority: document.getElementById('mEditOpsPriority').value,
    status: document.getElementById('mEditOpsStatus').value,
    estimatedCost: document.getElementById('mEditOpsCost').value.trim(),
    notes: document.getElementById('mEditOpsNotes').value.trim()
  };

  const editOwnerSelect = document.getElementById('mEditOpsOwnerUser');
  if (editOwnerSelect && editOwnerSelect.value) {
    payload.userId = editOwnerSelect.value;
  }

  try {
    const res = await fetch(`/api/operations/${taskId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderOperations(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Failed to update task');
    }
  } catch (err) {
    alert('Error updating task');
  }
}

async function deleteOperationTask(taskId) {
  if (!confirm('Are you sure you want to delete this task from your tracker?')) return;
  try {
    const res = await fetch(`/api/operations/${taskId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      await loadInitialData();
      renderOperations(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Failed to delete task');
    }
  } catch (e) {
    alert('Error deleting task');
  }
}

// ================= 2.1 OPERATIONS TRACKER REPORT GENERATOR =================
function formatOpsReportStandardDate(d) {
  if (!d || isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[d.getMonth()];
  const yr = d.getFullYear();
  return `${day}-${mon}-${yr}`;
}

function getOpsReportDynamicInitialState() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[now.getMonth()];
  const yr = now.getFullYear();
  const todayFormatted = `${day}-${mon}-${yr}`;
  const firstDayMonth = `01-${mon}-${yr}`;
  return {
    periodType: 'daily', // 'daily', 'weekly', 'monthly', 'custom'
    dailyDate: todayFormatted,
    weeklyDate: todayFormatted,
    monthlyMonth: (mon || 'oct').toLowerCase(),
    monthlyYear: String(yr),
    customStart: firstDayMonth,
    customEnd: todayFormatted,
    userScope: 'me',
    workstream: '',
    searchQuery: '',
    activeTab: 'all' // 'all', 'tasked', 'completed', 'in_progress', 'pending'
  };
}

let opsReportState = getOpsReportDynamicInitialState();

function parseOpsReportDate(str) {
  if (!str) return null;
  const s = String(str).trim();
  if (!s || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'null') return null;

  // DD-MMM-YYYY or D-MMM-YYYY (e.g. 03-Sep-2026)
  const m1 = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const d = parseInt(m1[1], 10);
    const m = MONTH_MAP[m1[2].toLowerCase()];
    const y = parseInt(m1[3], 10);
    if (m !== undefined) {
      return new Date(y, m, d, 12, 0, 0);
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const m2 = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m2) {
    return new Date(parseInt(m2[1], 10), parseInt(m2[2], 10) - 1, parseInt(m2[3], 10), 12, 0, 0);
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const m3 = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m3) {
    return new Date(parseInt(m3[3], 10), parseInt(m3[2], 10) - 1, parseInt(m3[1], 10), 12, 0, 0);
  }

  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function getOpsReportScopeInfo(userScope) {
  const currentUid = currentUser ? currentUser.id : '';
  const currentUname = currentUser ? currentUser.username : '';
  const isMe = userScope === 'me' || (currentUid && userScope === currentUid) || (currentUname && userScope === currentUname);

  if (userScope === 'all') {
    return {
      type: 'all',
      code: 'all',
      title: 'Company-wide (All Team Deliverables)',
      targetName: 'All Team Members',
      targetRole: 'Company-wide Operations',
      badge: '👥 Company-wide Scope'
    };
  }

  if (isMe) {
    const name = currentUser ? (currentUser.fullName || currentUser.username) : 'Personal User';
    const role = currentUser ? (currentUser.title || (currentUser.role ? currentUser.role.toUpperCase() : 'Staff')) : 'Operations Staff';
    return {
      type: 'user',
      code: userScope,
      title: `${name} (Personal Deliverables)`,
      targetName: name,
      targetRole: role,
      badge: `👤 ${name}`
    };
  }

  // Look up user from usersList or fallback list
  let targetUser = (usersList || []).find(u => u.id === userScope || (u.username && u.username.toLowerCase() === String(userScope).toLowerCase()));
  if (!targetUser) {
    const defaultAccounts = [
      { id: 'usr_dir_master', username: 'director', fullName: 'Executive Director', role: 'Executive Director' },
      { id: 'usr_admin_master', username: 'admin', fullName: 'System Administrator', role: 'System Administrator' },
      { id: 'usr_admin_zaharan', username: 'zaharan', fullName: 'Muhammad Zaharan', role: 'Management Trainee' },
      { id: 'usr_dir_shameel', username: 'shameel', fullName: 'Mohamed Shaameel Mohideen', role: 'Managing Director' },
      { id: 'usr_dir_hameez', username: 'hameez', fullName: 'Mohamed Hussain Kariapper Hameez', role: 'Director' },
      { id: 'usr_staff_hemanthi', username: 'staff_hemanthi', fullName: 'Miss Hemanthi', role: 'Operations Officer' },
      { id: 'usr_staff_insaaf', username: 'staff_insaaf', fullName: 'Insaaf', role: 'Operations Executive' },
      { id: 'usr_bcc9abca', username: 'staff_bilal', fullName: 'Bilal Mohideen', role: 'Executive Assistant' },
      { id: 'usr_6b04a953', username: 'ravi', fullName: 'Ravindralal Mahinda Wijeweera', role: 'Field Operations Specialist' }
    ];
    targetUser = defaultAccounts.find(da => da.id === userScope || da.username === userScope);
  }
  if (!targetUser) {
    const taskMatch = (operationsTasks || []).find(t => t.userId === userScope || t.ownerUsername === userScope);
    if (taskMatch && taskMatch.assignedTo) {
      targetUser = { fullName: taskMatch.assignedTo, role: 'Operations Staff' };
    }
  }

  const name = targetUser ? (targetUser.fullName || targetUser.username || userScope) : userScope;
  const role = targetUser ? (targetUser.title || targetUser.role || 'Operations Staff') : 'Operations Staff';
  return {
    type: 'user',
    code: userScope,
    title: `${name} (${role})`,
    targetName: name,
    targetRole: role,
    badge: `👤 ${name}`
  };
}

function getOpsReportPreparedByInfo() {
  const name = currentUser ? (currentUser.fullName || currentUser.username || 'Authorized Officer') : 'Authorized Officer';
  const title = currentUser ? (currentUser.title || (currentUser.role ? currentUser.role.toUpperCase() : 'Operations Officer')) : 'Operations Management';
  return {
    name,
    title,
    full: `${name} (${title})`
  };
}

function getOpsReportPeriodBounds(state) {
  const pType = state.periodType || 'daily';
  const today = new Date(); // Dynamically anchor to current day
  let start, end, label, badge;

  if (pType === 'daily') {
    const ref = parseOpsReportDate(state.dailyDate) || today;
    start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0);
    end = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 23, 59, 59, 999);
    label = `Daily Operations Report (${formatOpsReportStandardDate(start)})`;
    badge = `Day: ${formatOpsReportStandardDate(start)}`;
  } else if (pType === 'weekly') {
    const ref = parseOpsReportDate(state.weeklyDate) || today;
    const dayOfWeek = (ref.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
    const mon = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - dayOfWeek, 0, 0, 0, 0);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6, 23, 59, 59, 999);
    start = mon;
    end = sun;
    label = `Weekly Operations Report (${formatOpsReportStandardDate(start)} to ${formatOpsReportStandardDate(end)})`;
    badge = `Week: ${formatOpsReportStandardDate(start)} – ${formatOpsReportStandardDate(end)}`;
  } else if (pType === 'all_time') {
    // All-time anchor: since 01-Sep-2026
    start = new Date(2026, 8, 1, 0, 0, 0, 0); // 01-Sep-2026
    end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    label = `All-Time Operations Audit Report (Since 01-Sep-2026 to Present)`;
    badge = `All Time (01-Sep-2026 – Present)`;
  } else if (pType === 'custom') {
    const s = parseOpsReportDate(state.customStart) || new Date(today.getFullYear(), today.getMonth(), 1);
    const e = parseOpsReportDate(state.customEnd) || today;
    start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
    end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999);
    label = `Custom Period Report (${formatOpsReportStandardDate(start)} to ${formatOpsReportStandardDate(end)})`;
    badge = `Custom Range: ${formatOpsReportStandardDate(start)} – ${formatOpsReportStandardDate(end)}`;
  } else { // monthly
    const y = parseInt(state.monthlyYear || String(today.getFullYear()), 10);
    const mKey = (state.monthlyMonth || MONTH_NAMES[today.getMonth()]).toLowerCase();
    const mIdx = MONTH_MAP[mKey] !== undefined ? MONTH_MAP[mKey] : today.getMonth();
    start = new Date(y, mIdx, 1, 0, 0, 0, 0);
    end = new Date(y, mIdx + 1, 0, 23, 59, 59, 999);
    const mName = FULL_MONTH_NAMES[mIdx] || 'Current Month';
    label = `Monthly Operations Report – ${mName} ${y}`;
    badge = `${mName} ${y} (${formatOpsReportStandardDate(start)} – ${formatOpsReportStandardDate(end)})`;
  }

  return { start, end, label, badge, type: pType };
}

function computeOperationsReportData(sourceTasks, state) {
  const bounds = getOpsReportPeriodBounds(state);
  const start = bounds.start;
  const end = bounds.end;

  let tasks = [...(sourceTasks || [])];

  // User scope filter (supports 'all', 'me', and specific target user ID / username)
  if (state.userScope && state.userScope !== 'all') {
    if (state.userScope === 'me') {
      const myId = currentUser ? currentUser.id : '';
      const myUname = currentUser ? currentUser.username : '';
      tasks = tasks.filter(t => t.userId === myId || (myUname && t.ownerUsername === myUname));
    } else {
      tasks = tasks.filter(t => t.userId === state.userScope || t.ownerUsername === state.userScope);
    }
  }

  // Workstream filter
  if (state.workstream) {
    tasks = tasks.filter(t => (t.workstream || '').toLowerCase() === state.workstream.toLowerCase());
  }

  // Search filter
  if (state.searchQuery) {
    const q = state.searchQuery.toLowerCase().trim();
    tasks = tasks.filter(t =>
      (t.title || '').toLowerCase().includes(q) ||
      (t.notes || '').toLowerCase().includes(q) ||
      (t.requestedBy || '').toLowerCase().includes(q) ||
      (t.workstream || '').toLowerCase().includes(q) ||
      String(t.no || '').includes(q)
    );
  }

  const tasked = [];
  const completed = [];
  const inProgress = [];
  const pending = [];
  const onHold = [];
  const allTasks = [];

  tasks.forEach(t => {
    const td = parseOpsReportDate(t.taskedDate);
    const cd = parseOpsReportDate(t.completedDate);
    const st = (t.status || '').toLowerCase().trim();

    // Check if task finished strictly before the period began
    let completedBefore = false;
    if (cd && cd < start) {
      completedBefore = true;
    } else if (!cd && st === 'completed' && td && td < start) {
      completedBefore = true;
    }

    if (completedBefore) return;

    const isTasked = !!(td && td >= start && td <= end);
    const isCompleted = !!((cd && cd >= start && cd <= end) || (!cd && st === 'completed' && isTasked));
    const isInProg = st === 'in progress' && (!td || td <= end);
    const isPending = st === 'pending' && (!td || td <= end);
    const isOnHold = st === 'on hold' && (!td || td <= end);

    const item = {
      ...t,
      isTaskedInPeriod: isTasked,
      isCompletedInPeriod: isCompleted,
      isInProgressInPeriod: isInProg,
      isPendingInPeriod: isPending,
      isOnHoldInPeriod: isOnHold
    };

    if (isTasked) tasked.push(item);
    if (isCompleted) completed.push(item);
    if (isInProg) inProgress.push(item);
    if (isPending) pending.push(item);
    if (isOnHold) onHold.push(item);

    if (isTasked || isCompleted || isInProg || isPending || isOnHold) {
      allTasks.push(item);
    }
  });

  const total = allTasks.length;
  const completedCount = completed.length;
  const completionRate = total > 0 ? ((completedCount / total) * 100).toFixed(1) : '0.0';

  let totalCostNum = 0;
  allTasks.forEach(t => {
    const raw = String(t.estimatedCost || '').replace(/Rs\.?/gi, '').replace(/,/g, '').trim();
    const parsed = parseFloat(raw);
    if (!isNaN(parsed)) totalCostNum += parsed;
  });

  const workstreams = {};
  allTasks.forEach(t => {
    const ws = t.workstream || 'General';
    workstreams[ws] = (workstreams[ws] || 0) + 1;
  });

  const priorities = {};
  allTasks.forEach(t => {
    const pri = t.priority || 'Medium';
    priorities[pri] = (priorities[pri] || 0) + 1;
  });

  return {
    bounds,
    summary: {
      total,
      taskedCount: tasked.length,
      completedCount,
      inProgressCount: inProgress.length,
      pendingCount: pending.length,
      onHoldCount: onHold.length,
      completionRate,
      totalCostNum,
      formattedTotalCost: totalCostNum > 0 ? `Rs. ${totalCostNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Rs. 0.00'
    },
    workstreams,
    priorities,
    tasked,
    completed,
    inProgress,
    pending,
    onHold,
    allTasks
  };
}

function openOperationsReportModal() {
  const isDirectorOrAdmin = currentUser && ['director', 'admin'].includes(currentUser.role);
  if (!opsReportState.userScope) {
    opsReportState.userScope = operationsUserFilter || 'me';
  }
  const now = new Date();
  const todayStr = formatOpsReportStandardDate(now);
  if (!opsReportState.dailyDate) {
    opsReportState.dailyDate = todayStr;
  }
  if (!opsReportState.weeklyDate) {
    opsReportState.weeklyDate = todayStr;
  }

  const modalContent = document.getElementById('modalContent');
  modalContent.className = "bg-white border border-slate-200 rounded-3xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-5 md:p-7 shadow-2xl relative fade-in";

  renderOperationsReportStudio();
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(modalContent);
  if (window.lucide) lucide.createIcons();
}

function renderOperationsReportStudio() {
  const modalContent = document.getElementById('modalContent');
  if (!modalContent) return;

  const isDirectorOrAdmin = currentUser && ['director', 'admin'].includes(currentUser.role);
  const data = computeOperationsReportData(operationsTasks, opsReportState);
  const summary = data.summary;
  const bounds = data.bounds;

  // Filter tasks based on activeTab
  let displayTasks = [];
  if (opsReportState.activeTab === 'tasked') {
    displayTasks = data.tasked;
  } else if (opsReportState.activeTab === 'completed') {
    displayTasks = data.completed;
  } else if (opsReportState.activeTab === 'in_progress') {
    displayTasks = data.inProgress;
  } else if (opsReportState.activeTab === 'pending') {
    displayTasks = [...data.pending, ...data.onHold];
  } else {
    displayTasks = data.allTasks;
  }

  // Workstream options
  const workstreamList = [...new Set(operationsTasks.map(t => t.workstream).filter(Boolean))].sort();

  // Dynamic date helpers for Quick filters
  const now = new Date();
  const todayStr = formatOpsReportStandardDate(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStr = formatOpsReportStandardDate(yesterday);
  const twoDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
  const twoDaysAgoStr = formatOpsReportStandardDate(twoDaysAgo);
  const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  const sevenDaysAgoStr = formatOpsReportStandardDate(sevenDaysAgo);

  // Dynamic weekly bounds
  const curDayOfWeek = (now.getDay() + 6) % 7; // 0=Mon, 6=Sun
  const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - curDayOfWeek);
  const thisSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() + 6);
  const thisWeekLabel = `This Week (${thisMon.getDate()}-${thisSun.getDate()} ${MONTH_NAMES[thisSun.getMonth()]})`;

  const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7);
  const lastSun = new Date(lastMon.getFullYear(), lastMon.getMonth(), lastMon.getDate() + 6);
  const lastWeekLabel = `Last Week (${lastMon.getDate()}-${lastSun.getDate()} ${MONTH_NAMES[lastSun.getMonth()]})`;

  const prevMon = new Date(lastMon.getFullYear(), lastMon.getMonth(), lastMon.getDate() - 7);
  const prevSun = new Date(prevMon.getFullYear(), prevMon.getMonth(), prevMon.getDate() + 6);
  const prevWeekLabel = `2 Wks Ago (${prevMon.getDate()}-${prevSun.getDate()} ${MONTH_NAMES[prevSun.getMonth()]})`;

  // Dynamic monthly & custom bounds
  const startOfCurMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
  const curMonthKey = MONTH_NAMES[now.getMonth()].toLowerCase();
  const curMonthName = FULL_MONTH_NAMES[now.getMonth()];
  const curYear = now.getFullYear();
  const curYearStr = String(curYear);
  const prevMonthKey = MONTH_NAMES[startOfPrevMonth.getMonth()].toLowerCase();
  const prevMonthName = FULL_MONTH_NAMES[startOfPrevMonth.getMonth()];
  const prevMonthYearStr = String(startOfPrevMonth.getFullYear());
  const thirtyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);

  // Extract available years dynamically
  const availableYears = [String(curYear), String(curYear - 1), String(curYear - 2)];

  modalContent.innerHTML = `
    <div class="space-y-5 text-xs text-slate-800">

      <!-- Modal Header with Spillburg Branding -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div class="flex items-center gap-3">
          <img src="/public/logo.png" alt="Spillburg Holdings" class="w-10 h-10 object-contain drop-shadow-xs">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="font-display font-bold text-lg text-slate-900 tracking-tight">Operations Tracker Report Generator</h3>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 uppercase tracking-wider">Audit Studio</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-0.5">
              Comprehensive report of deliverables tasked, completed, in progress, or pending during selected periods.
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <!-- Print Report Button -->
          <button onclick="printOperationsReport()" class="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer" title="Print or Save as Official PDF">
            <i data-lucide="printer" class="w-3.5 h-3.5 text-emerald-400"></i> Print / PDF
          </button>
          <!-- Export CSV Button -->
          <button onclick="exportOperationsReportCSV()" class="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer" title="Download Excel-compatible CSV">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5 text-emerald-600"></i> Export CSV
          </button>
          <!-- Copy Brief Button -->
          <button onclick="copyOperationsReportBrief()" class="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer" title="Copy formatted executive brief to clipboard">
            <i data-lucide="copy" class="w-3.5 h-3.5 text-slate-600"></i> Copy Brief
          </button>
          <!-- Close Button -->
          <button onclick="closeModal()" class="w-7 h-7 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition" title="Close modal">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- Period Selection Controls Panel -->
      <div class="bg-slate-50/80 p-4 rounded-2xl border border-slate-200 space-y-3.5">
        
        <!-- Period Type Selector Pills -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
            <button onclick="setOpsReportPeriodType('daily')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${opsReportState.periodType === 'daily' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="calendar-check" class="w-3.5 h-3.5"></i> Daily
            </button>
            <button onclick="setOpsReportPeriodType('weekly')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${opsReportState.periodType === 'weekly' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="calendar-range" class="w-3.5 h-3.5"></i> Weekly
            </button>
            <button onclick="setOpsReportPeriodType('monthly')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${opsReportState.periodType === 'monthly' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="calendar-days" class="w-3.5 h-3.5"></i> Monthly
            </button>
            <button onclick="setOpsReportPeriodType('custom')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${opsReportState.periodType === 'custom' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="sliders" class="w-3.5 h-3.5"></i> Custom Range
            </button>
            <button onclick="setOpsReportPeriodType('all_time')" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${opsReportState.periodType === 'all_time' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="infinity" class="w-3.5 h-3.5"></i> All Time (Since Sep 01, 2026)
            </button>
          </div>

          <!-- Active Period Label Badge -->
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 text-blue-700 font-semibold border border-blue-200 text-xs">
              <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-600"></i>
              <span>${bounds.badge}</span>
            </span>
          </div>
        </div>

        <!-- Dynamic Period Parameters Row -->
        <div class="pt-1 border-t border-slate-200/70">
          ${opsReportState.periodType === 'daily' ? `
            <div class="flex flex-wrap items-center gap-2.5">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">Select Date:</span>
                <div class="date-picker-wrapper">
                  <input type="text" id="opsRepDailyInput" value="${opsReportState.dailyDate}" data-calendar="true" onchange="setOpsReportDailyDate(this.value)" placeholder="DD-MMM-YYYY" class="date-picker-input px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 w-36">
                  <i data-lucide="calendar" class="date-picker-icon"></i>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="text-slate-400">Quick:</span>
                <button type="button" onclick="setOpsReportDailyDate('${todayStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">Today (${now.getDate()}-${MONTH_NAMES[now.getMonth()]})</button>
                <button type="button" onclick="setOpsReportDailyDate('${yesterdayStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">Yesterday</button>
                <button type="button" onclick="setOpsReportDailyDate('${twoDaysAgoStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${twoDaysAgoStr}</button>
                <button type="button" onclick="setOpsReportDailyDate('${sevenDaysAgoStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">7 Days Ago</button>
              </div>
            </div>
          ` : (opsReportState.periodType === 'weekly' ? `
            <div class="flex flex-wrap items-center gap-2.5">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">Week of Date:</span>
                <div class="date-picker-wrapper">
                  <input type="text" id="opsRepWeeklyInput" value="${opsReportState.weeklyDate}" data-calendar="true" onchange="setOpsReportWeeklyDate(this.value)" placeholder="DD-MMM-YYYY" class="date-picker-input px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 w-36">
                  <i data-lucide="calendar" class="date-picker-icon"></i>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="text-slate-400">Quick:</span>
                <button type="button" onclick="setOpsReportWeeklyDate('${todayStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${thisWeekLabel}</button>
                <button type="button" onclick="setOpsReportWeeklyDate('${formatOpsReportStandardDate(lastMon)}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${lastWeekLabel}</button>
                <button type="button" onclick="setOpsReportWeeklyDate('${formatOpsReportStandardDate(prevMon)}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${prevWeekLabel}</button>
                <button type="button" onclick="setOpsReportWeeklyDate('${formatOpsReportStandardDate(startOfPrevMonth)}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">Last Month</button>
              </div>
            </div>
          ` : (opsReportState.periodType === 'custom' ? `
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">Start Date:</span>
                <div class="date-picker-wrapper">
                  <input type="text" id="opsRepCustomStart" value="${opsReportState.customStart}" data-calendar="true" onchange="setOpsReportCustom(this.value, null)" placeholder="DD-MMM-YYYY" class="date-picker-input px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 w-36">
                  <i data-lucide="calendar" class="date-picker-icon"></i>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">End Date:</span>
                <div class="date-picker-wrapper">
                  <input type="text" id="opsRepCustomEnd" value="${opsReportState.customEnd}" data-calendar="true" onchange="setOpsReportCustom(null, this.value)" placeholder="DD-MMM-YYYY" class="date-picker-input px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 w-36">
                  <i data-lucide="calendar" class="date-picker-icon"></i>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="setOpsReportCustom('${formatOpsReportStandardDate(startOfCurMonth)}', '${todayStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${curMonthName} MTD</button>
                <button type="button" onclick="setOpsReportCustom('${formatOpsReportStandardDate(startOfPrevMonth)}', '${formatOpsReportStandardDate(endOfPrevMonth)}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${prevMonthName} Full</button>
                <button type="button" onclick="setOpsReportCustom('${formatOpsReportStandardDate(thirtyDaysAgo)}', '${todayStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">Last 30 Days</button>
              </div>
            </div>
          ` : (opsReportState.periodType === 'all_time' ? `
            <div class="flex flex-wrap items-center justify-between gap-2.5 bg-blue-50/50 p-2.5 rounded-xl border border-blue-200">
              <div class="flex items-center gap-2">
                <i data-lucide="info" class="w-4 h-4 text-blue-600"></i>
                <span class="text-xs text-blue-950">Reporting all company deliverables tasked, completed, or active since the tracker inception on <strong>01-Sep-2026</strong> through today (<strong>${todayStr}</strong>).</span>
              </div>
              <span class="px-2.5 py-1 rounded-lg bg-white text-blue-700 border border-blue-200 font-bold text-[10px] tracking-wider uppercase">Cumulative Master Archive</span>
            </div>
          ` : `
            <!-- Monthly Selector -->
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">Month:</span>
                <select id="opsRepMonthSelect" onchange="setOpsReportMonthly(this.value, null)" class="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer">
                  ${CALENDAR_MONTHS.map(m => `
                    <option value="${m.key}" ${opsReportState.monthlyMonth === m.key ? 'selected' : ''}>${m.name}</option>
                  `).join('')}
                </select>
              </div>
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-700">Year:</span>
                <select id="opsRepYearSelect" onchange="setOpsReportMonthly(null, this.value)" class="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer">
                  ${availableYears.map(yr => `
                    <option value="${yr}" ${opsReportState.monthlyYear === yr ? 'selected' : ''}>${yr}</option>
                  `).join('')}
                </select>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="text-slate-400">Quick:</span>
                <button type="button" onclick="setOpsReportMonthly('${curMonthKey}', '${curYearStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${curMonthName} ${curYearStr}</button>
                <button type="button" onclick="setOpsReportMonthly('${prevMonthKey}', '${prevMonthYearStr}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px] transition">${prevMonthName} ${prevMonthYearStr}</button>
              </div>
            </div>
          `)))}
        </div>

        <!-- Scope & Secondary Filters Row -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/70 text-xs">
          <!-- User Scope Dropdown -->
          ${isDirectorOrAdmin ? `
            <div>
              <label class="block text-[11px] font-semibold text-slate-600 mb-1">Report Scope:</label>
              <select onchange="setOpsReportScope(this.value)" class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-blue-500 cursor-pointer">
                ${getOperationsUserFilterOptions(opsReportState.userScope, true)}
              </select>
            </div>
          ` : `
            <div>
              <label class="block text-[11px] font-semibold text-slate-600 mb-1">Report Scope:</label>
              <div class="px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
                👤 Personal Deliverables (${currentUser ? currentUser.fullName : 'You'})
              </div>
            </div>
          `}

          <!-- Workstream Filter -->
          <div>
            <label class="block text-[11px] font-semibold text-slate-600 mb-1">Workstream Filter:</label>
            <select onchange="setOpsReportWorkstream(this.value)" class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-blue-500 cursor-pointer">
              <option value="">All Workstreams (${workstreamList.length})</option>
              ${workstreamList.map(w => `
                <option value="${w}" ${opsReportState.workstream.toLowerCase() === w.toLowerCase() ? 'selected' : ''}>${w}</option>
              `).join('')}
            </select>
          </div>

          <!-- In-Report Search -->
          <div>
            <label class="block text-[11px] font-semibold text-slate-600 mb-1">Search Deliverables:</label>
            <div class="relative">
              <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5"></i>
              <input type="text" value="${opsReportState.searchQuery}" oninput="handleOpsReportSearch(this.value)" placeholder="Search within report..." class="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500">
            </div>
          </div>
        </div>

      </div>

      <!-- Executive KPI Summary Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
        <!-- 1. Total in Scope -->
        <div class="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-slate-500 tracking-wider">Total in Scope</div>
          <div class="text-xl font-bold font-display text-slate-900 mt-0.5">${summary.total}</div>
          <div class="text-[10px] text-slate-400 mt-0.5">Relevant items</div>
        </div>

        <!-- 2. Tasked in Period -->
        <div class="bg-blue-50/60 p-3 rounded-2xl border border-blue-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-blue-700 tracking-wider">Tasked in Period</div>
          <div class="text-xl font-bold font-display text-blue-700 mt-0.5">${summary.taskedCount}</div>
          <div class="text-[10px] text-blue-600/80 mt-0.5">New deliverables</div>
        </div>

        <!-- 3. Completed in Period -->
        <div class="bg-emerald-50/60 p-3 rounded-2xl border border-emerald-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-emerald-700 tracking-wider">Completed</div>
          <div class="text-xl font-bold font-display text-emerald-700 mt-0.5">${summary.completedCount}</div>
          <div class="text-[10px] text-emerald-600/80 mt-0.5">Finished deliverables</div>
        </div>

        <!-- 4. In Progress -->
        <div class="bg-sky-50/60 p-3 rounded-2xl border border-sky-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-sky-700 tracking-wider">In Progress</div>
          <div class="text-xl font-bold font-display text-sky-700 mt-0.5">${summary.inProgressCount}</div>
          <div class="text-[10px] text-sky-600/80 mt-0.5">Active executions</div>
        </div>

        <!-- 5. Pending / On Hold -->
        <div class="bg-amber-50/60 p-3 rounded-2xl border border-amber-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-amber-700 tracking-wider">Pending / Hold</div>
          <div class="text-xl font-bold font-display text-amber-700 mt-0.5">${summary.pendingCount + summary.onHoldCount}</div>
          <div class="text-[10px] text-amber-600/80 mt-0.5">${summary.pendingCount} pend &middot; ${summary.onHoldCount} hold</div>
        </div>

        <!-- 6. Completion Efficiency -->
        <div class="bg-teal-50/60 p-3 rounded-2xl border border-teal-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-teal-700 tracking-wider">Efficiency</div>
          <div class="text-xl font-bold font-display text-teal-700 mt-0.5">${summary.completionRate}%</div>
          <div class="text-[10px] text-teal-600/80 mt-0.5">Completion rate</div>
        </div>

        <!-- 7. Estimated Cost -->
        <div class="bg-purple-50/60 p-3 rounded-2xl border border-purple-200 shadow-2xs">
          <div class="text-[10px] font-semibold uppercase text-purple-700 tracking-wider">Estimated Cost</div>
          <div class="text-xs font-bold font-display text-purple-800 mt-1 truncate" title="${summary.formattedTotalCost}">
            ${summary.formattedTotalCost}
          </div>
          <div class="text-[10px] text-purple-600/80 mt-0.5">Period budget</div>
        </div>
      </div>

      <!-- Workstream Distribution Bar -->
      ${Object.keys(data.workstreams).length > 0 ? `
        <div class="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-2 text-[11px]">
          <span class="font-bold text-slate-600 uppercase tracking-wider text-[10px] flex items-center gap-1 shrink-0">
            <i data-lucide="layers" class="w-3.5 h-3.5 text-blue-600"></i> Workstream Mix:
          </span>
          ${Object.entries(data.workstreams).map(([ws, count]) => `
            <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
              <span>${ws}</span>
              <span class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">${count}</span>
            </span>
          `).join('')}
        </div>
      ` : ''}

      <!-- Status Tabs & Filter Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
        <div class="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-thin">
          <button onclick="setOpsReportTab('all')" class="px-3 py-1.5 rounded-xl font-semibold transition text-xs whitespace-nowrap ${opsReportState.activeTab === 'all' ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:text-slate-900'}">
            All Items (${data.allTasks.length})
          </button>
          <button onclick="setOpsReportTab('tasked')" class="px-3 py-1.5 rounded-xl font-semibold transition text-xs whitespace-nowrap ${opsReportState.activeTab === 'tasked' ? 'bg-blue-600 text-white shadow-xs' : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'}">
            Tasked in Period (${data.tasked.length})
          </button>
          <button onclick="setOpsReportTab('completed')" class="px-3 py-1.5 rounded-xl font-semibold transition text-xs whitespace-nowrap ${opsReportState.activeTab === 'completed' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'}">
            Completed in Period (${data.completed.length})
          </button>
          <button onclick="setOpsReportTab('in_progress')" class="px-3 py-1.5 rounded-xl font-semibold transition text-xs whitespace-nowrap ${opsReportState.activeTab === 'in_progress' ? 'bg-sky-600 text-white shadow-xs' : 'bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200'}">
            In Progress (${data.inProgress.length})
          </button>
          <button onclick="setOpsReportTab('pending')" class="px-3 py-1.5 rounded-xl font-semibold transition text-xs whitespace-nowrap ${opsReportState.activeTab === 'pending' ? 'bg-amber-600 text-white shadow-xs' : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'}">
            Pending / Hold (${data.pending.length + data.onHold.length})
          </button>
        </div>

        <div class="text-[11px] text-slate-500 font-medium shrink-0">
          Showing <span class="font-bold text-slate-800">${displayTasks.length}</span> deliverables in report
        </div>
      </div>

      <!-- Itemized Deliverables Table -->
      <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        ${displayTasks.length === 0 ? `
          <div class="p-10 text-center space-y-2 text-slate-400">
            <i data-lucide="folder-x" class="w-8 h-8 mx-auto text-slate-300"></i>
            <div class="font-semibold text-slate-700 text-sm">No Deliverables Found in this Period / Tab</div>
            <p class="text-xs text-slate-400 max-w-sm mx-auto">Try selecting another period (Daily, Weekly, or Monthly) or clearing search filters.</p>
          </div>
        ` : `
          <div class="overflow-x-auto max-h-[380px] scrollbar-thin">
            <table class="w-full text-left text-xs whitespace-nowrap">
              <thead class="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  <th class="py-2.5 px-3 w-10">No.</th>
                  <th class="py-2.5 px-3 min-w-[200px]">Task / Procurement Item</th>
                  <th class="py-2.5 px-3">Workstream</th>
                  <th class="py-2.5 px-3">Requested By</th>
                  <th class="py-2.5 px-3">Tasked Date</th>
                  <th class="py-2.5 px-3">Completed Date</th>
                  <th class="py-2.5 px-3">Status</th>
                  <th class="py-2.5 px-3">Priority</th>
                  <th class="py-2.5 px-3">Cost (LKR)</th>
                  <th class="py-2.5 px-3 min-w-[200px]">Action Notes</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${displayTasks.map(t => `
                  <tr class="hover:bg-slate-50/80 transition">
                    <td class="py-2 px-3 font-mono text-slate-500 font-bold">${t.no ?? t.id}</td>
                    <td class="py-2 px-3">
                      <div class="font-semibold text-slate-900">${t.title || 'Untitled Task'}</div>
                      ${t.assignedTo ? `<div class="text-[10px] text-slate-400">Assignee: ${t.assignedTo}</div>` : ''}
                    </td>
                    <td class="py-2 px-3">
                      <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        ${t.workstream || 'Operations'}
                      </span>
                    </td>
                    <td class="py-2 px-3 text-slate-700 font-medium">${t.requestedBy || '-'}</td>
                    <td class="py-2 px-3 font-mono text-[11px] ${t.isTaskedInPeriod ? 'font-bold text-blue-700 bg-blue-50/60 rounded px-1.5' : 'text-slate-600'}">
                      ${formatDisplayDate(t.taskedDate) || '-'}
                    </td>
                    <td class="py-2 px-3 font-mono text-[11px] ${t.isCompletedInPeriod ? 'font-bold text-emerald-700 bg-emerald-50/60 rounded px-1.5' : 'text-slate-600'}">
                      ${formatDisplayDate(t.completedDate) || '-'}
                    </td>
                    <td class="py-2 px-3">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusBadgeClass(t.status)}">
                        ${t.status || 'Pending'}
                      </span>
                    </td>
                    <td class="py-2 px-3">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${getPriorityBadgeClass(t.priority)}">
                        ${t.priority || 'Medium'}
                      </span>
                    </td>
                    <td class="py-2 px-3 font-mono text-[11px] text-slate-700">
                      ${t.estimatedCost || '-'}
                    </td>
                    <td class="py-2 px-3 text-slate-600 max-w-xs truncate" title="${t.notes || ''}">
                      ${t.notes || '-'}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <!-- Executive Sign-off Preview & Footer -->
      <div class="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-slate-500">
        <div>
          <span class="font-semibold text-slate-700">Prepared by:</span> ${getOpsReportPreparedByInfo().full} &middot; 
          <span class="font-semibold text-slate-700">Scope:</span> <span class="font-medium text-slate-800">${getOpsReportScopeInfo(opsReportState.userScope).title}</span>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="printOperationsReport()" class="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i> Print Official Report
          </button>
          <button onclick="closeModal()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition">
            Close
          </button>
        </div>
      </div>

    </div>
  `;
}

function setOpsReportPeriodType(type) {
  opsReportState.periodType = type;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportDailyDate(dateStr) {
  if (dateStr) opsReportState.dailyDate = dateStr;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportWeeklyDate(dateStr) {
  if (dateStr) opsReportState.weeklyDate = dateStr;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportMonthly(month, year) {
  if (month) opsReportState.monthlyMonth = month;
  if (year) opsReportState.monthlyYear = year;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportCustom(start, end) {
  if (start) opsReportState.customStart = start;
  if (end) opsReportState.customEnd = end;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportScope(scope) {
  opsReportState.userScope = scope;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportWorkstream(ws) {
  opsReportState.workstream = ws;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function setOpsReportTab(tab) {
  opsReportState.activeTab = tab;
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

function handleOpsReportSearch(q) {
  opsReportState.searchQuery = q || '';
  renderOperationsReportStudio();
  initAllDatePickers(document.getElementById('modalContent'));
  if (window.lucide) lucide.createIcons();
}

// Print Official Operations Tracker Report (A4 Document with Spillburg Letterhead)
function printOperationsReport() {
  const data = computeOperationsReportData(operationsTasks, opsReportState);
  const summary = data.summary;
  const bounds = data.bounds;
  const tasks = data.allTasks;

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the official print view.');
    return;
  }

  const generatedDateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const generatedTimeStr = new Date().toLocaleTimeString();
  const prepInfo = getOpsReportPreparedByInfo();
  const scopeInfo = getOpsReportScopeInfo(opsReportState.userScope);
  const userName = prepInfo.name;
  const userTitle = prepInfo.title;
  const userScopeDesc = scopeInfo.title;

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Operations Tracker Report - ${escapeHtml(bounds.label)} - Spillburg Holdings</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 12mm 15mm;
        }
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }
        body {
          font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.4;
          font-size: 11px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .no-print-toolbar {
          position: sticky;
          top: 0;
          z-index: 100;
          background: #0f172a;
          color: white;
          padding: 10px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-family: 'Inter', Arial, sans-serif;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        @media print {
          .no-print-toolbar {
            display: none !important;
          }
        }
        .report-page {
          max-width: 820px;
          margin: 0 auto;
          padding: 15px 0;
        }
        .header-table {
          width: 100%;
          border-bottom: 2px solid #059669;
          padding-bottom: 12px;
          margin-bottom: 14px;
        }
        .header-table td {
          vertical-align: middle;
        }
        .logo-img {
          height: 48px;
          object-fit: contain;
        }
        .company-title {
          font-size: 16px;
          font-weight: 400;
          color: #0f172a;
          letter-spacing: 0.5px;
        }
        .report-sub {
          font-size: 10px;
          color: #059669;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 1px;
        }
        .meta-box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 10px 14px;
          margin-bottom: 14px;
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
          font-size: 10.5px;
        }
        .meta-item strong {
          color: #475569;
          font-size: 9.5px;
          text-transform: uppercase;
          display: block;
          margin-bottom: 2px;
        }
        .kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 8px;
          margin-bottom: 16px;
        }
        .kpi-card {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 8px;
          text-align: center;
        }
        .kpi-title {
          font-size: 8.5px;
          text-transform: uppercase;
          font-weight: 700;
          color: #475569;
        }
        .kpi-value {
          font-size: 16px;
          font-weight: 400;
          color: #0f172a;
          margin-top: 2px;
        }
        .kpi-card.highlight-tasked { background: #eff6ff; border-color: #93c5fd; }
        .kpi-card.highlight-tasked .kpi-value { color: #1d4ed8; }
        .kpi-card.highlight-completed { background: #ecfdf5; border-color: #6ee7b7; }
        .kpi-card.highlight-completed .kpi-value { color: #047857; }
        .kpi-card.highlight-inprog { background: #f0f9ff; border-color: #7dd3fc; }
        .kpi-card.highlight-inprog .kpi-value { color: #0284c7; }
        .kpi-card.highlight-pending { background: #fffbeb; border-color: #fde68a; }
        .kpi-card.highlight-pending .kpi-value { color: #b45309; }
        .kpi-card.highlight-eff { background: #f0fdfa; border-color: #5eead4; }
        .kpi-card.highlight-eff .kpi-value { color: #0d9488; }
        
        .section-heading {
          font-size: 11px;
          font-weight: 700;
          color: #1e293b;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 6px;
          border-left: 3px solid #059669;
          padding-left: 6px;
        }
        .report-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 18px;
          font-size: 10px;
        }
        .report-table th {
          background: #f1f5f9;
          color: #334155;
          font-weight: 700;
          text-align: left;
          padding: 6px 8px;
          border: 1px solid #cbd5e1;
        }
        .report-table td {
          padding: 5px 8px;
          border: 1px solid #e2e8f0;
          vertical-align: top;
        }
        .report-table tr:nth-child(even) td {
          background: #f8fafc;
        }
        .badge {
          display: inline-block;
          padding: 1.5px 6px;
          border-radius: 4px;
          font-size: 8.5px;
          font-weight: 700;
          text-transform: uppercase;
        }
        .badge-completed { background: #d1fae5; color: #065f46; border: 1px solid #a7f3d0; }
        .badge-in-progress { background: #dbeafe; color: #1e40af; border: 1px solid #bfdbfe; }
        .badge-pending { background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
        .badge-on-hold { background: #f3e8ff; color: #6b21a8; border: 1px solid #e9d5ff; }
        
        .signoff-box {
          margin-top: 30px;
          padding-top: 15px;
          border-top: 1px solid #cbd5e1;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 40px;
          font-size: 10px;
          page-break-inside: avoid;
        }
        .signature-line {
          margin-top: 35px;
          border-top: 1px dotted #94a3b8;
          padding-top: 4px;
          font-weight: 700;
          color: #334155;
        }
      </style>
    </head>
    <body>
      <div class="no-print-toolbar">
        <div style="display: flex; align-items: center; gap: 10px;">
          <strong>Spillburg Holdings Portal</strong>
          <span style="opacity: 0.8; font-size: 12px;">&bull; Operations Audit Report (${escapeHtml(bounds.badge)})</span>
        </div>
        <div style="display: flex; gap: 10px; align-items: center;">
          <button onclick="window.print()" style="background: #059669; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 12px;">Print Document</button>
          <button onclick="window.close()" style="background: #475569; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 12px;">Close</button>
        </div>
      </div>

      <div class="report-page">
        <!-- Header -->
        <table class="header-table">
          <tr>
            <td style="width: 55px;">
              <img src="/public/logo.png" alt="Logo" class="logo-img">
            </td>
            <td>
              <div class="company-title">SPILLBURG HOLDINGS (PVT) LTD</div>
              <div class="report-sub">Corporate Operations Tracker & Deliverables Audit Report</div>
            </td>
            <td style="text-align: right; font-size: 10px; color: #64748b;">
              <div><strong>Doc Ref:</strong> SBL-OPS-${bounds.type.toUpperCase()}-${Date.now().toString().slice(-6)}</div>
              <div><strong>Generated:</strong> ${generatedDateStr} ${generatedTimeStr}</div>
            </td>
          </tr>
        </table>

        <!-- Metadata Box -->
        <div class="meta-box">
          <div class="meta-item">
            <strong>Reporting Period</strong>
            <span>${escapeHtml(bounds.label)}</span>
          </div>
          <div class="meta-item">
            <strong>Audited Scope</strong>
            <span>${escapeHtml(userScopeDesc)}</span>
          </div>
          <div class="meta-item">
            <strong>Prepared By</strong>
            <span>${escapeHtml(userName)} (${escapeHtml(userTitle)})</span>
          </div>
        </div>

        <!-- KPI Metrics Grid -->
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-title">Total In Scope</div>
            <div class="kpi-value">${summary.total}</div>
          </div>
          <div class="kpi-card highlight-tasked">
            <div class="kpi-title">Tasked In Period</div>
            <div class="kpi-value">${summary.taskedCount}</div>
          </div>
          <div class="kpi-card highlight-completed">
            <div class="kpi-title">Completed</div>
            <div class="kpi-value">${summary.completedCount}</div>
          </div>
          <div class="kpi-card highlight-inprog">
            <div class="kpi-title">In Progress</div>
            <div class="kpi-value">${summary.inProgressCount}</div>
          </div>
          <div class="kpi-card highlight-pending">
            <div class="kpi-title">Pending / Hold</div>
            <div class="kpi-value">${summary.pendingCount + summary.onHoldCount}</div>
          </div>
          <div class="kpi-card highlight-eff">
            <div class="kpi-title">Completion Rate</div>
            <div class="kpi-value">${summary.completionRate}%</div>
          </div>
        </div>

        <!-- Deliverables Table -->
        <div class="section-heading">Detailed Deliverables Audit (${tasks.length} Items)</div>
        <table class="report-table">
          <thead>
            <tr>
              <th style="width: 32px; text-align: center;">No.</th>
              <th style="width: 25%;">Task / Deliverable</th>
              <th style="width: 14%;">Workstream</th>
              <th style="width: 14%;">Requested By</th>
              <th style="width: 10%;">Tasked Date</th>
              <th style="width: 10%;">Completed Date</th>
              <th style="width: 11%;">Status</th>
              <th style="width: 16%;">Cost & Notes</th>
            </tr>
          </thead>
          <tbody>
            ${tasks.length === 0 ? `
              <tr><td colspan="8" style="text-align: center; padding: 20px; color: #94a3b8;">No deliverables recorded during this period.</td></tr>
            ` : tasks.map(t => {
    const statusClass = (t.status || '').toLowerCase() === 'completed' ? 'badge-completed'
      : ((t.status || '').toLowerCase() === 'in progress' ? 'badge-in-progress'
        : ((t.status || '').toLowerCase() === 'on hold' ? 'badge-on-hold' : 'badge-pending'));
    return `
                <tr>
                  <td style="text-align: center; font-family: monospace; font-weight: bold;">${t.no ?? t.id}</td>
                  <td>
                    <strong>${escapeHtml(t.title || 'Untitled')}</strong>
                    ${t.assignedTo ? `<div style="font-size: 8.5px; color: #64748b;">Assignee: ${escapeHtml(t.assignedTo)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(t.workstream || 'Operations')}</td>
                  <td>${escapeHtml(t.requestedBy || '-')}</td>
                  <td style="font-family: monospace;">${escapeHtml(formatDisplayDate(t.taskedDate) || '-')}</td>
                  <td style="font-family: monospace;">${escapeHtml(formatDisplayDate(t.completedDate) || '-')}</td>
                  <td><span class="badge ${statusClass}">${escapeHtml(t.status || 'Pending')}</span></td>
                  <td>
                    ${t.estimatedCost ? `<div style="font-weight: bold; color: #047857;">${escapeHtml(t.estimatedCost)}</div>` : ''}
                    <div style="font-size: 9px; color: #475569;">${escapeHtml(t.notes || '-')}</div>
                  </td>
                </tr>
              `;
  }).join('')}
          </tbody>
        </table>

        <!-- Sign-Off Section -->
        <div class="signoff-box">
          <div>
            <div style="color: #64748b; font-size: 9px; text-transform: uppercase;">Prepared & Compiled By:</div>
            <div style="margin-top: 4px; font-weight: 700; color: #0f172a;">${escapeHtml(prepInfo.name)}</div>
            <div style="color: #64748b;">${escapeHtml(prepInfo.title)}</div>
            <div class="signature-line">Officer Signature & Date: ______________</div>
          </div>
          <div>
            <div style="color: #64748b; font-size: 9px; text-transform: uppercase;">Verified & Approved By:</div>
            <div style="margin-top: 4px; font-weight: 700; color: #0f172a;">Executive Director / Management</div>
            <div style="color: #64748b;">Spillburg Holdings (Pvt) Ltd &bull; ${escapeHtml(scopeInfo.targetName)}</div>
            <div class="signature-line">Director Signature & Stamp: ______________</div>
          </div>
        </div>

      </div>

      <script>
        setTimeout(function() {
          window.print();
        }, 500);
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

// Export Operations Tracker Report to UTF-8 CSV
function exportOperationsReportCSV() {
  const data = computeOperationsReportData(operationsTasks, opsReportState);
  const rows = [];
  rows.push(["SPILLBURG HOLDINGS (PVT) LTD - OPERATIONS TRACKER DELIVERABLES REPORT"]);
  rows.push([`Reporting Period: ${data.bounds.label}`]);
  rows.push([`Generated On: ${new Date().toLocaleString()}`, `Scope: ${getOpsReportScopeInfo(opsReportState.userScope).title}`, `Prepared By: ${getOpsReportPreparedByInfo().full}`]);
  rows.push([]);
  rows.push(["EXECUTIVE METRICS SUMMARY"]);
  rows.push(["Total Deliverables in Scope", data.summary.total]);
  rows.push(["Tasked in Period", data.summary.taskedCount]);
  rows.push(["Completed in Period", data.summary.completedCount]);
  rows.push(["In Progress Deliverables", data.summary.inProgressCount]);
  rows.push(["Pending & On Hold", data.summary.pendingCount + data.summary.onHoldCount]);
  rows.push(["Completion Efficiency Rate", `${data.summary.completionRate}%`]);
  rows.push(["Total Estimated Expenditure", data.summary.formattedTotalCost]);
  rows.push([]);
  rows.push(["No.", "Task / Procurement Item", "Requested By", "Workstream", "Assigned To", "Tasked Date", "Completed Date", "Status", "Priority", "Estimated Cost (LKR)", "Notes / Action Details"]);

  data.allTasks.forEach(t => {
    rows.push([
      t.no ?? t.id,
      t.title || '',
      t.requestedBy || '',
      t.workstream || '',
      t.assignedTo || '',
      t.taskedDate || '',
      t.completedDate || '',
      t.status || '',
      t.priority || '',
      t.estimatedCost || '',
      t.notes || ''
    ]);
  });

  const csvContent = "\uFEFF" + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const pName = opsReportState.periodType;
  a.download = `Spillburg_Operations_Report_${pName}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Copy Formatted Executive Brief to Clipboard
function copyOperationsReportBrief() {
  const data = computeOperationsReportData(operationsTasks, opsReportState);
  const text = `*SPILLBURG HOLDINGS (PVT) LTD - OPERATIONS REPORT*
*Period:* ${data.bounds.label}
*Scope:* ${opsReportState.userScope === 'all' ? 'All Team Deliverables (Company-wide)' : 'Personal Tracker'}
*Generated:* ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}

*EXECUTIVE SUMMARY:*
• Total Deliverables in Scope: ${data.summary.total}
• Tasked in Period: ${data.summary.taskedCount}
• Completed in Period: ${data.summary.completedCount}
• Active In Progress: ${data.summary.inProgressCount}
• Pending / On Hold: ${data.summary.pendingCount + data.summary.onHoldCount}
• Completion Efficiency Rate: ${data.summary.completionRate}%
• Estimated Cost / Budget: ${data.summary.formattedTotalCost}

*WORKSTREAM BREAKDOWN:*
${Object.entries(data.workstreams).map(([ws, count]) => `• ${ws}: ${count}`).join('\n')}

*KEY DELIVERABLES AUDIT:*
${data.allTasks.slice(0, 12).map(t => `- [${t.status}] #${t.no ?? t.id} ${t.title} (${t.workstream} | Req: ${t.requestedBy || 'N/A'})`).join('\n')}
${data.allTasks.length > 12 ? `...plus ${data.allTasks.length - 12} additional deliverables in full report.` : ''}
`;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      alert('Executive Operations Brief successfully copied to clipboard!');
    }).catch(() => {
      prompt('Copy the executive brief below:', text);
    });
  } else {
    prompt('Copy the executive brief below:', text);
  }
}

// Dual Onboarding Modal (Customer Files)
function openDualOnboardModal() {
  if (!canEdit('customer_files')) {
    alert('You have Viewer access only on Customer Files.');
    return;
  }
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Dual Client File Onboarding</h3>
          <p class="text-[11px] text-slate-500">Automatically creates both Original File and Customer Copy records in Access database.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitDualOnboarding(event)" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Company / Client Name *</label>
          <input type="text" id="mDualCompName" required placeholder="e.g. Ceylon Prime Holdings (Pvt) Ltd" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Registration Number</label>
            <input type="text" id="mDualRegNo" placeholder="e.g. PV 00298172" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Date of Incorporation</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mDualIncorp" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Cupboard Destination</label>
            <select id="mDualCupboard" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Cupboard 1">Cupboard 1</option>
              <option value="Cupboard 2" selected>Cupboard 2</option>
              <option value="Cupboard 3">Cupboard 3</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Archive Box Number *</label>
            <input type="text" id="mDualBox" required placeholder="e.g. Box 11" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Execute Dual Onboarding</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

async function submitDualOnboarding(e) {
  e.preventDefault();
  const payload = {
    CompanyName: document.getElementById('mDualCompName').value.trim(),
    RegistrationNo: document.getElementById('mDualRegNo').value.trim(),
    DateOfIncorporation: formatDisplayDate(document.getElementById('mDualIncorp').value),
    Cupboard: document.getElementById('mDualCupboard').value,
    BoxNo: document.getElementById('mDualBox').value.trim()
  };

  try {
    const res = await fetch('/api/customer-files/dual', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderCustomerFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
      alert('Dual onboarding complete: Original and Customer Copy records generated in Access database.');
    } else {
      alert(data.error || 'Onboarding failed');
    }
  } catch (err) {
    alert('Error during dual onboarding');
  }
}

// Edit Customer File Record Modal
function openEditCustomerModal(no) {
  if (!canEdit('customer_files')) {
    alert('You have Viewer access only on Customer Files.');
    return;
  }
  const r = customerRecords.find(item => String(item.No) === String(no));
  if (!r) {
    alert(`File record #${no} not found.`);
    return;
  }

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Edit Customer Archive File</h3>
            <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold text-xs border border-emerald-200">
              Record #${r.No || no}
            </span>
          </div>
          <p class="text-[11px] text-slate-500">Update file metadata in the live Access database registry.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitEditCustomer(event, '${r.No || no}')" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Company / Entity Name *</label>
          <input type="text" id="mEditCustName" required value="${r['Company Name'] || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Registration No</label>
            <input type="text" id="mEditCustReg" value="${r['Registration No'] || ''}" placeholder="e.g. PV 00298172" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Date of Incorporation</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mEditCustIncorp" value="${formatDisplayDate(r['Date of Incorporation'])}" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Cupboard Destination *</label>
            <select id="mEditCustCupboard" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Cupboard 1" ${r.Cupboard === 'Cupboard 1' ? 'selected' : ''}>Cupboard 1 (Originals)</option>
              <option value="Cupboard 2" ${r.Cupboard === 'Cupboard 2' ? 'selected' : ''}>Cupboard 2 (Copies)</option>
              <option value="Cupboard 3" ${r.Cupboard === 'Cupboard 3' ? 'selected' : ''}>Cupboard 3 (Copies)</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Box Number *</label>
            <input type="text" id="mEditCustBox" required value="${r['Box No'] || ''}" placeholder="e.g. Box 11" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">File Type *</label>
            <select id="mEditCustType" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Original File" ${(r.Type || '').toLowerCase().includes('original') ? 'selected' : ''}>Original File</option>
              <option value="Customer Copy" ${(r.Type || '').toLowerCase().includes('copy') ? 'selected' : ''}>Customer Copy</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1">Category</label>
          <input type="text" id="mEditCustCategory" value="${r.Category || 'Customer Files'}" placeholder="e.g. Customer Files" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Changes</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

async function submitEditCustomer(e, no) {
  e.preventDefault();
  const payload = {
    No: no,
    'Company Name': document.getElementById('mEditCustName').value.trim(),
    'Registration No': document.getElementById('mEditCustReg').value.trim(),
    Cupboard: document.getElementById('mEditCustCupboard').value,
    'Box No': document.getElementById('mEditCustBox').value.trim(),
    Type: document.getElementById('mEditCustType').value,
    Category: document.getElementById('mEditCustCategory').value.trim() || 'Customer Files',
    'Date of Incorporation': formatDisplayDate(document.getElementById('mEditCustIncorp').value)
  };

  try {
    const res = await fetch(`/api/customer-files/${no}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderCustomerFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
      alert(`Record #${no} updated successfully.`);
    } else {
      alert(data.error || 'Update failed');
    }
  } catch (err) {
    alert('Error updating customer record');
  }
}

async function deleteCustomerRecord(no) {
  if (!canEdit('customer_files')) {
    alert('You have Viewer access only on Customer Files.');
    return;
  }
  if (!confirm(`Are you sure you want to delete file record #${no} from the Access database?`)) return;
  try {
    const res = await fetch(`/api/customer-files/${no}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      await loadInitialData();
      renderCustomerFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Delete failed');
    }
  } catch (e) {
    alert('Error deleting customer record');
  }
}

async function backupCustomerDatabase() {
  try {
    const res = await fetch('/api/customer-files/backup', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      alert(`Database backup generated successfully!\nFile: ${data.filename}\nLocation: customer_file_db/backups/`);
    } else {
      alert(data.error || 'Backup failed');
    }
  } catch (e) {
    alert('Error triggering backup');
  }
}

// Financial Add Modal
function openAddFinancialModal() {
  if (!canEdit('financial_files')) {
    alert('You have Viewer access only on Financial Files.');
    return;
  }
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Add Financial Tax Profile</h3>
          <p class="text-[11px] text-slate-500">Create a complete corporate or individual TIN, RAMIS IRD, and SSID profile.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitAddFinancial(event)" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Entity / Director Name *</label>
          <input type="text" id="mFinName" required placeholder="e.g. Lanka Prime Logistics Ltd" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Category</label>
            <select id="mFinCategory" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Corporate" selected>Corporate Entity</option>
              <option value="Individual">Individual / Director</option>
              <option value="Bilateral Council">Bilateral Council</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Registration No</label>
            <input type="text" id="mFinRegNo" placeholder="e.g. PV 11488" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Date of Incorp</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mFinDateIncorp" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Tax ID Number (TIN)</label>
            <input type="text" id="mFinTin" placeholder="e.g. 101081753" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Economic Code</label>
            <input type="text" id="mFinEcon" placeholder="e.g. 5229" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Portal PIN</label>
            <input type="text" id="mFinIrdPin" placeholder="e.g. remi1753" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Password</label>
            <input type="text" id="mFinIrdPwd" placeholder="e.g. remi(1)12345" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Registered Email</label>
            <input type="text" id="mFinIrdEmail" placeholder="e.g. spillburginfo@gmail.com" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">SSID Number</label>
            <input type="text" id="mFinSsid" placeholder="e.g. 1519446" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">SSID PIN</label>
            <input type="text" id="mFinSsidPin" placeholder="e.g. remi1234" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Director Name</label>
            <input type="text" id="mFinDirector" placeholder="e.g. Muhammad Ayub" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Director Passport / NIC</label>
            <input type="text" id="mFinDirectorId" placeholder="e.g. BD1130143 (Pakistan)" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Emails</label>
            <input type="text" id="mFinEmails" placeholder="Comma-separated emails" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Phones</label>
            <input type="text" id="mFinPhones" placeholder="Comma-separated numbers" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1">Filing Status / Audit History</label>
          <textarea id="mFinFiling" rows="2" placeholder="Record audited accounts submission dates and officer contacts..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"></textarea>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">General Notes</label>
            <input type="text" id="mFinNotes" placeholder="Internal compliance notes..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Linked Physical Register Photo</label>
            <div class="flex items-center gap-1.5">
              <input type="text" id="mFinPhoto" placeholder="Filename or upload photo..." class="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
              <button type="button" onclick="triggerFinancialPhotoUpload('mFinPhoto', 'mFinName')" class="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 transition" title="Upload scan/photo of physical register page">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i> Upload
              </button>
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Profile</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

function triggerFinancialPhotoUpload(targetInputId, entityNameInputId) {
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/jpeg,image/png,image/webp';
  fileInput.onchange = async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      alert('Image file exceeds 12 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result;
      if (!dataUrl) return;
      const entityName = document.getElementById(entityNameInputId)?.value || 'Entity';
      try {
        const res = await fetch('/api/financial-files/upload-photo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
          },
          body: JSON.stringify({
            filename: file.name,
            entityName,
            dataUrl
          })
        });
        const data = await res.json();
        if (data.success && data.photoFile) {
          const targetInput = document.getElementById(targetInputId);
          if (targetInput) targetInput.value = data.photoFile;
          showFinancialCopyToast(`Uploaded: ${data.photoFile}`);
        } else {
          alert(data.error || 'Photo upload failed.');
        }
      } catch (err) {
        alert('Photo upload error: ' + err.message);
      }
    };
    reader.readAsDataURL(file);
  };
  fileInput.click();
}

async function submitAddFinancial(e) {
  e.preventDefault();
  const payload = {
    entityName: document.getElementById('mFinName').value.trim(),
    category: document.getElementById('mFinCategory')?.value || 'Corporate',
    regNo: document.getElementById('mFinRegNo') ? document.getElementById('mFinRegNo').value.trim() : '',
    dateOfIncorp: formatDisplayDate(document.getElementById('mFinDateIncorp')?.value),
    tinNo: document.getElementById('mFinTin').value.trim(),
    economicCode: document.getElementById('mFinEcon').value.trim(),
    irdPin: document.getElementById('mFinIrdPin').value.trim(),
    irdPassword: document.getElementById('mFinIrdPwd').value.trim(),
    irdEmail: document.getElementById('mFinIrdEmail')?.value.trim() || '',
    ssid: document.getElementById('mFinSsid').value.trim(),
    ssidPin: document.getElementById('mFinSsidPin').value.trim(),
    directorName: document.getElementById('mFinDirector')?.value.trim() || '',
    directorPassportOrId: document.getElementById('mFinDirectorId')?.value.trim() || '',
    emails: document.getElementById('mFinEmails')?.value.trim() || '',
    phones: document.getElementById('mFinPhones')?.value.trim() || '',
    filingStatus: document.getElementById('mFinFiling').value.trim(),
    notes: document.getElementById('mFinNotes')?.value.trim() || '',
    photoFile: document.getElementById('mFinPhoto')?.value.trim() || ''
  };

  try {
    const res = await fetch('/api/financial-files', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderFinancialFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Failed to add financial profile');
    }
  } catch (err) {
    alert('Error saving financial profile');
  }
}

// Edit Financial File Record Modal
function openEditFinancialModal(id) {
  if (!canEdit('financial_files')) {
    alert('You have Viewer access only on Financial Files.');
    return;
  }
  const r = financialRecords.find(item => String(item.id) === String(id));
  if (!r) {
    alert('Financial profile record not found.');
    return;
  }

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Edit Financial Tax Profile</h3>
            <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold text-xs border border-emerald-200">
              ${r.category || 'Corporate'}
            </span>
          </div>
          <p class="text-[11px] text-slate-500">Update TIN, IRD credentials, SSID numbers, and director tax information.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitEditFinancial(event, '${r.id}')" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Entity / Director Name *</label>
          <input type="text" id="mEditFinName" required value="${r.entityName || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Category</label>
            <select id="mEditFinCategory" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="Corporate" ${r.category === 'Corporate' ? 'selected' : ''}>Corporate Entity</option>
              <option value="Individual" ${r.category === 'Individual' ? 'selected' : ''}>Individual / Director</option>
              <option value="Bilateral Council" ${r.category === 'Bilateral Council' ? 'selected' : ''}>Bilateral Council</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Registration No</label>
            <input type="text" id="mEditFinRegNo" value="${r.regNo || ''}" placeholder="e.g. PV 11488" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Date of Incorp</label>
            <div class="date-picker-wrapper">
              <input type="text" id="mEditFinDateIncorp" value="${formatDisplayDate(r.dateOfIncorp)}" data-calendar="true" placeholder="DD-MMM-YYYY" class="date-picker-input w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
              <i data-lucide="calendar" class="date-picker-icon"></i>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Tax ID Number (TIN)</label>
            <input type="text" id="mEditFinTin" value="${r.tinNo || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Economic Code</label>
            <input type="text" id="mEditFinEcon" value="${r.economicCode || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Portal PIN</label>
            <input type="text" id="mEditFinIrdPin" value="${r.irdPin || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Password</label>
            <input type="text" id="mEditFinIrdPwd" value="${r.irdPassword || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">IRD Registered Email</label>
            <input type="text" id="mEditFinIrdEmail" value="${r.irdEmail || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">SSID Number</label>
            <input type="text" id="mEditFinSsid" value="${r.ssid || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">SSID PIN</label>
            <input type="text" id="mEditFinSsidPin" value="${r.ssidPin || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Director Name</label>
            <input type="text" id="mEditFinDirector" value="${r.directorName || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Director Passport / ID</label>
            <input type="text" id="mEditFinDirectorId" value="${r.directorPassportOrId || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Emails</label>
            <input type="text" id="mEditFinEmails" value="${r.emails || ''}" placeholder="Comma-separated emails" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Phones</label>
            <input type="text" id="mEditFinPhones" value="${r.phones || ''}" placeholder="Comma-separated numbers" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="block font-semibold text-slate-700">Filing Status / Audit History</label>
            <button type="button" onclick="closeModal(); setTimeout(() => openFilingChecklistModal('${r.id}'), 120);" class="text-xs text-emerald-600 hover:text-emerald-700 font-semibold flex items-center gap-1 px-2.5 py-0.5 rounded-lg hover:bg-emerald-50 transition border border-emerald-200 shadow-2xs">
              <i data-lucide="clipboard-check" class="w-3.5 h-3.5"></i> Open Filing Checklist Modal
            </button>
          </div>
          <textarea id="mEditFinFiling" rows="2" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">${r.filingStatus || ''}</textarea>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">General Notes</label>
            <input type="text" id="mEditFinNotes" value="${r.notes || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Linked Physical Register Photo</label>
            <div class="flex items-center gap-1.5">
              <input type="text" id="mEditFinPhoto" value="${r.photoFile || ''}" placeholder="e.g. Register_01_Remi_Dream_Lanka.jpeg" class="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500 font-mono">
              <button type="button" onclick="triggerFinancialPhotoUpload('mEditFinPhoto', 'mEditFinName')" class="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 transition" title="Upload scan/photo of physical register page">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i> Upload
              </button>
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Profile</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(c);
  if (window.lucide) lucide.createIcons();
}

async function submitEditFinancial(e, id) {
  e.preventDefault();
  const payload = {
    entityName: document.getElementById('mEditFinName').value.trim(),
    category: document.getElementById('mEditFinCategory').value,
    regNo: document.getElementById('mEditFinRegNo').value.trim(),
    dateOfIncorp: formatDisplayDate(document.getElementById('mEditFinDateIncorp').value),
    tinNo: document.getElementById('mEditFinTin').value.trim(),
    economicCode: document.getElementById('mEditFinEcon').value.trim(),
    irdPin: document.getElementById('mEditFinIrdPin').value.trim(),
    irdPassword: document.getElementById('mEditFinIrdPwd').value.trim(),
    irdEmail: document.getElementById('mEditFinIrdEmail').value.trim(),
    ssid: document.getElementById('mEditFinSsid').value.trim(),
    ssidPin: document.getElementById('mEditFinSsidPin').value.trim(),
    directorName: document.getElementById('mEditFinDirector').value.trim(),
    directorPassportOrId: document.getElementById('mEditFinDirectorId').value.trim(),
    emails: document.getElementById('mEditFinEmails').value.trim(),
    phones: document.getElementById('mEditFinPhones').value.trim(),
    filingStatus: document.getElementById('mEditFinFiling').value.trim(),
    notes: document.getElementById('mEditFinNotes').value.trim(),
    photoFile: document.getElementById('mEditFinPhoto').value.trim()
  };

  try {
    const res = await fetch(`/api/financial-files/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      renderFinancialFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
      alert('Financial profile updated successfully.');
    } else {
      alert(data.error || 'Update failed');
    }
  } catch (err) {
    alert('Error updating financial profile');
  }
}

async function deleteFinancialRecord(id) {
  if (!canEdit('financial_files')) {
    alert('You have Viewer access only on Financial Files.');
    return;
  }
  if (!confirm('Are you sure you want to delete this financial record?')) return;
  try {
    const res = await fetch(`/api/financial-files/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      await loadInitialData();
      renderFinancialFiles(document.getElementById('mainContent'));
      if (window.lucide) lucide.createIcons();
    } else {
      alert(data.error || 'Delete failed');
    }
  } catch (e) {
    alert('Error deleting financial record');
  }
}

// ================= 4.1 STATUTORY FILING STATUS & COMPLIANCE CHECKLIST =================
const FILING_CHECKLIST_ITEMS = [
  { key: 'balanceSheet', label: 'Balance Sheet', subtitle: 'Statement of Financial Position', icon: 'scale' },
  { key: 'pnl', label: 'Profit & Loss (P&L)', subtitle: 'Income & Expenditure Statement', icon: 'trending-up' },
  { key: 'qt', label: 'Quarterly Tax (QT)', subtitle: 'Quarterly Advance Tax Schedules', icon: 'calendar' },
  { key: 'cashFlow', label: 'Cash Flow Statement', subtitle: 'Operating, Investing & Financing Cash Flow', icon: 'banknote' },
  { key: 'policies', label: 'Accounting Policies', subtitle: 'Significant Policies & Basis of Preparation', icon: 'book-open' },
  { key: 'taxation', label: 'Taxation Computation', subtitle: 'Taxable Income & CIT Computation Schedules', icon: 'calculator' },
  { key: 'notesToAccount', label: 'Notes to Accounts', subtitle: 'Disclosures, Fixed Asset & Ledger Schedules', icon: 'file-text' }
];

function getFilingChecklist(r, targetYear = null) {
  const raw = (r && r.filingChecklist && typeof r.filingChecklist === 'object') ? r.filingChecklist : null;
  if (raw) {
    if (targetYear && raw.byYear && typeof raw.byYear === 'object' && raw.byYear[targetYear] && raw.byYear[targetYear].items) {
      return { ...raw.byYear[targetYear], assessmentYear: targetYear };
    }
    if (!targetYear && raw.items) {
      return raw;
    }
    if (targetYear && raw.assessmentYear === targetYear && raw.items) {
      return raw;
    }
    if (targetYear && (!raw.byYear || !raw.byYear[targetYear])) {
      // Return fresh blank checklist for a newly switched assessment year that has no saved history yet
      return {
        assessmentYear: targetYear,
        stages: {
          draftAccounts: { status: "Pending", date: "", notes: "" },
          audit: { status: "Pending", date: "", auditor: "" },
          taxation: { status: "Pending", date: "", taxType: "CIT / ITR" },
          irdSubmission: { status: "Pending", date: "", refNo: "" }
        },
        items: {
          balanceSheet: { checked: false, status: "Pending", date: "", notes: "" },
          pnl: { checked: false, status: "Pending", date: "", notes: "" },
          qt: { checked: false, status: "Pending", date: "", notes: "" },
          cashFlow: { checked: false, status: "Pending", date: "", notes: "" },
          policies: { checked: false, status: "Pending", date: "", notes: "" },
          taxation: { checked: false, status: "Pending", date: "", notes: "" },
          notesToAccount: { checked: false, status: "Pending", date: "", notes: "" }
        },
        customNotes: ""
      };
    }
  }

  // Intelligent auto-detection from existing filingStatus text if available
  const text = (r && r.filingStatus ? r.filingStatus : '').toLowerCase();
  const isIrdSubmitted = text.includes('submitted') || text.includes('ird submitted');
  const isAudited = text.includes('audited') || text.includes('audit account');
  const isDraftDone = text.includes('draft account') || text.includes('final accounts') || isAudited || isIrdSubmitted;
  const isTaxDone = text.includes('tax') || text.includes('itr') || text.includes('ita') || text.includes('set') || text.includes('wht') || isIrdSubmitted;

  return {
    assessmentYear: targetYear || "2024/2025",
    stages: {
      draftAccounts: { status: isDraftDone ? "Completed" : "Pending", date: "", notes: "" },
      audit: { status: isAudited ? "Completed" : (isIrdSubmitted ? "Completed" : "Pending"), date: "", auditor: "" },
      taxation: { status: isTaxDone ? "Completed" : "Pending", date: "", taxType: "CIT / ITR" },
      irdSubmission: { status: isIrdSubmitted ? "Completed" : "Pending", date: "", refNo: "" }
    },
    items: {
      balanceSheet: { checked: isDraftDone, status: isDraftDone ? "Done" : "Pending", date: "", notes: "" },
      pnl: { checked: isDraftDone, status: isDraftDone ? "Done" : "Pending", date: "", notes: "" },
      qt: { checked: isTaxDone, status: isTaxDone ? "Done" : "Pending", date: "", notes: "" },
      cashFlow: { checked: isDraftDone, status: isDraftDone ? "Done" : "Pending", date: "", notes: "" },
      policies: { checked: isDraftDone, status: isDraftDone ? "Done" : "Pending", date: "", notes: "" },
      taxation: { checked: isTaxDone, status: isTaxDone ? "Done" : "Pending", date: "", notes: "" },
      notesToAccount: { checked: isDraftDone, status: isDraftDone ? "Done" : "Pending", date: "", notes: "" }
    },
    customNotes: ""
  };
}

function getFilingChecklistStats(r, targetYear = null) {
  const chk = getFilingChecklist(r, targetYear);
  let completed = 0;
  FILING_CHECKLIST_ITEMS.forEach(it => {
    if (chk.items && chk.items[it.key] && chk.items[it.key].checked) {
      completed++;
    }
  });

  const total = FILING_CHECKLIST_ITEMS.length;
  const percent = Math.round((completed / total) * 100);

  let stage = 'Draft Accounts';
  let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200';
  let icon = 'list-checks';
  let badgeText = `${completed}/${total} Ready`;

  if (chk.stages && chk.stages.irdSubmission && (chk.stages.irdSubmission.status === 'Completed' || chk.stages.irdSubmission.status === 'Acknowledged')) {
    stage = 'IRD Submitted';
  } else if (chk.stages && chk.stages.taxation && chk.stages.taxation.status === 'Completed') {
    stage = 'Tax Finalized';
  } else if (chk.stages && chk.stages.audit && chk.stages.audit.status === 'Completed') {
    stage = 'Audited';
  } else if (chk.stages && chk.stages.draftAccounts && chk.stages.draftAccounts.status === 'Completed') {
    stage = 'Draft Accounts Done';
  }

  if (completed === total) {
    badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100';
    icon = 'check-circle-2';
    badgeText = '7/7 Complete';
  } else if (completed >= 4) {
    badgeClass = 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100';
    icon = 'clipboard-check';
  } else if (completed > 0) {
    badgeClass = 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100';
    icon = 'clipboard-check';
  }

  return {
    completedCount: completed,
    total,
    percent,
    stage,
    badgeClass,
    icon,
    badgeText,
    assessmentYear: chk.assessmentYear || '2024/2025'
  };
}

function openFilingChecklistModal(recordId, selectedYear = '') {
  const r = financialRecords.find(x => x.id === recordId);
  if (!r) {
    alert('Financial entity not found.');
    return;
  }

  const targetYear = selectedYear || (finAssessmentYearFilter || null);
  const chk = getFilingChecklist(r, targetYear);
  const isEditor = canEdit('financial_files');
  const stats = getFilingChecklistStats(r, targetYear);

  const modalContent = document.getElementById('modalContent');
  modalContent.className = "bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 md:p-8 shadow-2xl relative fade-in";

  modalContent.innerHTML = `
    <div class="space-y-6">
      <!-- Header Bar -->
      <div class="flex items-start justify-between pb-4 border-b border-slate-200">
        <div class="flex items-start gap-3">
          <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-md shrink-0">
            <i data-lucide="clipboard-check" class="w-6 h-6"></i>
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="font-display font-bold text-lg text-slate-900">${r.entityName || 'Unnamed Entity'}</h3>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${r.category === 'Corporate' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}">
                ${r.category || 'Corporate'}
              </span>
              ${isEditor ? `
                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <i data-lucide="shield-check" class="w-3 h-3"></i> Editor Access Active
                </span>
              ` : `
                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1">
                  <i data-lucide="lock" class="w-3 h-3"></i> Viewer (Read-Only)
                </span>
              `}
            </div>
            <p class="text-xs text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
              <span><strong>TIN:</strong> <span class="font-mono text-slate-700 font-bold">${r.tinNo || 'Not Assigned'}</span></span>
              <span>&bull;</span>
              <span><strong>SSID:</strong> <span class="font-mono text-slate-700">${r.ssid || 'None'}</span></span>
              ${r.directorName ? `<span>&bull;</span><span><strong>Director:</strong> <span class="text-slate-700">${r.directorName}</span></span>` : ''}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="printSingleFinancialEntityDossier('${r.id}')" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition" title="Print / Save as PDF Dossier for this entity">
            <i data-lucide="printer" class="w-3.5 h-3.5 text-slate-600"></i> Print / PDF Dossier
          </button>
          <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>
      </div>

      <!-- Executive Compliance & Progress Meter Card -->
      <div class="p-4 md:p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white shadow-md">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-emerald-400 text-xs font-bold uppercase tracking-wider">Statutory Financial Filing</span>
              <span class="text-slate-400 text-xs">&bull;</span>
              <span class="text-slate-300 text-xs font-medium">Multi-Year Compliance Pipeline</span>
            </div>
            <div class="text-xl md:text-2xl font-bold flex items-center gap-3">
              <span id="chkProgressText">${stats.completedCount} of 7 Deliverables Ready</span>
              <span id="chkProgressBadge" class="text-xs px-2.5 py-1 rounded-full font-semibold ${stats.percent === 100 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}">
                ${stats.percent}% Complete
              </span>
            </div>
          </div>

          <div class="flex items-center gap-3 bg-white/10 backdrop-blur-md px-3.5 py-2 rounded-xl border border-white/10">
            <label class="text-xs font-semibold text-slate-300">Assessment Year:</label>
            <select id="chkAssessmentYear" onchange="handleChecklistYearSwitch('${r.id}', this.value)" class="bg-slate-800 text-white border border-slate-600 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:border-emerald-400">
              <option value="2025/2026" ${chk.assessmentYear === '2025/2026' ? 'selected' : ''}>Year 2025/2026</option>
              <option value="2024/2025" ${chk.assessmentYear === '2024/2025' ? 'selected' : ''}>Year 2024/2025</option>
              <option value="2023/2024" ${chk.assessmentYear === '2023/2024' ? 'selected' : ''}>Year 2023/2024</option>
              <option value="2022/2023" ${chk.assessmentYear === '2022/2023' ? 'selected' : ''}>Year 2022/2023</option>
            </select>
          </div>
        </div>

        <!-- Live Progress Bar -->
        <div class="w-full bg-slate-700/60 rounded-full h-2.5 mt-4 overflow-hidden p-0.5 border border-white/10">
          <div id="chkProgressBar" class="h-full rounded-full checklist-progress-bar ${stats.percent === 100 ? 'bg-emerald-400' : 'bg-gradient-to-r from-blue-400 to-emerald-400'}" style="width: ${stats.percent}%"></div>
        </div>

        <!-- Visual 4-Stage Workflow Stepper -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 mt-4 pt-3 border-t border-white/10 text-xs">
          <div class="flex items-center gap-2">
            <div id="stepDot_draft" class="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${chk.stages.draftAccounts.status === 'Completed' ? 'bg-emerald-400 text-slate-900' : 'bg-slate-700 text-slate-300'}">1</div>
            <div>
              <div class="font-semibold text-slate-200">Draft Accounts</div>
              <div id="stepLbl_draft" class="text-[10px] text-slate-400">${chk.stages.draftAccounts.status || 'Pending'}</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <div id="stepDot_audit" class="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${chk.stages.audit.status === 'Completed' ? 'bg-emerald-400 text-slate-900' : 'bg-slate-700 text-slate-300'}">2</div>
            <div>
              <div class="font-semibold text-slate-200">Audit</div>
              <div id="stepLbl_audit" class="text-[10px] text-slate-400">${chk.stages.audit.status || 'Pending'}</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <div id="stepDot_tax" class="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${chk.stages.taxation.status === 'Completed' ? 'bg-emerald-400 text-slate-900' : 'bg-slate-700 text-slate-300'}">3</div>
            <div>
              <div class="font-semibold text-slate-200">Taxation</div>
              <div id="stepLbl_tax" class="text-[10px] text-slate-400">${chk.stages.taxation.status || 'Pending'}</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <div id="stepDot_ird" class="w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${chk.stages.irdSubmission.status === 'Completed' ? 'bg-emerald-400 text-slate-900' : 'bg-slate-700 text-slate-300'}">4</div>
            <div>
              <div class="font-semibold text-slate-200">IRD Submission</div>
              <div id="stepLbl_ird" class="text-[10px] text-slate-400">${chk.stages.irdSubmission.status || 'Pending'}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Section 1: The 4 Core Workflow Milestones -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h4 class="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <i data-lucide="workflow" class="w-4 h-4 text-emerald-600"></i>
            Workflow Milestones (Draft Accounts, Audit, Taxation, IRD Submission)
          </h4>
          <span class="text-xs text-slate-400">Manage statutory timeline & dates</span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <!-- Milestone 1: Draft Accounts -->
          <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-emerald-300 transition space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                <i data-lucide="file-text" class="w-3.5 h-3.5 text-blue-600"></i> Draft Accounts
              </span>
              <select id="mChkDraftStatus" onchange="handleMilestoneStatusChange('draft', this.value)" ${!isEditor ? 'disabled' : ''} class="text-[11px] font-semibold rounded-lg px-2 py-1 border border-slate-200 bg-white text-slate-800 focus:outline-none">
                <option value="Pending" ${chk.stages.draftAccounts.status === 'Pending' ? 'selected' : ''}>Pending</option>
                <option value="In Progress" ${chk.stages.draftAccounts.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                <option value="Completed" ${chk.stages.draftAccounts.status === 'Completed' ? 'selected' : ''}>Completed</option>
              </select>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Completion Date</label>
              <div class="date-picker-wrapper">
                <input type="text" id="mChkDraftDate" value="${formatDisplayDate(chk.stages.draftAccounts.date)}" data-calendar="true" placeholder="DD-MMM-YYYY" ${!isEditor ? 'disabled' : ''} class="date-picker-input w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
                <i data-lucide="calendar" class="date-picker-icon"></i>
              </div>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Prepared By / Notes</label>
              <input type="text" id="mChkDraftNotes" value="${chk.stages.draftAccounts.notes || ''}" placeholder="e.g. In-house Accountant" ${!isEditor ? 'disabled' : ''} class="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
            </div>
          </div>

          <!-- Milestone 2: Audit -->
          <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-emerald-300 transition space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                <i data-lucide="shield-check" class="w-3.5 h-3.5 text-purple-600"></i> Audit Process
              </span>
              <select id="mChkAuditStatus" onchange="handleMilestoneStatusChange('audit', this.value)" ${!isEditor ? 'disabled' : ''} class="text-[11px] font-semibold rounded-lg px-2 py-1 border border-slate-200 bg-white text-slate-800 focus:outline-none">
                <option value="Pending" ${chk.stages.audit.status === 'Pending' ? 'selected' : ''}>Pending</option>
                <option value="In Progress" ${chk.stages.audit.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                <option value="Completed" ${chk.stages.audit.status === 'Completed' ? 'selected' : ''}>Audited / Signed</option>
                <option value="Exempt" ${chk.stages.audit.status === 'Exempt' ? 'selected' : ''}>Exempt / N/A</option>
              </select>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Audit Sign-Off Date</label>
              <div class="date-picker-wrapper">
                <input type="text" id="mChkAuditDate" value="${formatDisplayDate(chk.stages.audit.date)}" data-calendar="true" placeholder="DD-MMM-YYYY" ${!isEditor ? 'disabled' : ''} class="date-picker-input w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
                <i data-lucide="calendar" class="date-picker-icon"></i>
              </div>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Auditor / Firm</label>
              <input type="text" id="mChkAuditAuditor" value="${chk.stages.audit.auditor || ''}" placeholder="e.g. Audit firm / sign-off" ${!isEditor ? 'disabled' : ''} class="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
            </div>
          </div>

          <!-- Milestone 3: Taxation -->
          <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-emerald-300 transition space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                <i data-lucide="calculator" class="w-3.5 h-3.5 text-amber-600"></i> Taxation
              </span>
              <select id="mChkTaxStatus" onchange="handleMilestoneStatusChange('tax', this.value)" ${!isEditor ? 'disabled' : ''} class="text-[11px] font-semibold rounded-lg px-2 py-1 border border-slate-200 bg-white text-slate-800 focus:outline-none">
                <option value="Pending" ${chk.stages.taxation.status === 'Pending' ? 'selected' : ''}>Pending</option>
                <option value="In Progress" ${chk.stages.taxation.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                <option value="Completed" ${chk.stages.taxation.status === 'Completed' ? 'selected' : ''}>Finalized</option>
              </select>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Tax Computation Date</label>
              <div class="date-picker-wrapper">
                <input type="text" id="mChkTaxDate" value="${formatDisplayDate(chk.stages.taxation.date)}" data-calendar="true" placeholder="DD-MMM-YYYY" ${!isEditor ? 'disabled' : ''} class="date-picker-input w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
                <i data-lucide="calendar" class="date-picker-icon"></i>
              </div>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Tax Type / Scheme</label>
              <input type="text" id="mChkTaxType" value="${chk.stages.taxation.taxType || ''}" placeholder="e.g. CIT / ITR / SET" ${!isEditor ? 'disabled' : ''} class="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
            </div>
          </div>

          <!-- Milestone 4: IRD Submission -->
          <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-emerald-300 transition space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                <i data-lucide="send" class="w-3.5 h-3.5 text-emerald-600"></i> IRD Submission
              </span>
              <select id="mChkIrdStatus" onchange="handleMilestoneStatusChange('ird', this.value)" ${!isEditor ? 'disabled' : ''} class="text-[11px] font-semibold rounded-lg px-2 py-1 border border-slate-200 bg-white text-slate-800 focus:outline-none">
                <option value="Pending" ${chk.stages.irdSubmission.status === 'Pending' ? 'selected' : ''}>Not Submitted</option>
                <option value="Drafted" ${chk.stages.irdSubmission.status === 'Drafted' ? 'selected' : ''}>Drafted on RAMIS</option>
                <option value="Completed" ${chk.stages.irdSubmission.status === 'Completed' ? 'selected' : ''}>Submitted to IRD</option>
                <option value="Acknowledged" ${chk.stages.irdSubmission.status === 'Acknowledged' ? 'selected' : ''}>Acknowledged</option>
              </select>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">IRD Submission Date</label>
              <div class="date-picker-wrapper">
                <input type="text" id="mChkIrdDate" value="${formatDisplayDate(chk.stages.irdSubmission.date)}" data-calendar="true" placeholder="DD-MMM-YYYY" ${!isEditor ? 'disabled' : ''} class="date-picker-input w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500">
                <i data-lucide="calendar" class="date-picker-icon"></i>
              </div>
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">RAMIS DIN / Ref No</label>
              <input type="text" id="mChkIrdRef" value="${chk.stages.irdSubmission.refNo || ''}" placeholder="e.g. DIN #2026-88192" ${!isEditor ? 'disabled' : ''} class="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-500 font-mono">
            </div>
          </div>
        </div>
      </div>

      <!-- Section 2: The 7 Core Deliverables Checklist -->
      <div class="space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 class="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <i data-lucide="check-square" class="w-4 h-4 text-emerald-600"></i>
              Statutory Deliverables Checklist (7 Core Components)
            </h4>
            <p class="text-xs text-slate-500">Balance sheet, PNL, QT, Cash flow, policies, taxation, notes to account</p>
          </div>
          ${isEditor ? `
            <div class="flex items-center gap-2">
              <button type="button" onclick="handleBatchChecklistToggle(true)" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold rounded-lg border border-emerald-200 text-xs transition flex items-center gap-1 shadow-2xs">
                <i data-lucide="check-check" class="w-3.5 h-3.5"></i> Mark All Ready
              </button>
              <button type="button" onclick="handleBatchChecklistToggle(false)" class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium rounded-lg text-xs transition">
                Reset All
              </button>
            </div>
          ` : ''}
        </div>

        <!-- 7 Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3" id="checklistCardsContainer">
          ${FILING_CHECKLIST_ITEMS.map(it => {
    const itemData = (chk.items && chk.items[it.key]) ? chk.items[it.key] : { checked: false, status: 'Pending', date: '', notes: '' };
    return `
              <div id="card_${it.key}" class="checklist-card p-3.5 rounded-xl border ${itemData.checked ? 'checked border-emerald-300' : 'border-slate-200 bg-white'} space-y-2">
                <div class="flex items-start justify-between gap-3">
                  <label class="flex items-start gap-2.5 cursor-pointer select-none">
                    <input type="checkbox" id="chk_${it.key}" onchange="handleItemCheckChange('${it.key}')" ${itemData.checked ? 'checked' : ''} ${!isEditor ? 'disabled' : ''} class="w-4 h-4 mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300">
                    <div>
                      <div class="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                        <i data-lucide="${it.icon}" class="w-3.5 h-3.5 text-emerald-600"></i> ${it.label}
                      </div>
                      <div class="text-[11px] text-slate-500">${it.subtitle}</div>
                    </div>
                  </label>
                  <select id="stat_${it.key}" onchange="handleItemSelectChange('${it.key}')" ${!isEditor ? 'disabled' : ''} class="text-[11px] font-semibold rounded-lg px-2 py-1 border border-slate-200 bg-white text-slate-700 focus:outline-none">
                    <option value="Done" ${itemData.status === 'Done' ? 'selected' : ''}>Done / Ready</option>
                    <option value="In Progress" ${itemData.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                    <option value="Pending" ${itemData.status === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option value="N/A" ${itemData.status === 'N/A' ? 'selected' : ''}>N/A</option>
                  </select>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-100/80">
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Date</label>
                    <div class="date-picker-wrapper">
                      <input type="text" id="date_${it.key}" value="${formatDisplayDate(itemData.date)}" data-calendar="true" placeholder="DD-MMM-YYYY" ${!isEditor ? 'disabled' : ''} class="date-picker-input w-full text-[11px] px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:border-emerald-500">
                      <i data-lucide="calendar" class="date-picker-icon"></i>
                    </div>
                  </div>
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">Reference / Notes</label>
                    <input type="text" id="notes_${it.key}" value="${itemData.notes || ''}" placeholder="e.g. Audited BS signed" ${!isEditor ? 'disabled' : ''} class="w-full text-[11px] px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:border-emerald-500">
                  </div>
                </div>
              </div>
            `;
  }).join('')}
        </div>
      </div>

      <!-- Section 3: Synchronized Filing Status & Notes -->
      <div class="space-y-3 pt-2 border-t border-slate-200">
        <div class="flex items-center justify-between">
          <label class="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <i data-lucide="align-left" class="w-4 h-4 text-emerald-600"></i>
            Filing Status Text & Submission Log
          </label>
          ${isEditor ? `
            <button type="button" onclick="handleAutoGenerateSummary('${r.id}')" class="text-xs text-emerald-700 hover:text-emerald-800 font-semibold flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition shadow-2xs">
              <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-600"></i> Auto-Generate Summary from Checklist
            </button>
          ` : ''}
        </div>
        <div>
          <textarea id="mChkFilingStatus" rows="2" ${!isEditor ? 'disabled' : ''} placeholder="Year 2024/2025 Audited Accounts & Returns submitted to IRD..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">${r.filingStatus || ''}</textarea>
          <p class="text-[11px] text-slate-400 mt-1">This text updates the main Financial Files table, status filter, and search index.</p>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Additional Internal Compliance Notes</label>
          <textarea id="mChkCustomNotes" rows="2" ${!isEditor ? 'disabled' : ''} placeholder="Auditor contact details, liaison officer notes, tax queries..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">${chk.customNotes || ''}</textarea>
        </div>
      </div>

      <!-- Modal Actions Footer -->
      <div class="pt-4 flex items-center justify-between border-t border-slate-200">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold text-xs transition">
          Close
        </button>

        <div class="flex items-center gap-2">
          ${isEditor ? `
            <button type="button" onclick="submitFilingChecklist('${r.id}')" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition shadow-md flex items-center gap-2">
              <i data-lucide="save" class="w-4 h-4"></i> Save Filing Checklist & Status
            </button>
          ` : `
            <button disabled class="px-5 py-2.5 rounded-xl bg-slate-200 text-slate-400 font-semibold text-xs cursor-not-allowed flex items-center gap-2">
              <i data-lucide="lock" class="w-4 h-4"></i> Read-Only Mode
            </button>
          `}
        </div>
      </div>
    </div>
  `;

  document.getElementById('modalBackdrop').classList.remove('hidden');
  initAllDatePickers(modalContent);
  if (window.lucide) lucide.createIcons();
}

function handleItemCheckChange(key) {
  const chk = document.getElementById(`chk_${key}`);
  const card = document.getElementById(`card_${key}`);
  const stat = document.getElementById(`stat_${key}`);
  if (!chk || !card || !stat) return;

  if (chk.checked) {
    card.classList.add('checked', 'border-emerald-300');
    card.classList.remove('border-slate-200', 'bg-white');
    if (stat.value === 'Pending') stat.value = 'Done';
  } else {
    card.classList.remove('checked', 'border-emerald-300');
    card.classList.add('border-slate-200', 'bg-white');
    if (stat.value === 'Done') stat.value = 'Pending';
  }

  updateChecklistLiveCount();
}

function handleItemSelectChange(key) {
  const chk = document.getElementById(`chk_${key}`);
  const card = document.getElementById(`card_${key}`);
  const stat = document.getElementById(`stat_${key}`);
  if (!chk || !card || !stat) return;

  if (stat.value === 'Done') {
    chk.checked = true;
    card.classList.add('checked', 'border-emerald-300');
    card.classList.remove('border-slate-200', 'bg-white');
  } else if (stat.value === 'Pending' || stat.value === 'N/A') {
    chk.checked = false;
    card.classList.remove('checked', 'border-emerald-300');
    card.classList.add('border-slate-200', 'bg-white');
  }

  updateChecklistLiveCount();
}

function handleMilestoneStatusChange(stage, value) {
  const lbl = document.getElementById(`stepLbl_${stage}`);
  const dot = document.getElementById(`stepDot_${stage}`);
  if (lbl) lbl.textContent = value;
  if (dot) {
    if (value === 'Completed') {
      dot.className = "w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] bg-emerald-400 text-slate-900";
    } else if (value === 'In Progress' || value === 'Drafted') {
      dot.className = "w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] bg-blue-400 text-slate-900";
    } else {
      dot.className = "w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] bg-slate-700 text-slate-300";
    }
  }
}

function handleBatchChecklistToggle(selectAll) {
  FILING_CHECKLIST_ITEMS.forEach(it => {
    const chk = document.getElementById(`chk_${it.key}`);
    const card = document.getElementById(`card_${it.key}`);
    const stat = document.getElementById(`stat_${it.key}`);
    if (chk && card && stat) {
      chk.checked = selectAll;
      stat.value = selectAll ? 'Done' : 'Pending';
      if (selectAll) {
        card.classList.add('checked', 'border-emerald-300');
        card.classList.remove('border-slate-200', 'bg-white');
      } else {
        card.classList.remove('checked', 'border-emerald-300');
        card.classList.add('border-slate-200', 'bg-white');
      }
    }
  });

  if (selectAll) {
    const draft = document.getElementById('mChkDraftStatus');
    const audit = document.getElementById('mChkAuditStatus');
    const tax = document.getElementById('mChkTaxStatus');
    const ird = document.getElementById('mChkIrdStatus');
    if (draft) { draft.value = 'Completed'; handleMilestoneStatusChange('draft', 'Completed'); }
    if (audit) { audit.value = 'Completed'; handleMilestoneStatusChange('audit', 'Completed'); }
    if (tax) { tax.value = 'Completed'; handleMilestoneStatusChange('tax', 'Completed'); }
    if (ird) { ird.value = 'Completed'; handleMilestoneStatusChange('ird', 'Completed'); }
  }

  updateChecklistLiveCount();
}

function updateChecklistLiveCount() {
  let completed = 0;
  FILING_CHECKLIST_ITEMS.forEach(it => {
    const chk = document.getElementById(`chk_${it.key}`);
    if (chk && chk.checked) completed++;
  });

  const total = FILING_CHECKLIST_ITEMS.length;
  const percent = Math.round((completed / total) * 100);

  const textEl = document.getElementById('chkProgressText');
  const badgeEl = document.getElementById('chkProgressBadge');
  const barEl = document.getElementById('chkProgressBar');

  if (textEl) textEl.textContent = `${completed} of ${total} Deliverables Ready`;
  if (badgeEl) {
    badgeEl.textContent = `${percent}% Complete`;
    if (percent === 100) {
      badgeEl.className = 'text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
    } else {
      badgeEl.className = 'text-xs px-2.5 py-1 rounded-full font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30';
    }
  }
  if (barEl) {
    barEl.style.width = `${percent}%`;
    barEl.className = `h-full rounded-full checklist-progress-bar ${percent === 100 ? 'bg-emerald-400' : 'bg-gradient-to-r from-blue-400 to-emerald-400'}`;
  }
}

function handleAutoGenerateSummary(recordId) {
  const r = financialRecords.find(x => x.id === recordId);
  const year = document.getElementById('chkAssessmentYear')?.value || '2024/2025';

  const draftStatus = document.getElementById('mChkDraftStatus')?.value || 'Pending';
  const draftDate = formatDisplayDate(document.getElementById('mChkDraftDate')?.value);

  const auditStatus = document.getElementById('mChkAuditStatus')?.value || 'Pending';
  const auditDate = formatDisplayDate(document.getElementById('mChkAuditDate')?.value);

  const taxStatus = document.getElementById('mChkTaxStatus')?.value || 'Pending';
  const taxDate = formatDisplayDate(document.getElementById('mChkTaxDate')?.value);

  const irdStatus = document.getElementById('mChkIrdStatus')?.value || 'Pending';
  const irdDate = formatDisplayDate(document.getElementById('mChkIrdDate')?.value);
  const irdRef = document.getElementById('mChkIrdRef')?.value || '';

  const completedItems = [];
  FILING_CHECKLIST_ITEMS.forEach(it => {
    const chk = document.getElementById(`chk_${it.key}`);
    if (chk && chk.checked) {
      completedItems.push(it.label);
    }
  });

  const parts = [`Year ${year}`];
  if (draftStatus === 'Completed') {
    parts.push(`Draft Accounts Done${draftDate ? ' (' + draftDate + ')' : ''}`);
  }
  if (auditStatus === 'Completed') {
    parts.push(`Audited Account Done${auditDate ? ' (' + auditDate + ')' : ''}`);
  }
  if (taxStatus === 'Completed') {
    parts.push(`Tax Returns Finalized${taxDate ? ' (' + taxDate + ')' : ''}`);
  }
  if (irdStatus === 'Completed' || irdStatus === 'Acknowledged') {
    parts.push(`IRD Submitted${irdDate ? ' on ' + irdDate : ''}${irdRef ? ' (Ref: ' + irdRef + ')' : ''}`);
  } else if (irdStatus === 'Drafted') {
    parts.push(`Drafted on RAMIS System${irdDate ? ' (' + irdDate + ')' : ''}`);
  }

  if (completedItems.length > 0) {
    parts.push(`Checklist: [${completedItems.join(', ')} Ready]`);
  }

  const generated = parts.join('; ');
  const txtArea = document.getElementById('mChkFilingStatus');
  if (txtArea) {
    txtArea.value = generated;
  }
}

function handleChecklistYearSwitch(recordId, newYear) {
  openFilingChecklistModal(recordId, newYear);
}

async function submitFilingChecklist(recordId) {
  if (!canEdit('financial_files')) {
    alert('Editor privileges required to update statutory filing checklist.');
    return;
  }

  const items = {};
  FILING_CHECKLIST_ITEMS.forEach(it => {
    const chk = document.getElementById(`chk_${it.key}`);
    const stat = document.getElementById(`stat_${it.key}`);
    const dt = document.getElementById(`date_${it.key}`);
    const nt = document.getElementById(`notes_${it.key}`);
    items[it.key] = {
      checked: chk ? chk.checked : false,
      status: stat ? stat.value : 'Pending',
      date: dt ? formatDisplayDate(dt.value) : '',
      notes: nt ? nt.value.trim() : ''
    };
  });

  const stages = {
    draftAccounts: {
      status: document.getElementById('mChkDraftStatus')?.value || 'Pending',
      date: formatDisplayDate(document.getElementById('mChkDraftDate')?.value),
      notes: document.getElementById('mChkDraftNotes')?.value.trim() || ''
    },
    audit: {
      status: document.getElementById('mChkAuditStatus')?.value || 'Pending',
      date: formatDisplayDate(document.getElementById('mChkAuditDate')?.value),
      auditor: document.getElementById('mChkAuditAuditor')?.value.trim() || ''
    },
    taxation: {
      status: document.getElementById('mChkTaxStatus')?.value || 'Pending',
      date: formatDisplayDate(document.getElementById('mChkTaxDate')?.value),
      taxType: document.getElementById('mChkTaxType')?.value.trim() || ''
    },
    irdSubmission: {
      status: document.getElementById('mChkIrdStatus')?.value || 'Pending',
      date: formatDisplayDate(document.getElementById('mChkIrdDate')?.value),
      refNo: document.getElementById('mChkIrdRef')?.value.trim() || ''
    }
  };

  const assessmentYear = document.getElementById('chkAssessmentYear')?.value || '2024/2025';
  const customNotes = document.getElementById('mChkCustomNotes')?.value.trim() || '';
  const filingStatus = document.getElementById('mChkFilingStatus')?.value.trim() || '';

  const rec = financialRecords.find(x => x.id === recordId);
  const existingRaw = (rec && rec.filingChecklist && typeof rec.filingChecklist === 'object') ? rec.filingChecklist : {};
  const existingByYear = (existingRaw.byYear && typeof existingRaw.byYear === 'object') ? { ...existingRaw.byYear } : {};
  if (existingRaw.assessmentYear && existingRaw.items && !existingByYear[existingRaw.assessmentYear]) {
    existingByYear[existingRaw.assessmentYear] = {
      assessmentYear: existingRaw.assessmentYear,
      stages: existingRaw.stages,
      items: existingRaw.items,
      customNotes: existingRaw.customNotes || '',
      updatedAt: existingRaw.updatedAt,
      updatedBy: existingRaw.updatedBy
    };
  }

  const yearSnapshot = {
    assessmentYear,
    stages,
    items,
    customNotes,
    updatedAt: new Date().toISOString(),
    updatedBy: currentUser?.username || 'editor'
  };
  existingByYear[assessmentYear] = yearSnapshot;

  const filingChecklist = {
    ...yearSnapshot,
    byYear: existingByYear
  };

  try {
    const res = await fetch(`/api/financial-files/${recordId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        filingChecklist,
        filingStatus
      })
    });

    const data = await res.json();
    if (data.success) {
      if (rec) {
        rec.filingChecklist = filingChecklist;
        rec.filingStatus = filingStatus;
      }

      closeModal();
      if (currentView === 'financial_files') {
        renderFinancialFiles(document.getElementById('mainContent'));
      }
      if (window.lucide) lucide.createIcons();
      alert(`Statutory filing checklist (${assessmentYear}) and status updated successfully.`);
    } else {
      alert(data.error || 'Failed to save filing checklist.');
    }
  } catch (err) {
    alert('Network error while saving filing checklist: ' + err.message);
  }
}

// User Management Modals
function openAddUserModal() {
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Create New User Account</h3>
          <p class="text-[11px] text-slate-500">Add an executive, administrator, or staff member to the company portal.</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitAddUser(event)" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Full Name *</label>
          <input type="text" id="mUserFullName" required placeholder="e.g. Radhika Senanayake" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Username *</label>
            <input type="text" id="mUserUsername" required placeholder="e.g. radhika" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Role *</label>
            <select id="mUserRole" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="staff" selected>Staff Member</option>
              <option value="director">Director (Executive Access)</option>
              <option value="admin">Administrator (Access Controller)</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Designation / Title</label>
            <input type="text" id="mUserTitle" placeholder="e.g. Legal & Secretarial Associate" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Corporate Email</label>
            <input type="email" id="mUserEmail" placeholder="e.g. user@spillburg.com" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1">Initial Password *</label>
          <input type="password" id="mUserPassword" required minlength="4" placeholder="Minimum 4 characters" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800">Module Access Level</div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Operations</label>
              <select id="mUserPermOps" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="editor" selected>Editor (Read/Write)</option>
                <option value="viewer">Viewer (Read Only)</option>
                <option value="full">Full Control</option>
                <option value="none">No Access</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Customer DB</label>
              <select id="mUserPermCust" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="viewer" selected>Viewer (Read Only)</option>
                <option value="editor">Editor (Read/Write)</option>
                <option value="full">Full Control</option>
                <option value="none">No Access</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Financial DB</label>
              <select id="mUserPermFin" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="viewer" selected>Viewer (Read Only)</option>
                <option value="editor">Editor (Read/Write)</option>
                <option value="full">Full Control</option>
                <option value="none">No Access</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Payroll</label>
              <select id="mUserPermPayroll" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="none" selected>No Access</option>
                <option value="viewer">Viewer (Read Only)</option>
                <option value="editor">Editor (Read/Write)</option>
                <option value="full">Full Control</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">User Mgmt</label>
              <select id="mUserPermUserMgmt" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="none" selected>No Access</option>
                <option value="viewer">Viewer (Read Only)</option>
                <option value="full">Full Control</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-purple-700 mb-1">SpillburgAI</label>
              <select id="mUserPermAi" class="w-full p-1.5 bg-purple-50/50 border border-purple-200 rounded-lg text-xs font-semibold text-purple-900">
                <option value="allowed" selected>Allowed</option>
                <option value="none">Disallowed</option>
              </select>
            </div>
            <div class="hidden"><select id="mUserPermUserMgmt_unused">
                <option value="none" selected>No Access</option>
                <option value="viewer">Viewer (Read Only)</option>
                <option value="full">Full Control</option>
              </select>
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Create User Account</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitAddUser(e) {
  e.preventDefault();
  const payload = {
    fullName: document.getElementById('mUserFullName').value.trim(),
    username: document.getElementById('mUserUsername').value.trim(),
    role: document.getElementById('mUserRole').value,
    title: document.getElementById('mUserTitle').value.trim() || 'Staff Associate',
    email: document.getElementById('mUserEmail').value.trim(),
    password: document.getElementById('mUserPassword').value,
    permissions: {
      operations: document.getElementById('mUserPermOps').value,
      customer_files: document.getElementById('mUserPermCust').value,
      financial_files: document.getElementById('mUserPermFin').value,
      payroll: document.getElementById('mUserPermPayroll').value,
      user_management: document.getElementById('mUserPermUserMgmt').value,
      spillburg_ai: document.getElementById('mUserPermAi')?.value || 'allowed'
    }
  };

  try {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      await renderAccessControl(document.getElementById('mainContent'));
      alert(`User @${payload.username} created successfully.`);
    } else {
      alert(data.error || 'Failed to create user');
    }
  } catch (err) {
    alert('Error connecting to server while creating user');
  }
}

function openEditUserModal(userId) {
  const target = usersList.find(u => u.id === userId);
  if (!target) return;

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Manage Account & Permissions</h3>
          <p class="text-[11px] text-slate-500 font-mono">@${target.username} &middot; ID: ${target.id}${target.createdAt ? ` &middot; Member since ${formatDisplayDate(target.createdAt)}` : ''}</p>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <form onsubmit="submitEditUser(event, '${target.id}')" class="space-y-3">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Full Name *</label>
          <input type="text" id="mEditUserFullName" value="${target.fullName || ''}" required class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Role *</label>
            <select id="mEditUserRole" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none">
              <option value="staff" ${target.role === 'staff' ? 'selected' : ''}>Staff Member</option>
              <option value="director" ${target.role === 'director' ? 'selected' : ''}>Director (Executive Access)</option>
              <option value="admin" ${target.role === 'admin' ? 'selected' : ''}>Administrator (Access Controller)</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Designation</label>
            <input type="text" id="mEditUserTitle" value="${target.title || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Corporate Email</label>
            <input type="email" id="mEditUserEmail" value="${target.email || ''}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Reset Password</label>
            <input type="password" id="mEditUserPassword" placeholder="Leave blank to keep unchanged" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800">Module Permissions</div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Operations</label>
              <select id="mEditPermOps" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="full" ${target.permissions?.operations === 'full' ? 'selected' : ''}>Full</option>
                <option value="editor" ${target.permissions?.operations === 'editor' ? 'selected' : ''}>Editor</option>
                <option value="viewer" ${target.permissions?.operations === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${target.permissions?.operations === 'none' ? 'selected' : ''}>None</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Customer DB</label>
              <select id="mEditPermCust" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="full" ${target.permissions?.customer_files === 'full' ? 'selected' : ''}>Full</option>
                <option value="editor" ${target.permissions?.customer_files === 'editor' ? 'selected' : ''}>Editor</option>
                <option value="viewer" ${target.permissions?.customer_files === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${target.permissions?.customer_files === 'none' ? 'selected' : ''}>None</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Financial DB</label>
              <select id="mEditPermFin" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="full" ${target.permissions?.financial_files === 'full' ? 'selected' : ''}>Full</option>
                <option value="editor" ${target.permissions?.financial_files === 'editor' ? 'selected' : ''}>Editor</option>
                <option value="viewer" ${target.permissions?.financial_files === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${target.permissions?.financial_files === 'none' ? 'selected' : ''}>None</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Payroll</label>
              <select id="mEditPermPayroll" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="full" ${target.permissions?.payroll === 'full' ? 'selected' : ''}>Full</option>
                <option value="editor" ${target.permissions?.payroll === 'editor' ? 'selected' : ''}>Editor</option>
                <option value="viewer" ${target.permissions?.payroll === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${(!target.permissions?.payroll || target.permissions?.payroll === 'none') ? 'selected' : ''}>None</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">User Mgmt</label>
              <select id="mEditPermUserMgmt" class="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs">
                <option value="full" ${target.permissions?.user_management === 'full' ? 'selected' : ''}>Full</option>
                <option value="viewer" ${target.permissions?.user_management === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${(!target.permissions?.user_management || target.permissions?.user_management === 'none') ? 'selected' : ''}>None</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-purple-700 mb-1">SpillburgAI</label>
              <select id="mEditPermAi" class="w-full p-1.5 bg-purple-50/50 border border-purple-200 rounded-lg text-xs font-semibold text-purple-900">
                <option value="allowed" ${!['none', 'disallowed'].includes((target.permissions?.spillburg_ai || 'allowed').toLowerCase()) ? 'selected' : ''}>Allowed</option>
                <option value="none" ${['none', 'disallowed'].includes((target.permissions?.spillburg_ai || 'allowed').toLowerCase()) ? 'selected' : ''}>Disallowed</option>
              </select>
            </div>
            <div class="hidden"><select id="mEditPermUserMgmt_unused">
                <option value="full" ${target.permissions?.user_management === 'full' ? 'selected' : ''}>Full</option>
                <option value="viewer" ${target.permissions?.user_management === 'viewer' ? 'selected' : ''}>Viewer</option>
                <option value="none" ${(!target.permissions?.user_management || target.permissions?.user_management === 'none') ? 'selected' : ''}>None</option>
              </select>
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 font-semibold transition shadow-sm">Save Changes</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEditUser(e, userId) {
  e.preventDefault();
  const payload = {
    fullName: document.getElementById('mEditUserFullName').value.trim(),
    role: document.getElementById('mEditUserRole').value,
    title: document.getElementById('mEditUserTitle').value.trim(),
    email: document.getElementById('mEditUserEmail').value.trim(),
    permissions: {
      operations: document.getElementById('mEditPermOps').value,
      customer_files: document.getElementById('mEditPermCust').value,
      financial_files: document.getElementById('mEditPermFin').value,
      payroll: document.getElementById('mEditPermPayroll').value,
      user_management: document.getElementById('mEditPermUserMgmt').value,
      spillburg_ai: document.getElementById('mEditPermAi')?.value || 'allowed'
    }
  };

  const newPwd = document.getElementById('mEditUserPassword').value;
  if (newPwd) {
    payload.password = newPwd;
  }

  try {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await loadInitialData();
      await renderAccessControl(document.getElementById('mainContent'));
      alert('User details and permissions updated successfully.');
    } else {
      alert(data.error || 'Failed to update user');
    }
  } catch (err) {
    alert('Error updating user');
  }
}

async function deleteUserAccount(userId) {
  const target = usersList.find(u => u.id === userId);
  if (!target) return;
  if (currentUser && target.id === currentUser.id) {
    alert('Security Alert: You cannot delete your own active administrator account.');
    return;
  }
  if (target.username === 'admin') {
    alert('Security Alert: The root admin account cannot be deleted.');
    return;
  }
  if (!confirm(`Are you sure you want to permanently revoke access for @${target.username} (${target.fullName})? This cannot be undone.`)) return;

  try {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      await loadInitialData();
      await renderAccessControl(document.getElementById('mainContent'));
      alert(`User access for @${target.username} has been revoked.`);
    } else {
      alert(data.error || 'Failed to delete user');
    }
  } catch (e) {
    alert('Error deleting user');
  }
}

// ==========================================
// DATA PERSISTENCE & SYSTEM BACKUP / RESTORE
// ==========================================
async function downloadSystemBackup() {
  try {
    const res = await fetch('/api/system/backup', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (!res.ok) {
      alert('Failed to generate system backup. Please verify admin privileges.');
      return;
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.download = `spillburg_portal_backup_${ts}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    // Notify user of export and cloud sync
    setTimeout(async () => {
      try {
        const stRes = await fetch('/api/system/status', { headers: { 'Authorization': `Bearer ${authToken}` } });
        const stData = await stRes.json();
        const gh = stData.githubSync || {};
        if (gh.enabled) {
          alert(`Backup exported!\n\nGitHub Cloud Sync: Auto-push queued to ${gh.repo || 'repository'}.\nRender will automatically maintain this latest state.`);
        } else {
          alert(`Backup exported successfully!\n\nNote for Render cloud: To have backup files automatically committed directly back to GitHub from Render, add GITHUB_TOKEN to your Render Environment Variables.\n\nOn your local machine, run Push_To_GitHub.bat anytime.`);
        }
      } catch (e) { }
    }, 500);
  } catch (err) {
    alert('Error exporting system backup: ' + err.message);
  }
}

async function triggerManualGitSync() {
  const btn = document.getElementById('gitSyncBtn');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin text-blue-600"></i> Syncing...`;
    if (window.lucide) lucide.createIcons();
  }

  try {
    const res = await fetch('/api/system/git-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      }
    });
    const data = await res.json();
    if (data.success) {
      alert(`GitHub Cloud Sync Initiated!\n\nStatus: ${data.status}\nBackup File: ${data.backupFile}\n\nYour latest data is now being synchronized to the repository.`);
    } else {
      alert(`GitHub Sync Notice:\n${data.status || data.message || data.error}\n\nHow to enable direct push from Render:\n1. Open your Render Dashboard -> spillburg_portal service -> Environment.\n2. Add environment variable: GITHUB_TOKEN = (your GitHub Personal Access Token).\n3. Then Render will push backups automatically!`);
    }
  } catch (err) {
    alert('Failed to connect to git-sync service: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      if (window.lucide) lucide.createIcons();
    }
    refreshCloudSyncIndicator();
  }
}

async function refreshCloudSyncIndicator() {
  const badge = document.getElementById('cloudSyncIndicator');
  const dot = document.getElementById('cloudSyncDot');
  const txt = document.getElementById('cloudSyncText');
  if (!badge || !txt || !authToken) return;

  try {
    const res = await fetch('/api/system/status', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (!res.ok) return;
    const data = await res.json();
    const gh = data.githubSync || {};

    if (gh.pendingEdits > 0) {
      badge.className = 'hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 transition-all';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-ping';
      txt.textContent = `Syncing ${gh.pendingEdits} edit${gh.pendingEdits > 1 ? 's' : ''}...`;
    } else if (gh.enabled) {
      badge.className = 'hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 transition-all';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      txt.textContent = 'All edits saved to cloud';
    } else {
      badge.className = 'hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-slate-50 text-slate-700 border border-slate-200 transition-all';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-blue-500';
      txt.textContent = 'Auto-Save active (local)';
    }
  } catch (e) { }
}

async function handleSystemRestoreFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (!confirm(`Are you sure you want to restore the portal state from "${file.name}"? This will update all users, passwords, operations tasks, and payroll records to match the backup.`)) {
    event.target.value = '';
    return;
  }

  try {
    const text = await file.text();
    const payload = JSON.parse(text);

    const res = await fetch('/api/system/restore', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(`System restore successful!\nRestored: ${JSON.stringify(data.restored, null, 2)}\n\nState has been applied and queued for GitHub sync.`);
      await loadInitialData();
      await renderAccessControl(document.getElementById('mainContent'));
      refreshCloudSyncIndicator();
    } else {
      alert('Restore failed: ' + (data.error || 'Unknown error'));
    }
  } catch (err) {
    alert('Invalid backup file or restore failed: ' + err.message);
  } finally {
    event.target.value = '';
  }
}

function showPersistenceGuideModal() {
  openModal(`
    <div class="space-y-4">
      <div class="flex items-center gap-2 border-b border-slate-100 pb-3">
        <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <i data-lucide="shield-check" class="w-4 h-4"></i>
        </div>
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Zero-Backup Real-Time Cloud Persistence</h3>
          <p class="text-xs text-slate-500">Every edit by any user is automatically preserved without manual backups</p>
        </div>
      </div>

      <div class="space-y-3 text-xs text-slate-600 leading-relaxed">
        <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
          <span class="font-bold text-emerald-800">⚡ How Real-Time Auto-Save Works:</span>
          <p class="text-emerald-700">Whenever any employee, coordinator, or director makes an edit (adds a task, edits customer files, logs payroll, changes passwords), the server instantly stores it to disk and automatically triggers a debounced background sync to GitHub. Other users never have to remember to export backups.</p>
        </div>

        <div class="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-1.5">
          <span class="font-bold text-blue-800">What Happens When Render Free-Tier Sleeps:</span>
          <ol class="list-decimal pl-4 space-y-1 text-blue-700">
            <li><strong>Auto-Sync on Every Edit:</strong> Because edits are already pushed to GitHub within 8 seconds of saving, your GitHub repository always holds the latest truth.</li>
            <li><strong>Instant Cloud Restore on Wake-Up:</strong> Whenever a sleeping container spins up, <code>server.py</code> directly queries GitHub Cloud, downloads the newest state, and applies it to the active database.</li>
            <li><strong>Zero Data Loss:</strong> Even if a container restarts 5 times a day, every user's edits remain 100% intact.</li>
          </ol>
        </div>

        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-slate-700">
          <span class="font-bold text-slate-800">1-Minute Setup in Render Dashboard:</span>
          <p class="text-slate-600">To enable automatic cloud pushes from Render without needing local tools:</p>
          <div class="mt-1 font-mono text-[11px] bg-white p-2.5 rounded border border-slate-200 space-y-1">
            <div>1. Open GitHub -&gt; Settings -&gt; Developer Settings -&gt; Personal Access Tokens (Tokens Classic)</div>
            <div>2. Click "Generate new token" with <strong>repo</strong> permissions. Copy the token.</div>
            <div>3. Go to Render Dashboard -&gt; Your Web Service -&gt; <strong>Environment</strong></div>
            <div>4. Add Variable: <code>GITHUB_TOKEN = ghp_your_token_here</code></div>
          </div>
        </div>
      </div>

      <div class="flex justify-end pt-2">
        <button onclick="closeModal()" class="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg transition">Understood</button>
      </div>
    </div>
  `);
  if (window.lucide) lucide.createIcons();
}

// Know It All Section Roadmap Modal
async function toggleUserSpillburgAiAccess(userId) {
  if (!isAdmin()) {
    alert('Only Administrators or Directors can modify SpillburgAI access permissions.');
    return;
  }
  const target = usersList.find(u => u.id === userId);
  if (!target) return;
  const currentAi = (target.permissions?.spillburg_ai || 'allowed').toLowerCase();
  const nextAi = ['none', 'disallowed'].includes(currentAi) ? 'allowed' : 'none';
  const updatedPerms = {
    ...(target.permissions || {}),
    spillburg_ai: nextAi
  };
  try {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ permissions: updatedPerms })
    });
    const data = await res.json();
    if (data.success) {
      target.permissions = updatedPerms;
      if (currentUser && currentUser.id === userId) {
        currentUser.permissions = updatedPerms;
        localStorage.setItem('spillburg_user', JSON.stringify(currentUser));
        updateHeaderUserUI();
      }
      handleUsersFilter();
    } else {
      alert(data.error || 'Failed to update SpillburgAI access');
    }
  } catch (err) {
    alert('Error updating SpillburgAI permission');
  }
}

let spillburgAiHistory = [];
let spillburgAiProposals = {};
let spillburgAiCrossProposals = {};
let spillburgAiIsThinking = false;
let spillburgAiContext = null;
let spillburgAiLoadedUserId = null;

function getSpillburgAiStorageKey() {
  const uid = currentUser?.id || currentUser?.username || 'guest';
  return `spillburg_ai_state_${uid}`;
}

function saveSpillburgAiStateToStorage() {
  try {
    const payload = {
      history: spillburgAiHistory.slice(-40),
      proposals: spillburgAiProposals,
      crossProposals: spillburgAiCrossProposals
    };
    localStorage.setItem(getSpillburgAiStorageKey(), JSON.stringify(payload));
  } catch (e) { }
}

function loadSpillburgAiStateFromStorage() {
  const uid = currentUser?.id || currentUser?.username || 'guest';
  if (spillburgAiLoadedUserId === uid && spillburgAiHistory.length > 0) return;
  spillburgAiLoadedUserId = uid;
  try {
    const raw = localStorage.getItem(getSpillburgAiStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.history) && parsed.history.length > 0) {
        spillburgAiHistory = parsed.history;
        spillburgAiProposals = parsed.proposals || {};
        spillburgAiCrossProposals = parsed.crossProposals || {};
        return;
      }
    }
  } catch (e) { }
  spillburgAiHistory = [];
  spillburgAiProposals = {};
  spillburgAiCrossProposals = {};
}

function formatAiMarkdown(md) {
  if (!md) return '';
  let html = escapeHtml(md);
  html = html.replace(/^### (.*)$/gm, '<h4 class="font-display font-bold text-sm text-slate-900 mt-2 mb-1">$1</h4>');
  html = html.replace(/^#### (.*)$/gm, '<h5 class="font-semibold text-xs text-purple-800 mt-2 mb-1">$1</h5>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em class="italic text-slate-700">$1</em>');
  html = html.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-slate-100 text-purple-800 font-mono text-[11px] border border-slate-200">$1</code>');
  html = html.replace(/^---$/gm, '<hr class="my-2.5 border-slate-200">');
  html = html.replace(/^\s*-\s+(.*)$/gm, '<div class="flex items-start gap-1.5 ml-1 my-0.5"><span class="text-purple-600 font-bold">&bull;</span><span class="flex-1">$1</span></div>');
  // Turn #123 into interactive quick-jump buttons
  html = html.replace(/(?:^|\s)#(\d{1,5})\b/g, (match, tNum) => {
    return ` <button type="button" onclick="executeAiNavAction('operations', '', '#${tNum}')" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono font-bold text-[11px] border border-blue-200 cursor-pointer" title="Jump to Task #${tNum}">#${tNum}</button>`;
  });
  html = html.replace(/\n/g, '<br>');
  return html;
}

function convertMarkdownToWhatsApp(md) {
  if (!md) return '';
  return String(md)
    .replace(/^###\s+(.*)$/gm, '*$1*')
    .replace(/^####\s+(.*)$/gm, '*$1*')
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/&rarr;/g, '->')
    .trim();
}

async function copyAiMessageForWhatsApp(msgIdx, btnEl) {
  const msg = spillburgAiHistory[msgIdx];
  if (!msg || !msg.content) return;
  const waText = convertMarkdownToWhatsApp(msg.content);
  try {
    await navigator.clipboard.writeText(waText);
    if (btnEl) {
      const orig = btnEl.innerHTML;
      btnEl.innerHTML = `<i data-lucide="check" class="w-3 h-3 text-emerald-600"></i> <span class="text-emerald-700 font-bold">Copied for WhatsApp!</span>`;
      if (window.lucide) lucide.createIcons();
      setTimeout(() => {
        btnEl.innerHTML = orig;
        if (window.lucide) lucide.createIcons();
      }, 2000);
    }
  } catch (e) {
    alert('Copied text:\n\n' + waText);
  }
}

async function executeAiNavAction(viewName, forUser = '', searchQ = '') {
  if (viewName === 'operations') {
    if (forUser) {
      operationsUserFilter = forUser;
    }
    await loadInitialData();
    await switchView('operations');
    if (searchQ) {
      setTimeout(() => {
        const inp = document.getElementById('opsSearchInput');
        if (inp) {
          inp.value = searchQ;
          handleOperationsFilter();
        }
      }, 80);
    }
    return;
  }
  await switchView(viewName);
  if (searchQ) {
    setTimeout(() => {
      if (viewName === 'customer-files') {
        const inp = document.getElementById('customerSearchInput');
        if (inp) {
          inp.value = searchQ;
          handleCustomerFilter();
        }
      } else if (viewName === 'financial-files') {
        const inp = document.getElementById('finSearchInput');
        if (inp) {
          inp.value = searchQ;
          handleFinancialFilter();
        }
      }
    }, 80);
  }
}

function renderAiNavChips(navActions) {
  if (!Array.isArray(navActions) || navActions.length === 0) return '';
  return `
    <div class="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
      <span class="text-[10px] font-bold uppercase text-slate-400 mr-1">Quick Jump:</span>
      ${navActions.map(na => `
        <button type="button" onclick="executeAiNavAction('${escapeHtml(na.view || 'dashboard')}', '${escapeHtml(na.forUser || '')}', '${escapeHtml(na.search || '')}')" class="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer">
          <i data-lucide="arrow-up-right" class="w-3 h-3 text-purple-600"></i>
          <span>${escapeHtml(na.label || 'Open')}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function renderAiCrossModuleCard(cardId) {
  const prop = spillburgAiCrossProposals[cardId];
  if (!prop) return '';

  if (prop.approved) {
    return `
      <div id="aiCrossCard_${cardId}" class="mt-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2 text-xs shadow-xs">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-emerald-900 font-bold text-sm">
            <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
            <span>Approved &amp; Updated in ${prop.module === 'customer_files' ? 'Customer File Register' : 'Financial &amp; Tax Register'}</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200/70 text-emerald-900">Synced</span>
        </div>
        <div class="pt-1">
          <button type="button" onclick="switchView('${prop.module === 'customer_files' ? 'customer-files' : 'financial-files'}')" class="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer">
            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            <span>Open ${prop.module === 'customer_files' ? 'Customer Files DB' : 'Financial Files DB'}</span>
          </button>
        </div>
      </div>
    `;
  }

  const r = prop.proposedRecord || {};
  if (prop.module === 'customer_files') {
    return `
      <div id="aiCrossCard_${cardId}" class="mt-3 rounded-2xl border border-amber-300 bg-white shadow-sm overflow-hidden text-xs">
        <div class="bg-gradient-to-r from-amber-600 to-orange-600 text-white px-4 py-2.5 flex items-center justify-between">
          <div class="flex items-center gap-2 font-bold text-sm">
            <i data-lucide="folder-archive" class="w-4 h-4"></i>
            <span>Customer File Archive Update — Pending Approval</span>
          </div>
          <span class="text-[11px] bg-white/20 px-2 py-0.5 rounded font-mono">Record #${escapeHtml(String(r.No || ''))}</span>
        </div>
        <div class="p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-amber-50/30">
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Company Name</label>
            <input type="text" id="aiCustName_${cardId}" value="${escapeHtml(r['Company Name'] || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900">
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Cupboard</label>
            <input type="text" id="aiCustCup_${cardId}" value="${escapeHtml(r['Cupboard'] || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900">
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Box No</label>
            <input type="text" id="aiCustBox_${cardId}" value="${escapeHtml(r['Box No'] || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900">
          </div>
        </div>
        <div class="px-4 py-2.5 bg-white border-t border-slate-200 flex justify-end">
          <button type="button" id="aiCrossApproveBtn_${cardId}" onclick="approveAiCrossModuleProposal('${cardId}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer">
            <i data-lucide="check-square" class="w-4 h-4"></i>
            <span>Approve &amp; Update File Register</span>
          </button>
        </div>
      </div>
    `;
  }

  return `
    <div id="aiCrossCard_${cardId}" class="mt-3 rounded-2xl border border-teal-300 bg-white shadow-sm overflow-hidden text-xs">
      <div class="bg-gradient-to-r from-teal-700 to-emerald-700 text-white px-4 py-2.5 flex items-center justify-between">
        <div class="flex items-center gap-2 font-bold text-sm">
          <i data-lucide="file-spreadsheet" class="w-4 h-4"></i>
          <span>Financial &amp; Tax Register Update — Pending Approval</span>
        </div>
        <span class="text-[11px] bg-white/20 px-2 py-0.5 rounded">${escapeHtml(r.entityName || '')}</span>
      </div>
      <div class="p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-teal-50/30">
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">TIN No</label>
          <input type="text" id="aiFinTin_${cardId}" value="${escapeHtml(r.tinNo || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-900">
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">IRD PIN</label>
          <input type="text" id="aiFinPin_${cardId}" value="${escapeHtml(r.irdPin || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-900">
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">SSID</label>
          <input type="text" id="aiFinSsid_${cardId}" value="${escapeHtml(r.ssid || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-900">
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Filing / Audit Status</label>
          <input type="text" id="aiFinStatus_${cardId}" value="${escapeHtml(r.filingStatus || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900">
        </div>
        <div class="sm:col-span-4">
          <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Notes</label>
          <input type="text" id="aiFinNotes_${cardId}" value="${escapeHtml(r.notes || '')}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800">
        </div>
      </div>
      <div class="px-4 py-2.5 bg-white border-t border-slate-200 flex justify-end">
        <button type="button" id="aiCrossApproveBtn_${cardId}" onclick="approveAiCrossModuleProposal('${cardId}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer">
          <i data-lucide="check-square" class="w-4 h-4"></i>
          <span>Approve &amp; Update Financial Record</span>
        </button>
      </div>
    </div>
  `;
}

async function approveAiCrossModuleProposal(cardId) {
  const prop = spillburgAiCrossProposals[cardId];
  if (!prop || prop.approved) return;

  const rec = { ...(prop.proposedRecord || {}) };
  if (prop.module === 'customer_files') {
    rec['Company Name'] = document.getElementById(`aiCustName_${cardId}`)?.value.trim() || rec['Company Name'];
    rec['Cupboard'] = document.getElementById(`aiCustCup_${cardId}`)?.value.trim() || rec['Cupboard'];
    rec['Box No'] = document.getElementById(`aiCustBox_${cardId}`)?.value.trim() || rec['Box No'];
  } else if (prop.module === 'financial_files') {
    rec.tinNo = document.getElementById(`aiFinTin_${cardId}`)?.value.trim() ?? rec.tinNo;
    rec.irdPin = document.getElementById(`aiFinPin_${cardId}`)?.value.trim() ?? rec.irdPin;
    rec.ssid = document.getElementById(`aiFinSsid_${cardId}`)?.value.trim() ?? rec.ssid;
    rec.filingStatus = document.getElementById(`aiFinStatus_${cardId}`)?.value.trim() ?? rec.filingStatus;
    rec.notes = document.getElementById(`aiFinNotes_${cardId}`)?.value.trim() ?? rec.notes;
  }

  try {
    const res = await fetch('/api/ai/apply-cross-module', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        module: prop.module,
        record: rec
      })
    });
    const data = await res.json();
    if (data.success) {
      prop.approved = true;
      prop.proposedRecord = rec;
      saveSpillburgAiStateToStorage();
      const el = document.getElementById(`aiCrossCard_${cardId}`);
      if (el) el.outerHTML = renderAiCrossModuleCard(cardId);
      if (window.lucide) lucide.createIcons();
      await loadInitialData();
      refreshCloudSyncIndicator();
    } else {
      alert(data.error || 'Failed to apply update.');
    }
  } catch (err) {
    alert('Error applying update: ' + err.message);
  }
}

function renderAiTaskProposalCard(cardId) {
  const prop = spillburgAiProposals[cardId];
  if (!prop) return '';

  if (prop.approved) {
    return `
      <div id="aiProposalCard_${cardId}" class="mt-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2.5 text-xs shadow-xs">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 text-emerald-900 font-bold text-sm">
            <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
            <span>Approved &amp; Synced to Operations Tracker</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200/70 text-emerald-900">
            ${prop.appliedSummary || 'Applied'}
          </span>
        </div>
        <p class="text-emerald-800 text-xs">
          Tasks have been saved to <strong>${escapeHtml(prop.targetUser?.fullName || 'User')}</strong>'s Operations Tracker and queued for cloud auto-sync.
        </p>
        <div class="pt-1 flex flex-wrap items-center gap-2">
          <button type="button" onclick="viewUserTasksFromAi('${escapeHtml(prop.targetUser?.id || 'me')}')" class="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer">
            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            <span>Open ${escapeHtml(prop.targetUser?.fullName || 'User')}'s Operations Tracker</span>
          </button>
        </div>
      </div>
    `;
  }

  const allUsers = (spillburgAiContext?.users && spillburgAiContext.users.length > 0)
    ? spillburgAiContext.users
    : (usersList && usersList.length > 0 ? usersList : [
      { id: 'usr_6b04a953', username: 'ravi', fullName: 'Ravindralal Mahinda Wijeweera' },
      { id: 'usr_bcc9abca', username: 'staff_bilal', fullName: 'Bilal Mohideen' },
      { id: 'usr_admin_zaharan', username: 'zaharan', fullName: 'Muhammad Zaharan' },
      { id: 'usr_staff_hemanthi', username: 'staff_hemanthi', fullName: 'Miss Hemanthi' },
      { id: 'usr_staff_insaaf', username: 'staff_insaaf', fullName: 'Insaaf' },
      { id: 'usr_dir_shameel', username: 'shameel', fullName: 'Mohamed Shaameel Mohideen' },
      { id: 'usr_dir_hameez', username: 'hameez', fullName: 'Mohamed Hussain Kariapper Hameez' }
    ]);

  const existingTasks = prop.existingUserTasks || [];
  const tasks = prop.proposedTasks || [];

  return `
    <div id="aiProposalCard_${cardId}" class="mt-3 rounded-2xl border border-purple-200 bg-white shadow-sm overflow-hidden text-xs">
      <div class="bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-800 text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <i data-lucide="clipboard-check" class="w-4 h-4 text-purple-200"></i>
          <div>
            <div class="font-bold text-sm">Proposed Operations Tasks — Pending Your Approval</div>
            <div class="text-[11px] text-purple-200">Review, edit, or change action (Create vs Update) before applying</div>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-[11px] text-purple-100 font-medium">Assign User:</span>
          <select id="aiPropUser_${cardId}" onchange="changeAiProposalTargetUser('${cardId}', this.value)" class="bg-white/15 hover:bg-white/25 text-white border border-white/30 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none">
            ${allUsers.map(u => `<option value="${escapeHtml(u.id)}" class="text-slate-900" ${u.id === prop.targetUser?.id ? 'selected' : ''}>${escapeHtml(u.fullName)} (@${escapeHtml(u.username)})</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="p-4 space-y-3 bg-slate-50/60 max-h-[460px] overflow-y-auto">
        ${tasks.map((t, idx) => `
          <div class="p-3.5 rounded-xl bg-white border ${t.isAutoFollowUp ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200'} shadow-2xs space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div class="flex items-center gap-2">
                <label class="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input type="checkbox" id="aiTaskInc_${cardId}_${idx}" checked class="rounded text-purple-600 focus:ring-purple-500">
                  <span>Item #${idx + 1}</span>
                </label>
                ${t.isAutoFollowUp ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">🔔 Auto Follow-Up Reminder</span>` : ''}
                ${t.action === 'update' && t.existingTaskNo ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">Matched Task #${t.existingTaskNo}</span>` : ''}
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <select id="aiTaskAction_${cardId}_${idx}" onchange="toggleAiTaskExistingSelect('${cardId}', ${idx}, this.value)" class="px-2.5 py-1 rounded-lg border text-[11px] font-bold ${t.action === 'update' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}">
                  <option value="create" ${t.action === 'create' ? 'selected' : ''}>+ Create New Task</option>
                  <option value="update" ${t.action === 'update' ? 'selected' : ''}>✎ Update Existing Task</option>
                </select>

                <select id="aiTaskExistingId_${cardId}_${idx}" class="${t.action === 'update' ? '' : 'hidden'} px-2 py-1 rounded-lg border border-amber-300 bg-amber-50/50 text-[11px] text-slate-800 max-w-[220px]">
                  <option value="">-- Select task to update --</option>
                  ${existingTasks.map(et => `<option value="${escapeHtml(et.id)}" ${et.id === t.existingTaskId ? 'selected' : ''}>#${et.no} ${escapeHtml(et.title)} (${escapeHtml(et.status)})</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div class="md:col-span-6">
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Task Title</label>
                <input type="text" id="aiTaskTitle_${cardId}_${idx}" value="${escapeHtml(t.title)}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:border-purple-500 focus:outline-none">
              </div>
              <div class="md:col-span-3">
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Workstream</label>
                <input type="text" id="aiTaskWs_${cardId}_${idx}" value="${escapeHtml(t.workstream)}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-purple-500 focus:outline-none">
              </div>
              <div class="md:col-span-3">
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Status</label>
                <select id="aiTaskStatus_${cardId}_${idx}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:bg-white">
                  <option value="Completed" ${t.status === 'Completed' ? 'selected' : ''}>Completed</option>
                  <option value="In Progress" ${t.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                  <option value="Pending" ${t.status === 'Pending' ? 'selected' : ''}>Pending</option>
                  <option value="On Hold" ${t.status === 'On Hold' ? 'selected' : ''}>On Hold</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Requested By</label>
                <input type="text" id="aiTaskReq_${cardId}_${idx}" value="${escapeHtml(t.requestedBy || 'Mr. Shameel')}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Priority</label>
                <select id="aiTaskPri_${cardId}_${idx}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                  <option value="Critical" ${t.priority === 'Critical' ? 'selected' : ''}>Critical</option>
                  <option value="High" ${t.priority === 'High' ? 'selected' : ''}>High</option>
                  <option value="Medium" ${t.priority === 'Medium' ? 'selected' : ''}>Medium</option>
                  <option value="Low" ${t.priority === 'Low' ? 'selected' : ''}>Low</option>
                </select>
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Tasked Date</label>
                <input type="text" id="aiTaskDate_${cardId}_${idx}" value="${escapeHtml(t.taskedDate)}" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">Completed Date</label>
                <input type="text" id="aiTaskCompDate_${cardId}_${idx}" value="${escapeHtml(t.completedDate)}" placeholder="DD-MMM-YYYY" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-0.5">
                <label class="block text-[10px] font-bold uppercase text-slate-500">Detailed Notes / Follow-up Context</label>
                <button type="button" id="aiTaskGenBtn_${cardId}_${idx}" onclick="generateTaskNotes('aiTaskTitle_${cardId}_${idx}', 'aiTaskNotes_${cardId}_${idx}', 'aiTaskWs_${cardId}_${idx}', 'aiTaskReq_${cardId}_${idx}', 'aiTaskGenBtn_${cardId}_${idx}')" class="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-[10px] flex items-center gap-1 transition cursor-pointer" title="Generate notes in Zaharan's style">
                  <span>⚡ Generate Notes</span>
                </button>
              </div>
              <textarea id="aiTaskNotes_${cardId}_${idx}" rows="2" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:bg-white focus:border-purple-500 focus:outline-none">${escapeHtml(t.notes)}</textarea>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="px-4 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <span class="text-[11px] text-slate-500">
          Checked items will be committed to the selected user's Operations Tracker upon approval.
        </span>
        <div class="flex items-center gap-2">
          <button type="button" id="aiApproveBtn_${cardId}" onclick="approveAiTasksProposal('${cardId}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer">
            <i data-lucide="check-square" class="w-4 h-4"></i>
            <span>Approve &amp; Apply Tasks (${tasks.length})</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function toggleAiTaskExistingSelect(cardId, idx, actionVal) {
  const sel = document.getElementById(`aiTaskExistingId_${cardId}_${idx}`);
  if (!sel) return;
  if (actionVal === 'update') {
    sel.classList.remove('hidden');
  } else {
    sel.classList.add('hidden');
  }
}

function changeAiProposalTargetUser(cardId, newUserId) {
  const prop = spillburgAiProposals[cardId];
  if (!prop) return;
  const allUsers = spillburgAiContext?.users || usersList || [];
  const u = allUsers.find(x => x.id === newUserId);
  if (u) {
    prop.targetUser = u;
  }
}

async function approveAiTasksProposal(cardId) {
  const prop = spillburgAiProposals[cardId];
  if (!prop || prop.approved) return;

  const targetUserId = document.getElementById(`aiPropUser_${cardId}`)?.value || prop.targetUser?.id;
  const tasks = prop.proposedTasks || [];
  const selectedTasks = [];

  for (let i = 0; i < tasks.length; i++) {
    const inc = document.getElementById(`aiTaskInc_${cardId}_${i}`);
    if (inc && !inc.checked) continue;

    const action = document.getElementById(`aiTaskAction_${cardId}_${i}`)?.value || 'create';
    const existingTaskId = document.getElementById(`aiTaskExistingId_${cardId}_${i}`)?.value || '';
    const title = document.getElementById(`aiTaskTitle_${cardId}_${i}`)?.value.trim() || tasks[i].title;
    const workstream = document.getElementById(`aiTaskWs_${cardId}_${i}`)?.value.trim() || tasks[i].workstream;
    const status = document.getElementById(`aiTaskStatus_${cardId}_${i}`)?.value || tasks[i].status;
    const requestedBy = document.getElementById(`aiTaskReq_${cardId}_${i}`)?.value.trim() || tasks[i].requestedBy || (currentUser ? currentUser.fullName : 'Management');
    const priority = document.getElementById(`aiTaskPri_${cardId}_${i}`)?.value || tasks[i].priority;
    const taskedDate = document.getElementById(`aiTaskDate_${cardId}_${i}`)?.value.trim() || tasks[i].taskedDate;
    const completedDate = document.getElementById(`aiTaskCompDate_${cardId}_${i}`)?.value.trim() || '';
    const notes = document.getElementById(`aiTaskNotes_${cardId}_${i}`)?.value.trim() || '';

    selectedTasks.push({
      action,
      existingTaskId,
      userId: targetUserId,
      title,
      workstream,
      type: tasks[i].type || 'Operational Task',
      status,
      priority,
      taskedDate,
      completedDate: status === 'Completed' && !completedDate ? taskedDate : completedDate,
      requestedBy,
      notes
    });
  }

  if (selectedTasks.length === 0) {
    alert('Please select at least one task item to approve.');
    return;
  }

  const btn = document.getElementById(`aiApproveBtn_${cardId}`);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Applying...`;
    if (window.lucide) lucide.createIcons();
  }

  try {
    const res = await fetch('/api/ai/apply-tasks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        targetUserId,
        tasks: selectedTasks
      })
    });
    const data = await res.json();
    if (data.success) {
      prop.approved = true;
      prop.appliedSummary = `${data.createdCount || 0} Created · ${data.updatedCount || 0} Updated`;
      const allUsers = spillburgAiContext?.users || usersList || [];
      const foundU = allUsers.find(x => x.id === targetUserId);
      if (foundU) prop.targetUser = foundU;
      saveSpillburgAiStateToStorage();

      const cardEl = document.getElementById(`aiProposalCard_${cardId}`);
      if (cardEl) {
        cardEl.outerHTML = renderAiTaskProposalCard(cardId);
      }
      if (window.lucide) lucide.createIcons();
      await loadInitialData();
      refreshCloudSyncIndicator();
    } else {
      alert(data.error || 'Failed to apply tasks.');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<i data-lucide="check-square" class="w-4 h-4"></i> Approve & Apply Tasks`;
        if (window.lucide) lucide.createIcons();
      }
    }
  } catch (err) {
    alert('Error applying tasks: ' + err.message);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="check-square" class="w-4 h-4"></i> Approve & Apply Tasks`;
      if (window.lucide) lucide.createIcons();
    }
  }
}

async function viewUserTasksFromAi(targetUserId) {
  if (currentUser && ['director', 'admin'].includes(currentUser.role) && targetUserId) {
    operationsUserFilter = targetUserId;
  } else {
    operationsUserFilter = 'me';
  }
  await loadInitialData();
  await switchView('operations');
}

function loadSampleRaviReportIntoAi() {
  const input = document.getElementById('spillburgAiInput');
  if (!input) return;
  input.value = `Ravi
Yesterday on 28/10/2026 done the works by Ravi 

1)Went to ROC got Approvels for 5 companies from level 2 to level 3 
Last Monday Approved 5 companies forwarded from level 2 to level 3. To be gone to final approvals from Mrs.Harshanee Assistan Registrar. she has been attended to meeting since last Monday. To be follow up
2)There was a system error,not to applying BO 2 the customer, Coconut Hut.went to ROC & sort it out
3)Went to Comm Bank Keyzer Street. met Assistan Manager, ALP fund transfer, got approved  by him
4)Went to People's Park SH needful..`;
  input.focus();
}

function openGeminiConfigModal() {
  const c = document.getElementById('modalContent');
  if (!c) return;
  const isConfigured = spillburgAiContext?.access?.geminiConfigured;
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-sm">
            <i data-lucide="key" class="w-4 h-4"></i>
          </div>
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Configure Gemini 3.5 Flash API Key</h3>
            <span class="text-[10px] font-semibold ${isConfigured ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-600 bg-slate-100 border-slate-200'} px-2 py-0.5 rounded border">
              Status: ${isConfigured ? 'Gemini 3.5 Flash Active' : 'Using Built-In Hybrid Engine'}
            </span>
          </div>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>
      <p class="text-slate-600 leading-relaxed">
        SpillburgAI includes a built-in corporate intelligence &amp; WhatsApp work-log parser that works with zero external setup. Optionally enter a Google Gemini API Key (<code class="font-mono bg-slate-100 px-1 rounded">gemini-2.5-flash</code>) to enable conversational synthesis on top of your permission-scoped portal records.
      </p>
      <div>
        <label class="block text-[11px] font-bold text-slate-700 mb-1">Google Gemini API Key</label>
        <input type="password" id="geminiApiKeyInput" placeholder="AIzaSy..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:border-purple-500 focus:outline-none">
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold">Cancel</button>
        <button type="button" onclick="saveGeminiConfigKey()" class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold shadow-xs">Save API Key</button>
      </div>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function saveGeminiConfigKey() {
  const key = document.getElementById('geminiApiKeyInput')?.value.trim() || '';
  try {
    const res = await fetch('/api/ai/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ geminiApiKey: key })
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await renderSpillburgAI(document.getElementById('mainContent'));
    } else {
      alert(data.error || 'Failed to save API key');
    }
  } catch (e) {
    alert('Error saving API key: ' + e.message);
  }
}

function sendQuickAiPrompt(text) {
  const input = document.getElementById('spillburgAiInput');
  if (input) {
    input.value = text;
  }
  sendSpillburgAiMessage();
}

function renderSpillburgAiMessagesList() {
  const box = document.getElementById('spillburgAiMessages');
  if (!box) return;
  box.innerHTML = spillburgAiHistory.map((m, idx) => {
    if (m.role === 'user') {
      return `
        <div class="flex justify-end">
          <div class="max-w-2xl bg-purple-700 text-white rounded-2xl rounded-tr-sm px-4 py-3 text-xs shadow-xs whitespace-pre-wrap leading-relaxed">${escapeHtml(m.content)}</div>
        </div>
      `;
    } else {
      return `
        <div class="flex items-start gap-3">
          <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
            <i data-lucide="sparkles" class="w-4 h-4"></i>
          </div>
          <div class="flex-1 min-w-0 max-w-4xl bg-white border border-slate-200 rounded-2xl rounded-tl-sm p-4 text-xs text-slate-700 shadow-xs leading-relaxed">
            <div>${formatAiMarkdown(m.content)}</div>
            ${m.proposalCardId ? renderAiTaskProposalCard(m.proposalCardId) : ''}
            ${m.crossCardId ? renderAiCrossModuleCard(m.crossCardId) : ''}
            ${m.navActions ? renderAiNavChips(m.navActions) : ''}
            <div class="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span>SpillburgAI &middot; Permission-Verified Response</span>
              <button type="button" onclick="copyAiMessageForWhatsApp(${idx}, this)" class="px-2.5 py-1 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1 transition cursor-pointer" title="Copy formatted summary for WhatsApp">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Copy for WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }
  }).join('');

  if (spillburgAiIsThinking) {
    box.innerHTML += `
      <div class="flex items-start gap-3 fade-in mt-1" id="spillburgAiThinkingCard">
        <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5 animate-pulse">
          <i data-lucide="sparkles" class="w-4 h-4"></i>
        </div>
        <div>
          <button type="button" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-100/90 text-purple-900 border border-purple-200 font-semibold text-xs shadow-2xs cursor-wait">
            <i data-lucide="loader-2" class="w-3.5 h-3.5 text-purple-600 animate-spin"></i>
            <span>SpillburgAI is thinking...</span>
          </button>
          <div class="text-[10px] text-slate-400 mt-1 pl-1 flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping"></span>
            <span>Querying corporate database &amp; generating verified response</span>
          </div>
        </div>
      </div>
    `;
  }

  box.scrollTop = box.scrollHeight;
  if (window.lucide) lucide.createIcons();
}

let aiAttachedFiles = []; // array of { name, type, size, base64 }
let aiMediaRecorder = null;
let aiAudioChunks = [];
let aiIsRecording = false;
let aiRecordTimer = null;
let aiRecordSeconds = 0;

function handleSpillburgAiFileSelect(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;
  const file = files[0];
  const reader = new FileReader();
  reader.onload = function (e) {
    aiAttachedFiles.push({
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
      base64: e.target.result
    });
    renderSpillburgAiAttachmentPreview();
  };
  reader.readAsDataURL(file);
  event.target.value = '';
}

async function toggleSpillburgAiAudioRecord() {
  const micBtn = document.getElementById('spillburgAiMicBtn');
  if (aiIsRecording) {
    // Stop recording
    if (aiMediaRecorder && aiMediaRecorder.state !== 'inactive') {
      aiMediaRecorder.stop();
    }
    aiIsRecording = false;
    clearInterval(aiRecordTimer);
    if (micBtn) {
      micBtn.classList.remove('bg-rose-500', 'text-white', 'animate-pulse');
      micBtn.classList.add('bg-slate-100', 'text-slate-600');
      micBtn.innerHTML = '<i data-lucide="mic" class="w-4 h-4"></i>';
      if (window.lucide) lucide.createIcons();
    }
  } else {
    // Start recording
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      aiAudioChunks = [];
      aiMediaRecorder = new MediaRecorder(stream);
      aiMediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) aiAudioChunks.push(e.data);
      };
      aiMediaRecorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        const audioBlob = new Blob(aiAudioChunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = function (e) {
          const nowStr = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
          aiAttachedFiles.push({
            name: `Voice_Note_${nowStr}.webm`,
            type: 'audio/webm',
            size: audioBlob.size,
            base64: e.target.result
          });
          renderSpillburgAiAttachmentPreview();
        };
        reader.readAsDataURL(audioBlob);
      };
      aiMediaRecorder.start();
      aiIsRecording = true;
      aiRecordSeconds = 0;
      if (micBtn) {
        micBtn.classList.remove('bg-slate-100', 'text-slate-600');
        micBtn.classList.add('bg-rose-500', 'text-white', 'animate-pulse');
        micBtn.innerHTML = '<i data-lucide="square" class="w-4 h-4"></i>';
        if (window.lucide) lucide.createIcons();
      }
      aiRecordTimer = setInterval(() => {
        aiRecordSeconds++;
        const bar = document.getElementById('spillburgAiRecordStatus');
        if (bar) {
          const mins = Math.floor(aiRecordSeconds / 60);
          const secs = (aiRecordSeconds % 60).toString().padStart(2, '0');
          bar.textContent = `Recording audio note... (${mins}:${secs}) Click mic to stop.`;
        }
      }, 1000);
      renderSpillburgAiAttachmentPreview();
    } catch (err) {
      alert('Microphone access could not be established. Please check your browser microphone permissions: ' + err.message);
    }
  }
}

function removeSpillburgAiAttachment(idx) {
  aiAttachedFiles.splice(idx, 1);
  renderSpillburgAiAttachmentPreview();
}

function renderSpillburgAiAttachmentPreview() {
  const container = document.getElementById('spillburgAiAttachmentBar');
  if (!container) return;
  if (!aiIsRecording && aiAttachedFiles.length === 0) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }
  container.classList.remove('hidden');
  let html = '';
  if (aiIsRecording) {
    html += `
      <div class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold animate-pulse">
        <span class="w-2 h-2 rounded-full bg-rose-600 animate-ping"></span>
        <span id="spillburgAiRecordStatus">Recording audio note... (0:00) Click mic to stop.</span>
      </div>
    `;
  }
  aiAttachedFiles.forEach((f, idx) => {
    const isAudio = f.type.startsWith('audio');
    const isImg = f.type.startsWith('image');
    const iconName = isAudio ? 'mic' : (isImg ? 'image' : 'file-text');
    const sizeKb = Math.round(f.size / 1024);
    html += `
      <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-100 text-purple-900 border border-purple-300 text-xs shadow-2xs">
        <i data-lucide="${iconName}" class="w-3.5 h-3.5 text-purple-700"></i>
        <span class="font-medium max-w-[140px] truncate" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        <span class="text-[10px] text-purple-500">(${sizeKb} KB)</span>
        <button type="button" onclick="removeSpillburgAiAttachment(${idx})" class="p-0.5 hover:bg-purple-200 rounded text-purple-700 ml-1 cursor-pointer">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  });
  container.innerHTML = html;
  if (window.lucide) lucide.createIcons();
}


async function sendSpillburgAiMessage(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('spillburgAiInput');
  if (!input) return;
  const text = input.value.trim();
  const hasAttachments = aiAttachedFiles.length > 0;
  if (!text && !hasAttachments) return;

  input.value = '';
  const currentAttachments = [...aiAttachedFiles];
  aiAttachedFiles = [];
  renderSpillburgAiAttachmentPreview();

  let userDisplayContent = text;
  if (currentAttachments.length > 0) {
    const fileLabels = currentAttachments.map(f => (f.type.startsWith('audio') ? `🎙️ [Voice Note: ${f.name}]` : `📎 [Document: ${f.name}]`)).join(' ');
    userDisplayContent = text ? `${text}\n\n${fileLabels}` : fileLabels;
  }

  spillburgAiHistory.push({ role: 'user', content: userDisplayContent });
  spillburgAiIsThinking = true;
  saveSpillburgAiStateToStorage();
  renderSpillburgAiMessagesList();

  const sendBtn = document.getElementById('spillburgAiSendBtn');
  const originalSendBtnHtml = sendBtn ? sendBtn.innerHTML : '';
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.innerHTML = `
      <i data-lucide="loader-2" class="w-4 h-4 text-purple-200 animate-spin"></i>
      <span>SpillburgAI is thinking...</span>
    `;
    if (window.lucide) lucide.createIcons();
  }

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        message: text,
        history: spillburgAiHistory.slice(-8).map(h => ({ role: h.role, content: h.content })),
        attachments: currentAttachments
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      spillburgAiHistory.push({
        role: 'assistant',
        content: `🔒 **Notice**: ${data.error || 'Unable to process request.'}`
      });
    } else {
      let cardId = null;
      let crossCardId = null;
      if (data.intent === 'task_proposal' && Array.isArray(data.proposedTasks) && data.proposedTasks.length > 0) {
        cardId = 'card_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        spillburgAiProposals[cardId] = {
          targetUser: data.targetUser,
          taskedDate: data.taskedDate,
          proposedTasks: data.proposedTasks,
          existingUserTasks: data.existingUserTasks || [],
          approved: false
        };
      } else if (data.intent === 'cross_module_proposal' && data.proposedRecord) {
        crossCardId = 'xcard_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        spillburgAiCrossProposals[crossCardId] = {
          module: data.module,
          proposedRecord: data.proposedRecord,
          originalRecord: data.originalRecord,
          approved: false
        };
      }
      spillburgAiHistory.push({
        role: 'assistant',
        content: data.reply || 'Done.',
        proposalCardId: cardId,
        crossCardId: crossCardId,
        navActions: data.navActions || []
      });
    }
  } catch (err) {
    spillburgAiHistory.push({
      role: 'assistant',
      content: 'Error connecting to SpillburgAI service: ' + err.message
    });
  } finally {
    spillburgAiIsThinking = false;
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.innerHTML = `
        <i data-lucide="send" class="w-4 h-4"></i>
        <span>Send / Analyze</span>
      `;
      if (window.lucide) lucide.createIcons();
    }
    saveSpillburgAiStateToStorage();
    renderSpillburgAiMessagesList();
  }
}

function clearSpillburgAiChat() {
  spillburgAiHistory = [];
  spillburgAiProposals = {};
  spillburgAiCrossProposals = {};
  try {
    localStorage.removeItem(getSpillburgAiStorageKey());
  } catch (e) { }
  renderSpillburgAI(document.getElementById('mainContent'));
}


let spillburgAiPromptOffset = 0;

const SPILLBURG_AI_GENERAL_PROMPT_POOL = [
  { label: "☀️ Morning Standup Briefing", text: "Generate 9:00 AM Morning Call Briefing and Compliance Alerts", badge: "Daily", role: "all" },
  { label: "📜 ROC Form 20 Steps", text: "What are the requirements, statutory timeline, and filing steps for ROC Form 20 (Change of Directors)?", badge: "ROC", role: "all" },
  { label: "🏛️ RAMIS Tax Slabs & CIT", text: "Explain Sri Lankan APIT monthly tax slabs, Corporate Income Tax rate (CIT 30%), and RAMIS filing deadlines", badge: "Tax", role: "all" },
  { label: "🏦 EPF/ETF Rules & Surcharges", text: "What are the statutory EPF and ETF contribution rates, remittance deadlines, and surcharge penalties for late payment?", badge: "Statutory", role: "all" },
  { label: "📋 Active Deliverables", text: "Summarize active deliverables and in-progress tasks across the team", badge: "Operations", role: "exec" },
  { label: "📋 My Active Deliverables", text: "Summarize my active deliverables and in-progress tasks", badge: "Personal", role: "staff" },
  { label: "⚡ Urgent Follow-ups", text: "What tasks or approvals currently require urgent follow-up?", badge: "Urgent", role: "all" },
  { label: "🏛️ Tax & TIN Compliance", text: "Which companies have missing TIN numbers, IRD PINs, or pending filing status?", badge: "Compliance", role: "all" },
  { label: "🗂️ Customer File Archives", text: "Summarize customer files and primary archive cupboards and boxes", badge: "Archives", role: "all" },
  { label: "⏳ Pending & On-Hold Queue", text: "Show pending and on-hold tasks that need management review", badge: "Review", role: "all" },
  { label: "🎯 Operational Priorities", text: "Analyze open deliverables and recommend top operational priorities for today", badge: "Priorities", role: "all" },
  { label: "📊 Workstream Breakdown", text: "Break down all operations deliverables by workstream and department", badge: "Workstreams", role: "all" },
  { label: "🏢 Bank & Cheque Clearances", text: "Summarize bank transactions, fund transfers, and cheque clearances in progress", badge: "Banking", role: "all" },
  { label: "📑 Recent Incorporations", text: "List recently incorporated client companies and their registration numbers", badge: "Corporate", role: "all" },
  { label: "🏦 Payroll & EPF/ETF", text: "Show corporate payroll summary and EPF/ETF registration numbers", badge: "Payroll", requires: "payroll", role: "all" },
  { label: "🎙️ Voice Note Task Log", text: "How can I record or upload an audio voice note for SpillburgAI to extract my completed tasks?", badge: "Voice AI", role: "all" }
];

function getFilteredAiPrompts() {
  const isExec = currentUser && ['director', 'admin'].includes(currentUser.role);
  const hasPayroll = canView('payroll');
  return SPILLBURG_AI_GENERAL_PROMPT_POOL.filter(p => {
    if (p.requires === 'payroll' && !hasPayroll) return false;
    if (p.role === 'exec' && !isExec) return false;
    if (p.role === 'staff' && isExec) return false;
    return true;
  });
}

function renderSpillburgAiQuickPromptChips() {
  const available = getFilteredAiPrompts();
  if (!available.length) return '';
  const count = Math.min(6, available.length);
  const chips = [];
  for (let i = 0; i < count; i++) {
    const item = available[(spillburgAiPromptOffset + i) % available.length];
    chips.push(`
      <button type="button" onclick="sendQuickAiPrompt('${escapeHtml(item.text).replace(/'/g, "\'")}')" class="px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-900 border border-slate-200 text-xs font-medium whitespace-nowrap transition cursor-pointer shadow-2xs flex items-center gap-1.5">
        <span>${escapeHtml(item.label)}</span>
        <span class="text-[9px] px-1.5 py-0.2 rounded font-semibold bg-slate-100 text-slate-500 uppercase">${escapeHtml(item.badge)}</span>
      </button>
    `);
  }
  return chips.join('');
}

function shuffleSpillburgAiQuickPrompts() {
  spillburgAiPromptOffset = (spillburgAiPromptOffset + 3) % (SPILLBURG_AI_GENERAL_PROMPT_POOL.length || 1);
  const bar = document.getElementById('spillburgAiQuickPromptsBar');
  if (bar) {
    bar.innerHTML = renderSpillburgAiQuickPromptChips();
    if (window.lucide) lucide.createIcons();
  }
}

async function renderSpillburgAI(container) {
  if (!canView('spillburg_ai')) {
    container.innerHTML = `
      <div class="p-12 text-center bg-white rounded-2xl border border-rose-200 space-y-3 max-w-lg mx-auto my-12 shadow-sm">
        <div class="w-14 h-14 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto">
          <i data-lucide="lock" class="w-7 h-7"></i>
        </div>
        <h3 class="text-base font-bold text-slate-900">SpillburgAI Access Disallowed</h3>
        <p class="text-xs text-slate-600 leading-relaxed">
          Your account currently has SpillburgAI access set to <strong>Disallowed</strong> in User Management. Please contact an Administrator or Director to enable SpillburgAI for your profile.
        </p>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  loadSpillburgAiStateFromStorage();

  try {
    const res = await fetch('/api/ai/context', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (res.ok) {
      spillburgAiContext = await res.json();
    }
  } catch (e) { }

  const mods = spillburgAiContext?.access?.modules || {};
  const counts = spillburgAiContext?.counts || {};
  const isExec = currentUser && ['director', 'admin'].includes(currentUser.role);
  const geminiActive = spillburgAiContext?.access?.geminiConfigured;

  if (spillburgAiHistory.length === 0) {
    spillburgAiHistory.push({
      role: 'assistant',
      content:
        `### 🤖 Welcome to SpillburgAI — Corporate Intelligence & Task Automation\n` +
        `Hello **${currentUser ? currentUser.fullName : 'Team Member'}**! I am connected to Spillburg Holdings' live databases and strictly respect your **${currentUser ? currentUser.role.toUpperCase() : 'STAFF'}** module permissions.\n\n` +
        `- **Paste Daily Work Reports + Auto Follow-Ups**: Paste any staff member's WhatsApp work log or daily report (numbered items, ROC filings, bank visits, or "Today's works to be" lists). I will extract each deliverable, auto-generate follow-up reminder tasks, match open tasks, and prepare an interactive **Approval Card**.\n` +
        `- **Executive & Morning Standup Briefings**: Click **Suggestions** or **9:00 AM Morning Briefing** for an instant summary of completed deliverables, active follow-ups, and compliance flags with one-click **Copy for WhatsApp**.\n` +
        `- **Cross-Module Register Updates**: Update Customer File Cupboards/Boxes or Financial Register TIN/Filing Status directly from chat.`,
      navActions: [
        { label: "Open Operations Tracker", view: "operations", forUser: isExec ? "all" : "me" },
        { label: "Customer Files DB", view: "customer-files" }
      ]
    });
    saveSpillburgAiStateToStorage();
  }

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      <!-- Top Header & Active Access Scope -->
      <div class="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white p-5 rounded-2xl shadow-md border border-purple-700/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="flex items-start gap-3.5">
          <div class="w-11 h-11 rounded-2xl bg-purple-500/25 border border-purple-400/40 flex items-center justify-center text-purple-200 shrink-0 shadow-inner">
            <i data-lucide="sparkles" class="w-6 h-6"></i>
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="font-display font-bold text-lg md:text-xl text-white">SpillburgAI Assistant</h2>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                ${geminiActive ? 'Gemini 3.5 Flash + Corporate Engine' : 'Permission-Scoped Knowledge &amp; Task Engine'}
              </span>
            </div>
            <p class="text-xs text-purple-200/90 mt-1">
              Connected to your authorized datasets &bull; Auto-detects follow-ups &bull; Morning Call Briefings &bull; Cross-Module Updates
            </p>
            <div class="flex flex-wrap items-center gap-1.5 mt-2.5 text-[10px]">
              <span class="text-purple-300 font-semibold uppercase tracking-wider mr-1">Your AI Data Scope:</span>
              <span class="px-2 py-0.5 rounded-md font-semibold ${mods.operations?.view !== false ? 'bg-white/15 text-white border border-white/20' : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'}">
                Operations: ${isExec ? 'All Team' : 'Personal Only'} (${counts.operations ?? operationsTasks.length})
              </span>
              <span class="px-2 py-0.5 rounded-md font-semibold ${canView('customer_files') ? 'bg-white/15 text-white border border-white/20' : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'}">
                Customer DB: ${canView('customer_files') ? `Allowed (${counts.customerFiles ?? customerRecords.length})` : 'Restricted'}
              </span>
              <span class="px-2 py-0.5 rounded-md font-semibold ${canView('financial_files') ? 'bg-white/15 text-white border border-white/20' : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'}">
                Financial DB: ${canView('financial_files') ? `Allowed (${counts.financialFiles ?? financialRecords.length})` : 'Restricted'}
              </span>
              <span class="px-2 py-0.5 rounded-md font-semibold ${canView('payroll') ? 'bg-white/15 text-white border border-white/20' : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'}">
                Payroll: ${canView('payroll') ? 'Allowed' : 'Restricted'}
              </span>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onclick="sendQuickAiPrompt('Generate 9:00 AM Morning Call Briefing and Compliance Alerts')" class="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer">
            <i data-lucide="sun" class="w-3.5 h-3.5"></i>
            <span>9:00 AM Morning Briefing</span>
          </button>
          
          ${isExec ? `
            <button type="button" onclick="openGeminiConfigModal()" class="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-100 border border-white/15 font-medium text-xs flex items-center gap-1.5 transition cursor-pointer" title="Configure optional Google Gemini API Key">
              <i data-lucide="key" class="w-3.5 h-3.5"></i>
              <span>AI Key</span>
            </button>
          ` : ''}
          <button type="button" onclick="clearSpillburgAiChat()" class="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-100 border border-white/15 font-medium text-xs flex items-center gap-1.5 transition cursor-pointer">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Reset Chat</span>
          </button>
        </div>
      </div>

      <!-- Dynamic General Quick Prompts Bar -->
      <div class="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
        <div class="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-thin flex-1" id="spillburgAiQuickPromptsBar">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1 pl-1">
            <i data-lucide="compass" class="w-3.5 h-3.5 text-purple-600"></i> Suggestions:
          </span>
          ${renderSpillburgAiQuickPromptChips()}
        </div>
        <button type="button" onclick="shuffleSpillburgAiQuickPrompts()" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-purple-700 border border-slate-200 hover:border-purple-300 text-xs font-semibold flex items-center gap-1 shrink-0 transition shadow-2xs cursor-pointer" title="Get a fresh set of general prompts">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-purple-600"></i>
          <span>Shuffle 🎲</span>
        </button>
      </div>

      <!-- Chat Messages Stream & Input Box -->
      <div class="bg-slate-100/80 border border-slate-200 rounded-2xl shadow-sm flex flex-col h-[620px] overflow-hidden">
        <div id="spillburgAiMessages" class="flex-1 overflow-y-auto p-4 md:p-6 space-y-4"></div>

        <form onsubmit="sendSpillburgAiMessage(event)" class="p-3.5 bg-white border-t border-slate-200 flex flex-col gap-2">
          <!-- Active Attachment Chips -->
          <div id="spillburgAiAttachmentBar" class="hidden flex flex-wrap items-center gap-2 p-2 bg-purple-50/70 border border-purple-200 rounded-xl"></div>

          <div class="flex items-end gap-2">
            <!-- Hidden File Input for Audio / Documents -->
            <input type="file" id="spillburgAiFileInput" class="hidden" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,image/*,.png,.jpg,.jpeg,.pdf" onchange="handleSpillburgAiFileSelect(event)">
            
            <button type="button" onclick="document.getElementById('spillburgAiFileInput').click()" class="p-3 rounded-xl bg-slate-100 hover:bg-purple-100 text-slate-600 hover:text-purple-700 border border-slate-200 transition shrink-0 cursor-pointer" title="Attach Audio Note, Receipt Image, or Document">
              <i data-lucide="paperclip" class="w-4 h-4"></i>
            </button>

            <button type="button" id="spillburgAiMicBtn" onclick="toggleSpillburgAiAudioRecord()" class="p-3 rounded-xl bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200 transition shrink-0 cursor-pointer" title="Record Audio Voice Note">
              <i data-lucide="mic" class="w-4 h-4"></i>
            </button>

            <textarea id="spillburgAiInput" rows="3" placeholder="Ask SpillburgAI anything across your permitted databases, record/attach an audio note, paste a multi-line staff report (e.g. Ravi's 1) 2) 3) 4) log), or update a Customer/Financial file..." onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); sendSpillburgAiMessage(); }" class="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 resize-y"></textarea>

            <button type="submit" id="spillburgAiSendBtn" class="px-5 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition shrink-0 cursor-pointer">
              <i data-lucide="send" class="w-4 h-4"></i>
              <span>Send / Analyze</span>
            </button>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span>Press <strong>Enter</strong> to send &middot; <strong>Shift + Enter</strong> for a new line when pasting multi-line task logs</span>
            <span>All task &amp; register updates require your explicit <strong>Approve &amp; Apply</strong> confirmation</span>
          </div>
        </form>
      </div>
    </div>
  `;

  renderSpillburgAiMessagesList();
}

function openKnowItAllModal() {
  switchView('spillburg-ai');
  if (true) return;
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-5 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-sm">
            <i data-lucide="brain" class="w-4 h-4"></i>
          </div>
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Know It All — Corporate Intelligence Engine</h3>
            <span class="text-[10px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
              Scheduled Roadmap: Q4 2026 &middot; To Be Done Later
            </span>
          </div>
        </div>
        <button onclick="closeModal()" class="text-slate-400 hover:text-slate-700"><i data-lucide="x" class="w-4 h-4"></i></button>
      </div>

      <div class="p-4 rounded-xl bg-gradient-to-br from-purple-50/70 via-indigo-50/40 to-white border border-purple-200 space-y-2">
        <div class="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
          <i data-lucide="sparkles" class="w-4 h-4 text-purple-600"></i> Next-Generation Knowledge Architecture
        </div>
        <p class="text-slate-600 leading-relaxed">
          The "Know It All" platform will unify Spillburg Holdings' cross-entity knowledge base, automated statutory compliance monitoring, bilateral business councils, and an executive AI query assistant.
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="p-3.5 rounded-xl border border-slate-200 bg-white shadow-xs space-y-1.5">
          <div class="font-semibold text-slate-900 flex items-center gap-2">
            <i data-lucide="building" class="w-4 h-4 text-emerald-600"></i> Bilateral Business Councils
          </div>
          <p class="text-slate-500 text-[11px] leading-relaxed">
            Sri Lanka - Greater Mekong, Sri Lanka - Nordic, and European chamber charters, secretariats, and member registers.
          </p>
        </div>

        <div class="p-3.5 rounded-xl border border-slate-200 bg-white shadow-xs space-y-1.5">
          <div class="font-semibold text-slate-900 flex items-center gap-2">
            <i data-lucide="file-check" class="w-4 h-4 text-blue-600"></i> Corporate Secretarial SOPs
          </div>
          <p class="text-slate-500 text-[11px] leading-relaxed">
            ROC Form 1, Form 13, Form 15, Form 20 workflows, annual return deadlines, and notary public checklists.
          </p>
        </div>

        <div class="p-3.5 rounded-xl border border-slate-200 bg-white shadow-xs space-y-1.5">
          <div class="font-semibold text-slate-900 flex items-center gap-2">
            <i data-lucide="landmark" class="w-4 h-4 text-amber-600"></i> Inland Revenue (RAMIS)
          </div>
          <p class="text-slate-500 text-[11px] leading-relaxed">
            Automated tax calculation guidelines, APIT, SSCL, VAT filing timetables, and IRD regional office directories.
          </p>
        </div>

        <div class="p-3.5 rounded-xl border border-slate-200 bg-white shadow-xs space-y-1.5">
          <div class="font-semibold text-slate-900 flex items-center gap-2">
            <i data-lucide="bot" class="w-4 h-4 text-purple-600"></i> Semantic Intelligence Search
          </div>
          <p class="text-slate-500 text-[11px] leading-relaxed">
            Instant vector search across all scanned agreements, physical archive records, and operational task notes.
          </p>
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-[11px] flex items-center justify-between">
        <span>Status: Architectural planning in progress.</span>
        <span class="font-semibold text-purple-700">Sprint Target: Version 2.2</span>
      </div>

      <div class="pt-3 flex justify-end border-t border-slate-100">
        <button onclick="closeModal()" class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold transition shadow-sm">
          Close Preview
        </button>
      </div>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

// =========================================================================
// SPILLBURG HOLDINGS - PAYROLL & BANK REMITTANCE AUTOMATION MODULE
// Matching Original Sheet Designs: salary_sheet.pdf, bank_request.pdf, payroll.pdf
// =========================================================================

function formatMoney(num, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return '-';
  const val = Number(num);
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function isPayrollDecimalsEnabled(periodObj = null, compObj = null) {
  const p = periodObj || activePayrollPeriod;
  const comp = compObj || (payrollData?.companies || []).find(c => c.id === (p?.companyId || selectedPayrollCompanyId));
  if (p && p.includeDecimals !== undefined && p.includeDecimals !== null) {
    return Boolean(p.includeDecimals);
  }
  if (comp && comp.includeDecimals !== undefined && comp.includeDecimals !== null) {
    return Boolean(comp.includeDecimals);
  }
  return false;
}

function getPayrollDecimals(periodObj = null, compObj = null) {
  return isPayrollDecimalsEnabled(periodObj, compObj) ? 2 : 0;
}

function formatPayrollMoney(num, periodObj = null, compObj = null) {
  return formatMoney(num, getPayrollDecimals(periodObj, compObj));
}

function renderPayrollDecimalModeSelector(periodObj = null, compObj = null) {
  const incDec = isPayrollDecimalsEnabled(periodObj, compObj);
  return `
    <div class="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs shadow-2xs select-none" title="Toggle between Rounded Whole Numbers (No Decimals) and Exact Decimals (.00)">
      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-2 hidden sm:inline">Decimals:</span>
      <button type="button" onclick="handlePayrollDecimalModeChange(false)"
        class="px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer ${!incDec ? 'bg-white text-teal-800 shadow-2xs font-bold border border-teal-200' : 'text-slate-600 hover:text-slate-900'}">
        <span>No Decimals (Rounded)</span>
      </button>
      <button type="button" onclick="handlePayrollDecimalModeChange(true)"
        class="px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer ${incDec ? 'bg-white text-teal-800 shadow-2xs font-bold border border-teal-200' : 'text-slate-600 hover:text-slate-900'}">
        <span>Include Decimals (.00)</span>
      </button>
    </div>
  `;
}

function recomputePeriodLocallyForDecimalMode(p, includeDecimals) {
  if (!p) return;
  const incDec = Boolean(includeDecimals);
  p.includeDecimals = incDec;
  const comp = (payrollData?.companies || []).find(c => c.id === p.companyId) || {};
  comp.includeDecimals = incDec;
  const isSingle = (comp.currencyMode === 'single') || (p.currencyMode === 'single');
  const rate = Number(p.exchangeRate) || (isSingle ? 1 : 440);
  const rVal = (v) => incDec ? (Math.round((Number(v) || 0) * 100) / 100) : Math.round(Number(v) || 0);

  let sumGbpSalary = 0, sumEarnedGbp = 0, sumTotalEarnedGbp = 0, sumFixedAllowanceGbp = 0, sumSpecialAllowanceGbp = 0;
  let sumOtherDeductionsGbp = 0, sumEpf12Gbp = 0, sumEtf3Gbp = 0, sumTotalGbp = 0;
  let sumLkrGross = 0, sumTotalGrossLkr = 0, sumFixedAllowanceLkr = 0, sumSpecialAllowanceLkr = 0;
  let sumEpf8Lkr = 0, sumEpf12Lkr = 0, sumEtf3Lkr = 0, sumApitLkr = 0, sumOtherDeductionsLkr = 0, sumDeductionsLkr = 0, sumNetSalaryLkr = 0;

  (p.employees || []).forEach(emp => {
    if (isSingle) {
      const rawLkr = Number(emp.rawLkrSalary ?? emp.lkrSalary ?? emp.baseSalaryLkr ?? emp.lkrGross ?? emp.earnedLkr ?? 0);
      emp.rawLkrSalary = rawLkr;
      emp.lkrSalary = rVal(rawLkr);
      emp.earnedLkr = emp.lkrSalary;
      emp.lkrGross = emp.lkrSalary;
      emp.fixedAllowance = rVal(emp.fixedAllowance || 0);
      emp.specialAllowance = rVal(emp.specialAllowance || 0);
      emp.totalGrossLkr = rVal(emp.lkrGross + emp.fixedAllowance + emp.specialAllowance);
      emp.earnedSalaryLkr = emp.totalGrossLkr;
      emp.epf8Lkr = rVal(emp.lkrGross * 0.08);
      emp.epf12Lkr = rVal(emp.lkrGross * 0.12);
      emp.epf20Lkr = rVal(emp.epf8Lkr + emp.epf12Lkr);
      emp.etf3Lkr = rVal(emp.lkrGross * 0.03);
      emp.apit = emp.apit !== null && emp.apit !== undefined && String(emp.apit).trim() !== '' ? rVal(emp.apit) : 0;
      emp.otherDeductions = emp.otherDeductions !== null && emp.otherDeductions !== undefined && String(emp.otherDeductions).trim() !== ''
        ? rVal(emp.otherDeductions)
        : rVal((emp.advance || 0) + (emp.loan || 0));
      emp.totalDeductions = rVal(emp.epf8Lkr + emp.apit + emp.otherDeductions);
      emp.netSalaryLkr = rVal(emp.totalGrossLkr - emp.totalDeductions);
      emp.totalEmployerLkr = rVal(emp.totalGrossLkr + emp.epf12Lkr + emp.etf3Lkr - emp.otherDeductions);
    } else {
      const rawGbp = Number(emp.rawGbpSalary ?? emp.gbpSalary ?? 0);
      const rawEarned = Number(emp.rawEarnedGbp ?? ((emp.earnedGbp !== undefined && emp.earnedGbp !== null && String(emp.earnedGbp).trim() !== '') ? emp.earnedGbp : rawGbp));
      emp.rawGbpSalary = rawGbp;
      emp.rawEarnedGbp = rawEarned;
      emp.gbpSalary = rVal(rawGbp);
      emp.earnedGbp = rVal(rawEarned);
      emp.fixedAllowance = rVal(emp.fixedAllowance || 0);
      emp.specialAllowance = rVal(emp.specialAllowance || 0);
      emp.fixedAllowanceGbp = rate ? rVal(emp.fixedAllowance / rate) : 0;
      emp.specialAllowanceGbp = rate ? rVal(emp.specialAllowance / rate) : 0;
      emp.totalEarnedGbp = rVal(emp.earnedGbp + emp.fixedAllowanceGbp + emp.specialAllowanceGbp);
      emp.epf12Gbp = rVal(rawEarned * 0.12);
      emp.etf3Gbp = rVal(rawEarned * 0.03);
      emp.lkrGross = rVal(rawEarned * rate);
      emp.totalGrossLkr = rVal(emp.lkrGross + emp.fixedAllowance + emp.specialAllowance);
      emp.earnedSalaryLkr = emp.totalGrossLkr;
      emp.epf8Lkr = rVal(emp.lkrGross * 0.08);
      emp.epf12Lkr = rVal(emp.lkrGross * 0.12);
      emp.epf20Lkr = rVal(emp.epf8Lkr + emp.epf12Lkr);
      emp.etf3Lkr = rVal(emp.lkrGross * 0.03);
      emp.apit = emp.apit !== null && emp.apit !== undefined && String(emp.apit).trim() !== '' ? rVal(emp.apit) : 0;
      emp.otherDeductions = emp.otherDeductions !== null && emp.otherDeductions !== undefined && String(emp.otherDeductions).trim() !== ''
        ? rVal(emp.otherDeductions)
        : rVal((emp.advance || 0) + (emp.loan || 0));
      emp.otherDeductionsGbp = rate ? rVal(emp.otherDeductions / rate) : 0;
      emp.totalGbp = rVal(emp.totalEarnedGbp + emp.epf12Gbp + emp.etf3Gbp - emp.otherDeductionsGbp);
      emp.totalDeductions = rVal(emp.epf8Lkr + emp.apit + emp.otherDeductions);
      emp.netSalaryLkr = rVal(emp.totalGrossLkr - emp.totalDeductions);
      emp.totalEmployerLkr = rVal(emp.totalGrossLkr + emp.epf12Lkr + emp.etf3Lkr - emp.otherDeductions);
    }

    sumGbpSalary += emp.gbpSalary || 0;
    sumEarnedGbp += emp.earnedGbp || 0;
    sumTotalEarnedGbp += emp.totalEarnedGbp || 0;
    sumFixedAllowanceGbp += emp.fixedAllowanceGbp || 0;
    sumSpecialAllowanceGbp += emp.specialAllowanceGbp || 0;
    sumOtherDeductionsGbp += emp.otherDeductionsGbp || 0;
    sumEpf12Gbp += emp.epf12Gbp || 0;
    sumEtf3Gbp += emp.etf3Gbp || 0;
    sumTotalGbp += emp.totalGbp || 0;
    sumLkrGross += emp.lkrGross || 0;
    sumTotalGrossLkr += emp.totalGrossLkr || 0;
    sumFixedAllowanceLkr += emp.fixedAllowance || 0;
    sumSpecialAllowanceLkr += emp.specialAllowance || 0;
    sumEpf8Lkr += emp.epf8Lkr || 0;
    sumEpf12Lkr += emp.epf12Lkr || 0;
    sumEtf3Lkr += emp.etf3Lkr || 0;
    sumApitLkr += emp.apit || 0;
    sumOtherDeductionsLkr += emp.otherDeductions || 0;
    sumDeductionsLkr += emp.totalDeductions || 0;
    sumNetSalaryLkr += emp.netSalaryLkr || 0;
  });

  p.totals = {
    ...(p.totals || {}),
    totalEmployees: (p.employees || []).length,
    sumGbpSalary: rVal(sumGbpSalary),
    sumEarnedGbp: rVal(sumEarnedGbp),
    sumTotalEarnedGbp: rVal(sumTotalEarnedGbp),
    sumFixedAllowanceGbp: rVal(sumFixedAllowanceGbp),
    sumSpecialAllowanceGbp: rVal(sumSpecialAllowanceGbp),
    sumOtherDeductionsGbp: rVal(sumOtherDeductionsGbp),
    sumEpf12Gbp: rVal(sumEpf12Gbp),
    sumEtf3Gbp: rVal(sumEtf3Gbp),
    sumTotalGbp: rVal(sumTotalGbp),
    sumLkrGross: rVal(sumLkrGross),
    sumTotalGrossLkr: rVal(sumTotalGrossLkr),
    sumGrossSalaryLkr: rVal(sumTotalGrossLkr),
    sumFixedAllowanceLkr: rVal(sumFixedAllowanceLkr),
    sumSpecialAllowanceLkr: rVal(sumSpecialAllowanceLkr),
    sumEpf8Lkr: rVal(sumEpf8Lkr),
    sumEpf12Lkr: rVal(sumEpf12Lkr),
    sumEtf3Lkr: rVal(sumEtf3Lkr),
    sumTotalEmployerLkr: rVal(sumLkrGross + sumFixedAllowanceLkr + sumSpecialAllowanceLkr + sumEpf12Lkr + sumEtf3Lkr - sumOtherDeductionsLkr),
    sumApitLkr: rVal(sumApitLkr),
    sumOtherDeductionsLkr: rVal(sumOtherDeductionsLkr),
    sumDeductionsLkr: rVal(sumDeductionsLkr),
    sumNetSalaryLkr: rVal(sumNetSalaryLkr)
  };
}

async function handlePayrollDecimalModeChange(includeDecimals) {
  const incDec = Boolean(includeDecimals);
  if (activePayrollPeriod) {
    recomputePeriodLocallyForDecimalMode(activePayrollPeriod, incDec);
    const pSummary = (payrollData?.periods || []).find(per => per.id === activePayrollPeriod.id);
    if (pSummary) {
      pSummary.includeDecimals = incDec;
      pSummary.totals = activePayrollPeriod.totals;
      pSummary.totalNetRemittance = activePayrollPeriod.totals?.sumNetSalaryLkr || 0;
    }
  }
  const mainCont = document.getElementById('mainContent');
  if (mainCont && currentView === 'payroll') {
    await renderPayroll(mainCont);
  }
  if (activePayrollPeriod && canEdit('payroll')) {
    try {
      const res = await fetch('/api/payroll/period', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          id: activePayrollPeriod.id,
          includeDecimals: incDec
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.period) {
          activePayrollPeriod = data.period;
          if (mainCont && currentView === 'payroll') {
            await renderPayroll(mainCont);
          }
        }
      }
    } catch (err) {
      console.error('Error syncing decimal mode:', err);
    }
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function renderPayroll(container) {
  if (!payrollData) {
    try {
      const res = await fetch('/api/payroll', {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      if (res.ok) {
        payrollData = await res.json();
        const latestSummary = getLatestCreatedPayrollPeriod(payrollData.periods);
        if (payrollData.activePeriod && (!latestSummary || payrollData.activePeriod.id === latestSummary.id)) {
          activePayrollPeriod = payrollData.activePeriod;
        } else if (latestSummary) {
          try {
            const pRes = await fetch(`/api/payroll/period?id=${encodeURIComponent(latestSummary.id)}`, {
              headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (pRes.ok) {
              const pData = await pRes.json();
              activePayrollPeriod = pData.period;
            } else {
              activePayrollPeriod = payrollData.activePeriod || null;
            }
          } catch (pErr) {
            activePayrollPeriod = payrollData.activePeriod || null;
          }
        } else {
          activePayrollPeriod = payrollData.activePeriod || null;
        }
        if (activePayrollPeriod && activePayrollPeriod.companyId) {
          selectedPayrollCompanyId = activePayrollPeriod.companyId;
        }
      }
    } catch (e) {
      console.error('Error fetching payroll:', e);
    }
  }

  if (!payrollData || !payrollData.companies || payrollData.companies.length === 0) {
    container.innerHTML = `
      <div class="p-8 text-center text-slate-500 space-y-3">
        <i data-lucide="alert-circle" class="w-10 h-10 text-amber-500 mx-auto"></i>
        <h3 class="text-base font-bold text-slate-800">Payroll Records Not Available</h3>
        <p class="text-xs">Unable to load payroll company data. Please verify server connection.</p>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  // Resolve currently active / selected company
  if (!selectedPayrollCompanyId) {
    const latestPer = getLatestCreatedPayrollPeriod(payrollData.periods);
    selectedPayrollCompanyId = (activePayrollPeriod && activePayrollPeriod.companyId) || (latestPer && latestPer.companyId) || (payrollData.companies[0]?.id) || 'comp_apadmi';
  }

  const selectedComp = (payrollData.companies || []).find(c => c.id === selectedPayrollCompanyId) || payrollData.companies[0];
  selectedPayrollCompanyId = selectedComp.id;

  // Filter periods belonging to this company
  const compPeriods = (payrollData.periods || []).filter(per => per.companyId === selectedComp.id);

  // Target latest created period for this specific company
  const targetPeriod = getLatestCreatedPayrollPeriod(compPeriods);
  const targetId = targetPeriod ? targetPeriod.id : null;

  // Verify whether activePayrollPeriod already has complete details (employees array & totals object)
  const hasCompleteDetails = activePayrollPeriod &&
    Array.isArray(activePayrollPeriod.employees) &&
    activePayrollPeriod.totals &&
    Object.keys(activePayrollPeriod.totals).length > 0;

  const isWrongCompany = activePayrollPeriod && activePayrollPeriod.companyId !== selectedComp.id;
  const isTargetMismatched = targetId && (!activePayrollPeriod || (!payrollLaunchPeriodSelected && activePayrollPeriod.id !== targetId));

  // If details are missing or target period does not match, fetch enriched period details immediately
  if (targetId && (!hasCompleteDetails || isWrongCompany || isTargetMismatched)) {
    try {
      const pRes = await fetch(`/api/payroll/period?id=${encodeURIComponent(targetId)}`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        activePayrollPeriod = pData.period;
      }
    } catch (err) {
      console.error('Failed to load full period details:', err);
    }
    payrollLaunchPeriodSelected = true;
  } else if (!targetPeriod) {
    activePayrollPeriod = null;
    payrollLaunchPeriodSelected = true;
  }

  const p = activePayrollPeriod;
  const totals = p ? (p.totals || {}) : {};

  // Synchronize sidebar counter with accurate live count
  const navCountEl = document.getElementById('navPayrollCount');
  if (navCountEl && p) {
    navCountEl.textContent = (Array.isArray(p.employees) && p.employees.length) || p.employeeCount || 0;
  }

  // Build the complete HTML
  container.innerHTML = `
    <div class="space-y-6 fade-in">

      <!-- ================= COMPANY DASHBOARD & SELECTION HUB ================= -->
      <div class="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 p-4 sm:p-5 rounded-2xl text-white shadow-md space-y-4 border border-slate-700/60">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            <div class="w-11 h-11 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 font-bold text-lg shadow-inner">
              <i data-lucide="building-2" class="w-6 h-6"></i>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <span class="text-[10px] font-bold uppercase tracking-wider text-teal-300 bg-teal-950 px-2 py-0.5 rounded border border-teal-700/60">Managed Client Company</span>
                <span class="text-xs text-slate-400 font-mono">${escapeHtml(selectedComp.code || 'CO')} &bull; Reg: ${escapeHtml(selectedComp.registrationNo || 'N/A')}</span>
              </div>
              <h2 class="text-lg sm:text-xl font-bold font-display tracking-tight text-white mt-0.5">${escapeHtml(selectedComp.name)}</h2>
            </div>
          </div>

          <!-- Company Actions Toolbar -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Select Company Dropdown -->
            <div class="relative">
              <select id="payrollCompanySelect" onchange="handlePayrollCompanyChange(this.value)"
                class="appearance-none pl-3 pr-8 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs font-semibold text-white shadow-sm hover:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40 cursor-pointer">
                ${(payrollData.companies || []).map(c => `
                  <option value="${c.id}" ${c.id === selectedComp.id ? 'selected' : ''}>
                    ${escapeHtml(c.name)} (${escapeHtml(c.code || 'CO')})
                  </option>
                `).join('')}
              </select>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none"></i>
            </div>

            <!-- Add New Company Button -->
            <button onclick="openAddCompanyModal()"
              class="px-3 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
              <span>+ Add Company</span>
            </button>

            <!-- Edit Company Profile Button -->
            <button onclick="openEditCompanyModal('${selectedComp.id}')"
              class="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
              <i data-lucide="settings-2" class="w-3.5 h-3.5"></i>
              <span>Edit Company</span>
            </button>

            <!-- Directory Overview Button -->
            <button onclick="openCompanyDirectoryModal()"
              class="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
              <i data-lucide="layout-grid" class="w-3.5 h-3.5"></i>
              <span>All Companies (${(payrollData.companies || []).length})</span>
            </button>
          </div>
        </div>

        <!-- Company Metadata Pill Row -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-700/60 text-[11px] text-slate-300">
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-semibold">Bank / Branch:</span>
            <span class="font-medium truncate block">${escapeHtml(selectedComp.bankName || 'N/A')} - ${escapeHtml(selectedComp.bankBranch || '')}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-semibold">Debit Account:</span>
            <span class="font-mono text-emerald-400 truncate block">${escapeHtml(selectedComp.debitAccountNo || 'N/A')}</span>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px] uppercase font-semibold">Signatory:</span>
            <span class="font-medium truncate block">${escapeHtml(selectedComp.authorizedSignatory || 'Shaameel Mohideen')}</span>
          </div>
          <div onclick="openManagePeriodsModal('${selectedComp.id}')" class="cursor-pointer hover:bg-slate-800/80 p-1.5 rounded-lg transition" title="Click to manage all periods for this company">
            <span class="text-slate-400 block text-[10px] uppercase font-semibold">Payroll Periods:</span>
            <span class="font-bold text-teal-300 block flex items-center gap-1">
              <span>${compPeriods.length} active cycle${compPeriods.length === 1 ? '' : 's'}</span>
              <i data-lucide="external-link" class="w-3 h-3 text-teal-400"></i>
            </span>
          </div>
        </div>
      </div>

      ${compPeriods.length === 0 ? `
        <!-- Empty State for Company without periods -->
        <div class="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300 space-y-4 my-4 shadow-sm">
          <div class="w-16 h-16 bg-teal-50 text-teal-600 rounded-2xl flex items-center justify-center mx-auto border border-teal-200">
            <i data-lucide="folder-plus" class="w-8 h-8"></i>
          </div>
          <div class="max-w-md mx-auto space-y-1">
            <h3 class="text-base font-bold text-slate-900">No Payroll Periods Found for ${escapeHtml(selectedComp.name)}</h3>
            <p class="text-xs text-slate-500">This client company does not have any processed salary sheets or bank remittance cycles yet. Initialize the first payroll cycle to begin.</p>
          </div>
          <button onclick="openNewPeriodModal('${selectedComp.id}')"
            class="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Create Initial Payroll Period for ${escapeHtml(selectedComp.code || 'Company')}</span>
          </button>
        </div>
      ` : `
        <!-- Top Header & Period Selector -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h2 class="font-display font-bold text-xl md:text-2xl text-slate-900 tracking-tight">
              Staff Salary &amp; Remittance Records
            </h2>
            <p class="text-xs text-slate-500">
              Active Period: <span class="font-semibold text-slate-800">${escapeHtml(p ? p.month : '')}</span> &bull; ${selectedComp?.currencyMode === 'single' ? '<span class="text-teal-700 font-semibold">Single Currency (LKR Only)</span>' : `Dual Currency (${escapeHtml(selectedComp?.foreignCurrency || 'GBP')} &amp; LKR) with Official Bank Letter`}
            </p>
          </div>

          <!-- Period Selector & Actions Toolbar -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Period Status Badge & Quick Dropdown -->
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold ${p?.status === 'Finalized' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
      p?.status === 'Approved' ? 'bg-indigo-50 border-indigo-200 text-indigo-800' :
        p?.status === 'Under Review' ? 'bg-blue-50 border-blue-200 text-blue-800' :
          p?.status === 'Paid' ? 'bg-teal-50 border-teal-200 text-teal-800' :
            'bg-amber-50 border-amber-200 text-amber-800'
    }">
              <span class="w-2 h-2 rounded-full ${p?.status === 'Finalized' ? 'bg-emerald-500' :
      p?.status === 'Approved' ? 'bg-indigo-500' :
        p?.status === 'Under Review' ? 'bg-blue-500' :
          p?.status === 'Paid' ? 'bg-teal-500' :
            'bg-amber-500'
    }"></span>
              ${canEdit('payroll') && p ? `
                <select onchange="handleQuickPeriodStatusChange('${p.id}', this.value)" title="Change Period Status"
                  class="bg-transparent border-none text-xs font-bold text-slate-800 focus:outline-none cursor-pointer">
                  <option value="Draft" ${p.status === 'Draft' ? 'selected' : ''}>Draft</option>
                  <option value="Under Review" ${p.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
                  <option value="Approved" ${p.status === 'Approved' ? 'selected' : ''}>Approved</option>
                  <option value="Finalized" ${p.status === 'Finalized' ? 'selected' : ''}>Finalized</option>
                  <option value="Paid" ${p.status === 'Paid' ? 'selected' : ''}>Paid</option>
                </select>
              ` : `
                <span>${escapeHtml(p?.status || 'Draft')}</span>
              `}
            </div>

            <!-- Currency / Live Exchange Rate Badge -->
            ${selectedComp?.currencyMode === 'single' ? `
              <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 shadow-2xs font-semibold">
                <i data-lucide="banknote" class="w-3.5 h-3.5 text-teal-600"></i>
                <span>Currency: LKR Only</span>
              </div>
            ` : `
              <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 shadow-2xs">
                <i data-lucide="trending-up" class="w-3.5 h-3.5 text-amber-600"></i>
                <span class="font-medium text-amber-700">1 ${escapeHtml(selectedComp?.foreignCurrency || 'GBP')} =</span>
                <span class="font-bold text-slate-900">${formatMoney(p ? p.exchangeRate : 440, 2)} LKR</span>
                ${canEdit('payroll') ? `
                  <button onclick="openExchangeRateModal()" title="Adjust Exchange Rate" class="ml-1 p-1 hover:bg-amber-100 rounded text-amber-700 transition">
                    <i data-lucide="edit-2" class="w-3 h-3"></i>
                  </button>
                ` : ''}
              </div>
            `}

            <!-- Decimal / Rounding Selector -->
            ${renderPayrollDecimalModeSelector(p, selectedComp)}

            <!-- Month/Period Selector (Filtered to this company) -->
            <div class="relative">
              <select id="payrollPeriodSelect" onchange="handlePayrollPeriodChange(this.value)"
                class="appearance-none pl-3 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 shadow-2xs hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500/30 cursor-pointer">
                ${[...compPeriods].sort((a, b) => {
      const valA = parsePeriodDateValue(a);
      const valB = parsePeriodDateValue(b);
      if (valA !== valB) return valB - valA;
      return compPeriods.indexOf(b) - compPeriods.indexOf(a);
    }).map(per => `
                  <option value="${per.id}" ${p && per.id === p.id ? 'selected' : ''}>
                    ${escapeHtml(per.month)} (${per.employeeCount || 0} Staff) [${per.status || 'Draft'}]
                  </option>
                `).join('')}
              </select>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none"></i>
            </div>

            <!-- Manage Periods Button -->
            <button onclick="openManagePeriodsModal('${selectedComp.id}')"
              class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition"
              title="Manage, edit, duplicate, or delete payroll periods">
              <i data-lucide="calendar-range" class="w-3.5 h-3.5 text-teal-600"></i>
              <span>Manage Periods (${compPeriods.length})</span>
            </button>

            <!-- Edit Current Period Settings Button -->
            ${canEdit('payroll') && p ? `
              <button onclick="openEditPeriodModal('${p.id}')"
                class="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1 shadow-2xs transition"
                title="Edit period details, month code, letter date, and bank signatories">
                <i data-lucide="sliders" class="w-3.5 h-3.5 text-slate-600"></i>
                <span class="hidden sm:inline">Settings</span>
              </button>
            ` : ''}

            <!-- Add Period Button -->
            ${canEdit('payroll') ? `
              <button onclick="openNewPeriodModal('${selectedComp.id}')"
                class="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>New Period</span>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- KPI Executive Stat Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <!-- 1. Total Net Remittance to Bank -->
          <div class="glass-card p-4 rounded-xl border border-slate-200 bg-gradient-to-br from-white via-white to-emerald-50/40 relative overflow-hidden shadow-2xs">
            <div class="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span class="font-semibold uppercase tracking-wider text-[10px] text-emerald-700">Bank Remittance</span>
              <i data-lucide="landmark" class="w-4 h-4 text-emerald-600"></i>
            </div>
            <div class="text-xl md:text-2xl font-bold font-display text-slate-900 tracking-tight">
              Rs ${formatPayrollMoney(totals.sumNetSalaryLkr, p, selectedComp)}
            </div>
            <div class="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
              <span>Net Staff Pay (${p?.employees?.length || 0} Members)</span>
              <span class="font-medium text-emerald-700">${escapeHtml((p && p.bankBranch) || selectedComp.bankBranch || 'Borella')}</span>
            </div>
          </div>

          <!-- 2. Total Earned Salary -->
          <div class="glass-card p-4 rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div class="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span class="font-semibold uppercase tracking-wider text-[10px] text-blue-700">${selectedComp.currencyMode === 'single' ? 'Earned Salary (LKR)' : `Earned Salary (${selectedComp.foreignCurrency || 'GBP'})`}</span>
              <i data-lucide="coins" class="w-4 h-4 text-blue-600"></i>
            </div>
            <div class="text-xl md:text-2xl font-bold font-display text-slate-900 tracking-tight">
              ${selectedComp.currencyMode === 'single'
      ? `Rs ${formatPayrollMoney(totals.sumTotalGrossLkr ?? ((Number(totals.sumLkrGross || 0)) + Number(totals.sumFixedAllowanceLkr || 0) + Number(totals.sumSpecialAllowanceLkr || 0)), p, selectedComp)}`
      : `&pound; ${formatPayrollMoney(totals.sumTotalEarnedGbp ?? (Number(totals.sumEarnedGbp || 0) + Number(totals.sumFixedAllowanceGbp || 0) + Number(totals.sumSpecialAllowanceGbp || 0)), p, selectedComp)}`}
            </div>
            <div class="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
              <span>Basic + Allowances</span>
              <span class="font-medium text-slate-700">${selectedComp.currencyMode === 'single' ? `Basic Rs ${formatPayrollMoney(totals.sumLkrGross || 0, p, selectedComp)}` : `Basic &pound; ${formatPayrollMoney(totals.sumEarnedGbp || 0, p, selectedComp)}`}</span>
            </div>
          </div>

          <!-- 3. Statutory Deductions (EPF 8% + APIT) -->
          <div class="glass-card p-4 rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div class="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span class="font-semibold uppercase tracking-wider text-[10px] text-amber-700">Statutory Deductions</span>
              <i data-lucide="receipt" class="w-4 h-4 text-amber-600"></i>
            </div>
            <div class="text-xl md:text-2xl font-bold font-display text-slate-900 tracking-tight">
              Rs ${formatPayrollMoney(totals.sumDeductionsLkr, p, selectedComp)}
            </div>
            <div class="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
              <span>EPF 8%: Rs ${formatPayrollMoney(totals.sumEpf8Lkr, p, selectedComp)}</span>
              <span class="font-medium text-amber-700">APIT: Rs ${formatPayrollMoney(totals.sumApitLkr, p, selectedComp)}</span>
            </div>
          </div>

          <!-- 4. Employer Contributions (EPF 12% + ETF 3%) -->
          <div class="glass-card p-4 rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div class="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span class="font-semibold uppercase tracking-wider text-[10px] text-indigo-700">Employer EPF/ETF</span>
              <i data-lucide="shield-check" class="w-4 h-4 text-indigo-600"></i>
            </div>
            <div class="text-xl md:text-2xl font-bold font-display text-slate-900 tracking-tight">
              Rs ${formatPayrollMoney((totals.sumEpf12Lkr || 0) + (totals.sumEtf3Lkr || 0), p, selectedComp)}
            </div>
            <div class="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
              <span>EPF 12%: Rs ${formatPayrollMoney(totals.sumEpf12Lkr, p, selectedComp)}</span>
              <span class="font-medium text-indigo-700">ETF 3%: Rs ${formatPayrollMoney(totals.sumEtf3Lkr, p, selectedComp)}</span>
            </div>
          </div>
        </div>

        <!-- Navigation Tabs (Sub-Views) -->
        <div class="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto tab-nav-bar">
          <button onclick="switchPayrollSubTab('sheet')" id="paytab-sheet"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'sheet' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>
            <span>Staff Payroll Sheet (Dual Table)</span>
          </button>

          <button onclick="switchPayrollSubTab('staffcost')" id="paytab-staffcost"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'staffcost' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="receipt" class="w-3.5 h-3.5"></i>
            <span>Staff Cost Summary (Recharge Invoice)</span>
          </button>

          <button onclick="switchPayrollSubTab('epf')" id="paytab-epf"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'epf' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="landmark" class="w-3.5 h-3.5"></i>
            <span>EPF Form C (Central Bank)</span>
          </button>

          <button onclick="switchPayrollSubTab('etf')" id="paytab-etf"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'etf' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="shield-check" class="w-3.5 h-3.5"></i>
            <span>ETF Form R4 (Trust Fund)</span>
          </button>

          <button onclick="switchPayrollSubTab('letter')" id="paytab-letter"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'letter' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="mail" class="w-3.5 h-3.5"></i>
            <span>Bank Request Letter (Printed to Bank)</span>
          </button>

          <button onclick="switchPayrollSubTab('slips')" id="paytab-slips"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'slips' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="ticket" class="w-3.5 h-3.5"></i>
            <span>Individual Payslips (Vouchers)</span>
          </button>

          <button onclick="switchPayrollSubTab('staff')" id="paytab-staff"
            class="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${currentPayrollSubTab === 'staff' ? 'bg-teal-600 text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}">
            <i data-lucide="users" class="w-3.5 h-3.5"></i>
            <span>Staff Directory &amp; Details</span>
          </button>
        </div>

        <!-- Active Tab Sub-View Container -->
        <div id="payrollSubContent" class="space-y-4">
          <!-- Injected via sub-tab handler -->
        </div>
      `}

    </div>
  `;

  if (compPeriods.length > 0 && p) {
    renderActivePayrollSubTab();
  }
  if (window.lucide) lucide.createIcons();
}

function switchPayrollSubTab(tab) {
  currentPayrollSubTab = tab;
  ['sheet', 'staffcost', 'epf', 'etf', 'letter', 'slips', 'staff'].forEach(t => {
    const btn = document.getElementById(`paytab-${t}`);
    if (btn) {
      if (t === tab) {
        btn.className = 'px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition bg-teal-600 text-white shadow-sm';
      } else {
        btn.className = 'px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition bg-white text-slate-600 border border-slate-200 hover:bg-slate-50';
      }
    }
  });
  renderActivePayrollSubTab();
}

function renderActivePayrollSubTab() {
  const container = document.getElementById('payrollSubContent');
  if (!container) return;
  container.innerHTML = '';

  if (currentPayrollSubTab === 'sheet') {
    renderPayrollSheet(container);
  } else if (currentPayrollSubTab === 'staffcost') {
    renderStaffCostSummary(container);
  } else if (currentPayrollSubTab === 'epf') {
    renderEpfFormC(container);
  } else if (currentPayrollSubTab === 'etf') {
    renderEtfFormR4(container);
  } else if (currentPayrollSubTab === 'letter') {
    renderBankRequestLetter(container);
  } else if (currentPayrollSubTab === 'slips') {
    renderIndividualPayslips(container);
  } else if (currentPayrollSubTab === 'staff') {
    renderPayrollStaffManager(container);
  }
  if (window.lucide) lucide.createIcons();
  scheduleStickyScrollbarUpdate();
}

// ---------------- 1. STAFF PAYROLL SHEET (DUAL / SINGLE TABLE) ----------------
function renderPayrollSheet(container) {
  const p = activePayrollPeriod;
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const isSingleCurrency = (currentComp.currencyMode === 'single');
  const foreignCurr = currentComp.foreignCurrency || 'GBP';
  const dec = getPayrollDecimals(p, currentComp);

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-800">Master Sheet:</span>
            <span class="text-xs text-slate-600 font-medium">${escapeHtml(p.month)} ${isSingleCurrency ? '(LKR Single Currency)' : `(Dual ${escapeHtml(foreignCurr)} &amp; LKR Tables)`}</span>
          </div>
          ${renderPayrollDecimalModeSelector(p, currentComp)}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button onclick="printMasterSalarySheet()"
            class="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print Sheet (Landscape)</span>
          </button>

          <button onclick="exportPayrollExcel()"
            class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Download Excel (.xlsx)</span>
          </button>

          <button onclick="exportPayrollCsv()"
            class="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button onclick="openAddEmployeeModal()"
            class="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
            <span>Add Staff Member</span>
          </button>
        </div>
      </div>

      <!-- Excel Master Sheet Container -->
      <div class="payroll-sheet-wrap overflow-x-auto">

        ${isSingleCurrency ? `
          <!-- SINGLE CURRENCY: PURE LKR SALARY SHEET -->
          <div class="excel-header-title flex items-center justify-between">
            <span>SALARY SHEET (IN LKR) - ${p.month.toUpperCase()}</span>
            <span class="text-[11px] font-normal text-slate-500">Base Currency: LKR Only</span>
          </div>

          <table class="excel-payroll-table">
            <thead>
              <tr>
                <th style="width: 35px;">No</th>
                <th style="text-align: left; min-width: 190px;">Employee Name</th>
                <th style="text-align: left; min-width: 150px;">POSITION</th>
                <th>Basic Salary (LKR)</th>
                <th style="min-width: 98px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Fixed Allowance</th>
                <th style="min-width: 98px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Special Allowance</th>
                <th>Working Days</th>
                <th>Earned Salary (LKR)</th>
                <th>EPF 8%</th>
                <th>EPF 12%</th>
                <th>ETF 3%</th>
                <th style="min-width: 95px;">APIT (LKR)</th>
                <th>Other Deductions</th>
                <th>Net Remittance (LKR)</th>
                <th>BANK ACCOUNT NO</th>
                <th>TIN NO</th>
                <th>IDNO</th>
                <th>Date Joined</th>
                <th class="no-print">Action</th>
              </tr>
            </thead>
            <tbody>
              ${emps.map(e => `
                <tr>
                  <td style="text-align: center;">${e.no}</td>
                  <td style="font-weight: 600; text-align: left;">${escapeHtml((e.name || '').toUpperCase())}</td>
                  <td style="text-align: left; color: #475569;">${escapeHtml(e.position)}</td>
                  <td style="text-align: right;">${formatMoney(e.lkrSalary || e.lkrGross || 0, dec)}</td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.fixedAllowance || 0) ? Number(e.fixedAllowance).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Fixed Allowance (LKR) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 88px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'fixedAllowance', this.value, 'lkr')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.specialAllowance || 0) ? Number(e.specialAllowance).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Special Allowance (LKR) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 88px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'specialAllowance', this.value, 'lkr')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: center; padding: 2px 4px;">
                    <input type="text"
                      value="${escapeHtml(e.workDays || '')}"
                      placeholder="-"
                      title="Working Days - Directly editable. Press Enter to save."
                      class="text-center text-amber-700 font-semibold bg-transparent hover:bg-amber-50 focus:bg-white focus:ring-1 focus:ring-amber-400 border border-transparent hover:border-amber-200 rounded px-1 py-0.5 transition"
                      style="width: 64px;"
                      onchange="updateEmployeeWorkDaysInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; font-weight: 600;">${formatMoney(e.totalGrossLkr ?? ((Number(e.lkrGross || e.earnedLkr || e.lkrSalary || 0)) + Number(e.fixedAllowance || 0) + Number(e.specialAllowance || 0)), dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.epf8Lkr, dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.epf12Lkr, dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.etf3Lkr, dec)}</td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.apit || 0) ? Number(e.apit).toFixed(dec) : 0}"
                      title="APIT Tax (LKR) - Editable. Press Enter to recalculate."
                      class="font-mono text-right text-red-600 font-semibold bg-transparent hover:bg-red-50 focus:bg-white focus:ring-1 focus:ring-red-400 border border-transparent hover:border-red-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeApitInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.otherDeductions || 0) ? Number(e.otherDeductions).toFixed(dec) : ''}"
                      placeholder="0"
                      title="Other Deductions (LKR) - Directly editable. Press Enter to recalculate."
                      class="font-mono text-right text-amber-700 font-semibold bg-transparent hover:bg-amber-50 focus:bg-white focus:ring-1 focus:ring-amber-400 border border-transparent hover:border-amber-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeOtherDeductionsInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; font-weight: 700; color: #047857; font-size: 11.5px;">${formatMoney(e.netSalaryLkr, dec)}</td>
                  <td style="text-align: left; font-family: monospace;">${escapeHtml(e.bankAccountNo)}${e.bankCode ? `(${escapeHtml(e.bankCode)})` : ''}</td>
                  <td style="text-align: center;">${escapeHtml(e.tinNo || '-')}</td>
                  <td style="text-align: center;">${escapeHtml(e.idNo || '-')}</td>
                  <td style="text-align: center;">${escapeHtml(e.dateJoined || '-')}</td>
                  <td class="no-print" style="text-align: center;">
                    <button onclick="openEditEmployeeModal('${e.id}')" title="Edit Staff Member" class="p-1 hover:text-teal-600 transition">
                      <i data-lucide="edit" class="w-3 h-3"></i>
                    </button>
                  </td>
                </tr>
              `).join('')}

              <tr class="totals-row">
                <td colspan="3" style="text-align: center; font-weight: bold;">TOTAL</td>
                <td style="text-align: right;">${formatMoney(totals.sumLkrGross || 0, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumFixedAllowanceLkr || 0, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumSpecialAllowanceLkr || 0, dec)}</td>
                <td></td>
                <td style="text-align: right;">${formatMoney(totals.sumTotalGrossLkr ?? ((Number(totals.sumLkrGross || 0)) + Number(totals.sumFixedAllowanceLkr || 0) + Number(totals.sumSpecialAllowanceLkr || 0)), dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEpf8Lkr, dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEpf12Lkr, dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEtf3Lkr, dec)}</td>
                <td style="text-align: right; color: #dc2626; font-weight: 700;">${formatMoney(totals.sumApitLkr, dec)}</td>
                <td style="text-align: right; color: #b45309; font-weight: 700;">${formatMoney(totals.sumOtherDeductionsLkr || 0, dec)}</td>
                <td style="text-align: right; font-size: 12px; color: #047857; font-weight: 400;">${formatMoney(totals.sumNetSalaryLkr, dec)}</td>
                <td colspan="5"></td>
              </tr>
            </tbody>
          </table>

          <!-- Sign-off Row -->
          <div class="excel-signoff-row">
            <div>
              <div class="font-bold text-slate-800">Checked by: ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}</div>
              <div class="text-slate-500">${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
            </div>
            <div style="text-align: right;">
              <div class="font-bold text-slate-800">Authorized by: ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
              <div class="text-slate-500">${escapeHtml(p.authorizedCompany || currentComp.authorizedCompany || currentComp.name || 'Spillburg Holdings (Pvt) Ltd.')}</div>
            </div>
          </div>
        ` : `
          <!-- DUAL CURRENCY: TABLE 1 (${foreignCurr}) -->
          <div class="excel-header-title flex items-center justify-between">
            <span>SALARY SHEET (IN ${foreignCurr}) - ${p.month.toUpperCase()}</span>
            <span class="text-[11px] font-normal text-slate-500">Base Currency: ${foreignCurr}</span>
          </div>

          <table class="excel-payroll-table">
            <thead>
              <tr>
                <th style="width: 35px;">No</th>
                <th style="text-align: left; min-width: 190px;">Employee Name</th>
                <th style="text-align: left; min-width: 150px;">POSITION</th>
                <th>${foreignCurr} Salary</th>
                <th style="min-width: 92px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Fixed Allow. (${foreignCurr})</th>
                <th style="min-width: 92px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Special Allow. (${foreignCurr})</th>
                <th>Working Days</th>
                <th>Earned Salary (${foreignCurr})</th>
                <th>EPF (12% )</th>
                <th>ETF(3% )</th>
                <th>Total Employer Cost (${foreignCurr})</th>
                <th>BANK ACCOUNT NO</th>
                <th>TIN NO</th>
                <th>IDNO</th>
                <th>Date Joined</th>
                <th class="no-print">Action</th>
              </tr>
            </thead>
            <tbody>
              ${emps.map(e => `
                <tr>
                  <td style="text-align: center;">${e.no}</td>
                  <td style="font-weight: 600; text-align: left;">${escapeHtml((e.name || '').toUpperCase())}</td>
                  <td style="text-align: left; color: #475569;">${escapeHtml(e.position)}</td>
                  <td style="text-align: right;">${formatMoney(e.gbpSalary, dec)}</td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.fixedAllowanceGbp || 0) ? Number(e.fixedAllowanceGbp).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Fixed Allowance (${foreignCurr}) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'fixedAllowance', this.value, 'foreign')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.specialAllowanceGbp || 0) ? Number(e.specialAllowanceGbp).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Special Allowance (${foreignCurr}) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'specialAllowance', this.value, 'foreign')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: center; padding: 2px 4px;">
                    <input type="text"
                      value="${escapeHtml(e.workDays || '')}"
                      placeholder="-"
                      title="Working Days - Directly editable. Press Enter to save."
                      class="text-center text-amber-700 font-semibold bg-transparent hover:bg-amber-50 focus:bg-white focus:ring-1 focus:ring-amber-400 border border-transparent hover:border-amber-200 rounded px-1 py-0.5 transition"
                      style="width: 64px;"
                      onchange="updateEmployeeWorkDaysInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; font-weight: 600;">${formatMoney(e.totalEarnedGbp ?? (Number(e.earnedGbp || 0) + Number(e.fixedAllowanceGbp || 0) + Number(e.specialAllowanceGbp || 0)), dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.epf12Gbp, dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.etf3Gbp, dec)}</td>
                  <td style="text-align: right; font-weight: 700; color: #1e3a8a;">${formatMoney(e.totalGbp, dec)}</td>
                  <td style="text-align: left; font-family: monospace;">${escapeHtml(e.bankAccountNo)}${e.bankCode ? `(${escapeHtml(e.bankCode)})` : ''}</td>
                  <td style="text-align: center;">${escapeHtml(e.tinNo || '-')}</td>
                  <td style="text-align: center;">${escapeHtml(e.idNo || '-')}</td>
                  <td style="text-align: center;">${escapeHtml(e.dateJoined || '-')}</td>
                  <td class="no-print" style="text-align: center;">
                    <button onclick="openEditEmployeeModal('${e.id}')" title="Edit Staff Member" class="p-1 hover:text-teal-600 transition">
                      <i data-lucide="edit" class="w-3 h-3"></i>
                    </button>
                  </td>
                </tr>
              `).join('')}

              <!-- Foreign Summary Totals Row -->
              <tr class="totals-row">
                <td colspan="3" style="text-align: center; font-weight: bold;">TOTAL</td>
                <td style="text-align: right;">${formatMoney(totals.sumGbpSalary, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumFixedAllowanceGbp || 0, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumSpecialAllowanceGbp || 0, dec)}</td>
                <td></td>
                <td style="text-align: right;">${formatMoney(totals.sumTotalEarnedGbp ?? (Number(totals.sumEarnedGbp || 0) + Number(totals.sumFixedAllowanceGbp || 0) + Number(totals.sumSpecialAllowanceGbp || 0)), dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEpf12Gbp, dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEtf3Gbp, dec)}</td>
                <td style="text-align: right; font-size: 11.5px;">${formatMoney(totals.sumTotalGbp, dec)}</td>
                <td colspan="5"></td>
              </tr>
            </tbody>
          </table>

          <!-- Sign-off Row -->
          <div class="excel-signoff-row">
            <div>
              <div class="font-bold text-slate-800">Checked by: ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}</div>
              <div class="text-slate-500">${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
            </div>
            <div style="text-align: right;">
              <div class="font-bold text-slate-800">Authorized by: ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
              <div class="text-slate-500">${escapeHtml(p.authorizedCompany || currentComp.authorizedCompany || currentComp.name || 'Spillburg Holdings (Pvt) Ltd.')}</div>
            </div>
          </div>

          <!-- TABLE 2: LKR SALARY SHEET -->
          <div class="excel-header-title flex items-center justify-between border-t-2 border-slate-300">
            <span>SALARY SHEET (IN LKR) - ${p.month.toUpperCase()} @ ${formatMoney(p.exchangeRate, 2)}</span>
            <span class="text-[11px] font-normal text-slate-500">Exchange Rate: @${formatMoney(p.exchangeRate, 2)} LKR/${foreignCurr}</span>
          </div>

          <table class="excel-payroll-table">
            <thead>
              <tr>
                <th style="width: 35px;">No</th>
                <th style="text-align: left; min-width: 190px;">Employee Name</th>
                <th style="text-align: left; min-width: 150px;">POSITION</th>
                <th>${foreignCurr} Salary</th>
                <th>Working Days</th>
                <th>Earned Base (${foreignCurr})</th>
                <th>Basic Salary (LKR)</th>
                <th style="min-width: 98px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Fixed Allowance</th>
                <th style="min-width: 98px;" title="Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF">Special Allowance</th>
                <th>Earned Salary (LKR)</th>
                <th>EPF 8%</th>
                <th>EPF12%</th>
                <th>ETF 3%</th>
                <th style="min-width: 95px;">APIT (LKR)</th>
                <th>Other Deductions</th>
                <th>Net Remittance (LKR)</th>
              </tr>
            </thead>
            <tbody>
              ${emps.map(e => `
                <tr>
                  <td style="text-align: center;">${e.no}</td>
                  <td style="font-weight: 600; text-align: left;">${escapeHtml((e.name || '').toUpperCase())}</td>
                  <td style="text-align: left; color: #475569;">${escapeHtml(e.position)}</td>
                  <td style="text-align: right;">${formatMoney(e.gbpSalary, dec)}</td>
                  <td style="text-align: center; padding: 2px 4px;">
                    <input type="text"
                      value="${escapeHtml(e.workDays || '')}"
                      placeholder="-"
                      title="Working Days - Directly editable. Press Enter to save."
                      class="text-center text-amber-700 font-semibold bg-transparent hover:bg-amber-50 focus:bg-white focus:ring-1 focus:ring-amber-400 border border-transparent hover:border-amber-200 rounded px-1 py-0.5 transition"
                      style="width: 64px;"
                      onchange="updateEmployeeWorkDaysInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right;">${formatMoney(e.earnedGbp, dec)}</td>
                  <td style="text-align: right; font-weight: 600;">${formatMoney(e.lkrGross, dec)}</td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.fixedAllowance || 0) ? Number(e.fixedAllowance).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Fixed Allowance (LKR) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 88px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'fixedAllowance', this.value, 'lkr')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.specialAllowance || 0) ? Number(e.specialAllowance).toFixed(dec) : ''}"
                      placeholder="${dec === 2 ? '0.00' : '0'}"
                      title="Special Allowance (LKR) - Adds to Remittance &amp; Staff Cost, excluded from EPF/ETF. Press Enter to save."
                      class="font-mono text-right text-teal-700 font-semibold bg-transparent hover:bg-teal-50 focus:bg-white focus:ring-1 focus:ring-teal-500 border border-transparent hover:border-teal-200 rounded px-1 py-0.5 transition"
                      style="width: 88px;"
                      onchange="updateEmployeeAllowanceInline('${e.id}', 'specialAllowance', this.value, 'lkr')"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; font-weight: 600;">${formatMoney(e.totalGrossLkr ?? ((Number(e.lkrGross || 0)) + Number(e.fixedAllowance || 0) + Number(e.specialAllowance || 0)), dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.epf8Lkr, dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.epf12Lkr, dec)}</td>
                  <td style="text-align: right;">${formatMoney(e.etf3Lkr, dec)}</td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.apit || 0) ? Number(e.apit).toFixed(dec) : 0}"
                      title="APIT Tax (LKR) - Editable. Press Enter to recalculate."
                      class="font-mono text-right text-red-600 font-semibold bg-transparent hover:bg-red-50 focus:bg-white focus:ring-1 focus:ring-red-400 border border-transparent hover:border-red-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeApitInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; padding: 2px 4px;">
                    <input type="number" step="0.01" min="0"
                      value="${Number(e.otherDeductions || 0) ? Number(e.otherDeductions).toFixed(dec) : ''}"
                      placeholder="0"
                      title="Other Deductions (LKR) - Directly editable. Press Enter to recalculate."
                      class="font-mono text-right text-amber-700 font-semibold bg-transparent hover:bg-amber-50 focus:bg-white focus:ring-1 focus:ring-amber-400 border border-transparent hover:border-amber-200 rounded px-1 py-0.5 transition"
                      style="width: 82px;"
                      onchange="updateEmployeeOtherDeductionsInline('${e.id}', this.value)"
                      onkeydown="if(event.key==='Enter'){this.blur();}"
                    />
                  </td>
                  <td style="text-align: right; font-weight: 700; color: #047857; font-size: 11.5px;">${formatMoney(e.netSalaryLkr, dec)}</td>
                </tr>
              `).join('')}

              <!-- LKR Summary Totals Row -->
              <tr class="totals-row">
                <td colspan="3" style="text-align: center; font-weight: bold;">TOTAL</td>
                <td style="text-align: right;">${formatMoney(totals.sumGbpSalary, dec)}</td>
                <td></td>
                <td style="text-align: right;">${formatMoney(totals.sumEarnedGbp, dec)}</td>
                <td style="text-align: right; font-weight: 700;">${formatMoney(totals.sumLkrGross, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumFixedAllowanceLkr || 0, dec)}</td>
                <td style="text-align: right; color: #0f766e; font-weight: 700;">${formatMoney(totals.sumSpecialAllowanceLkr || 0, dec)}</td>
                <td style="text-align: right; font-weight: 700;">${formatMoney(totals.sumTotalGrossLkr ?? ((Number(totals.sumLkrGross || 0)) + Number(totals.sumFixedAllowanceLkr || 0) + Number(totals.sumSpecialAllowanceLkr || 0)), dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEpf8Lkr, dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEpf12Lkr, dec)}</td>
                <td style="text-align: right;">${formatMoney(totals.sumEtf3Lkr, dec)}</td>
                <td style="text-align: right; color: #dc2626; font-weight: 700;">${formatMoney(totals.sumApitLkr, dec)}</td>
                <td style="text-align: right; color: #b45309; font-weight: 700;">${formatMoney(totals.sumOtherDeductionsLkr || 0, dec)}</td>
                <td style="text-align: right; font-size: 12px; color: #047857; font-weight: 400;">${formatMoney(totals.sumNetSalaryLkr, dec)}</td>
              </tr>
            </tbody>
          </table>
        `}

      </div>

    </div>
  `;
}

// ---------------- 1B. STAFF COST SUMMARY (RECHARGE INVOICE) ----------------
// Resilient calculation helper ensuring all employee fields and period totals are properly calculated
function getEmployeeCalculatedFields(e, exchangeRate = 440, includeDecimalsOpt = null) {
  const rate = Number(exchangeRate) || 440;
  const incDec = (includeDecimalsOpt !== null && includeDecimalsOpt !== undefined)
    ? Boolean(includeDecimalsOpt)
    : isPayrollDecimalsEnabled();
  const rVal = (v) => incDec ? (Math.round((Number(v) || 0) * 100) / 100) : Math.round(Number(v) || 0);

  // Raw Basic salary in foreign currency (GBP)
  let rawBasicGbp = 0;
  if (e.rawEarnedGbp !== undefined && e.rawEarnedGbp !== null && e.rawEarnedGbp !== '') {
    rawBasicGbp = Number(e.rawEarnedGbp);
  } else if (e.earnedGbp !== undefined && e.earnedGbp !== null && e.earnedGbp !== '') {
    rawBasicGbp = Number(e.earnedGbp);
  } else if (e.rawGbpSalary !== undefined && e.rawGbpSalary !== null && e.rawGbpSalary !== '') {
    rawBasicGbp = Number(e.rawGbpSalary);
  } else if (e.gbpSalary !== undefined && e.gbpSalary !== null && e.gbpSalary !== '') {
    rawBasicGbp = Number(e.gbpSalary);
  } else if (e.basicSalaryGbp !== undefined && e.basicSalaryGbp !== null && e.basicSalaryGbp !== '') {
    rawBasicGbp = Number(e.basicSalaryGbp);
  } else if (e.baseSalaryGbp !== undefined && e.baseSalaryGbp !== null && e.baseSalaryGbp !== '') {
    rawBasicGbp = Number(e.baseSalaryGbp);
  } else if (e.earnedSalaryForeign !== undefined && e.earnedSalaryForeign !== null && e.earnedSalaryForeign !== '') {
    rawBasicGbp = Number(e.earnedSalaryForeign);
  }

  let basicGbp = rVal(rawBasicGbp);

  // LKR Gross / basic salary (prioritizing direct LKR figures for single currency companies)
  let lkrGross = 0;
  if (rawBasicGbp > 0) {
    lkrGross = rVal(rawBasicGbp * rate);
  } else if (e.rawLkrSalary !== undefined && e.rawLkrSalary !== null && e.rawLkrSalary !== '' && Number(e.rawLkrSalary) > 0) {
    lkrGross = rVal(e.rawLkrSalary);
  } else if (e.lkrSalary !== undefined && e.lkrSalary !== null && e.lkrSalary !== '' && Number(e.lkrSalary) > 0) {
    lkrGross = rVal(e.lkrSalary);
  } else if (e.earnedLkr !== undefined && e.earnedLkr !== null && e.earnedLkr !== '' && Number(e.earnedLkr) > 0) {
    lkrGross = rVal(e.earnedLkr);
  } else if (e.baseSalaryLkr !== undefined && e.baseSalaryLkr !== null && e.baseSalaryLkr !== '' && Number(e.baseSalaryLkr) > 0) {
    lkrGross = rVal(e.baseSalaryLkr);
  } else if (e.lkrGross !== undefined && e.lkrGross !== null && e.lkrGross !== '') {
    lkrGross = rVal(e.lkrGross);
  }

  // If basicGbp is 0 but lkrGross is known and rate > 1 (and not an LKR-only salary), derive basicGbp
  if (!basicGbp && lkrGross > 0 && e.lkrGross && !e.lkrSalary && rate > 1) {
    rawBasicGbp = Number(e.lkrGross) / rate;
    basicGbp = rVal(rawBasicGbp);
  }

  // Fixed & Special Allowances (excluded from EPF/ETF, added to Net Remittance & Staff Cost Summary)
  let fixedAllowanceLkr = (e.fixedAllowance !== undefined && e.fixedAllowance !== null && e.fixedAllowance !== '') ? rVal(e.fixedAllowance) : 0;
  let specialAllowanceLkr = (e.specialAllowance !== undefined && e.specialAllowance !== null && e.specialAllowance !== '') ? rVal(e.specialAllowance) : 0;
  let fixedAllowanceGbp = rate > 1 ? rVal(fixedAllowanceLkr / rate) : 0;
  let specialAllowanceGbp = rate > 1 ? rVal(specialAllowanceLkr / rate) : 0;

  // Other Deductions (subtracted from Net Remittance & Staff Cost Summary Total Employer Cost)
  let otherDeductionsLkr = (e.otherDeductions !== undefined && e.otherDeductions !== null && e.otherDeductions !== '')
    ? rVal(e.otherDeductions)
    : rVal((e.advance || 0) + (e.loan || 0));
  let otherDeductionsGbp = rate > 1 ? rVal(otherDeductionsLkr / rate) : 0;

  // EPF 12% & ETF 3% in GBP (strictly on Basic Salary)
  let epf12Gbp = rVal(rawBasicGbp * 0.12);
  let etf3Gbp = rVal(rawBasicGbp * 0.03);

  // Total Employer Cost in GBP (Basic + Fixed Allowance + Special Allowance + EPF 12% + ETF 3% - Other Deductions)
  let totalEmployerGbp = rVal(basicGbp + fixedAllowanceGbp + specialAllowanceGbp + epf12Gbp + etf3Gbp - otherDeductionsGbp);

  let epf8Lkr = rVal(lkrGross * 0.08);
  let epf12Lkr = rVal(lkrGross * 0.12);
  let epf20Lkr = rVal(epf8Lkr + epf12Lkr);
  let etf3Lkr = rVal(lkrGross * 0.03);

  // Total Employer Cost in LKR (Basic + Fixed Allowance + Special Allowance + EPF 12% + ETF 3% - Other Deductions)
  let totalEmployerLkr = rVal(lkrGross + fixedAllowanceLkr + specialAllowanceLkr + epf12Lkr + etf3Lkr - otherDeductionsLkr);

  return {
    basicGbp,
    fixedAllowanceGbp,
    specialAllowanceGbp,
    otherDeductionsGbp,
    epf12Gbp,
    etf3Gbp,
    totalEmployerGbp,
    lkrGross,
    fixedAllowanceLkr,
    specialAllowanceLkr,
    otherDeductionsLkr,
    epf8Lkr,
    epf12Lkr,
    epf20Lkr,
    etf3Lkr,
    totalEmployerLkr
  };
}

function updateActiveInvoiceNo(val) {
  if (activePayrollPeriod) {
    activePayrollPeriod.invoiceNo = val ? val.trim() : 'SBH007';
  }
}


function getAvailableLetterheads() {
  return (payrollData && payrollData.letterheads && payrollData.letterheads.length > 0)
    ? payrollData.letterheads
    : [
      { id: 'lh_spillburg', name: 'Spillburg Holdings (Default)', url: '/public/spillburg_letterhead.jpg' },
      { id: 'lh_vacation', name: 'Spillburg Vacation', url: '/public/spillburg_vacation_letterhead.jpg' }
    ];
}

function getActiveLetterheadUrl() {
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p?.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  return p?.letterheadUrl || currentComp?.letterheadUrl || '/public/spillburg_letterhead.jpg';
}

async function handleLetterheadChange(val) {
  if (val === '__upload__') {
    const fileInput = document.getElementById('letterheadFileInput');
    if (fileInput) fileInput.click();
    return;
  }
  if (!activePayrollPeriod) return;
  activePayrollPeriod.letterheadUrl = val;
  const currentComp = (payrollData?.companies || []).find(c => c.id === activePayrollPeriod.companyId);
  if (currentComp) currentComp.letterheadUrl = val;

  try {
    await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        id: activePayrollPeriod.id,
        letterheadUrl: val
      })
    });
  } catch (e) {
    console.error('Failed to sync letterhead choice:', e);
  }
  if (typeof renderActivePayrollSubTab === 'function') {
    renderActivePayrollSubTab();
  }
}

async function uploadNewLetterhead(event) {
  const file = event.target?.files?.[0];
  if (!file) return;

  const defaultName = file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
  const title = prompt('Enter a title/label for this Letterhead:', defaultName);
  if (title === null) {
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = async function () {
    try {
      const payload = {
        title: title.trim() || defaultName,
        filename: file.name,
        data: reader.result,
        companyId: activePayrollPeriod?.companyId || ''
      };
      const res = await fetch('/api/payroll/upload-letterhead', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (!payrollData.letterheads) payrollData.letterheads = [];
        payrollData.letterheads.push(data.letterhead);
        if (activePayrollPeriod) activePayrollPeriod.letterheadUrl = data.url;
        const currentComp = (payrollData?.companies || []).find(c => c.id === activePayrollPeriod?.companyId);
        if (currentComp) currentComp.letterheadUrl = data.url;
        alert('Letterhead uploaded and applied successfully!');
        if (typeof refreshPayrollData === 'function') {
          await refreshPayrollData();
        }
      } else {
        alert('Failed to upload letterhead: ' + (data.error || 'Server error'));
      }
    } catch (err) {
      alert('Error uploading letterhead: ' + err.message);
    }
  };
  reader.readAsDataURL(file);
}

function renderLetterheadSelector(activeUrl) {
  const lhs = getAvailableLetterheads();
  const options = lhs.map(lh => `<option value="${escapeHtml(lh.url)}" ${lh.url === activeUrl ? 'selected' : ''}>${escapeHtml(lh.name)}</option>`).join('');
  return `
    <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200 select-none">
      <i data-lucide="image" class="w-3.5 h-3.5 text-slate-500"></i>
      <span class="whitespace-nowrap">Letterhead:</span>
      <select onchange="handleLetterheadChange(this.value)" class="bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium focus:ring-teal-500 cursor-pointer">
        ${options}
        <option value="__upload__">+ Upload New Letterhead...</option>
      </select>
      <input type="file" id="letterheadFileInput" accept="image/*,.pdf" style="display:none;" onchange="uploadNewLetterhead(event)">
    </div>
  `;
}

function renderStaffCostSummary(container) {
  const p = activePayrollPeriod;
  if (!p) {
    container.innerHTML = '<div class="p-8 text-center text-slate-500">No active payroll period selected.</div>';
    return;
  }
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const activeLhUrl = getActiveLetterheadUrl();
  const isSingleLkr = (currentComp.currencyMode === 'single') || (p.currencyMode === 'single') || (!currentComp.foreignCurrency && currentComp.baseCurrency === 'LKR') || (currentComp.foreignCurrency === 'LKR');
  const foreignCurr = isSingleLkr ? 'LKR' : (currentComp.foreignCurrency || 'GBP');
  const currSign = isSingleLkr ? 'Rs.' : (foreignCurr === 'GBP' ? '\u00A3' : (foreignCurr === 'USD' ? '$' : (foreignCurr === 'EUR' ? '\u20AC' : foreignCurr + ' ')));
  const rate = Number(p.exchangeRate) || (isSingleLkr ? 1 : 440);
  const dec = getPayrollDecimals(p, currentComp);
  const incDec = (dec === 2);
  const rVal = (v) => incDec ? (Math.round((Number(v) || 0) * 100) / 100) : Math.round(Number(v) || 0);

  let sumBasic = 0;
  let sumFixedAllow = 0;
  let sumSpecialAllow = 0;
  let sumOtherDed = 0;
  let sumEpf12 = 0;
  let sumEtf3 = 0;
  let sumTotalCost = 0;

  const empRows = emps.map((e, idx) => {
    const calc = getEmployeeCalculatedFields(e, rate, incDec);
    const empCost = isSingleLkr ? calc.totalEmployerLkr : calc.totalEmployerGbp;
    const empBasic = isSingleLkr ? calc.lkrGross : calc.basicGbp;
    const empFixed = isSingleLkr ? calc.fixedAllowanceLkr : calc.fixedAllowanceGbp;
    const empSpecial = isSingleLkr ? calc.specialAllowanceLkr : calc.specialAllowanceGbp;
    const empOtherDed = isSingleLkr ? calc.otherDeductionsLkr : calc.otherDeductionsGbp;
    const empEpf12 = isSingleLkr ? calc.epf12Lkr : calc.epf12Gbp;
    const empEtf3 = isSingleLkr ? calc.etf3Lkr : calc.etf3Gbp;

    sumBasic += empBasic;
    sumFixedAllow += empFixed;
    sumSpecialAllow += empSpecial;
    sumOtherDed += empOtherDed;
    sumEpf12 += empEpf12;
    sumEtf3 += empEtf3;
    sumTotalCost += empCost;

    const rawName = e.shortName || e.name || '';
    const formattedName = rawName.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());

    return {
      no: e.no || (idx + 1),
      name: formattedName,
      fullName: e.name,
      cost: empBasic,
      fixedAllowance: empFixed,
      specialAllowance: empSpecial,
      otherDeductions: empOtherDed,
      epf12: empEpf12,
      etf3: empEtf3,
      totalEmployerCost: empCost
    };
  });

  sumBasic = rVal(sumBasic);
  sumFixedAllow = rVal(sumFixedAllow);
  sumSpecialAllow = rVal(sumSpecialAllow);
  sumOtherDed = rVal(sumOtherDed);
  sumEpf12 = rVal(sumEpf12);
  sumEtf3 = rVal(sumEtf3);
  sumTotalCost = rVal(sumBasic + sumFixedAllow + sumSpecialAllow + sumEpf12 + sumEtf3 - sumOtherDed);

  const defaultBankCharges = isSingleLkr ? 0.00 : 50.00;
  const bankCharges = rVal(p.bankCharges !== undefined ? Number(p.bankCharges) : defaultBankCharges);
  const withBankCharges = rVal(sumTotalCost + bankCharges);
  const invoiceNo = p.invoiceNo || (isSingleLkr ? `SBH-${p.monthCode || 'OCT26'}` : 'SBH007');
  const invoiceDate = p.letterDate || p.date || '31.10.2026';
  const periodMonth = (p.month || 'September 2026').toUpperCase();

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-xs font-bold text-slate-800">Staff Cost Summary (Recharge Invoice)</h3>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200">INV: ${escapeHtml(invoiceNo)}</span>
          </div>
          <p class="text-[11px] text-slate-500">Matching physical reference <strong>Staff cost summary.pdf</strong> &bull; Toggle letterhead dynamically for plain paper or official stationery</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${renderPayrollDecimalModeSelector(p, currentComp)}
          <!-- Dynamic Letterhead Selector & Toggle -->
          ${renderLetterheadSelector(activeLhUrl)}
          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition border border-slate-200 select-none">
            <input type="checkbox" id="toggleStaffCostLetterheadPreview" ${staffCostLetterheadEnabled ? 'checked' : ''} onchange="toggleStaffCostLetterhead(this.checked)" class="rounded text-teal-600 focus:ring-teal-500">
            <span>Use Letterhead</span>
          </label>

          <button onclick="printStaffCostSummary()"
            class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-sm">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print Recharge Invoice</span>
          </button>

          <button onclick="exportStaffCostCsv()"
            class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button onclick="openEditStaffCostModal()"
            class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            <span>Edit Invoice Details</span>
          </button>
        </div>
      </div>

      <!-- Visual Preview of Staff Cost Summary matching Staff cost summary.pdf -->
      <div class="staff-cost-container">
        <div class="staff-cost-sheet ${staffCostLetterheadEnabled ? '' : 'no-letterhead'}" style="${staffCostLetterheadEnabled ? `background-image: url('${escapeHtml(activeLhUrl)}'); background-size: 100% 100%; background-repeat: no-repeat; padding: 190px 52px 145px 52px;` : 'padding: 38px 52px 50px 52px;'}">

          <!-- Company Title & Invoice No (Positioned Safely Below Top Letterhead Header) -->
          <div class="flex justify-between items-end mb-4">
            <div>
              ${currentComp.parentGroup ? `
                <div style="font-size: 13.5px; font-weight: 400; color: #000; letter-spacing: 0.2px;">${escapeHtml(currentComp.parentGroup).toUpperCase()}</div>
                <div style="font-size: 10.5px; font-weight: 700; color: #000; margin-top: 4px;">${escapeHtml(currentComp.name).toUpperCase()}</div>
              ` : `
                <div style="font-size: 13.5px; font-weight: 400; color: #000; letter-spacing: 0.2px;">${escapeHtml(currentComp.name).toUpperCase()}</div>
              `}
              <div style="font-size: 10.5px; font-weight: 700; color: #000; margin-top: 2px;">STAFF COST SUMMARY</div>
            </div>

            <div style="text-align: right;">
              <div style="display: flex; align-items: center; justify-content: flex-end; gap: 4px;">
                <span style="font-weight: 400; font-size: 11px; color: #000; letter-spacing: 0.2px;">INVOICE NO</span>
                <input type="text" id="staffCostInvoiceNoInput" value="${escapeHtml(invoiceNo)}" 
                  style="font-weight: 400; font-size: 11px; color: #000; width: 85px; border: 1px dashed #2563eb; background: #f8fafc; padding: 2px 4px; border-radius: 4px; text-align: center; font-family: inherit;"
                  title="Click to edit invoice number" oninput="updateActiveInvoiceNo(this.value)">
              </div>
            </div>
          </div>

          <!-- Period and Intro Text -->
          <div class="mb-3 text-[11px] text-black">
            <div style="font-weight: 700; margin-bottom: 2px;">Period: ${escapeHtml(periodMonth)}</div>
            <div>Month of ${escapeHtml(p.month || 'September 2026')} salary spreadsheet, the employer contributions in ${escapeHtml(foreignCurr)} (${escapeHtml(currSign)}) would be as follows:</div>
          </div>

          <!-- Table 1: 3 Columns matching Reference PDF (compact width, brought closer to employee column) -->
          <div style="margin-bottom: 14px; max-width: 475px; width: 100%;">
            <table class="staff-cost-main-table">
              <thead>
                <tr>
                  <th style="width: 38px; text-align: left; padding: 3px 6px; font-weight: 700;">No.</th>
                  <th style="text-align: left; padding: 3px 6px; font-weight: 700;">Employee</th>
                  <th style="width: 170px; text-align: right; padding: 3px 8px; font-weight: 700;">Total Employer Cost (${escapeHtml(currSign)})</th>
                </tr>
              </thead>
              <tbody>
                ${empRows.map((r, i) => `
                  <tr style="border-bottom: 1px solid #f1f5f9;">
                    <td style="padding: 2.2px 6px; color: #000;">${r.no}</td>
                    <td style="padding: 2.2px 6px; color: #000; font-weight: 600;">${escapeHtml(r.name)}</td>
                    <td style="padding: 2.2px 8px; text-align: right; color: #000; font-variant-numeric: tabular-nums;">${formatMoney(r.totalEmployerCost, dec)}</td>
                  </tr>
                `).join('')}
                <tr style="border-top: 1.5px solid #000; border-bottom: 3px double #000; font-weight: 400;">
                  <td colspan="2" style="padding: 4px 6px; font-size: 11.5px;">Total</td>
                  <td style="padding: 4px 8px; text-align: right; font-size: 11.5px; font-variant-numeric: tabular-nums;">${formatMoney(sumTotalCost, dec)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Table 2: Summary Statement matching Reference PDF (aligned width 475px) -->
          <div style="max-width: 475px; width: 100%; margin-bottom: 14px;">
            <div style="font-weight: 400; font-size: 11px; margin-bottom: 2px;">Summary Statement</div>
            <div style="font-weight: 700; font-size: 10px; margin-bottom: 4px;">${escapeHtml(periodMonth)} Salary & Employer Contributions (${escapeHtml(foreignCurr)})</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 10.5px;">
              <thead>
                <tr style="border-top: 1.2px solid #000; border-bottom: 1.2px solid #000;">
                  <th style="text-align: left; padding: 2.5px 6px; font-weight: 700;">Description</th>
                  <th style="text-align: right; padding: 2.5px 8px; font-weight: 700; width: 170px;">Amount (${escapeHtml(currSign)})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="padding: 2px 6px;">Total Basic Salaries</td>
                  <td style="padding: 2px 8px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatMoney(sumBasic, dec)}</td>
                </tr>
                ${sumFixedAllow > 0 ? `
                <tr>
                  <td style="padding: 2px 6px;">Total Fixed Allowances</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumFixedAllow, dec)}</td>
                </tr>
                ` : ''}
                ${sumSpecialAllow > 0 ? `
                <tr>
                  <td style="padding: 2px 6px;">Total Special Allowances</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumSpecialAllow, dec)}</td>
                </tr>
                ` : ''}
                <tr>
                  <td style="padding: 2px 6px;">Employer EPF (12%)</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumEpf12, dec)}</td>
                </tr>
                <tr style="${sumOtherDed > 0 ? '' : 'border-bottom: 1px solid #000;'}">
                  <td style="padding: 2px 6px;">Employer ETF (3%)</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumEtf3, dec)}</td>
                </tr>
                ${sumOtherDed > 0 ? `
                <tr style="border-bottom: 1px solid #000;">
                  <td style="padding: 2px 6px;">Less: Other Deductions</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">(${formatMoney(sumOtherDed, dec)})</td>
                </tr>
                ` : ''}
                <tr style="border-bottom: 2px solid #000; font-weight: 400;">
                  <td style="padding: 3px 6px;">Total Employer Cost</td>
                  <td style="padding: 3px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumTotalCost, dec)}</td>
                </tr>
                <tr>
                  <td colspan="2" style="padding-top: 5px; font-weight: 400; font-size: 10px;">ADD</td>
                </tr>
                <tr style="border-bottom: 1px solid #000;">
                  <td style="padding: 2px 6px;">Bank charges</td>
                  <td style="padding: 2px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(bankCharges, dec)}</td>
                </tr>
                <tr style="border-bottom: 3px double #000; font-weight: 400;">
                  <td style="padding: 3px 6px;">With Bank charges</td>
                  <td style="padding: 3px 8px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(withBankCharges, dec)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Certification Statement -->
          <div style="font-size: 10px; color: #000; line-height: 1.35; margin-bottom: 14px;">
            <div style="font-weight: 700; margin-bottom: 2px;">Certification</div>
            <div>${currentComp.parentGroup
      ? `We hereby confirm that the above staff costs were incurred on behalf of ${escapeHtml(currentComp.parentGroup)} and are being recharged accordingly.`
      : `We hereby confirm that the above staff costs were incurred on behalf of ${escapeHtml(currentComp.name)}.`
    }</div>
          </div>

          <!-- Signatures (Official Lines with generous space for signing & company stamp) -->
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-top: 22px; margin-bottom: 20px; padding-right: 20px;">
            <!-- Left: Prepared By / Checked By (Accountant) -->
            <div style="display: flex; align-items: flex-start; gap: 14px;">
              <div style="font-weight: 700; font-size: 10.5px; line-height: 1.5; padding-top: 1px;">
                <div style="height: 22px;">Prepared By</div>
                <div style="margin-top: 6px;">Checked By</div>
              </div>
              <div style="width: 220px; text-align: center;">
                <div style="font-weight: 700; font-size: 11px; height: 22px; line-height: 22px; color: #000; text-align: left; padding-left: 8px;">
                  ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}
                </div>
                <!-- Generous space for physical signing & company stamp -->
                <div style="height: 56px;"></div>
                <div style="border-top: 1px dotted #000; width: 100%;"></div>
                <div style="font-size: 10px; font-weight: 600; color: #000; margin-top: 4px;">${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
              </div>
            </div>

            <!-- Right: Authorized By (Director) -->
            <div style="display: flex; align-items: flex-start; gap: 14px;">
              <div style="font-weight: 700; font-size: 10.5px; line-height: 1.5; padding-top: 1px;">
                <div style="height: 22px;">Authorized By</div>
              </div>
              <div style="width: 220px; text-align: center;">
                <div style="font-weight: 700; font-size: 11px; height: 22px; line-height: 22px; color: #000; text-align: right; padding-right: 8px;">
                  ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}
                </div>
                <!-- Generous space for physical signing & company stamp -->
                <div style="height: 56px;"></div>
                <div style="border-top: 1px dotted #000; width: 100%;"></div>
                <div style="font-size: 10px; font-weight: 600; color: #000; margin-top: 4px;">${escapeHtml(p.authorizedTitle || currentComp.authorizedTitle || 'Director')}</div>
              </div>
            </div>
          </div>

          <!-- Date & Beneficiary Banking Details matching Reference -->
          <div style="font-size: 10.5px; color: #000; line-height: 1.45; margin-top: 12px; margin-bottom: 12px;">
            <div style="margin-bottom: 3px;"><strong>Date</strong> : ${escapeHtml(invoiceDate)}</div>
            <div><strong>Beneficiary</strong>: ${escapeHtml(p.debitAccountName || currentComp.debitAccountName || 'Spillburg Holdings (Private) Limited')}</div>
            <div style="display: grid; grid-template-columns: 80px 1fr; gap: 1px;">
              <span><strong>Bank</strong></span><span>: ${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')}</span>
              <span><strong>Branch</strong></span><span>: ${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')}</span>
              <span><strong>Address</strong></span><span>: ${escapeHtml(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha, Colombo 08.').replace(/\n/g, ' ')}</span>
              <span><strong>Ac No</strong></span><span>: <strong style="font-family: monospace;">${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')}</strong></span>
              ${currentComp.swiftCode ? `<span><strong>Swift Code</strong></span><span>: <strong style="font-family: monospace;">${escapeHtml(currentComp.swiftCode)}</strong></span>` : ''}
            </div>
          </div>

        </div>
      </div>

    </div>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// ================= EPF FORM C POSITIONING & DRAGGABLE UTILITIES =================
let epfDragModeActive = false;

const defaultEpfFormCPositions = {
  epf_c_employer: { left: '6.0%', top: '8.2%', width: '40.0%', height: '13.0%' },
  epf_c_reg_no: { left: '66.8%', top: '9.8%', width: '22.0%', height: '2.5%' },
  epf_c_month_year: { left: '66.8%', top: '13.5%', width: '22.0%', height: '2.5%' },
  epf_c_total_contrib: { left: '74.0%', top: '16.7%', width: '15.0%', height: '2.2%' },
  epf_c_surcharges: { left: '74.0%', top: '19.4%', width: '15.0%', height: '2.2%' },
  epf_c_total_remittance: { left: '74.0%', top: '22.0%', width: '15.0%', height: '2.2%' },
  epf_c_cheque_no: { left: '81.5%', top: '24.6%', width: '13.5%', height: '2.0%' },
  epf_c_bank_branch: { left: '68.0%', top: '26.4%', width: '27.0%', height: '3.8%' },
  epf_c_total_tot: { left: '56.8%', top: '85.3%', width: '10.5%', height: '2.0%' },
  epf_c_total_er: { left: '67.7%', top: '85.3%', width: '9.3%', height: '2.0%' },
  epf_c_total_ee: { left: '77.4%', top: '85.3%', width: '8.2%', height: '2.0%' },
  epf_c_phone: { left: '37.5%', top: '93.3%', width: '16.0%', height: '2.0%' },
  epf_c_date: { left: '8.0%', top: '95.2%', width: '14.0%', height: '2.0%' }
};

// Populate 35 rows statutory columns
for (let i = 0; i < 35; i++) {
  const rTop = (38.22 + i * 1.288).toFixed(3) + '%';
  defaultEpfFormCPositions[`epf_c_name_${i}`] = { left: '5.7%', top: rTop, width: '31.4%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_nic_${i}`] = { left: '37.6%', top: rTop, width: '11.7%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_mem_${i}`] = { left: '49.7%', top: rTop, width: '6.8%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_tot_${i}`] = { left: '56.8%', top: rTop, width: '10.5%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_er_${i}`] = { left: '67.7%', top: rTop, width: '9.3%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_ee_${i}`] = { left: '77.4%', top: rTop, width: '8.2%', height: '1.15%' };
  defaultEpfFormCPositions[`epf_c_earn_${i}`] = { left: '86.0%', top: rTop, width: '9.4%', height: '1.15%' };
}

function getEpfCustomPositions() {
  try {
    const raw = localStorage.getItem('spillburg_epf_c_positions');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error parsing epf positions:', e);
  }
  if (payrollData && payrollData.epfCustomPositions) {
    return payrollData.epfCustomPositions;
  }
  return {};
}

function saveEpfCustomPositions(pos) {
  try {
    localStorage.setItem('spillburg_epf_c_positions', JSON.stringify(pos));
  } catch (e) {
    console.error('Error saving epf positions:', e);
  }
  if (payrollData) {
    payrollData.epfCustomPositions = pos;
    if (typeof autoSaveToCloud === 'function') autoSaveToCloud();
    else if (typeof savePayrollData === 'function') savePayrollData();
  }
}

function getEpfFieldPos(id) {
  const custom = getEpfCustomPositions();
  const c = custom[id];
  const d = defaultEpfFormCPositions[id] || { left: '10%', top: '10%', width: '10%', height: '2%' };
  return {
    left: (c && c.left) ? c.left : d.left,
    top: (c && c.top) ? c.top : d.top,
    width: (c && c.width) ? c.width : d.width,
    height: (c && c.height) ? c.height : d.height
  };
}

function toggleEpfDragMode() {
  epfDragModeActive = !epfDragModeActive;
  const btn = document.getElementById('epfDragModeBtn');
  const sheet = document.getElementById('epfFormCSheet');
  const hint = document.getElementById('epfDragHint');
  if (btn) {
    if (epfDragModeActive) {
      btn.className = 'px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm';
      btn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i><span>Drag Mode: ON</span>';
    } else {
      btn.className = 'px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition';
      btn.innerHTML = '<i data-lucide="move" class="w-3.5 h-3.5"></i><span>Reposition Boxes</span>';
    }
  }
  if (sheet) {
    sheet.classList.toggle('epf-drag-active', epfDragModeActive);
  }
  if (hint) {
    hint.style.display = epfDragModeActive ? 'flex' : 'none';
  }
  if (window.lucide) window.lucide.createIcons();
}

function saveEpfPositions() {
  const sheet = document.getElementById('epfFormCSheet');
  if (!sheet) return;
  const inputs = sheet.querySelectorAll('.form-overlay-input, .form-overlay-textarea');
  const positions = getEpfCustomPositions();

  inputs.forEach(el => {
    if (el.id && el.style.left && el.style.top) {
      positions[el.id] = {
        left: el.style.left,
        top: el.style.top,
        width: el.style.width,
        height: el.style.height
      };
    }
  });

  saveEpfCustomPositions(positions);

  const saveBtn = document.getElementById('epfSavePosBtn');
  if (saveBtn) {
    saveBtn.classList.remove('ring-2', 'ring-amber-400', 'animate-pulse');
    const origHtml = saveBtn.innerHTML;
    saveBtn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i><span>Positions Saved!</span>';
    saveBtn.classList.replace('bg-blue-600', 'bg-emerald-600');
    saveBtn.classList.replace('hover:bg-blue-700', 'hover:bg-emerald-700');
    setTimeout(() => {
      saveBtn.innerHTML = origHtml;
      saveBtn.classList.replace('bg-emerald-600', 'bg-blue-600');
      saveBtn.classList.replace('hover:bg-emerald-700', 'hover:bg-blue-700');
      if (window.lucide) window.lucide.createIcons();
    }, 2200);
    if (window.lucide) window.lucide.createIcons();
  }
}

function resetEpfPositions() {
  if (!confirm('Reset all field positions on EPF Form C back to statutory defaults?')) return;
  try {
    localStorage.removeItem('spillburg_epf_c_positions');
  } catch (e) { }
  if (payrollData) {
    delete payrollData.epfCustomPositions;
    if (typeof autoSaveToCloud === 'function') autoSaveToCloud();
    else if (typeof savePayrollData === 'function') savePayrollData();
  }
  const container = document.getElementById('payrollSubContent') || document.getElementById('tabContent');
  if (container) {
    renderEpfFormC(container);
  } else if (typeof renderActivePayrollSubTab === 'function') {
    renderActivePayrollSubTab();
  }
}

function setupEpfDraggables() {
  const sheet = document.getElementById('epfFormCSheet');
  if (!sheet) return;

  let activeEl = null;
  let startX = 0, startY = 0;
  let origLeftPx = 0, origTopPx = 0;
  let sheetRect = null;
  let hasMoved = false;

  sheet.addEventListener('pointerdown', (e) => {
    if (!epfDragModeActive) return;
    const target = e.target.closest('.form-overlay-input, .form-overlay-textarea');
    if (!target) return;

    e.preventDefault();
    activeEl = target;
    try {
      activeEl.setPointerCapture(e.pointerId);
    } catch (err) { }
    sheetRect = sheet.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeftPx = activeEl.offsetLeft;
    origTopPx = activeEl.offsetTop;
    hasMoved = false;
    activeEl.style.zIndex = '50';
    activeEl.classList.add('is-dragging');
  });

  sheet.addEventListener('pointermove', (e) => {
    if (!activeEl || !sheetRect) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      hasMoved = true;
    }
    const newLeftPx = origLeftPx + dx;
    const newTopPx = origTopPx + dy;
    const leftPct = ((newLeftPx / sheet.offsetWidth) * 100).toFixed(2);
    const topPct = ((newTopPx / sheet.offsetHeight) * 100).toFixed(2);

    activeEl.style.left = `${leftPct}%`;
    activeEl.style.top = `${topPct}%`;
  });

  const endDrag = (e) => {
    if (!activeEl) return;
    try {
      activeEl.releasePointerCapture(e.pointerId);
    } catch (err) { }
    activeEl.classList.remove('is-dragging');
    activeEl.style.zIndex = '10';
    activeEl = null;
    sheetRect = null;
    if (hasMoved) {
      const saveBtn = document.getElementById('epfSavePosBtn');
      if (saveBtn) {
        saveBtn.classList.add('ring-2', 'ring-amber-400', 'animate-pulse');
      }
    }
  };

  sheet.addEventListener('pointerup', endDrag);
  sheet.addEventListener('pointercancel', endDrag);
}

function getCompanyStatutoryDefault(comp, p, field) {
  const isApadmi = (comp?.id === 'comp_apadmi' || p?.companyId === 'comp_apadmi');
  if (field === 'epfRegNo') {
    if (p?.epfRegNo !== undefined && p?.epfRegNo !== null) return String(p.epfRegNo).trim();
    if (comp?.epfRegNo !== undefined && comp?.epfRegNo !== null && String(comp.epfRegNo).trim() !== '') return String(comp.epfRegNo).trim();
    return isApadmi ? '8483/C' : '';
  }
  if (field === 'etfRegNo') {
    if (p?.etfRegNo !== undefined && p?.etfRegNo !== null) return String(p.etfRegNo).trim();
    if (comp?.etfRegNo !== undefined && comp?.etfRegNo !== null && String(comp.etfRegNo).trim() !== '') return String(comp.etfRegNo).trim();
    return isApadmi ? 'ETF-66291' : '';
  }
  return '';
}

function getEpfEligibleStaff(p, rate) {
  const emps = p?.employees || [];
  return emps.filter(e => {
    const calc = getEmployeeCalculatedFields(e, rate);
    return calc.epf20Lkr > 0;
  });
}

function buildEpfFormState(p, currentComp) {
  const rate = Number(p?.exchangeRate) || 440;
  const dec = getPayrollDecimals(p, currentComp);
  const eligibleStaff = getEpfEligibleStaff(p, rate);
  const staffOverrides = p?.epfStaffOverrides || {};
  const extraMembers = Array.isArray(p?.epfExtraMembers)
    ? p.epfExtraMembers
    : (Array.isArray(currentComp?.epfExtraMembers) ? currentComp.epfExtraMembers : []);
  const headerOverrides = p?.epfHeaderOverrides || {};

  const rows = [];
  let sumGross = 0;
  let sumEpf12 = 0;
  let sumEpf8 = 0;
  let sumEpf20 = 0;

  eligibleStaff.forEach((e, idx) => {
    const calc = getEmployeeCalculatedFields(e, rate);
    const ov = staffOverrides[e.id] || {};
    const defaultName = (e.name || '').toUpperCase();
    const defaultIdNo = e.idNo || e.tinNo || '';
    const defaultMemNo = e.epfNo || String(idx + 1).padStart(2, '0');
    const defaultEarn = formatMoney(calc.lkrGross, dec);
    const defaultTot = formatMoney(calc.epf20Lkr, dec);
    const defaultEr = formatMoney(calc.epf12Lkr, dec);
    const defaultEe = formatMoney(calc.epf8Lkr, dec);

    const name = ov.name !== undefined ? String(ov.name) : defaultName;
    const idNo = ov.idNo !== undefined ? String(ov.idNo) : defaultIdNo;
    const memberNo = ov.memberNo !== undefined ? String(ov.memberNo) : defaultMemNo;
    const totalEarnings = ov.totalEarnings !== undefined ? String(ov.totalEarnings) : defaultEarn;
    const epf20 = ov.epf20 !== undefined ? String(ov.epf20) : defaultTot;
    const epf12 = ov.epf12 !== undefined ? String(ov.epf12) : defaultEr;
    const epf8 = ov.epf8 !== undefined ? String(ov.epf8) : defaultEe;

    sumGross += parseFloat(String(totalEarnings).replace(/,/g, '')) || 0;
    sumEpf20 += parseFloat(String(epf20).replace(/,/g, '')) || 0;
    sumEpf12 += parseFloat(String(epf12).replace(/,/g, '')) || 0;
    sumEpf8 += parseFloat(String(epf8).replace(/,/g, '')) || 0;

    rows.push({
      isStaff: true,
      empId: e.id,
      name,
      idNo,
      memberNo,
      totalEarnings,
      epf20,
      epf12,
      epf8
    });
  });

  extraMembers.forEach((m) => {
    if (!m) return;
    const name = m.name !== undefined ? String(m.name) : '';
    const idNo = m.idNo !== undefined ? String(m.idNo) : '';
    const memberNo = m.memberNo !== undefined ? String(m.memberNo) : '';
    const totalEarnings = m.totalEarnings !== undefined ? String(m.totalEarnings) : '';
    const epf20 = m.epf20 !== undefined ? String(m.epf20) : '';
    const epf12 = m.epf12 !== undefined ? String(m.epf12) : '';
    const epf8 = m.epf8 !== undefined ? String(m.epf8) : '';
    if (!name && !idNo && !memberNo && !totalEarnings && !epf20 && !epf12 && !epf8) return;

    sumGross += parseFloat(String(totalEarnings).replace(/,/g, '')) || 0;
    sumEpf20 += parseFloat(String(epf20).replace(/,/g, '')) || 0;
    sumEpf12 += parseFloat(String(epf12).replace(/,/g, '')) || 0;
    sumEpf8 += parseFloat(String(epf8).replace(/,/g, '')) || 0;

    rows.push({
      isStaff: false,
      name,
      idNo,
      memberNo,
      totalEarnings,
      epf20,
      epf12,
      epf8
    });
  });

  const defaultEmployerText = (p.epfEmployerCustom !== undefined && p.epfEmployerCustom !== null)
    ? String(p.epfEmployerCustom)
    : [
      (currentComp.name || '').toUpperCase(),
      currentComp.addressLine1 || currentComp.address || '',
      currentComp.addressLine2 || ''
    ].filter(Boolean).join('\n');

  const epfRegNo = getCompanyStatutoryDefault(currentComp, p, 'epfRegNo');
  const monthStr = headerOverrides.monthYear !== undefined
    ? String(headerOverrides.monthYear)
    : (p.month || 'October 2026').toUpperCase();
  const epfChequeNo = (p.epfChequeNo !== undefined && p.epfChequeNo !== null)
    ? String(p.epfChequeNo)
    : 'DIRECT DEBIT / SLIPS';
  const epfSurchargesStr = (p.epfSurcharges !== undefined && p.epfSurcharges !== null)
    ? String(p.epfSurcharges)
    : formatMoney(0, dec);
  const epfSurchargesNum = parseFloat(String(epfSurchargesStr).replace(/,/g, '')) || 0;
  const bankName = p.bankName || currentComp.bankName || 'Nations Trust Bank PLC';
  const bankBranch = p.bankBranch || currentComp.bankBranch || 'Borella Branch';
  const defaultBankBranchText = (p.epfBankBranchCustom !== undefined && p.epfBankBranchCustom !== null)
    ? String(p.epfBankBranchCustom)
    : `${bankName}\n${bankBranch}`;
  const phoneStr = headerOverrides.phone !== undefined
    ? String(headerOverrides.phone)
    : ((p.phone !== undefined && p.phone !== null) ? String(p.phone) : (currentComp.phone || '+94 11 233 6116'));
  const remittanceDate = headerOverrides.date !== undefined
    ? String(headerOverrides.date)
    : ((p.letterDate !== undefined && p.letterDate !== null) ? String(p.letterDate) : (p.date || '31.10.2026'));

  const totalContribStr = headerOverrides.totalContrib !== undefined
    ? String(headerOverrides.totalContrib)
    : formatMoney(sumEpf20, dec);
  const totalRemittanceStr = headerOverrides.totalRemittance !== undefined
    ? String(headerOverrides.totalRemittance)
    : formatMoney(sumEpf20 + epfSurchargesNum, dec);
  const totalTotStr = headerOverrides.totalTot !== undefined
    ? String(headerOverrides.totalTot)
    : formatMoney(sumEpf20, dec);
  const totalErStr = headerOverrides.totalEr !== undefined
    ? String(headerOverrides.totalEr)
    : formatMoney(sumEpf12, dec);
  const totalEeStr = headerOverrides.totalEe !== undefined
    ? String(headerOverrides.totalEe)
    : formatMoney(sumEpf8, dec);

  return {
    eligibleStaff,
    rows,
    sumGross,
    sumEpf20,
    sumEpf12,
    sumEpf8,
    employerText: defaultEmployerText,
    epfRegNo,
    monthStr,
    epfChequeNo,
    epfSurchargesStr,
    epfSurchargesNum,
    bankBranchText: defaultBankBranchText,
    phoneStr,
    remittanceDate,
    totalContribStr,
    totalRemittanceStr,
    totalTotStr,
    totalErStr,
    totalEeStr
  };
}

function exportEpfFormCCsv() {
  const p = activePayrollPeriod;
  if (!p) return;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const dec = getPayrollDecimals(p, currentComp);
  const state = buildEpfFormState(p, currentComp);
  const regNoEl = document.getElementById('epf_c_reg_no');
  const epfRegNo = regNoEl ? regNoEl.value.trim() : state.epfRegNo;

  let csv = 'CENTRAL BANK OF SRI LANKA - EPF FORM C\n';
  csv += `Employer Registration No,${epfRegNo}\n`;
  csv += `Contribution Period,${p.month || 'October 2026'}\n`;
  csv += `Company,${currentComp.name || ''}\n\n`;

  csv += 'No,Member No,NIC / Passport No,Employee Name,Total Earnings (LKR),Total Contribution (20%),Employer (12%),Employee (8%)\n';

  let sumGross = 0, sumTot = 0, sumEr = 0, sumEe = 0;
  let rowCount = 0;
  for (let i = 0; i < 35; i++) {
    const r = state.rows[i];
    const nameEl = document.getElementById(`epf_c_name_${i}`);
    const nicEl = document.getElementById(`epf_c_nic_${i}`);
    const memEl = document.getElementById(`epf_c_mem_${i}`);
    const earnEl = document.getElementById(`epf_c_earn_${i}`);
    const totEl = document.getElementById(`epf_c_tot_${i}`);
    const erEl = document.getElementById(`epf_c_er_${i}`);
    const eeEl = document.getElementById(`epf_c_ee_${i}`);

    const name = (nameEl ? nameEl.value : (r ? r.name : '')).trim();
    const idNo = (nicEl ? nicEl.value : (r ? r.idNo : '')).trim();
    const memNo = (memEl ? memEl.value : (r ? r.memberNo : '')).trim();
    const earnStr = (earnEl ? earnEl.value : (r ? r.totalEarnings : '')).trim();
    const totStr = (totEl ? totEl.value : (r ? r.epf20 : '')).trim();
    const erStr = (erEl ? erEl.value : (r ? r.epf12 : '')).trim();
    const eeStr = (eeEl ? eeEl.value : (r ? r.epf8 : '')).trim();

    if (!name && !idNo && !memNo && !earnStr && !totStr && !erStr && !eeStr) continue;
    rowCount++;
    const earnVal = parseFloat(earnStr.replace(/,/g, '')) || 0;
    const totVal = parseFloat(totStr.replace(/,/g, '')) || 0;
    const erVal = parseFloat(erStr.replace(/,/g, '')) || 0;
    const eeVal = parseFloat(eeStr.replace(/,/g, '')) || 0;
    sumGross += earnVal;
    sumTot += totVal;
    sumEr += erVal;
    sumEe += eeVal;
    csv += `"${rowCount}","${memNo}","${idNo}","${name.toUpperCase().replace(/"/g, '""')}","${earnVal.toFixed(dec)}","${totVal.toFixed(dec)}","${erVal.toFixed(dec)}","${eeVal.toFixed(dec)}"\n`;
  }

  csv += `"Total","","","","${sumGross.toFixed(dec)}","${sumTot.toFixed(dec)}","${sumEr.toFixed(dec)}","${sumEe.toFixed(dec)}"\n`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `EPF_Form_C_${(p.month || 'October_2026').replace(/\s+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderEpfFormC(container) {
  const p = activePayrollPeriod;
  if (!p) {
    container.innerHTML = '<div class="p-8 text-center text-slate-500">No active payroll period selected.</div>';
    return;
  }
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const state = buildEpfFormState(p, currentComp);
  const empRows = state.rows;

  // Build rows up to 35 matching the exact statutory columns of Central Bank Form C
  const maxRows = 35;
  let rowInputsHtml = '';
  for (let i = 0; i < maxRows; i++) {
    const emp = empRows[i];
    const pName = getEpfFieldPos(`epf_c_name_${i}`);
    const pNic = getEpfFieldPos(`epf_c_nic_${i}`);
    const pMem = getEpfFieldPos(`epf_c_mem_${i}`);
    const pTot = getEpfFieldPos(`epf_c_tot_${i}`);
    const pEr = getEpfFieldPos(`epf_c_er_${i}`);
    const pEe = getEpfFieldPos(`epf_c_ee_${i}`);
    const pEarn = getEpfFieldPos(`epf_c_earn_${i}`);

    rowInputsHtml += `
      <input type="text" class="form-overlay-input" id="epf_c_name_${i}" onchange="handleEpfRowInputChange(${i}, 'name')" style="left: ${pName.left}; top: ${pName.top}; width: ${pName.width}; height: ${pName.height}; font-size: 8px; font-weight: 700; padding-left: 3px;" value="${emp ? escapeHtml(emp.name) : ''}" title="Employee / Director Name">
      <input type="text" class="form-overlay-input" id="epf_c_nic_${i}" onchange="handleEpfRowInputChange(${i}, 'nic')" style="left: ${pNic.left}; top: ${pNic.top}; width: ${pNic.width}; height: ${pNic.height}; font-size: 8px; text-align: center;" value="${emp ? escapeHtml(emp.idNo) : ''}" title="National Idt. No. / Passport">
      <input type="text" class="form-overlay-input" id="epf_c_mem_${i}" onchange="handleEpfRowInputChange(${i}, 'mem')" style="left: ${pMem.left}; top: ${pMem.top}; width: ${pMem.width}; height: ${pMem.height}; text-align: center; font-size: 8px;" value="${emp ? escapeHtml(emp.memberNo) : ''}" title="Member No">
      <input type="text" class="form-overlay-input" id="epf_c_tot_${i}" onchange="handleEpfRowInputChange(${i}, 'tot')" style="left: ${pTot.left}; top: ${pTot.top}; width: ${pTot.width}; height: ${pTot.height}; text-align: right; padding-right: 3px; font-size: 8px; font-weight: 700;" value="${emp ? escapeHtml(emp.epf20) : ''}" title="Total Contribution 20% (Rs.)">
      <input type="text" class="form-overlay-input" id="epf_c_er_${i}" onchange="handleEpfRowInputChange(${i}, 'er')" style="left: ${pEr.left}; top: ${pEr.top}; width: ${pEr.width}; height: ${pEr.height}; text-align: right; padding-right: 3px; font-size: 8px;" value="${emp ? escapeHtml(emp.epf12) : ''}" title="Employer 12% (Rs.)">
      <input type="text" class="form-overlay-input" id="epf_c_ee_${i}" onchange="handleEpfRowInputChange(${i}, 'ee')" style="left: ${pEe.left}; top: ${pEe.top}; width: ${pEe.width}; height: ${pEe.height}; text-align: right; padding-right: 3px; font-size: 8px;" value="${emp ? escapeHtml(emp.epf8) : ''}" title="Member 8% (Rs.)">
      <input type="text" class="form-overlay-input" id="epf_c_earn_${i}" onchange="handleEpfRowInputChange(${i}, 'earn')" style="left: ${pEarn.left}; top: ${pEarn.top}; width: ${pEarn.width}; height: ${pEarn.height}; text-align: right; padding-right: 3px; font-size: 8px;" value="${emp ? escapeHtml(emp.totalEarnings) : ''}" title="Total Earnings (Rs.)">
    `;
  }

  // Header & Summary Field positions
  const pEmployer = getEpfFieldPos('epf_c_employer');
  const pReg = getEpfFieldPos('epf_c_reg_no');
  const pMonth = getEpfFieldPos('epf_c_month_year');
  const pContrib = getEpfFieldPos('epf_c_total_contrib');
  const pSurch = getEpfFieldPos('epf_c_surcharges');
  const pRemit = getEpfFieldPos('epf_c_total_remittance');
  const pCheque = getEpfFieldPos('epf_c_cheque_no');
  const pBank = getEpfFieldPos('epf_c_bank_branch');
  const pTot = getEpfFieldPos('epf_c_total_tot');
  const pEr = getEpfFieldPos('epf_c_total_er');
  const pEe = getEpfFieldPos('epf_c_total_ee');
  const pPhone = getEpfFieldPos('epf_c_phone');
  const pDate = getEpfFieldPos('epf_c_date');

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-xs font-bold text-slate-800">Central Bank of Sri Lanka &bull; EPF Form "C" (Portrait)</h3>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">Reg: ${escapeHtml(state.epfRegNo || 'Not Set')}</span>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">${escapeHtml(currentComp.code || currentComp.name || 'Company')}</span>
            </div>
            <p class="text-[11px] text-slate-500">Official Tri-lingual Legal Form C &bull; Type non-staff/directors in empty rows to save to company memory &bull; Cleared boxes print blank</p>
          </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Draggable positioning control buttons -->
          <button id="epfDragModeBtn" onclick="toggleEpfDragMode()"
            class="px-3 py-2 ${epfDragModeActive ? 'bg-indigo-600 text-white shadow-sm' : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'} rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="${epfDragModeActive ? 'check' : 'move'}" class="w-3.5 h-3.5"></i>
            <span>${epfDragModeActive ? 'Drag Mode: ON' : 'Reposition Boxes'}</span>
          </button>

          <button id="epfSavePosBtn" onclick="saveEpfPositions()"
            class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs"
            title="Save current box positions permanently for preview and printing">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>Save Positioning</span>
          </button>

          <button onclick="resetEpfPositions()"
            class="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-semibold flex items-center gap-1 transition"
            title="Reset all field positions to statutory defaults">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Reset</span>
          </button>

          <button onclick="printEpfFormC()"
            class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-sm">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print Form C (Portrait)</span>
          </button>

          <button onclick="exportEpfFormCCsv()"
            class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button onclick="openEditEpfModal()"
            class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            <span>Edit EPF Details</span>
          </button>
        </div>
      </div>

      <!-- Drag Mode Guidance Banner -->
      <div id="epfDragHint" style="display: ${epfDragModeActive ? 'flex' : 'none'};" class="items-center justify-between gap-2 px-4 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 font-medium">
        <div class="flex items-center gap-2">
          <i data-lucide="info" class="w-4 h-4 text-indigo-600 flex-shrink-0"></i>
          <span><strong>Drag Mode Active:</strong> Click and drag any box directly on the form sheet to adjust alignment. When finished, click <strong>Save Positioning</strong> to lock them for preview and printing.</span>
        </div>
        <button onclick="saveEpfPositions()" class="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition flex-shrink-0">
          Save Now
        </button>
      </div>

      <!-- EPF Form C Official Portrait Overlay Sheet -->
      <div class="form-portrait-scroll-wrapper">
        <div class="form-c-portrait-sheet ${epfDragModeActive ? 'epf-drag-active' : ''}" id="epfFormCSheet">
          
          <!-- Top Left Employer Name & Address Box (Postal M-13 Window Box) -->
          <textarea id="epf_c_employer" onchange="saveEpfOverlayEdits('employer')" class="form-overlay-textarea" style="left: ${pEmployer.left}; top: ${pEmployer.top}; width: ${pEmployer.width}; height: ${pEmployer.height}; font-size: 9.5px; font-weight: 400; line-height: 1.35; overflow: hidden; resize: none; background: rgba(255, 255, 255, 0.9);" title="Employer Name & Address (M-13 Box)">${escapeHtml(state.employerText)}</textarea>

          <!-- EPF Reg No (Right cell of Row 1) -->
          <input type="text" id="epf_c_reg_no" onchange="saveEpfOverlayEdits('regNo')" class="form-overlay-input" style="left: ${pReg.left}; top: ${pReg.top}; width: ${pReg.width}; height: ${pReg.height}; font-size: 11px; font-weight: 700; text-align: center;" value="${escapeHtml(state.epfRegNo)}" placeholder="EPF Reg No" title="Employer Registration Number">

          <!-- Contribution Month/Year (Right cell of Row 2) -->
          <input type="text" id="epf_c_month_year" onchange="saveEpfOverlayEdits('monthYear')" class="form-overlay-input" style="left: ${pMonth.left}; top: ${pMonth.top}; width: ${pMonth.width}; height: ${pMonth.height}; font-size: 11px; font-weight: 700; text-align: center;" value="${escapeHtml(state.monthStr)}" title="Contribution Month and Year">

          <!-- Remittance Box (Contributions, Surcharges, Total) in amount cell from 74.0% to 89.2% -->
          <input type="text" id="epf_c_total_contrib" onchange="saveEpfOverlayEdits('totalContrib')" class="form-overlay-input" style="left: ${pContrib.left}; top: ${pContrib.top}; width: ${pContrib.width}; height: ${pContrib.height}; text-align: right; padding-right: 6px; font-size: 9.5px; font-weight: 700;" value="${escapeHtml(state.totalContribStr)}" title="Total Contributions (20%)">
          <input type="text" id="epf_c_surcharges" onchange="saveEpfOverlayEdits('surcharges')" class="form-overlay-input" style="left: ${pSurch.left}; top: ${pSurch.top}; width: ${pSurch.width}; height: ${pSurch.height}; text-align: right; padding-right: 6px; font-size: 9.5px;" value="${escapeHtml(state.epfSurchargesStr)}" title="Surcharges">
          <input type="text" id="epf_c_total_remittance" onchange="saveEpfOverlayEdits('totalRemittance')" class="form-overlay-input" style="left: ${pRemit.left}; top: ${pRemit.top}; width: ${pRemit.width}; height: ${pRemit.height}; text-align: right; padding-right: 6px; font-size: 10px; font-weight: 400;" value="${escapeHtml(state.totalRemittanceStr)}" title="Total Remittance">

          <!-- Cheque & Bank (Placed squarely on the dotted lines, bank and branch as two lines) -->
          <input type="text" id="epf_c_cheque_no" onchange="saveEpfOverlayEdits('chequeNo')" class="form-overlay-input" style="left: ${pCheque.left}; top: ${pCheque.top}; width: ${pCheque.width}; height: ${pCheque.height}; font-size: 9px; font-weight: 700;" value="${escapeHtml(state.epfChequeNo)}" title="Cheque / Money Order No">
          <textarea id="epf_c_bank_branch" onchange="saveEpfOverlayEdits('bankBranch')" class="form-overlay-textarea" style="left: ${pBank.left}; top: ${pBank.top}; width: ${pBank.width}; height: ${pBank.height}; font-size: 9px; font-weight: 600; line-height: 1.25; overflow: hidden; resize: none;" title="Bank Name and Branch Name (Two lines)">${escapeHtml(state.bankBranchText)}</textarea>

          <!-- 35 Employee Table Rows -->
          ${rowInputsHtml}

          <!-- Total Row at top: 85.3% (Total Earnings cumulative total removed as there is no statutory box for it) -->
          <input type="text" id="epf_c_total_tot" onchange="saveEpfOverlayEdits('totalTot')" class="form-overlay-input" style="left: ${pTot.left}; top: ${pTot.top}; width: ${pTot.width}; height: ${pTot.height}; text-align: right; padding-right: 3px; font-weight: 400; font-size: 9px;" value="${escapeHtml(state.totalTotStr)}" title="Total 20%">
          <input type="text" id="epf_c_total_er" onchange="saveEpfOverlayEdits('totalEr')" class="form-overlay-input" style="left: ${pEr.left}; top: ${pEr.top}; width: ${pEr.width}; height: ${pEr.height}; text-align: right; padding-right: 3px; font-weight: 400; font-size: 9px;" value="${escapeHtml(state.totalErStr)}" title="Total Employer 12%">
          <input type="text" id="epf_c_total_ee" onchange="saveEpfOverlayEdits('totalEe')" class="form-overlay-input" style="left: ${pEe.left}; top: ${pEe.top}; width: ${pEe.width}; height: ${pEe.height}; text-align: right; padding-right: 3px; font-weight: 400; font-size: 9px;" value="${escapeHtml(state.totalEeStr)}" title="Total Member 8%">

          <!-- Bottom Contact & Date (Expanded width so phone number is never cut off) -->
          <input type="text" id="epf_c_phone" onchange="saveEpfOverlayEdits('phone')" class="form-overlay-input" style="left: ${pPhone.left}; top: ${pPhone.top}; width: ${pPhone.width}; height: ${pPhone.height}; font-size: 8.5px; font-weight: 600;" value="${escapeHtml(state.phoneStr)}" title="Employer Telephone No">
          <input type="text" id="epf_c_date" onchange="saveEpfOverlayEdits('date')" class="form-overlay-input" style="left: ${pDate.left}; top: ${pDate.top}; width: ${pDate.width}; height: ${pDate.height}; font-size: 8.5px; font-weight: 600;" value="${escapeHtml(state.remittanceDate)}" title="Declaration Date">

        </div>
      </div>

    </div>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }
  setupEpfDraggables();
}

// ================= ETF FORM R-4 POSITIONING & DRAGGABLE UTILITIES =================
let etfDragModeActive = false;

const defaultEtfFormR4Positions = {
  etf_r4_employer: { left: '8.0%', top: '6.8%', width: '46.0%', height: '12.5%' },
  etf_r4_emp_no: { left: '58.2%', top: '10.1%', width: '12.5%', height: '2.3%' },
  etf_r4_month_year: { left: '71.2%', top: '10.1%', width: '11.0%', height: '2.3%' },
  etf_r4_emp_count: { left: '82.6%', top: '10.1%', width: '8.2%', height: '2.3%' },
  etf_r4_contrib: { left: '76.5%', top: '12.8%', width: '15.0%', height: '2.1%' },
  etf_r4_surcharge: { left: '76.5%', top: '15.1%', width: '15.0%', height: '2.1%' },
  etf_r4_charges: { left: '76.5%', top: '17.4%', width: '15.0%', height: '2.1%' },
  etf_r4_total: { left: '76.5%', top: '19.7%', width: '15.0%', height: '2.1%' },
  etf_r4_cheque: { left: '76.5%', top: '22.0%', width: '15.0%', height: '2.0%' },
  etf_r4_bank_branch: { left: '73.0%', top: '24.2%', width: '18.5%', height: '3.8%' },
  etf_r4_tot_rs: { left: '74.5%', top: '81.8%', width: '11.8%', height: '2.4%' },
  etf_r4_tot_cts: { left: '86.8%', top: '81.8%', width: '4.0%', height: '2.4%' },
  etf_r4_clarification: { left: '33.0%', top: '85.0%', width: '58.0%', height: '4.5%' },
  etf_r4_phone: { left: '28.5%', top: '95.3%', width: '18.0%', height: '1.8%' },
  etf_r4_email: { left: '69.5%', top: '95.3%', width: '22.5%', height: '1.8%' },
  etf_r4_date: { left: '15.0%', top: '96.8%', width: '14.0%', height: '1.8%' }
};

// Populate 15 member rows for ETF Form R-4
for (let r = 0; r < 15; r++) {
  const rTop = (27.2 + r * 3.54).toFixed(2) + '%';
  defaultEtfFormR4Positions[`etf_r4_name_${r}`] = { left: '13.2%', top: rTop, width: '34.0%', height: '2.4%' };
  defaultEtfFormR4Positions[`etf_r4_nic_${r}`] = { left: '47.6%', top: rTop, width: '16.5%', height: '2.4%' };
  defaultEtfFormR4Positions[`etf_r4_mem_${r}`] = { left: '64.5%', top: rTop, width: '9.5%', height: '2.4%' };
  defaultEtfFormR4Positions[`etf_r4_rs_${r}`] = { left: '74.5%', top: rTop, width: '11.8%', height: '2.4%' };
  defaultEtfFormR4Positions[`etf_r4_cts_${r}`] = { left: '86.8%', top: rTop, width: '4.0%', height: '2.4%' };
}

function getEtfCustomPositions() {
  try {
    const raw = localStorage.getItem('spillburg_etf_r4_positions');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error parsing etf positions:', e);
  }
  if (payrollData && payrollData.etfCustomPositions) {
    return payrollData.etfCustomPositions;
  }
  return {};
}

function saveEtfCustomPositions(pos) {
  try {
    localStorage.setItem('spillburg_etf_r4_positions', JSON.stringify(pos));
  } catch (e) {
    console.error('Error saving etf positions:', e);
  }
  if (payrollData) {
    payrollData.etfCustomPositions = pos;
    if (typeof autoSaveToCloud === 'function') autoSaveToCloud();
    else if (typeof savePayrollData === 'function') savePayrollData();
  }
}

function getEtfFieldPos(id) {
  const custom = getEtfCustomPositions();
  const c = custom[id];
  const d = defaultEtfFormR4Positions[id] || { left: '10%', top: '10%', width: '10%', height: '2%' };
  return {
    left: (c && c.left) ? c.left : d.left,
    top: (c && c.top) ? c.top : d.top,
    width: (c && c.width) ? c.width : d.width,
    height: (c && c.height) ? c.height : d.height
  };
}

function toggleEtfDragMode() {
  etfDragModeActive = !etfDragModeActive;
  const btn = document.getElementById('etfDragModeBtn');
  const sheet = document.getElementById('etfFormR4Sheet');
  const hint = document.getElementById('etfDragHint');
  if (btn) {
    if (etfDragModeActive) {
      btn.className = 'px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm';
      btn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i><span>Drag Mode: ON</span>';
    } else {
      btn.className = 'px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition';
      btn.innerHTML = '<i data-lucide="move" class="w-3.5 h-3.5"></i><span>Reposition Boxes</span>';
    }
  }
  if (sheet) {
    sheet.classList.toggle('etf-drag-active', etfDragModeActive);
  }
  if (hint) {
    hint.style.display = etfDragModeActive ? 'flex' : 'none';
  }
  if (window.lucide) window.lucide.createIcons();
}

function saveEtfPositions() {
  const sheet = document.getElementById('etfFormR4Sheet');
  if (!sheet) return;
  const inputs = sheet.querySelectorAll('.form-overlay-input, .form-overlay-textarea');
  const positions = getEtfCustomPositions();

  inputs.forEach(el => {
    if (el.id && el.style.left && el.style.top) {
      positions[el.id] = {
        left: el.style.left,
        top: el.style.top,
        width: el.style.width,
        height: el.style.height
      };
    }
  });

  saveEtfCustomPositions(positions);

  const saveBtn = document.getElementById('etfSavePosBtn');
  if (saveBtn) {
    saveBtn.classList.remove('ring-2', 'ring-amber-400', 'animate-pulse');
    const origHtml = saveBtn.innerHTML;
    saveBtn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i><span>Positions Saved!</span>';
    saveBtn.classList.replace('bg-blue-600', 'bg-emerald-600');
    saveBtn.classList.replace('hover:bg-blue-700', 'hover:bg-emerald-700');
    setTimeout(() => {
      saveBtn.innerHTML = origHtml;
      saveBtn.classList.replace('bg-emerald-600', 'bg-blue-600');
      saveBtn.classList.replace('hover:bg-emerald-700', 'hover:bg-blue-700');
      if (window.lucide) window.lucide.createIcons();
    }, 2200);
    if (window.lucide) window.lucide.createIcons();
  }
}

function resetEtfPositions() {
  if (!confirm('Reset all field positions on ETF Form R-4 back to statutory defaults?')) return;
  try {
    localStorage.removeItem('spillburg_etf_r4_positions');
  } catch (e) { }
  if (payrollData) {
    delete payrollData.etfCustomPositions;
    if (typeof autoSaveToCloud === 'function') autoSaveToCloud();
    else if (typeof savePayrollData === 'function') savePayrollData();
  }
  const container = document.getElementById('payrollSubContent') || document.getElementById('tabContent');
  if (container) {
    renderEtfFormR4(container);
  } else if (typeof renderActivePayrollSubTab === 'function') {
    renderActivePayrollSubTab();
  }
}

function setupEtfDraggables() {
  const sheet = document.getElementById('etfFormR4Sheet');
  if (!sheet) return;

  let activeEl = null;
  let startX = 0, startY = 0;
  let origLeftPx = 0, origTopPx = 0;
  let sheetRect = null;
  let hasMoved = false;

  sheet.addEventListener('pointerdown', (e) => {
    if (!etfDragModeActive) return;
    const target = e.target.closest('.form-overlay-input, .form-overlay-textarea');
    if (!target) return;

    e.preventDefault();
    activeEl = target;
    try {
      activeEl.setPointerCapture(e.pointerId);
    } catch (err) { }
    sheetRect = sheet.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeftPx = activeEl.offsetLeft;
    origTopPx = activeEl.offsetTop;
    hasMoved = false;
    activeEl.style.zIndex = '50';
    activeEl.classList.add('is-dragging');
  });

  sheet.addEventListener('pointermove', (e) => {
    if (!activeEl || !sheetRect) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      hasMoved = true;
    }
    const newLeftPx = origLeftPx + dx;
    const newTopPx = origTopPx + dy;
    const leftPct = ((newLeftPx / sheet.offsetWidth) * 100).toFixed(2);
    const topPct = ((newTopPx / sheet.offsetHeight) * 100).toFixed(2);

    activeEl.style.left = `${leftPct}%`;
    activeEl.style.top = `${topPct}%`;
  });

  const endDrag = (e) => {
    if (!activeEl) return;
    try {
      activeEl.releasePointerCapture(e.pointerId);
    } catch (err) { }
    activeEl.classList.remove('is-dragging');
    activeEl.style.zIndex = '10';
    activeEl = null;
    sheetRect = null;
    if (hasMoved) {
      const saveBtn = document.getElementById('etfSavePosBtn');
      if (saveBtn) {
        saveBtn.classList.add('ring-2', 'ring-amber-400', 'animate-pulse');
      }
    }
  };

  sheet.addEventListener('pointerup', endDrag);
  sheet.addEventListener('pointercancel', endDrag);
}

function getEtfEligibleStaff(p, rate) {
  const emps = p?.employees || [];
  return emps.filter(e => {
    const calc = getEmployeeCalculatedFields(e, rate);
    return calc.etf3Lkr > 0;
  });
}

function buildEtfFormState(p, currentComp) {
  const rate = Number(p?.exchangeRate) || 440;
  const dec = getPayrollDecimals(p, currentComp);
  const eligibleStaff = getEtfEligibleStaff(p, rate);
  const staffOverrides = p?.etfStaffOverrides || {};
  const extraMembers = Array.isArray(p?.etfExtraMembers)
    ? p.etfExtraMembers
    : (Array.isArray(currentComp?.etfExtraMembers) ? currentComp.etfExtraMembers : []);
  const headerOverrides = p?.etfHeaderOverrides || {};

  const rows = [];
  let sumEtf3 = 0;

  eligibleStaff.forEach((e, idx) => {
    const calc = getEmployeeCalculatedFields(e, rate);
    const ov = staffOverrides[e.id] || {};
    const defaultName = (e.name || '').toUpperCase();
    const defaultNic = e.idNo || e.tinNo || '';
    const defaultMemNo = e.epfNo || String(idx + 1).padStart(2, '0');
    const rsNum = Math.floor(calc.etf3Lkr);
    const ctsNum = Math.round((calc.etf3Lkr - rsNum) * 100);
    const defaultRs = formatMoney(rsNum, 0);
    const defaultCts = String(ctsNum).padStart(2, '0');

    const name = ov.name !== undefined ? String(ov.name) : defaultName;
    const nic = ov.nic !== undefined ? String(ov.nic) : defaultNic;
    const memberNo = ov.memberNo !== undefined ? String(ov.memberNo) : defaultMemNo;
    const rs = ov.rs !== undefined ? String(ov.rs) : defaultRs;
    const cts = ov.cts !== undefined ? String(ov.cts) : defaultCts;

    const rowRsVal = parseFloat(String(rs).replace(/,/g, '')) || 0;
    const rowCtsVal = (parseFloat(String(cts).replace(/,/g, '')) || 0) / 100;
    sumEtf3 += rowRsVal + rowCtsVal;

    rows.push({
      isStaff: true,
      empId: e.id,
      name,
      nic,
      memberNo,
      rs,
      cts
    });
  });

  extraMembers.forEach((m) => {
    if (!m) return;
    const name = m.name !== undefined ? String(m.name) : '';
    const nic = m.nic !== undefined ? String(m.nic) : '';
    const memberNo = m.memberNo !== undefined ? String(m.memberNo) : '';
    const rs = m.rs !== undefined ? String(m.rs) : '';
    const cts = m.cts !== undefined ? String(m.cts) : '';
    if (!name && !nic && !memberNo && !rs && !cts) return;

    const rowRsVal = parseFloat(String(rs).replace(/,/g, '')) || 0;
    const rowCtsVal = (parseFloat(String(cts).replace(/,/g, '')) || 0) / 100;
    sumEtf3 += rowRsVal + rowCtsVal;

    rows.push({
      isStaff: false,
      name,
      nic,
      memberNo,
      rs,
      cts
    });
  });

  const activeRowsCount = rows.filter(r => r.name || r.nic || r.memberNo || r.rs || r.cts).length;
  const totalRs = Math.floor(sumEtf3);
  const totalCts = Math.round((sumEtf3 - totalRs) * 100);

  const defaultEmployerText = (p.etfEmployerCustom !== undefined && p.etfEmployerCustom !== null)
    ? String(p.etfEmployerCustom)
    : `${currentComp.name || 'APADMI SL (PRIVATE) LIMITED'}\n${(currentComp.address || 'Office 14, Basement Level, Cinnamon Lakeside Hotel, #115, Sir Chittampalam A Gardiner Mw, Colombo 02, Sri Lanka.').replace(/\n/g, ' ')}`;

  const etfRegNo = getCompanyStatutoryDefault(currentComp, p, 'etfRegNo');
  const monthStr = headerOverrides.monthYear !== undefined
    ? String(headerOverrides.monthYear)
    : (p.month || 'October 2026').toUpperCase();
  const empCountStr = headerOverrides.empCount !== undefined
    ? String(headerOverrides.empCount)
    : String(activeRowsCount);
  const etfChequeNo = (p.etfChequeNo !== undefined && p.etfChequeNo !== null)
    ? String(p.etfChequeNo)
    : 'DIRECT DEBIT / SLIPS';
  const etfSurchargeStr = (p.etfSurcharge !== undefined && p.etfSurcharge !== null)
    ? String(p.etfSurcharge)
    : formatMoney(0, dec);
  const etfBankChargesStr = (p.etfBankCharges !== undefined && p.etfBankCharges !== null)
    ? String(p.etfBankCharges)
    : formatMoney(0, dec);
  const etfSurchargeNum = parseFloat(String(etfSurchargeStr).replace(/,/g, '')) || 0;
  const etfBankChargesNum = parseFloat(String(etfBankChargesStr).replace(/,/g, '')) || 0;

  const bankName = p.bankName || currentComp.bankName || 'Nations Trust Bank PLC';
  const bankBranch = p.bankBranch || currentComp.bankBranch || 'Borella Branch';
  const defaultBankBranchText = (p.etfBankBranchCustom !== undefined && p.etfBankBranchCustom !== null)
    ? String(p.etfBankBranchCustom)
    : `${bankName}\n${bankBranch}`;

  const clarificationStr = (p.etfClarification !== undefined && p.etfClarification !== null)
    ? String(p.etfClarification)
    : '';
  const phoneStr = headerOverrides.phone !== undefined
    ? String(headerOverrides.phone)
    : ((p.phone !== undefined && p.phone !== null) ? String(p.phone) : (currentComp.phone || '+94 11 233 6116'));
  const emailStr = headerOverrides.email !== undefined
    ? String(headerOverrides.email)
    : ((p.email !== undefined && p.email !== null) ? String(p.email) : (currentComp.email || 'info@spillburg.com'));
  const remittanceDate = headerOverrides.date !== undefined
    ? String(headerOverrides.date)
    : ((p.letterDate !== undefined && p.letterDate !== null) ? String(p.letterDate) : (p.date || '31.10.2026'));

  const contribStr = headerOverrides.contrib !== undefined
    ? String(headerOverrides.contrib)
    : formatMoney(sumEtf3, dec);
  const totalRemittanceStr = headerOverrides.total !== undefined
    ? String(headerOverrides.total)
    : formatMoney(sumEtf3 + etfSurchargeNum + etfBankChargesNum, dec);
  const totRsStr = headerOverrides.totRs !== undefined
    ? String(headerOverrides.totRs)
    : formatMoney(totalRs, 0);
  const totCtsStr = headerOverrides.totCts !== undefined
    ? String(headerOverrides.totCts)
    : String(totalCts).padStart(2, '0');

  return {
    eligibleStaff,
    rows,
    sumEtf3,
    totalRs,
    totalCts,
    employerText: defaultEmployerText,
    etfRegNo,
    monthStr,
    empCountStr,
    etfChequeNo,
    etfSurchargeStr,
    etfBankChargesStr,
    etfSurchargeNum,
    etfBankChargesNum,
    bankBranchText: defaultBankBranchText,
    clarificationStr,
    phoneStr,
    emailStr,
    remittanceDate,
    contribStr,
    totalRemittanceStr,
    totRsStr,
    totCtsStr
  };
}

function renderEtfFormR4(container) {
  const p = activePayrollPeriod;
  if (!p) {
    container.innerHTML = '<div class="p-8 text-center text-slate-500">No active payroll period selected.</div>';
    return;
  }
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const state = buildEtfFormState(p, currentComp);
  const empRows = state.rows;

  // Build rows up to 15 matching the exact statutory columns of ETF Form R-4:
  // Note: Serial No. (01..15) is pre-printed in Column 1!
  const maxRows = 15;
  let rowInputsHtml = '';
  for (let r = 0; r < maxRows; r++) {
    const emp = empRows[r];
    const pName = getEtfFieldPos(`etf_r4_name_${r}`);
    const pNic = getEtfFieldPos(`etf_r4_nic_${r}`);
    const pMem = getEtfFieldPos(`etf_r4_mem_${r}`);
    const pRs = getEtfFieldPos(`etf_r4_rs_${r}`);
    const pCts = getEtfFieldPos(`etf_r4_cts_${r}`);

    rowInputsHtml += `
      <input type="text" class="form-overlay-input" id="etf_r4_name_${r}" onchange="handleEtfRowInputChange(${r}, 'name')" style="left: ${pName.left}; top: ${pName.top}; width: ${pName.width}; height: ${pName.height}; font-size: 8.5px; font-weight: 700;" value="${emp ? escapeHtml(emp.name) : ''}" title="Member / Director Name">
      <input type="text" class="form-overlay-input" id="etf_r4_nic_${r}" onchange="handleEtfRowInputChange(${r}, 'nic')" style="left: ${pNic.left}; top: ${pNic.top}; width: ${pNic.width}; height: ${pNic.height}; font-size: 8.5px; text-align: center;" value="${emp ? escapeHtml(emp.nic) : ''}" title="National Identity Card No">
      <input type="text" class="form-overlay-input" id="etf_r4_mem_${r}" onchange="handleEtfRowInputChange(${r}, 'mem')" style="left: ${pMem.left}; top: ${pMem.top}; width: ${pMem.width}; height: ${pMem.height}; font-size: 8.5px; text-align: center;" value="${emp ? escapeHtml(emp.memberNo) : ''}" title="Member No">
      <input type="text" class="form-overlay-input" id="etf_r4_rs_${r}" onchange="handleEtfRowInputChange(${r}, 'rs')" style="left: ${pRs.left}; top: ${pRs.top}; width: ${pRs.width}; height: ${pRs.height}; font-size: 8.5px; font-weight: 700; text-align: right;" value="${emp ? escapeHtml(emp.rs) : ''}" title="Contribution (Rs.)">
      <input type="text" class="form-overlay-input" id="etf_r4_cts_${r}" onchange="handleEtfRowInputChange(${r}, 'cts')" style="left: ${pCts.left}; top: ${pCts.top}; width: ${pCts.width}; height: ${pCts.height}; font-size: 8.5px; text-align: center;" value="${emp ? escapeHtml(emp.cts) : ''}" title="Contribution (Cts.)">
    `;
  }

  // Header & Summary Field positions
  const pEmployer = getEtfFieldPos('etf_r4_employer');
  const pEmpNo = getEtfFieldPos('etf_r4_emp_no');
  const pMonthYear = getEtfFieldPos('etf_r4_month_year');
  const pEmpCount = getEtfFieldPos('etf_r4_emp_count');
  const pContrib = getEtfFieldPos('etf_r4_contrib');
  const pSurcharge = getEtfFieldPos('etf_r4_surcharge');
  const pCharges = getEtfFieldPos('etf_r4_charges');
  const pTotal = getEtfFieldPos('etf_r4_total');
  const pCheque = getEtfFieldPos('etf_r4_cheque');
  const pBank = getEtfFieldPos('etf_r4_bank_branch');
  const pTotRs = getEtfFieldPos('etf_r4_tot_rs');
  const pTotCts = getEtfFieldPos('etf_r4_tot_cts');
  const pClarification = getEtfFieldPos('etf_r4_clarification');
  const pPhone = getEtfFieldPos('etf_r4_phone');
  const pEmail = getEtfFieldPos('etf_r4_email');
  const pDate = getEtfFieldPos('etf_r4_date');

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-xs font-bold text-slate-800">Employees' Trust Fund Board &bull; ETF Form R-4 (Portrait)</h3>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200">Reg: ${escapeHtml(state.etfRegNo || 'Not Set')}</span>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">${escapeHtml(currentComp.code || currentComp.name || 'Company')}</span>
          </div>
          <p class="text-[11px] text-slate-500">Official Advice of Remittance Form R-4 &bull; Type non-staff/directors in empty rows to save to company memory &bull; Cleared boxes print blank</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Draggable positioning control buttons -->
          <button id="etfDragModeBtn" onclick="toggleEtfDragMode()"
            class="px-3 py-2 ${etfDragModeActive ? 'bg-indigo-600 text-white shadow-sm' : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'} rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer">
            <i data-lucide="${etfDragModeActive ? 'check' : 'move'}" class="w-3.5 h-3.5"></i>
            <span>${etfDragModeActive ? 'Drag Mode: ON' : 'Reposition Boxes'}</span>
          </button>

          <button id="etfSavePosBtn" onclick="saveEtfPositions()"
            class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Save current box positions permanently for preview and printing">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>Save Positioning</span>
          </button>

          <button onclick="resetEtfPositions()"
            class="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
            title="Reset all field positions to statutory defaults">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Reset</span>
          </button>

          <button onclick="printEtfFormR4()"
            class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-sm cursor-pointer">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print Form R-4 (Portrait)</span>
          </button>

          <button onclick="exportEtfFormR4Csv()"
            class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button onclick="openEditEtfModal()"
            class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            <span>Edit ETF Details</span>
          </button>
        </div>
      </div>

      <!-- Drag Mode Guidance Banner -->
      <div id="etfDragHint" style="display: ${etfDragModeActive ? 'flex' : 'none'};" class="items-center justify-between gap-2 px-4 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 font-medium">
        <div class="flex items-center gap-2">
          <i data-lucide="info" class="w-4 h-4 text-indigo-600 flex-shrink-0"></i>
          <span><strong>Drag Mode Active:</strong> Click and drag any box directly on the form sheet to adjust alignment. When finished, click <strong>Save Positioning</strong> to lock them for preview and printing.</span>
        </div>
        <button onclick="saveEtfPositions()" class="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition flex-shrink-0 cursor-pointer">
          Save Now
        </button>
      </div>

      <!-- ETF Form R-4 Official Portrait Overlay Sheet -->
      <div class="form-portrait-scroll-wrapper">
        <div class="form-r4-portrait-sheet ${etfDragModeActive ? 'etf-drag-active' : ''}" id="etfFormR4Sheet">
          
          <!-- Top Left Employer Name & Address Box -->
          <textarea id="etf_r4_employer" onchange="saveEtfOverlayEdits('employer')" class="form-overlay-textarea" style="left: ${pEmployer.left}; top: ${pEmployer.top}; width: ${pEmployer.width}; height: ${pEmployer.height}; font-size: 9.5px; font-weight: 400; line-height: 1.35;" title="Employer Name & Address">${escapeHtml(state.employerText)}</textarea>

          <!-- Top Right 3-Column Header Boxes: Employer No, Month & Year, No. of Employees -->
          <input type="text" id="etf_r4_emp_no" onchange="saveEtfOverlayEdits('regNo')" class="form-overlay-input" style="left: ${pEmpNo.left}; top: ${pEmpNo.top}; width: ${pEmpNo.width}; height: ${pEmpNo.height}; font-size: 11px; font-weight: 700; text-align: center;" value="${escapeHtml(state.etfRegNo)}" placeholder="ETF Reg No" title="Employer Registration No">
          <input type="text" id="etf_r4_month_year" onchange="saveEtfOverlayEdits('monthYear')" class="form-overlay-input" style="left: ${pMonthYear.left}; top: ${pMonthYear.top}; width: ${pMonthYear.width}; height: ${pMonthYear.height}; font-size: 11px; font-weight: 700; text-align: center;" value="${escapeHtml(state.monthStr)}" title="Contribution Month and Year">
          <input type="text" id="etf_r4_emp_count" onchange="saveEtfOverlayEdits('empCount')" class="form-overlay-input" style="left: ${pEmpCount.left}; top: ${pEmpCount.top}; width: ${pEmpCount.width}; height: ${pEmpCount.height}; font-size: 11px; font-weight: 700; text-align: center;" value="${escapeHtml(state.empCountStr)}" title="Total Number of Employees">

          <!-- Remittance Summary Section (Rupees and Cents) with generous width so amounts never overflow -->
          <input type="text" id="etf_r4_contrib" onchange="saveEtfOverlayEdits('contrib')" class="form-overlay-input" style="left: ${pContrib.left}; top: ${pContrib.top}; width: ${pContrib.width}; height: ${pContrib.height}; text-align: right; padding-right: 5px; font-size: 9.5px; font-weight: 700;" value="${escapeHtml(state.contribStr)}" title="Total Contribution (3%)">
          <input type="text" id="etf_r4_surcharge" onchange="saveEtfOverlayEdits('surcharge')" class="form-overlay-input" style="left: ${pSurcharge.left}; top: ${pSurcharge.top}; width: ${pSurcharge.width}; height: ${pSurcharge.height}; text-align: right; padding-right: 5px; font-size: 9.5px;" value="${escapeHtml(state.etfSurchargeStr)}" title="Surcharge">
          <input type="text" id="etf_r4_charges" onchange="saveEtfOverlayEdits('charges')" class="form-overlay-input" style="left: ${pCharges.left}; top: ${pCharges.top}; width: ${pCharges.width}; height: ${pCharges.height}; text-align: right; padding-right: 5px; font-size: 9.5px;" value="${escapeHtml(state.etfBankChargesStr)}" title="Bank Charges">
          <input type="text" id="etf_r4_total" onchange="saveEtfOverlayEdits('total')" class="form-overlay-input" style="left: ${pTotal.left}; top: ${pTotal.top}; width: ${pTotal.width}; height: ${pTotal.height}; text-align: right; padding-right: 5px; font-size: 10px; font-weight: 400;" value="${escapeHtml(state.totalRemittanceStr)}" title="Total Remittance">
          <input type="text" id="etf_r4_cheque" onchange="saveEtfOverlayEdits('cheque')" class="form-overlay-input" style="left: ${pCheque.left}; top: ${pCheque.top}; width: ${pCheque.width}; height: ${pCheque.height}; font-size: 9px; font-weight: 700;" value="${escapeHtml(state.etfChequeNo)}" title="Cheque No">
          <!-- 2-line textarea for Bank and Branch -->
          <textarea id="etf_r4_bank_branch" onchange="saveEtfOverlayEdits('bankBranch')" class="form-overlay-textarea" style="left: ${pBank.left}; top: ${pBank.top}; width: ${pBank.width}; height: ${pBank.height}; font-size: 8.5px; font-weight: 600; line-height: 1.25; overflow: hidden; resize: none;" title="Bank Name and Branch Name (Two lines)">${escapeHtml(state.bankBranchText)}</textarea>

          <!-- 15 Rows Member Table -->
          ${rowInputsHtml}

          <!-- Total Row at top: 81.8% -->
          <input type="text" id="etf_r4_tot_rs" onchange="saveEtfOverlayEdits('totRs')" class="form-overlay-input" style="left: ${pTotRs.left}; top: ${pTotRs.top}; width: ${pTotRs.width}; height: ${pTotRs.height}; text-align: right; font-weight: 400; font-size: 10px;" value="${escapeHtml(state.totRsStr)}" title="Total Rs">
          <input type="text" id="etf_r4_tot_cts" onchange="saveEtfOverlayEdits('totCts')" class="form-overlay-input" style="left: ${pTotCts.left}; top: ${pTotCts.top}; width: ${pTotCts.width}; height: ${pTotCts.height}; text-align: center; font-weight: 400; font-size: 10px;" value="${escapeHtml(state.totCtsStr)}" title="Total Cts">

          <!-- Clarification Box -->
          <textarea id="etf_r4_clarification" onchange="saveEtfOverlayEdits('clarification')" class="form-overlay-textarea" style="left: ${pClarification.left}; top: ${pClarification.top}; width: ${pClarification.width}; height: ${pClarification.height}; font-size: 9px;" title="Clarification if any">${escapeHtml(state.clarificationStr)}</textarea>

          <!-- Bottom Declaration (Telephone, Email, Date) -->
          <input type="text" id="etf_r4_phone" onchange="saveEtfOverlayEdits('phone')" class="form-overlay-input" style="left: ${pPhone.left}; top: ${pPhone.top}; width: ${pPhone.width}; height: ${pPhone.height}; font-size: 9px;" value="${escapeHtml(state.phoneStr)}" title="Telephone">
          <input type="text" id="etf_r4_email" onchange="saveEtfOverlayEdits('email')" class="form-overlay-input" style="left: ${pEmail.left}; top: ${pEmail.top}; width: ${pEmail.width}; height: ${pEmail.height}; font-size: 9px;" value="${escapeHtml(state.emailStr)}" title="Email">
          <input type="text" id="etf_r4_date" onchange="saveEtfOverlayEdits('date')" class="form-overlay-input" style="left: ${pDate.left}; top: ${pDate.top}; width: ${pDate.width}; height: ${pDate.height}; font-size: 9px;" value="${escapeHtml(state.remittanceDate)}" title="Date">

        </div>
      </div>

    </div>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }
  setupEtfDraggables();
}


// ---------------- 2. BANK REQUEST LETTER ----------------
function renderBankRequestLetter(container) {
  const p = activePayrollPeriod;
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const activeLhUrl = getActiveLetterheadUrl();
  const dec = getPayrollDecimals(p, currentComp);

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h3 class="text-xs font-bold text-slate-800">Official Bank Remittance Presentation</h3>
          <p class="text-[11px] text-slate-500">Letter to ${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')} for staff direct salary transfer</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${renderPayrollDecimalModeSelector(p, currentComp)}
          <!-- Letterhead Selector & Toggle -->
          ${renderLetterheadSelector(activeLhUrl)}
          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition border border-slate-200">
            <input type="checkbox" id="toggleLetterheadPreview" ${bankLetterheadEnabled ? 'checked' : ''} onchange="toggleBankLetterhead(this.checked)" class="rounded text-teal-600 focus:ring-teal-500">
            <span>Use Letterhead</span>
          </label>

          <button onclick="printBankRequestLetter()"
            class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-sm">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print Bank Request Letter</span>
          </button>

          <button onclick="openEditBankDetailsModal()"
            class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            <span>Edit Letter Details</span>
          </button>
        </div>
      </div>

      <!-- Visual Preview of Bank Request Letter on Letterhead -->
      <div class="bank-letter-container">
        <div class="bank-letter-sheet ${bankLetterheadEnabled ? '' : 'no-letterhead'}" style="${bankLetterheadEnabled ? `background-image: url('${escapeHtml(activeLhUrl)}'); background-size: 100% 100%; background-repeat: no-repeat;` : ''}">

          <!-- Date -->
          <div style="margin-bottom: 12px; font-weight: 600;">
            ${escapeHtml(p.letterDate || '31.10.2026')}
          </div>

          <!-- Addressee -->
          <div style="line-height: 1.3; margin-bottom: 12px;">
            <div>The Manager</div>
            <div style="font-weight: 500;">${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')},</div>
            <div>${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')},</div>
            <div>${(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha,\nColombo 08.').split('\n').map(l => escapeHtml(l.trim())).join('<br>')}</div>
          </div>

          <!-- Salutation -->
          <div style="margin-bottom: 8px;">Dear Sir,</div>

          <!-- Subject -->
          <div style="margin-bottom: 10px; font-weight: 700; text-decoration: underline;">
            SALARY FOR STAFF MEMBERS OF ${escapeHtml(currentComp.name || 'APADMI SL (PRIVATE) LIMITED').toUpperCase()}
          </div>

          <!-- Staff Table -->
          <table>
            <thead>
              <tr>
                <th style="width: 250px;">Name</th>
                <th style="width: 120px;">ID Number</th>
                <th style="width: 130px;">A/C Number</th>
                <th style="width: 210px;">Bank/ Branch</th>
                <th style="text-align: right; width: 110px;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${emps.map((e, idx) => `
                <tr>
                  <td style="font-weight: 600;">${idx + 1}.${escapeHtml((e.name || '').toUpperCase())}</td>
                  <td>${escapeHtml(e.idNo)}</td>
                  <td style="font-family: monospace;">${escapeHtml(e.bankAccountNo)}</td>
                  <td>${escapeHtml(e.bankBranch)}</td>
                  <td style="text-align: right; font-weight: 600;">${formatMoney(e.netSalaryLkr, dec)}</td>
                </tr>
              `).join('')}

              <tr class="letter-total-row">
                <td colspan="4" style="text-align: right; font-weight: 700; padding-right: 25px;">Total</td>
                <td style="text-align: right;" class="double-underline">
                  Rs ${formatMoney(totals.sumNetSalaryLkr, dec)}
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Debit Authorization Paragraph -->
          <div style="margin-top: 10px; line-height: 1.4; text-align: justify;">
            Please be kind enough to remit the respective amount for above mentioned staff members in their respective bank accounts. Kindly debit the amounts from the A/C Number ${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')} of ${escapeHtml(p.debitAccountName || currentComp.debitAccountName || 'Spillburg Holdings (Private) Limited')} and credit the same to the above A/C holders with immediate effects.
          </div>

          <!-- Sign-off Block -->
          <div style="margin-top: 14px;">
            <div>Thank You,</div>
            <div style="margin-top: 4px;">Yours faithfully,</div>
            <div style="height: 48px;"></div>
            <div style="font-weight: 700; color: #1e293b;">${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
            <div style="font-size: 11px; color: #475569;">${escapeHtml(p.authorizedTitle || currentComp.authorizedTitle || 'Director')}${(p.authorizedCompany || currentComp.authorizedCompany) ? ' &middot; ' + escapeHtml(p.authorizedCompany || currentComp.authorizedCompany) : ''}</div>
          </div>

        </div>
      </div>

    </div>
  `;
}

// ---------------- 3. INDIVIDUAL PAYSLIPS ----------------
function renderIndividualPayslips(container) {
  const p = activePayrollPeriod;
  const emps = p.employees || [];
  if (emps.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-slate-500">No staff members in this period.</div>`;
    return;
  }

  if (!activePayslipEmployeeId || !emps.find(e => e.id === activePayslipEmployeeId)) {
    activePayslipEmployeeId = emps[0].id;
  }

  const selectedEmp = emps.find(e => e.id === activePayslipEmployeeId) || emps[0];
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || { currencyMode: 'dual', foreignCurrency: 'GBP' };
  const isSingle = (currentComp.currencyMode === 'single') || (p.currencyMode === 'single');
  const foreignCurr = currentComp.foreignCurrency || 'GBP';
  const currPrefix = isSingle ? 'Rs ' : (foreignCurr === 'GBP' ? '&pound;' : `${escapeHtml(foreignCurr)} `);
  const dec = getPayrollDecimals(p, currentComp);

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Top Action Bar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-bold text-slate-800">Select Employee:</span>
          <select onchange="selectPayslipEmployee(this.value)"
            class="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-teal-500">
            ${emps.map(e => `
              <option value="${e.id}" ${e.id === selectedEmp.id ? 'selected' : ''}>
                ${e.no}. ${escapeHtml((e.name || '').toUpperCase())} (${currPrefix}${formatMoney(isSingle ? (e.totalGrossLkr || e.lkrGross || e.lkrSalary || 0) : (e.totalEarnedGbp || e.earnedGbp || e.gbpSalary || 0), dec)})
              </option>
            `).join('')}
          </select>
          ${renderPayrollDecimalModeSelector(p, currentComp)}
        </div>

        <!-- Print Controls & Layout Options -->
        <div class="flex flex-wrap items-center gap-2">
          <!-- 1 Slip / Page vs 2 Slips / Page Toggle -->
          <div class="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <span class="text-[11px] font-bold text-slate-500 pl-1.5 flex items-center gap-1">
              <i data-lucide="layout-grid" class="w-3 h-3 text-slate-400"></i>
              <span>Layout:</span>
            </span>
            <button type="button" onclick="setPayslipPrintLayout('1_per_page')"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${payslipPrintLayout === '1_per_page' ? 'bg-white text-teal-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="file" class="w-3 h-3"></i>
              <span>1 Slip / Page</span>
            </button>
            <button type="button" onclick="setPayslipPrintLayout('2_per_page')"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${payslipPrintLayout === '2_per_page' ? 'bg-white text-teal-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="copy" class="w-3 h-3"></i>
              <span>2 Slips / Page (Side by Side)</span>
            </button>
          </div>

          <!-- Print This Payslip (1 by one) -->
          <button onclick="printSinglePayslip('${selectedEmp.id}', payslipPrintLayout)"
            class="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Print only this selected employee's payslip">
            <i data-lucide="printer" class="w-3.5 h-3.5"></i>
            <span>Print This Payslip</span>
          </button>

          <!-- Print All Payslips -->
          <button onclick="printAllPayslips(payslipPrintLayout)"
            class="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Batch print all ${emps.length} payslips">
            <i data-lucide="layers" class="w-3.5 h-3.5"></i>
            <span>Print All (${emps.length} Slips)</span>
          </button>

          <!-- Export Slip to Excel -->
          <button onclick="exportPayslipsExcel('${selectedEmp.id}')"
            class="px-3.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Export this employee's payslip to Excel (.xlsx)">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5 text-emerald-700"></i>
            <span>Export Slip (Excel)</span>
          </button>

          <!-- Export All Payslips to Excel -->
          <button onclick="exportPayslipsExcel()"
            class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Batch export all ${emps.length} payslips to Excel (.xlsx)">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export All (Excel)</span>
          </button>
        </div>
      </div>

      <!-- Quick Employee Selector Chips -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-2">
        ${emps.map(e => `
          <button onclick="selectPayslipEmployee('${e.id}')"
            class="px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition ${e.id === selectedEmp.id ? 'bg-teal-600 text-white font-semibold shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}">
            ${e.no}. ${escapeHtml(e.shortName || e.name.split(' ')[0])}
          </button>
        `).join('')}
      </div>

      <!-- Payslip Voucher Card (Matching payroll.pdf layout) -->
      <div class="p-6 bg-slate-100/70 rounded-2xl border border-slate-200 flex justify-center">
        ${generatePayslipHtml(selectedEmp, p)}
      </div>

    </div>
  `;
}

function setPayslipPrintLayout(layout) {
  payslipPrintLayout = layout;
  const container = document.getElementById('payrollSubContent');
  if (container) renderIndividualPayslips(container);
  if (window.lucide) lucide.createIcons();
}

function selectPayslipEmployee(empId) {
  activePayslipEmployeeId = empId;
  const container = document.getElementById('payrollSubContent');
  if (container) renderIndividualPayslips(container);
  if (window.lucide) lucide.createIcons();
}

function exportPayslipsExcel(empId) {
  const p = activePayrollPeriod;
  if (!p) {
    if (typeof showToast === 'function') showToast('No active payroll period found', 'error');
    else alert('No active payroll period found');
    return;
  }
  const incDec = isPayrollDecimalsEnabled(p);
  let url = `/api/payroll/export-payslips-xlsx?periodId=${encodeURIComponent(p.id)}&includeDecimals=${incDec ? 'true' : 'false'}`;
  if (empId) {
    url += `&empId=${encodeURIComponent(empId)}`;
  }
  window.open(url, '_blank');
}

function generatePayslipHtml(emp, period) {
  const comp = (payrollData?.companies || []).find(c => c.id === period.companyId) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const dec = getPayrollDecimals(period, comp);
  return `
    <div class="payslip-voucher p-4 bg-white shadow-md">
      <table>
        <tr>
          <td colspan="2" style="border-bottom: 2px solid #000; padding-bottom: 6px;">
            <div style="font-weight: 400; font-size: 12px; text-transform: uppercase;">${escapeHtml(comp.name)}</div>
            <div style="font-size: 10px; color: #475569;">Monthly Payroll ${escapeHtml(period.yearPeriod || comp.payrollYearPeriod || '2026-2027')}</div>
            <div style="font-size: 10px; font-weight: 600; margin-top: 1px;">EPF NO :${escapeHtml(emp.epfNo || String(emp.no).padStart(2, '0'))}</div>
          </td>
        </tr>
        <tr>
          <td style="width: 58%; font-weight: bold; background: #f8fafc;">Month</td>
          <td style="width: 42%; font-weight: 600; text-align: right;">${escapeHtml(period.monthCode || period.month)}</td>
        </tr>
        <tr>
          <td style="font-weight: bold; background: #f8fafc; vertical-align: middle;">Name</td>
          <td style="font-weight: 700; text-align: right; text-transform: uppercase;">
            ${escapeHtml((emp.name || '').toUpperCase())}
          </td>
        </tr>
        <tr>
          <td style="background: #f8fafc;"></td>
          <td style="font-weight: bold; text-align: right; background: #f1f5f9;">LKR</td>
        </tr>
        <tr>
          <td>${comp.currencyMode === 'single' ? 'Basic Pay' : `Basic Pay (${escapeHtml(comp.foreignCurrency || 'GBP')} ${formatMoney(emp.earnedGbp, dec)} @${formatMoney(period.exchangeRate, dec)})`}</td>
          <td style="text-align: right;">${formatMoney(emp.lkrGross, dec)}</td>
        </tr>
        <tr>
          <td>Fixed Allowance</td>
          <td style="text-align: right;">${emp.fixedAllowance ? formatMoney(emp.fixedAllowance, dec) : '-'}</td>
        </tr>
        <tr>
          <td>Special Allowance</td>
          <td style="text-align: right;">${emp.specialAllowance ? formatMoney(emp.specialAllowance, dec) : '-'}</td>
        </tr>
        <tr style="font-weight: bold; background: #f8fafc;">
          <td>Earned Salary (Gross)</td>
          <td style="text-align: right;">${formatMoney(emp.totalGrossLkr, dec)}</td>
        </tr>
        <tr>
          <td>(-) EPF 8%</td>
          <td style="text-align: right;">${formatMoney(emp.epf8Lkr, dec)}</td>
        ${emp.otherDeductions ? `
          <tr>
            <td>(-) Other Deductions</td>
            <td style="text-align: right; color: #b45309;">${formatMoney(emp.otherDeductions, dec)}</td>
          </tr>
        ` : `
          ${emp.advance ? `
            <tr>
              <td>(-) Advance</td>
              <td style="text-align: right;">${formatMoney(emp.advance, dec)}</td>
            </tr>
          ` : ''}
          ${emp.loan ? `
            <tr>
              <td>(-) Loan</td>
              <td style="text-align: right;">${formatMoney(emp.loan, dec)}</td>
            </tr>
          ` : ''}
        `}
        <tr>
          <td>(-) APIT</td>
          <td style="text-align: right; color: #dc2626;">${formatMoney(emp.apit, dec)}</td>
        </tr>
        <tr style="font-weight: bold; background: #fef2f2;">
          <td>Total Deduction</td>
          <td style="text-align: right; color: #dc2626;">${formatMoney(emp.totalDeductions, dec)}</td>
        </tr>
        <tr style="font-weight: 400; font-size: 12.5px; background: #ecfdf5;">
          <td style="color: #065f46;">Balance Pay</td>
          <td style="text-align: right; color: #065f46;">${formatMoney(emp.netSalaryLkr, dec)}</td>
        </tr>
        <tr>
          <td>EPF 12%</td>
          <td style="text-align: right;">${formatMoney(emp.epf12Lkr, dec)}</td>
        </tr>
        <tr>
          <td>ETF 3%</td>
          <td style="text-align: right;">${formatMoney(emp.etf3Lkr, dec)}</td>
        </tr>
        <tr>
          <td colspan="2" style="border-top: 2px solid #000; padding-top: 10px; font-size: 9.5px; line-height: 1.35;">
            <div style="margin-bottom: 18px;">Signature: ....................................................</div>
            <div style="font-weight: bold;">${escapeHtml(comp.name || 'Spillburg Holdings (Pvt) Ltd.')}</div>
            <div>${escapeHtml(comp.addressLine1 || comp.address || 'Office 14, Basement Level')}</div>
            <div>${escapeHtml(comp.addressLine2 || 'Cinnamon Lakeside Hotel - Colombo 02')}</div>
          </td>
        </tr>
      </table>
    </div>
  `;
}

// ---------------- 4. STAFF DIRECTORY & DETAILS ----------------
function renderPayrollStaffManager(container) {
  const p = activePayrollPeriod;
  const emps = p.employees || [];
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const isSingle = (currentComp.currencyMode === 'single');
  const foreignCurr = currentComp.foreignCurrency || 'GBP';
  const dec = getPayrollDecimals(p, currentComp);

  container.innerHTML = `
    <div class="space-y-4 fade-in">
      
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h3 class="text-xs font-bold text-slate-800">Managed Staff Directory</h3>
          <p class="text-[11px] text-slate-500">Configure bank accounts, TIN numbers, national IDs &amp; ${isSingle ? 'basic staff salaries (LKR)' : `contracted ${escapeHtml(foreignCurr)} salaries`}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          ${renderPayrollDecimalModeSelector(p, currentComp)}
          <button onclick="openAddEmployeeModal()"
            class="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
            <span>Add New Staff</span>
          </button>
        </div>
      </div>

      <!-- Staff Cards Table -->
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div class="overflow-x-auto sticky-scrollable-table" data-sticky-scroll="true">
          <table class="w-full min-w-[1300px] text-xs text-left whitespace-nowrap">
            <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th class="p-3 w-12 text-center">No</th>
                <th class="p-3">Staff Member</th>
                <th class="p-3">Position</th>
                <th class="p-3 text-right">${isSingle ? 'Basic Salary (LKR)' : `${escapeHtml(foreignCurr)} Base`}</th>
                <th class="p-3 text-center">Working Days</th>
                <th class="p-3 text-right">Fixed Allow. (LKR)</th>
                <th class="p-3 text-right">Special Allow. (LKR)</th>
                <th class="p-3 text-right">Earned Salary (LKR)</th>
                <th class="p-3 text-right">APIT Tax (LKR)</th>
                <th class="p-3 text-right">Other Deductions (LKR)</th>
                <th class="p-3">Bank Remittance Account</th>
                <th class="p-3">TIN &amp; NIC / Passport</th>
                <th class="p-3">Date Joined</th>
                <th class="p-3 text-center sticky right-0 bg-slate-50 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${emps.map(e => `
                <tr class="hover:bg-slate-50/80 transition group">
                  <td class="p-3 text-center font-bold text-slate-400">${e.no}</td>
                  <td class="p-3">
                    <div class="font-bold text-slate-900">${escapeHtml(e.name)}</div>
                    <div class="text-[11px] text-slate-400">EPF No: ${escapeHtml(e.epfNo || e.no)}</div>
                  </td>
                  <td class="p-3 font-medium text-slate-700">${escapeHtml(e.position)}</td>
                  <td class="p-3 text-right font-bold text-slate-900">${isSingle ? `Rs ${formatMoney(e.lkrSalary || e.lkrGross || 0, dec)}` : `${foreignCurr === 'GBP' ? '&pound;' : foreignCurr} ${formatMoney(e.gbpSalary, dec)}`}</td>
                  <td class="p-3 text-center font-semibold text-amber-700">${escapeHtml(e.workDays || '-')}</td>
                  <td class="p-3 text-right font-mono font-semibold text-teal-700">
                    ${e.fixedAllowance ? `Rs ${formatMoney(e.fixedAllowance, dec)}` : '<span class="text-slate-400 italic font-sans text-[11px]">-</span>'}
                  </td>
                  <td class="p-3 text-right font-mono font-semibold text-teal-700">
                    ${e.specialAllowance ? `Rs ${formatMoney(e.specialAllowance, dec)}` : '<span class="text-slate-400 italic font-sans text-[11px]">-</span>'}
                  </td>
                  <td class="p-3 text-right font-mono font-bold text-slate-800">
                    Rs ${formatMoney(e.totalGrossLkr ?? ((Number(e.lkrGross || e.lkrSalary || 0)) + Number(e.fixedAllowance || 0) + Number(e.specialAllowance || 0)), dec)}
                  </td>
                  <td class="p-3 text-right font-mono font-semibold text-red-600">
                    ${Number(e.apit || 0) ? `Rs ${formatMoney(e.apit, dec)}` : '<span class="text-slate-400 italic font-sans text-[11px]">0</span>'}
                  </td>
                  <td class="p-3 text-right font-mono font-semibold text-amber-700">
                    ${e.otherDeductions ? `Rs ${formatMoney(e.otherDeductions, dec)}` : '<span class="text-slate-400 italic font-sans text-[11px]">-</span>'}
                  </td>
                  <td class="p-3">
                    <div class="font-mono font-medium text-slate-800">${escapeHtml(e.bankAccountNo)}</div>
                    <div class="text-[11px] text-slate-500">${escapeHtml(e.bankBranch)}</div>
                  </td>
                  <td class="p-3">
                    <div class="text-slate-800">TIN: <span class="font-mono">${escapeHtml(e.tinNo || '-')}</span></div>
                    <div class="text-[11px] text-slate-500">ID: <span class="font-mono">${escapeHtml(e.idNo || '-')}</span></div>
                  </td>
                  <td class="p-3 text-slate-600">${escapeHtml(e.dateJoined || '-')}</td>
                  <td class="p-3 text-center sticky right-0 bg-white group-hover:bg-slate-50 transition shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]">
                    <div class="flex items-center justify-center gap-1">
                      <button onclick="openEditEmployeeModal('${e.id}')" title="Edit Staff Member"
                        class="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition">
                        <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                      </button>
                      <button onclick="deleteEmployee('${e.id}')" title="Remove Staff Member"
                        class="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `;
}


// ================= COMPANY MANAGEMENT DASHBOARD & ACTIONS =================

async function handlePayrollCompanyChange(compId) {
  selectedPayrollCompanyId = compId;
  const compPeriods = (payrollData?.periods || []).filter(p => p.companyId === compId);
  if (compPeriods.length > 0) {
    const latestCompPeriod = getLatestCreatedPayrollPeriod(compPeriods);
    await handlePayrollPeriodChange(latestCompPeriod.id);
  } else {
    activePayrollPeriod = null;
    const container = document.getElementById('mainContent');
    if (container) await renderPayroll(container);
  }
}

function openAddCompanyModal() {
  if (!canEdit('payroll')) {
    alert('You have read-only access to Corporate Payroll.');
    return;
  }
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Add New Managed Client Company</h3>
          <p class="text-[11px] text-slate-500">Configure corporate details, banking remittance parameters &amp; signatories</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitAddCompany(event)" class="space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Company Full Legal Name *</label>
            <input type="text" id="newCompName" required placeholder="e.g. SPILLBURG GLOBAL (PVT) LTD" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Short Code *</label>
            <input type="text" id="newCompCode" required placeholder="e.g. GLOBAL" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono uppercase text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Registration No</label>
            <input type="text" id="newCompRegNo" placeholder="e.g. PV 00298765" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Registered Office Address</label>
            <input type="text" id="newCompAddress" placeholder="e.g. Level 12, West Tower, World Trade Center, Colombo 01" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer EPF Reg. No</label>
            <input type="text" id="newCompEpfRegNo" placeholder="e.g. 8483/C" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer ETF Reg. No</label>
            <input type="text" id="newCompEtfRegNo" placeholder="e.g. ETF-66291" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Telephone</label>
            <input type="text" id="newCompPhone" value="+94 11 233 6116" placeholder="e.g. +94 11 233 6116" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Email</label>
            <input type="email" id="newCompEmail" value="info@spillburg.com" placeholder="e.g. info@spillburg.com" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
        </div>

        <!-- Currency Mode Setting -->
        <div class="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
          <div class="font-bold text-teal-900 flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <i data-lucide="coins" class="w-3.5 h-3.5 text-teal-600"></i>
              <span>Payroll Currency Mode *</span>
            </div>
            <span class="text-[10px] text-teal-700 font-normal">Single (LKR only) or Dual currency</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">Currency Mode</label>
              <select id="newCompCurrencyMode" onchange="toggleCompanyCurrencyInputs('new')" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
                <option value="dual" selected>Dual Currency (LKR + Foreign Base)</option>
                <option value="single">Single Currency (LKR Only)</option>
              </select>
            </div>
            <div id="newForeignCurrencyWrap">
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">Foreign Base Currency</label>
              <select id="newCompForeignCurrency" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
                <option value="GBP" selected>GBP - British Pound (£)</option>
                <option value="USD">USD - US Dollar ($)</option>
                <option value="EUR">EUR - Euro (€)</option>
                <option value="AED">AED - UAE Dirham</option>
                <option value="AUD">AUD - Australian Dollar</option>
                <option value="SGD">SGD - Singapore Dollar</option>
              </select>
            </div>
            <div id="newDefaultExchangeRateWrap" class="sm:col-span-2">
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Default Exchange Rate to LKR</label>
              <input type="number" step="0.01" id="newCompDefaultExchangeRate" value="400" placeholder="e.g. 400.00" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono">
              <span class="text-[10px] text-slate-500">Applied as initial rate when generating monthly periods</span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <i data-lucide="landmark" class="w-3.5 h-3.5 text-teal-600"></i>
            <span>Bank Remittance &amp; Debit Details</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Bank Name</label>
              <input type="text" id="newCompBankName" value="Nations Trust Bank PLC" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Branch Name</label>
              <input type="text" id="newCompBankBranch" placeholder="e.g. Borella Branch" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Branch Address</label>
              <input type="text" id="newCompBankAddress" placeholder="e.g. 67 D.S. Senanayake Mawatha, Colombo 08." class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Number</label>
              <input type="text" id="newCompDebitAcctNo" placeholder="e.g. 1001 5000 7554" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Holder Name</label>
              <input type="text" id="newCompDebitAcctName" placeholder="e.g. Spillburg Holdings (Private) Limited" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-3.5 h-3.5 text-teal-600"></i>
            <span>Authorized Signatories &amp; Period Settings</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Authorized Signatory Name</label>
              <input type="text" id="newCompSignatory" value="Shaameel Mohideen" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Signatory Title &amp; Company</label>
              <input type="text" id="newCompSignatoryTitle" value="Director · Spillburg Holdings (Pvt) Ltd." class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Prepared / Checked By</label>
              <input type="text" id="newCompCheckedBy" value="Hemanthi Basnayake" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Financial Year Period</label>
              <input type="text" id="newCompYearPeriod" value="2026-2027" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-teal-600 hover:bg-teal-700 font-semibold transition shadow-sm">Save &amp; Switch to Company</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function toggleCompanyCurrencyInputs(prefix) {
  const mode = document.getElementById(`${prefix}CompCurrencyMode`)?.value;
  const fWrap = document.getElementById(`${prefix}ForeignCurrencyWrap`);
  const rWrap = document.getElementById(`${prefix}DefaultExchangeRateWrap`);
  const isDual = (mode === 'dual');
  if (fWrap) fWrap.style.display = isDual ? 'block' : 'none';
  if (rWrap) rWrap.style.display = isDual ? 'block' : 'none';
}

async function submitAddCompany(e) {
  e.preventDefault();
  const currMode = document.getElementById('newCompCurrencyMode').value;
  const payload = {
    name: document.getElementById('newCompName').value.trim(),
    code: document.getElementById('newCompCode').value.trim().toUpperCase(),
    registrationNo: document.getElementById('newCompRegNo').value.trim(),
    address: document.getElementById('newCompAddress').value.trim(),
    epfRegNo: document.getElementById('newCompEpfRegNo')?.value.trim() || '',
    etfRegNo: document.getElementById('newCompEtfRegNo')?.value.trim() || '',
    phone: document.getElementById('newCompPhone')?.value.trim() || '',
    email: document.getElementById('newCompEmail')?.value.trim() || '',
    currencyMode: currMode,
    baseCurrency: 'LKR',
    foreignCurrency: currMode === 'single' ? '' : (document.getElementById('newCompForeignCurrency')?.value || 'GBP'),
    defaultExchangeRate: currMode === 'single' ? 1.0 : (parseFloat(document.getElementById('newCompDefaultExchangeRate')?.value) || 400.0),
    bankName: document.getElementById('newCompBankName').value.trim(),
    bankBranch: document.getElementById('newCompBankBranch').value.trim(),
    bankAddress: document.getElementById('newCompBankAddress').value.trim(),
    debitAccountNo: document.getElementById('newCompDebitAcctNo').value.trim(),
    debitAccountName: document.getElementById('newCompDebitAcctName').value.trim(),
    authorizedSignatory: document.getElementById('newCompSignatory').value.trim(),
    authorizedTitle: document.getElementById('newCompSignatoryTitle').value.trim(),
    checkedBy: document.getElementById('newCompCheckedBy').value.trim(),
    payrollYearPeriod: document.getElementById('newCompYearPeriod').value.trim()
  };

  try {
    const res = await fetch('/api/payroll/company', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success && data.company) {
      selectedPayrollCompanyId = data.company.id;
      closeModal();
      await refreshPayrollData();
      alert(`Company "${payload.name}" registered successfully.`);
    } else {
      alert(data.error || 'Failed to add company');
    }
  } catch (err) {
    alert('Network error adding company: ' + err.message);
  }
}

function openEditCompanyModal(compId) {
  if (!canEdit('payroll')) {
    alert('You have read-only access to Corporate Payroll.');
    return;
  }
  const targetComp = (payrollData?.companies || []).find(c => c.id === compId) || payrollData?.companies?.[0];
  if (!targetComp) return;

  const c = document.getElementById('modalContent');
  const currMode = targetComp.currencyMode || 'dual';
  const fCurr = targetComp.foreignCurrency || 'GBP';
  const defRate = targetComp.defaultExchangeRate || 400.0;

  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Edit Company Profile</h3>
          <p class="text-[11px] text-slate-500">Update company parameters, bank details &amp; signatories</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitEditCompany(event, '${targetComp.id}')" class="space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Company Full Legal Name *</label>
            <input type="text" id="editCompName" value="${escapeHtml(targetComp.name || '')}" required class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Short Code *</label>
            <input type="text" id="editCompCode" value="${escapeHtml(targetComp.code || '')}" required class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono uppercase text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Registration No</label>
            <input type="text" id="editCompRegNo" value="${escapeHtml(targetComp.registrationNo || '')}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Registered Address</label>
            <input type="text" id="editCompAddress" value="${escapeHtml(targetComp.address || '')}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer EPF Reg. No</label>
            <input type="text" id="editCompEpfRegNo" value="${escapeHtml(targetComp.epfRegNo || '')}" placeholder="e.g. 8483/C" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer ETF Reg. No</label>
            <input type="text" id="editCompEtfRegNo" value="${escapeHtml(targetComp.etfRegNo || '')}" placeholder="e.g. ETF-66291" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Telephone</label>
            <input type="text" id="editCompPhone" value="${escapeHtml(targetComp.phone || '+94 11 233 6116')}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Company Email</label>
            <input type="email" id="editCompEmail" value="${escapeHtml(targetComp.email || 'info@spillburg.com')}" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
        </div>

        <!-- Currency Mode Setting -->
        <div class="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
          <div class="font-bold text-teal-900 flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <i data-lucide="coins" class="w-3.5 h-3.5 text-teal-600"></i>
              <span>Payroll Currency Mode *</span>
            </div>
            <span class="text-[10px] text-teal-700 font-normal">Single (LKR only) or Dual currency</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">Currency Mode</label>
              <select id="editCompCurrencyMode" onchange="toggleCompanyCurrencyInputs('edit')" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
                <option value="dual" ${currMode === 'dual' ? 'selected' : ''}>Dual Currency (LKR + Foreign Base)</option>
                <option value="single" ${currMode === 'single' ? 'selected' : ''}>Single Currency (LKR Only)</option>
              </select>
            </div>
            <div id="editForeignCurrencyWrap" style="${currMode === 'single' ? 'display: none;' : ''}">
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">Foreign Base Currency</label>
              <select id="editCompForeignCurrency" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
                <option value="GBP" ${fCurr === 'GBP' ? 'selected' : ''}>GBP - British Pound (£)</option>
                <option value="USD" ${fCurr === 'USD' ? 'selected' : ''}>USD - US Dollar ($)</option>
                <option value="EUR" ${fCurr === 'EUR' ? 'selected' : ''}>EUR - Euro (€)</option>
                <option value="AED" ${fCurr === 'AED' ? 'selected' : ''}>AED - UAE Dirham</option>
                <option value="AUD" ${fCurr === 'AUD' ? 'selected' : ''}>AUD - Australian Dollar</option>
                <option value="SGD" ${fCurr === 'SGD' ? 'selected' : ''}>SGD - Singapore Dollar</option>
              </select>
            </div>
            <div id="editDefaultExchangeRateWrap" class="sm:col-span-2" style="${currMode === 'single' ? 'display: none;' : ''}">
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Default Exchange Rate to LKR</label>
              <input type="number" step="0.01" id="editCompDefaultExchangeRate" value="${defRate}" placeholder="e.g. 400.00" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono">
              <span class="text-[10px] text-slate-500">Applied as initial rate when generating monthly periods</span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <i data-lucide="landmark" class="w-3.5 h-3.5 text-teal-600"></i>
            <span>Bank Remittance &amp; Debit Details</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Bank Name</label>
              <input type="text" id="editCompBankName" value="${escapeHtml(targetComp.bankName || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Branch Name</label>
              <input type="text" id="editCompBankBranch" value="${escapeHtml(targetComp.bankBranch || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Branch Address</label>
              <input type="text" id="editCompBankAddress" value="${escapeHtml(targetComp.bankAddress || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Number</label>
              <input type="text" id="editCompDebitAcctNo" value="${escapeHtml(targetComp.debitAccountNo || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Holder Name</label>
              <input type="text" id="editCompDebitAcctName" value="${escapeHtml(targetComp.debitAccountName || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-bold text-slate-800 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-3.5 h-3.5 text-teal-600"></i>
            <span>Authorized Signatories &amp; Period Settings</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Authorized Signatory Name</label>
              <input type="text" id="editCompSignatory" value="${escapeHtml(targetComp.authorizedSignatory || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Signatory Title &amp; Company</label>
              <input type="text" id="editCompSignatoryTitle" value="${escapeHtml(targetComp.authorizedTitle || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Prepared / Checked By</label>
              <input type="text" id="editCompCheckedBy" value="${escapeHtml(targetComp.checkedBy || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Financial Year Period</label>
              <input type="text" id="editCompYearPeriod" value="${escapeHtml(targetComp.payrollYearPeriod || '2026-2027')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-teal-600 hover:bg-teal-700 font-semibold transition shadow-sm">Save Profile Changes</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEditCompany(e, compId) {
  e.preventDefault();
  const currMode = document.getElementById('editCompCurrencyMode').value;
  const payload = {
    id: compId,
    name: document.getElementById('editCompName').value.trim(),
    code: document.getElementById('editCompCode').value.trim().toUpperCase(),
    registrationNo: document.getElementById('editCompRegNo').value.trim(),
    address: document.getElementById('editCompAddress').value.trim(),
    epfRegNo: document.getElementById('editCompEpfRegNo')?.value.trim() || '',
    etfRegNo: document.getElementById('editCompEtfRegNo')?.value.trim() || '',
    phone: document.getElementById('editCompPhone')?.value.trim() || '',
    email: document.getElementById('editCompEmail')?.value.trim() || '',
    currencyMode: currMode,
    baseCurrency: 'LKR',
    foreignCurrency: currMode === 'single' ? '' : (document.getElementById('editCompForeignCurrency')?.value || 'GBP'),
    defaultExchangeRate: currMode === 'single' ? 1.0 : (parseFloat(document.getElementById('editCompDefaultExchangeRate')?.value) || 400.0),
    bankName: document.getElementById('editCompBankName').value.trim(),
    bankBranch: document.getElementById('editCompBankBranch').value.trim(),
    bankAddress: document.getElementById('editCompBankAddress').value.trim(),
    debitAccountNo: document.getElementById('editCompDebitAcctNo').value.trim(),
    debitAccountName: document.getElementById('editCompDebitAcctName').value.trim(),
    authorizedSignatory: document.getElementById('editCompSignatory').value.trim(),
    authorizedTitle: document.getElementById('editCompSignatoryTitle').value.trim(),
    checkedBy: document.getElementById('editCompCheckedBy').value.trim(),
    payrollYearPeriod: document.getElementById('editCompYearPeriod').value.trim()
  };

  try {
    const res = await fetch(`/api/payroll/company?id=${encodeURIComponent(compId)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await refreshPayrollData();
      alert(`Company "${payload.name}" updated successfully.`);
    } else {
      alert(data.error || 'Failed to update company');
    }
  } catch (err) {
    alert('Network error updating company: ' + err.message);
  }
}

function openCompanyDirectoryModal() {
  const comps = payrollData?.companies || [];
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Managed Companies Directory</h3>
          <p class="text-[11px] text-slate-500">${comps.length} registered client corporate entities</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
        ${comps.map(comp => {
    const compPers = (payrollData?.periods || []).filter(p => p.companyId === comp.id);
    const isSelected = comp.id === selectedPayrollCompanyId;
    return `
            <div class="p-3.5 rounded-xl border ${isSelected ? 'border-teal-500 bg-teal-50/40 ring-1 ring-teal-500/30' : 'border-slate-200 bg-white hover:border-slate-300'} transition flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="font-bold text-slate-900 text-sm">${escapeHtml(comp.name)}</span>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">${escapeHtml(comp.code || 'CO')}</span>
                  ${isSelected ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-600 text-white">Active</span>' : ''}
                </div>
                <div class="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span>Reg: <b class="text-slate-700">${escapeHtml(comp.registrationNo || 'N/A')}</b></span>
                  <span>&bull;</span>
                  <span>EPF: <b class="font-mono text-slate-700">${escapeHtml(comp.epfRegNo || 'Not Set')}</b></span>
                  <span>&bull;</span>
                  <span>ETF: <b class="font-mono text-slate-700">${escapeHtml(comp.etfRegNo || 'Not Set')}</b></span>
                  <span>&bull;</span>
                  <span>Bank: <b class="text-slate-700">${escapeHtml(comp.bankName || 'N/A')} (${escapeHtml(comp.bankBranch || '')})</b></span>
                  <span>&bull;</span>
                  <span>A/C: <b class="font-mono text-slate-700">${escapeHtml(comp.debitAccountNo || 'N/A')}</b></span>
                  <span>&bull;</span>
                  <span>Cycles: <b class="text-teal-700 font-semibold">${compPers.length} period${compPers.length === 1 ? '' : 's'}</b></span>
                </div>
              </div>

              <div class="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button onclick="handlePayrollCompanyChange('${comp.id}'); closeModal();"
                  class="px-3 py-1.5 ${isSelected ? 'bg-teal-700 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'} rounded-lg text-xs font-semibold transition">
                  ${isSelected ? 'Currently Selected' : 'Switch To'}
                </button>
                <button onclick="openEditCompanyModal('${comp.id}')" title="Edit Company Details"
                  class="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition">
                  <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                </button>
                ${comps.length > 1 ? `
                  <button onclick="deletePayrollCompany('${comp.id}', '${escapeHtml(comp.name)}')" title="Delete Company"
                    class="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                ` : ''}
              </div>
            </div>
          `;
  }).join('')}
      </div>

      <div class="pt-3 flex justify-between items-center border-t border-slate-100">
        <button onclick="openAddCompanyModal()" class="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-xs">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Add Another Company</span>
        </button>
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Close</button>
      </div>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function deletePayrollCompany(compId, compName) {
  if (!confirm(`Are you sure you want to delete company "${compName}" and all of its associated payroll periods? This cannot be undone.`)) {
    return;
  }
  try {
    const res = await fetch(`/api/payroll/company?id=${encodeURIComponent(compId)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      if (selectedPayrollCompanyId === compId) {
        selectedPayrollCompanyId = data.companies?.[0]?.id || null;
      }
      closeModal();
      await refreshPayrollData();
      alert(`Company "${compName}" deleted.`);
    } else {
      alert(data.error || 'Failed to delete company');
    }
  } catch (err) {
    alert('Network error deleting company: ' + err.message);
  }
}


// ---------------- PERIOD SWITCHING & DATA SYNC ----------------
async function handlePayrollPeriodChange(periodId) {
  try {
    const res = await fetch(`/api/payroll/period?id=${encodeURIComponent(periodId)}`, {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (res.ok) {
      const data = await res.json();
      activePayrollPeriod = data.period;
      // Refresh count
      const countEl = document.getElementById('navPayrollCount');
      if (countEl && activePayrollPeriod) {
        countEl.textContent = activePayrollPeriod.employees?.length || 0;
      }
      renderActivePayrollSubTab();
      // Update header info
      const sel = document.getElementById('payrollPeriodSelect');
      if (sel) sel.value = periodId;
      const mainCont = document.getElementById('mainContent');
      if (mainCont && currentView === 'payroll') {
        renderPayroll(mainCont);
      }
    }
  } catch (err) {
    console.error('Failed to change payroll period:', err);
  }
}

async function refreshPayrollData() {
  try {
    const res = await fetch('/api/payroll', {
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (res.ok) {
      payrollData = await res.json();
      const curId = activePayrollPeriod ? activePayrollPeriod.id : null;
      if (curId) {
        const found = (payrollData.periods || []).find(p => p.id === curId);
        if (found) {
          const pRes = await fetch(`/api/payroll/period?id=${encodeURIComponent(curId)}`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
          });
          if (pRes.ok) {
            const pData = await pRes.json();
            activePayrollPeriod = pData.period;
          }
        } else {
          activePayrollPeriod = payrollData.activePeriod || null;
        }
      } else {
        activePayrollPeriod = payrollData.activePeriod || null;
      }
      const countEl = document.getElementById('navPayrollCount');
      if (countEl && activePayrollPeriod) {
        countEl.textContent = activePayrollPeriod.employees?.length || 0;
      }
      if (currentView === 'payroll') {
        const mainCont = document.getElementById('mainContent');
        if (mainCont) renderPayroll(mainCont);
      }
    }
  } catch (e) {
    console.error('Failed to refresh payroll data:', e);
  }
}

// ---------------- MODALS & ACTIONS ----------------

// 1. Exchange Rate Modal
function openExchangeRateModal() {
  if (!activePayrollPeriod) return;
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Adjust Exchange Rate (LKR / GBP)</h3>
          <p class="text-[11px] text-slate-500">Changes will automatically recompute gross salaries, EPF, APIT, and net remittances.</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitExchangeRate(event)" class="space-y-4">
        <div>
          <label class="block font-semibold text-slate-700 mb-1">Exchange Rate (1 GBP in LKR)</label>
          <input type="number" id="payExchangeRateInput" step="0.01" min="1" required
            value="${activePayrollPeriod.exchangeRate || 440.0}"
            class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500">
          <p class="text-[11px] text-slate-400 mt-1">Default contractual rate for Sep 2026 is 440.00 LKR</p>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Save &amp; Recalculate
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitExchangeRate(e) {
  e.preventDefault();
  const rateVal = parseFloat(document.getElementById('payExchangeRateInput').value);
  if (!rateVal || isNaN(rateVal)) return;

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        id: activePayrollPeriod.id,
        exchangeRate: rateVal
      })
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating exchange rate: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// 2. Bank Details Modal
function openEditBankDetailsModal() {
  if (!activePayrollPeriod) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Edit Bank Remittance Letter Details</h3>
          <p class="text-[11px] text-slate-500">Official addressee, debit account, and authorized signatory presentation for ${escapeHtml(currentComp.name || 'Company')}.</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitBankDetails(event)" class="space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Letter Date</label>
            <input type="text" id="bankLetterDate" value="${escapeHtml(p.letterDate || '31.10.2026')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank Name</label>
            <input type="text" id="bankNameInput" value="${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank Branch</label>
            <input type="text" id="bankBranchInput" value="${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Debit Account Number</label>
            <input type="text" id="bankDebitAccInput" value="${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1">Bank Branch Address (Multi-line)</label>
          <textarea id="bankAddressInput" rows="2" required
            class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">${escapeHtml(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha,\nColombo 08.')}</textarea>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Debit Account Entity Name</label>
            <input type="text" id="bankDebitNameInput" value="${escapeHtml(p.debitAccountName || currentComp.debitAccountName || currentComp.name || 'Spillburg Holdings (Private) Limited')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Authorized Signatory Name</label>
            <input type="text" id="bankSignatoryInput" value="${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Signatory Title</label>
            <input type="text" id="bankAuthorizedTitleInput" value="${escapeHtml(p.authorizedTitle || currentComp.authorizedTitle || 'Director')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Signatory Company (Optional)</label>
            <input type="text" id="bankAuthorizedCompanyInput" value="${escapeHtml(p.authorizedCompany || currentComp.authorizedCompany || '')}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg" placeholder="${escapeHtml(currentComp.name || '')}">
          </div>
        </div>

        <div class="pt-1">
          <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 select-none">
            <input type="checkbox" id="bankSaveToCompany" checked class="rounded text-teal-600 focus:ring-teal-500">
            <span>Also save these bank &amp; debit details as company defaults for ${escapeHtml(currentComp.name || 'this company')}</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Save Letter Details
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitBankDetails(e) {
  e.preventDefault();
  const payload = {
    id: activePayrollPeriod.id,
    letterDate: document.getElementById('bankLetterDate').value.trim(),
    bankName: document.getElementById('bankNameInput').value.trim(),
    bankBranch: document.getElementById('bankBranchInput').value.trim(),
    bankAddress: document.getElementById('bankAddressInput').value.trim(),
    debitAccountNo: document.getElementById('bankDebitAccInput').value.trim(),
    debitAccountName: document.getElementById('bankDebitNameInput').value.trim(),
    authorizedSignatory: document.getElementById('bankSignatoryInput').value.trim(),
    authorizedTitle: document.getElementById('bankAuthorizedTitleInput').value.trim(),
    authorizedCompany: document.getElementById('bankAuthorizedCompanyInput').value.trim()
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating bank details: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// 3. Staff Cost Summary Edit Modal
function openEditStaffCostModal() {
  if (!activePayrollPeriod) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const isSingleLkr = (currentComp.currencyMode === 'single') || (p.currencyMode === 'single') || (!currentComp.foreignCurrency && currentComp.baseCurrency === 'LKR') || (currentComp.foreignCurrency === 'LKR');
  const currLabel = isSingleLkr ? 'Rs.' : (currentComp.foreignCurrency || '£');
  const defaultBankCharges = isSingleLkr ? 0.00 : 50.00;
  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Edit Staff Cost Recharge Details</h3>
          <p class="text-[11px] text-slate-500">Invoice reference, bank processing charges, and company presentation.</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitStaffCostDetails(event)" class="space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Invoice Number</label>
            <input type="text" id="staffCostInvoiceNo" value="${escapeHtml(p.invoiceNo || (isSingleLkr ? `SBH-${p.monthCode || 'OCT26'}` : 'SBH007'))}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Invoice Date</label>
            <input type="text" id="staffCostDate" value="${escapeHtml(p.letterDate || p.date || '31.10.2026')}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank Processing Charges (${currLabel})</label>
            <input type="number" step="0.01" id="staffCostBankCharges" value="${p.bankCharges !== undefined ? p.bankCharges : defaultBankCharges}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Parent Group Entity</label>
            <input type="text" id="staffCostParentGroup" value="${escapeHtml(currentComp.parentGroup || '')}" placeholder="Leave blank if no parent group"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
        </div>

        <div class="pt-2 border-t border-slate-200">
          <h4 class="font-bold text-slate-800 mb-2">Beneficiary &amp; Banking Information (Recharge Settlement)</h4>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Beneficiary Name</label>
              <input type="text" id="staffCostDebitName" value="${escapeHtml(p.debitAccountName || currentComp.debitAccountName || 'Spillburg Holdings (Private) Limited')}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Bank Name</label>
              <input type="text" id="staffCostBankName" value="${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Bank Branch</label>
              <input type="text" id="staffCostBankBranch" value="${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Account Number</label>
              <input type="text" id="staffCostDebitAcc" value="${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
            </div>
          </div>
          <div class="mt-2.5">
            <label class="block font-semibold text-slate-700 mb-1">Bank Address</label>
            <textarea id="staffCostBankAddress" rows="2" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">${escapeHtml(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha, Colombo 08.')}</textarea>
          </div>
          <div class="pt-2">
            <label class="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 select-none">
              <input type="checkbox" id="staffCostSaveToCompany" checked class="rounded text-teal-600 focus:ring-teal-500">
              <span>Also save these bank details as company defaults for ${escapeHtml(currentComp.name || 'this company')}</span>
            </label>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Save Recharge Details
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitStaffCostDetails(e) {
  e.preventDefault();
  const payload = {
    id: activePayrollPeriod.id,
    invoiceNo: document.getElementById('staffCostInvoiceNo').value.trim(),
    letterDate: document.getElementById('staffCostDate').value.trim(),
    bankCharges: parseFloat(document.getElementById('staffCostBankCharges').value) || 0,
    debitAccountName: document.getElementById('staffCostDebitName') ? document.getElementById('staffCostDebitName').value.trim() : undefined,
    bankName: document.getElementById('staffCostBankName') ? document.getElementById('staffCostBankName').value.trim() : undefined,
    bankBranch: document.getElementById('staffCostBankBranch') ? document.getElementById('staffCostBankBranch').value.trim() : undefined,
    bankAddress: document.getElementById('staffCostBankAddress') ? document.getElementById('staffCostBankAddress').value.trim() : undefined,
    debitAccountNo: document.getElementById('staffCostDebitAcc') ? document.getElementById('staffCostDebitAcc').value.trim() : undefined
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating recharge details: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// 4. EPF Form C Edit Modal & Direct Overlay Sync
function handleEpfRowInputChange(rowIndex, changedField) {
  const nameEl = document.getElementById(`epf_c_name_${rowIndex}`);
  const totEl = document.getElementById(`epf_c_tot_${rowIndex}`);
  const erEl = document.getElementById(`epf_c_er_${rowIndex}`);
  const eeEl = document.getElementById(`epf_c_ee_${rowIndex}`);
  const earnEl = document.getElementById(`epf_c_earn_${rowIndex}`);

  if (changedField === 'name' && nameEl && nameEl.value) {
    nameEl.value = nameEl.value.toUpperCase();
  }

  // If user types Total Earnings on a row, auto-calculate 20%, 12%, 8%
  if (changedField === 'earn' && earnEl) {
    const rawEarn = earnEl.value.trim();
    if (rawEarn !== '') {
      const earnVal = parseFloat(rawEarn.replace(/,/g, '')) || 0;
      earnEl.value = formatMoney(earnVal, 2);
      if (totEl) totEl.value = formatMoney(earnVal * 0.20, 2);
      if (erEl) erEl.value = formatMoney(earnVal * 0.12, 2);
      if (eeEl) eeEl.value = formatMoney(earnVal * 0.08, 2);
    } else {
      if (totEl) totEl.value = '';
      if (erEl) erEl.value = '';
      if (eeEl) eeEl.value = '';
    }
  } else if ((changedField === 'er' || changedField === 'ee') && erEl && eeEl && totEl) {
    const erRaw = erEl.value.trim();
    const eeRaw = eeEl.value.trim();
    if (erRaw === '' && eeRaw === '') {
      totEl.value = '';
    } else {
      const erVal = parseFloat(erRaw.replace(/,/g, '')) || 0;
      const eeVal = parseFloat(eeRaw.replace(/,/g, '')) || 0;
      totEl.value = formatMoney(erVal + eeVal, 2);
    }
  }

  // Recompute column totals across all 35 rows
  let sumTot = 0, sumEr = 0, sumEe = 0;
  for (let i = 0; i < 35; i++) {
    const tVal = parseFloat((document.getElementById(`epf_c_tot_${i}`)?.value || '').replace(/,/g, '')) || 0;
    const rVal = parseFloat((document.getElementById(`epf_c_er_${i}`)?.value || '').replace(/,/g, '')) || 0;
    const eVal = parseFloat((document.getElementById(`epf_c_ee_${i}`)?.value || '').replace(/,/g, '')) || 0;
    sumTot += tVal;
    sumEr += rVal;
    sumEe += eVal;
  }

  const totalTotEl = document.getElementById('epf_c_total_tot');
  const totalErEl = document.getElementById('epf_c_total_er');
  const totalEeEl = document.getElementById('epf_c_total_ee');
  const contribEl = document.getElementById('epf_c_total_contrib');
  const surchEl = document.getElementById('epf_c_surcharges');
  const remitEl = document.getElementById('epf_c_total_remittance');

  if (totalTotEl) totalTotEl.value = sumTot > 0 ? formatMoney(sumTot, 2) : '';
  if (totalErEl) totalErEl.value = sumEr > 0 ? formatMoney(sumEr, 2) : '';
  if (totalEeEl) totalEeEl.value = sumEe > 0 ? formatMoney(sumEe, 2) : '';
  if (contribEl) contribEl.value = sumTot > 0 ? formatMoney(sumTot, 2) : '';
  if (remitEl) {
    const sVal = parseFloat((surchEl?.value || '').replace(/,/g, '')) || 0;
    remitEl.value = (sumTot + sVal) > 0 ? formatMoney(sumTot + sVal, 2) : '';
  }

  saveEpfOverlayEdits('row');
}

async function saveEpfOverlayEdits(changedTarget) {
  if (!activePayrollPeriod || !canEdit('payroll')) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const rate = Number(p.exchangeRate) || 440;
  const eligibleStaff = getEpfEligibleStaff(p, rate);

  const employerEl = document.getElementById('epf_c_employer');
  const regNoEl = document.getElementById('epf_c_reg_no');
  const monthEl = document.getElementById('epf_c_month_year');
  const contribEl = document.getElementById('epf_c_total_contrib');
  const surchEl = document.getElementById('epf_c_surcharges');
  const remitEl = document.getElementById('epf_c_total_remittance');
  const chequeEl = document.getElementById('epf_c_cheque_no');
  const bankEl = document.getElementById('epf_c_bank_branch');
  const totalTotEl = document.getElementById('epf_c_total_tot');
  const totalErEl = document.getElementById('epf_c_total_er');
  const totalEeEl = document.getElementById('epf_c_total_ee');
  const phoneEl = document.getElementById('epf_c_phone');
  const dateEl = document.getElementById('epf_c_date');

  // Recompute total remittance live only when surcharges or totalContrib changed
  if (changedTarget === 'surcharges' || changedTarget === 'totalContrib') {
    if (contribEl && surchEl && remitEl) {
      const cRaw = contribEl.value.trim();
      const sRaw = surchEl.value.trim();
      if (cRaw === '' && sRaw === '') {
        remitEl.value = '';
      } else {
        const cVal = parseFloat(cRaw.replace(/,/g, '')) || 0;
        const sVal = parseFloat(sRaw.replace(/,/g, '')) || 0;
        remitEl.value = formatMoney(cVal + sVal, 2);
      }
    }
  }

  // Collect row states: first eligibleStaff.length rows map to staff overrides; subsequent rows map to extra/director members
  const epfStaffOverrides = { ...(p.epfStaffOverrides || {}) };
  const epfExtraMembers = [];

  for (let i = 0; i < 35; i++) {
    const nameEl = document.getElementById(`epf_c_name_${i}`);
    const nicEl = document.getElementById(`epf_c_nic_${i}`);
    const memEl = document.getElementById(`epf_c_mem_${i}`);
    const totEl = document.getElementById(`epf_c_tot_${i}`);
    const erEl = document.getElementById(`epf_c_er_${i}`);
    const eeEl = document.getElementById(`epf_c_ee_${i}`);
    const earnEl = document.getElementById(`epf_c_earn_${i}`);
    if (!nameEl && !nicEl && !memEl && !totEl && !erEl && !eeEl && !earnEl) continue;

    const rowData = {
      name: nameEl ? nameEl.value.trim() : '',
      idNo: nicEl ? nicEl.value.trim() : '',
      memberNo: memEl ? memEl.value.trim() : '',
      epf20: totEl ? totEl.value.trim() : '',
      epf12: erEl ? erEl.value.trim() : '',
      epf8: eeEl ? eeEl.value.trim() : '',
      totalEarnings: earnEl ? earnEl.value.trim() : ''
    };

    if (i < eligibleStaff.length) {
      const emp = eligibleStaff[i];
      epfStaffOverrides[emp.id] = rowData;
    } else {
      const hasAny = rowData.name || rowData.idNo || rowData.memberNo || rowData.epf20 || rowData.epf12 || rowData.epf8 || rowData.totalEarnings;
      if (hasAny) {
        epfExtraMembers.push(rowData);
      }
    }
  }

  // Also sync any newly typed extra/director members on EPF Form C into ETF extra members if not already present
  const existingEtfExtras = Array.isArray(p.etfExtraMembers)
    ? [...p.etfExtraMembers]
    : (Array.isArray(currentComp.etfExtraMembers) ? [...currentComp.etfExtraMembers] : []);

  epfExtraMembers.forEach(m => {
    if (!m.name) return;
    const matchIdx = existingEtfExtras.findIndex(x =>
      (x.name && x.name.toUpperCase() === m.name.toUpperCase()) ||
      (x.memberNo && m.memberNo && x.memberNo === m.memberNo)
    );
    const earnVal = parseFloat(String(m.totalEarnings || '').replace(/,/g, '')) || 0;
    const etf3Val = earnVal * 0.03;
    const rsNum = Math.floor(etf3Val);
    const ctsNum = Math.round((etf3Val - rsNum) * 100);
    if (matchIdx === -1 && earnVal > 0) {
      existingEtfExtras.push({
        name: m.name.toUpperCase(),
        nic: m.idNo || '',
        memberNo: m.memberNo || '',
        rs: formatMoney(rsNum, 0),
        cts: String(ctsNum).padStart(2, '0')
      });
    }
  });

  const epfHeaderOverrides = {
    ...(p.epfHeaderOverrides || {}),
    monthYear: monthEl ? monthEl.value : undefined,
    totalContrib: contribEl ? contribEl.value : undefined,
    totalRemittance: remitEl ? remitEl.value : undefined,
    totalTot: totalTotEl ? totalTotEl.value : undefined,
    totalEr: totalErEl ? totalErEl.value : undefined,
    totalEe: totalEeEl ? totalEeEl.value : undefined,
    phone: phoneEl ? phoneEl.value : undefined,
    date: dateEl ? dateEl.value : undefined
  };

  const payload = {
    id: p.id,
    epfStaffOverrides,
    epfExtraMembers,
    etfExtraMembers: existingEtfExtras,
    epfHeaderOverrides
  };
  if (employerEl) payload.epfEmployerCustom = employerEl.value;
  if (regNoEl) payload.epfRegNo = regNoEl.value.trim();
  if (chequeEl) payload.epfChequeNo = chequeEl.value.trim();
  if (surchEl) payload.epfSurcharges = surchEl.value.trim();
  if (bankEl) payload.epfBankBranchCustom = bankEl.value;
  if (phoneEl) payload.phone = phoneEl.value.trim();
  if (dateEl) payload.letterDate = dateEl.value.trim();

  // Update in-memory period and company immediately so printing right away uses latest state
  Object.assign(p, payload);
  if (currentComp) {
    currentComp.epfExtraMembers = epfExtraMembers;
    currentComp.etfExtraMembers = existingEtfExtras;
    if (payload.epfRegNo !== undefined) currentComp.epfRegNo = payload.epfRegNo;
    if (payload.phone !== undefined) currentComp.phone = payload.phone;
  }

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const data = await res.json();
      if (data.period) activePayrollPeriod = data.period;
    }
  } catch (err) {
    console.error('Error auto-saving EPF overlay edits:', err);
  }
}

function handleEtfRowInputChange(rowIndex, changedField) {
  const nameEl = document.getElementById(`etf_r4_name_${rowIndex}`);
  const rsEl = document.getElementById(`etf_r4_rs_${rowIndex}`);
  const ctsEl = document.getElementById(`etf_r4_cts_${rowIndex}`);

  if (changedField === 'name' && nameEl && nameEl.value) {
    nameEl.value = nameEl.value.toUpperCase();
  }
  if (changedField === 'rs' && rsEl) {
    const rawRs = rsEl.value.trim();
    if (rawRs !== '') {
      const rsVal = parseFloat(rawRs.replace(/,/g, '')) || 0;
      const wholeRs = Math.floor(rsVal);
      const fracCts = Math.round((rsVal - wholeRs) * 100);
      rsEl.value = formatMoney(wholeRs, 0);
      if (ctsEl && (ctsEl.value.trim() === '' || fracCts > 0)) {
        ctsEl.value = String(fracCts).padStart(2, '0');
      }
    } else if (ctsEl) {
      ctsEl.value = '';
    }
  }

  let sumEtf = 0;
  let activeCount = 0;
  for (let r = 0; r < 15; r++) {
    const nVal = (document.getElementById(`etf_r4_name_${r}`)?.value || '').trim();
    const nicVal = (document.getElementById(`etf_r4_nic_${r}`)?.value || '').trim();
    const memVal = (document.getElementById(`etf_r4_mem_${r}`)?.value || '').trim();
    const rsStr = (document.getElementById(`etf_r4_rs_${r}`)?.value || '').trim();
    const ctsStr = (document.getElementById(`etf_r4_cts_${r}`)?.value || '').trim();
    if (nVal || nicVal || memVal || rsStr || ctsStr) activeCount++;
    const rNum = parseFloat(rsStr.replace(/,/g, '')) || 0;
    const cNum = (parseFloat(ctsStr.replace(/,/g, '')) || 0) / 100;
    sumEtf += rNum + cNum;
  }

  const totalRs = Math.floor(sumEtf);
  const totalCts = Math.round((sumEtf - totalRs) * 100);

  const empCountEl = document.getElementById('etf_r4_emp_count');
  const totRsEl = document.getElementById('etf_r4_tot_rs');
  const totCtsEl = document.getElementById('etf_r4_tot_cts');
  const contribEl = document.getElementById('etf_r4_contrib');
  const surchEl = document.getElementById('etf_r4_surcharge');
  const chargesEl = document.getElementById('etf_r4_charges');
  const totalEl = document.getElementById('etf_r4_total');

  if (empCountEl) empCountEl.value = activeCount > 0 ? String(activeCount) : '';
  if (totRsEl) totRsEl.value = sumEtf > 0 ? formatMoney(totalRs, 0) : '';
  if (totCtsEl) totCtsEl.value = sumEtf > 0 ? String(totalCts).padStart(2, '0') : '';
  if (contribEl) contribEl.value = sumEtf > 0 ? formatMoney(sumEtf, 2) : '';
  if (totalEl) {
    const sVal = parseFloat((surchEl?.value || '').replace(/,/g, '')) || 0;
    const bVal = parseFloat((chargesEl?.value || '').replace(/,/g, '')) || 0;
    totalEl.value = (sumEtf + sVal + bVal) > 0 ? formatMoney(sumEtf + sVal + bVal, 2) : '';
  }

  saveEtfOverlayEdits('row');
}

async function saveEtfOverlayEdits(changedTarget) {
  if (!activePayrollPeriod || !canEdit('payroll')) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const rate = Number(p.exchangeRate) || 440;
  const eligibleStaff = getEtfEligibleStaff(p, rate);

  const empEl = document.getElementById('etf_r4_employer');
  const regNoEl = document.getElementById('etf_r4_emp_no');
  const monthEl = document.getElementById('etf_r4_month_year');
  const empCountEl = document.getElementById('etf_r4_emp_count');
  const contribEl = document.getElementById('etf_r4_contrib');
  const surchEl = document.getElementById('etf_r4_surcharge');
  const chargesEl = document.getElementById('etf_r4_charges');
  const totalEl = document.getElementById('etf_r4_total');
  const chequeEl = document.getElementById('etf_r4_cheque');
  const bankEl = document.getElementById('etf_r4_bank_branch');
  const totRsEl = document.getElementById('etf_r4_tot_rs');
  const totCtsEl = document.getElementById('etf_r4_tot_cts');
  const clarifEl = document.getElementById('etf_r4_clarification');
  const phoneEl = document.getElementById('etf_r4_phone');
  const emailEl = document.getElementById('etf_r4_email');
  const dateEl = document.getElementById('etf_r4_date');

  // Recompute total remittance live only when surcharge, charges, or contrib changed
  if (changedTarget === 'surcharge' || changedTarget === 'charges' || changedTarget === 'contrib') {
    if (contribEl && totalEl) {
      const cRaw = contribEl.value.trim();
      const sRaw = (surchEl?.value || '').trim();
      const bRaw = (chargesEl?.value || '').trim();
      if (cRaw === '' && sRaw === '' && bRaw === '') {
        totalEl.value = '';
      } else {
        const cVal = parseFloat(cRaw.replace(/,/g, '')) || 0;
        const sVal = parseFloat(sRaw.replace(/,/g, '')) || 0;
        const bVal = parseFloat(bRaw.replace(/,/g, '')) || 0;
        totalEl.value = formatMoney(cVal + sVal + bVal, 2);
      }
    }
  }

  const etfStaffOverrides = { ...(p.etfStaffOverrides || {}) };
  const etfExtraMembers = [];

  for (let r = 0; r < 15; r++) {
    const nameEl = document.getElementById(`etf_r4_name_${r}`);
    const nicEl = document.getElementById(`etf_r4_nic_${r}`);
    const memEl = document.getElementById(`etf_r4_mem_${r}`);
    const rsEl = document.getElementById(`etf_r4_rs_${r}`);
    const ctsEl = document.getElementById(`etf_r4_cts_${r}`);
    if (!nameEl && !nicEl && !memEl && !rsEl && !ctsEl) continue;

    const rowData = {
      name: nameEl ? nameEl.value.trim() : '',
      nic: nicEl ? nicEl.value.trim() : '',
      memberNo: memEl ? memEl.value.trim() : '',
      rs: rsEl ? rsEl.value.trim() : '',
      cts: ctsEl ? ctsEl.value.trim() : ''
    };

    if (r < eligibleStaff.length) {
      const emp = eligibleStaff[r];
      etfStaffOverrides[emp.id] = rowData;
    } else {
      const hasAny = rowData.name || rowData.nic || rowData.memberNo || rowData.rs || rowData.cts;
      if (hasAny) {
        etfExtraMembers.push(rowData);
      }
    }
  }

  const etfHeaderOverrides = {
    ...(p.etfHeaderOverrides || {}),
    monthYear: monthEl ? monthEl.value : undefined,
    empCount: empCountEl ? empCountEl.value : undefined,
    contrib: contribEl ? contribEl.value : undefined,
    total: totalEl ? totalEl.value : undefined,
    totRs: totRsEl ? totRsEl.value : undefined,
    totCts: totCtsEl ? totCtsEl.value : undefined,
    phone: phoneEl ? phoneEl.value : undefined,
    email: emailEl ? emailEl.value : undefined,
    date: dateEl ? dateEl.value : undefined
  };

  const payload = {
    id: p.id,
    etfStaffOverrides,
    etfExtraMembers,
    etfHeaderOverrides
  };
  if (empEl) payload.etfEmployerCustom = empEl.value;
  if (regNoEl) payload.etfRegNo = regNoEl.value.trim();
  if (chequeEl) payload.etfChequeNo = chequeEl.value.trim();
  if (surchEl) payload.etfSurcharge = surchEl.value.trim();
  if (chargesEl) payload.etfBankCharges = chargesEl.value.trim();
  if (bankEl) payload.etfBankBranchCustom = bankEl.value;
  if (clarifEl) payload.etfClarification = clarifEl.value;
  if (phoneEl) payload.phone = phoneEl.value.trim();
  if (emailEl) payload.email = emailEl.value.trim();
  if (dateEl) payload.letterDate = dateEl.value.trim();

  // Update in-memory period and company immediately
  Object.assign(p, payload);
  if (currentComp) {
    currentComp.etfExtraMembers = etfExtraMembers;
    if (payload.etfRegNo !== undefined) currentComp.etfRegNo = payload.etfRegNo;
    if (payload.phone !== undefined) currentComp.phone = payload.phone;
    if (payload.email !== undefined) currentComp.email = payload.email;
  }

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const data = await res.json();
      if (data.period) activePayrollPeriod = data.period;
    }
  } catch (err) {
    console.error('Error auto-saving ETF overlay edits:', err);
  }
}

function openEditEpfModal() {
  if (!activePayrollPeriod) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const epfRegNo = document.getElementById('epf_c_reg_no')?.value ?? getCompanyStatutoryDefault(currentComp, p, 'epfRegNo');
  const epfChequeNo = document.getElementById('epf_c_cheque_no')?.value ?? (p.epfChequeNo || 'DIRECT DEBIT / SLIPS');
  const epfSurcharges = document.getElementById('epf_c_surcharges')?.value ?? (p.epfSurcharges || '0.00');
  const bankName = p.bankName || currentComp.bankName || 'Nations Trust Bank PLC';
  const bankBranch = p.bankBranch || currentComp.bankBranch || 'Borella Branch';
  const epfBankBranch = document.getElementById('epf_c_bank_branch')?.value ?? (p.epfBankBranchCustom || `${bankName}\n${bankBranch}`);
  const phone = document.getElementById('epf_c_phone')?.value ?? (p.phone || currentComp.phone || '+94 11 233 6116');
  const letterDate = document.getElementById('epf_c_date')?.value ?? (p.letterDate || p.date || '31.10.2026');

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Edit EPF Form C Return Details</h3>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-teal-50 text-teal-700 border border-teal-200">${escapeHtml(currentComp.code || currentComp.name || 'Company')}</span>
          </div>
          <p class="text-[11px] text-slate-500">Configure Central Bank EPF registration number (saved uniquely for <b>${escapeHtml(currentComp.name || 'this company')}</b>) and period remittance parameters.</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitEpfDetails(event)" class="space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer EPF Reg. No. (${escapeHtml(currentComp.code || 'Company')}) *</label>
            <input type="text" id="epfRegNoInput" value="${escapeHtml(epfRegNo)}" required placeholder="e.g. 8483/C"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono font-bold">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Cheque / Payment Ref. *</label>
            <input type="text" id="epfChequeNoInput" value="${escapeHtml(epfChequeNo)}" required placeholder="e.g. DIRECT DEBIT / SLIPS"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Surcharges (Rs.)</label>
            <input type="text" id="epfSurchargesInput" value="${escapeHtml(epfSurcharges)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Declaration Date</label>
            <input type="text" id="epfDateInput" value="${escapeHtml(letterDate)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer Telephone No.</label>
            <input type="text" id="epfPhoneInput" value="${escapeHtml(phone)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank &amp; Branch (2 Lines)</label>
            <textarea id="epfBankBranchInput" rows="2"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">${escapeHtml(epfBankBranch)}</textarea>
          </div>
          <div class="md:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Employer Name &amp; Address (M-13 Postage Box)</label>
            <textarea id="epfEmployerInput" rows="3"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-bold">${escapeHtml(document.getElementById('epf_c_employer')?.value || p.epfEmployerCustom || [(currentComp.name || '').toUpperCase(), currentComp.addressLine1 || currentComp.address || '', currentComp.addressLine2 || ''].filter(Boolean).join('\n'))}</textarea>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Save EPF Details
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEpfDetails(e) {
  e.preventDefault();
  const payload = {
    id: activePayrollPeriod.id,
    epfRegNo: document.getElementById('epfRegNoInput').value.trim(),
    epfChequeNo: document.getElementById('epfChequeNoInput').value.trim(),
    epfSurcharges: document.getElementById('epfSurchargesInput').value.trim() || '0.00',
    letterDate: document.getElementById('epfDateInput').value.trim(),
    phone: document.getElementById('epfPhoneInput').value.trim(),
    epfBankBranchCustom: document.getElementById('epfBankBranchInput').value.trim(),
    epfEmployerCustom: document.getElementById('epfEmployerInput') ? document.getElementById('epfEmployerInput').value.trim() : undefined
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating EPF details: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// 5. ETF Form R4 Edit Modal
function openEditEtfModal() {
  if (!activePayrollPeriod) return;
  const p = activePayrollPeriod;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || {};
  const etfRegNo = document.getElementById('etf_r4_emp_no')?.value ?? getCompanyStatutoryDefault(currentComp, p, 'etfRegNo');
  const etfChequeNo = document.getElementById('etf_r4_cheque')?.value ?? (p.etfChequeNo || 'DIRECT DEBIT / SLIPS');
  const etfSurcharge = document.getElementById('etf_r4_surcharge')?.value ?? (p.etfSurcharge || '0.00');
  const etfBankCharges = document.getElementById('etf_r4_charges')?.value ?? (p.etfBankCharges || '0.00');
  const bankName = p.bankName || currentComp.bankName || 'Nations Trust Bank PLC';
  const bankBranch = p.bankBranch || currentComp.bankBranch || 'Borella Branch';
  const etfBankBranch = document.getElementById('etf_r4_bank_branch')?.value ?? (p.etfBankBranchCustom || `${bankName}\n${bankBranch}`);
  const etfClarification = document.getElementById('etf_r4_clarification')?.value ?? (p.etfClarification || '');
  const phone = document.getElementById('etf_r4_phone')?.value ?? (p.phone || currentComp.phone || '+94 11 233 6116');
  const email = document.getElementById('etf_r4_email')?.value ?? (p.email || currentComp.email || 'info@spillburg.com');
  const letterDate = document.getElementById('etf_r4_date')?.value ?? (p.letterDate || p.date || '31.10.2026');

  const c = document.getElementById('modalContent');
  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Edit ETF Form R-4 Return Details</h3>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200">${escapeHtml(currentComp.code || currentComp.name || 'Company')}</span>
          </div>
          <p class="text-[11px] text-slate-500">Configure Trust Fund Board registration number (saved uniquely for <b>${escapeHtml(currentComp.name || 'this company')}</b>) and remittance parameters.</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitEtfDetails(event)" class="space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer ETF Reg. No. (${escapeHtml(currentComp.code || 'Company')}) *</label>
            <input type="text" id="etfRegNoInput" value="${escapeHtml(etfRegNo)}" required placeholder="e.g. ETF-66291"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono font-bold">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Cheque / Payment Ref. *</label>
            <input type="text" id="etfChequeNoInput" value="${escapeHtml(etfChequeNo)}" required placeholder="e.g. DIRECT DEBIT / SLIPS"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Surcharge (Rs.)</label>
            <input type="text" id="etfSurchargeInput" value="${escapeHtml(etfSurcharge)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank Charges (Rs.)</label>
            <input type="text" id="etfBankChargesInput" value="${escapeHtml(etfBankCharges)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer Telephone</label>
            <input type="text" id="etfPhoneInput" value="${escapeHtml(phone)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Employer Email</label>
            <input type="email" id="etfEmailInput" value="${escapeHtml(email)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Declaration Date</label>
            <input type="text" id="etfDateInput" value="${escapeHtml(letterDate)}"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank &amp; Branch (2 Lines)</label>
            <textarea id="etfBankBranchInput" rows="2"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">${escapeHtml(etfBankBranch)}</textarea>
          </div>
          <div class="md:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Clarification (If Any)</label>
            <textarea id="etfClarificationInput" rows="2" placeholder="Optional clarification notes for Form R-4"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">${escapeHtml(etfClarification)}</textarea>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Save ETF Details
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEtfDetails(e) {
  e.preventDefault();
  const payload = {
    id: activePayrollPeriod.id,
    etfRegNo: document.getElementById('etfRegNoInput').value.trim(),
    etfChequeNo: document.getElementById('etfChequeNoInput').value.trim(),
    etfSurcharge: document.getElementById('etfSurchargeInput').value.trim() || '0.00',
    etfBankCharges: document.getElementById('etfBankChargesInput').value.trim() || '0.00',
    phone: document.getElementById('etfPhoneInput').value.trim(),
    email: document.getElementById('etfEmailInput').value.trim(),
    letterDate: document.getElementById('etfDateInput').value.trim(),
    etfBankBranchCustom: document.getElementById('etfBankBranchInput').value.trim(),
    etfClarification: document.getElementById('etfClarificationInput').value.trim()
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating ETF details: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// ---------------- PERIOD MANAGEMENT MODALS & WORKFLOWS ----------------

// 1. Manage Periods Directory Modal
function openManagePeriodsModal(targetCompanyId) {
  const compId = targetCompanyId || selectedPayrollCompanyId || activePayrollPeriod?.companyId || 'comp_apadmi';
  const comp = (payrollData?.companies || []).find(c => c.id === compId) || payrollData?.companies?.[0] || { name: 'Managed Company', code: 'CO' };
  const allCompanies = payrollData?.companies || [];
  const compPeriods = (payrollData?.periods || []).filter(p => p.companyId === comp.id);
  const curPeriodId = activePayrollPeriod ? activePayrollPeriod.id : null;
  const c = document.getElementById('modalContent');

  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">Manage Payroll Cycles &amp; Periods</h3>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-teal-50 text-teal-700 border border-teal-200">${escapeHtml(comp.code || 'CO')}</span>
          </div>
          <p class="text-[11px] text-slate-500">${escapeHtml(comp.name)} &bull; ${compPeriods.length} processed cycle${compPeriods.length === 1 ? '' : 's'}</p>
        </div>
        <div class="flex items-center gap-2">
          ${canEdit('payroll') ? `
            <button onclick="openNewPeriodModal('${comp.id}')" class="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>New Period</span>
            </button>
          ` : ''}
          <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- Company Switcher Tabs if Multiple Companies -->
      ${allCompanies.length > 1 ? `
        <div class="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          ${allCompanies.map(cp => {
    const isCur = cp.id === comp.id;
    const count = (payrollData?.periods || []).filter(p => p.companyId === cp.id).length;
    return `
              <button onclick="openManagePeriodsModal('${cp.id}')"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap flex items-center gap-1.5 ${isCur ? 'bg-white text-teal-800 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'}">
                <span>${escapeHtml(cp.name)}</span>
                <span class="px-1.5 py-0.2 rounded-full text-[10px] ${isCur ? 'bg-teal-100 text-teal-800' : 'bg-slate-200 text-slate-600'}">${count}</span>
              </button>
            `;
  }).join('')}
        </div>
      ` : ''}

      <!-- Periods List -->
      ${compPeriods.length === 0 ? `
        <div class="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-3">
          <p class="text-slate-500">No payroll periods currently recorded for ${escapeHtml(comp.name)}.</p>
          ${canEdit('payroll') ? `
            <button onclick="openNewPeriodModal('${comp.id}')" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Create Initial Period</span>
            </button>
          ` : ''}
        </div>
      ` : `
        <div class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          ${[...compPeriods].sort((a, b) => {
    const valA = parsePeriodDateValue(a);
    const valB = parsePeriodDateValue(b);
    if (valA !== valB) return valB - valA;
    return compPeriods.indexOf(b) - compPeriods.indexOf(a);
  }).map(per => {
    const isCur = per.id === curPeriodId;
    const status = per.status || 'Draft';
    const statusClass =
      status === 'Finalized' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
        status === 'Approved' ? 'bg-indigo-50 text-indigo-800 border-indigo-200' :
          status === 'Under Review' ? 'bg-blue-50 text-blue-800 border-blue-200' :
            status === 'Paid' ? 'bg-teal-50 text-teal-800 border-teal-200' :
              'bg-amber-50 text-amber-800 border-amber-200';

    return `
              <div class="p-3.5 rounded-xl border ${isCur ? 'border-teal-500 bg-teal-50/30 ring-1 ring-teal-500/20' : 'border-slate-200 bg-white hover:border-slate-300'} transition flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
                <!-- Left Details -->
                <div class="space-y-1.5">
                  <div class="flex items-center flex-wrap gap-2">
                    <span class="font-display font-bold text-slate-900 text-sm">${escapeHtml(per.month)}</span>
                    <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">${escapeHtml(per.monthCode || 'Period')}</span>
                    <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">${escapeHtml(per.yearPeriod || '2026-2027')}</span>
                    ${isCur ? `
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-600 text-white shadow-2xs flex items-center gap-1">
                        <i data-lucide="check-circle-2" class="w-3 h-3"></i> Active Default
                      </span>
                    ` : ''}
                  </div>

                  <div class="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>Staff: <b class="text-slate-800">${per.employeeCount || 0} members</b></span>
                    <span>&bull;</span>
                    <span>Rate: <b class="text-slate-800">1 GBP = Rs ${formatMoney(per.exchangeRate || 440, 2)}</b></span>
                    <span>&bull;</span>
                    <span>Net Bank Payout: <b class="text-emerald-700 font-bold">Rs ${formatMoney(per.totalNetRemittance || 0, 2)}</b></span>
                    <span>&bull;</span>
                    <span>Letter Date: <b class="text-slate-700">${escapeHtml(per.letterDate || 'N/A')}</b></span>
                  </div>
                </div>

                <!-- Right Controls & Actions -->
                <div class="flex items-center flex-wrap gap-2 self-end md:self-center shrink-0">
                  <!-- Quick Status Dropdown / Badge -->
                  ${canEdit('payroll') ? `
                    <select onchange="handleQuickPeriodStatusChange('${per.id}', this.value)"
                      class="px-2.5 py-1.5 rounded-lg text-xs font-bold border ${statusClass} cursor-pointer focus:outline-none">
                      <option value="Draft" ${status === 'Draft' ? 'selected' : ''}>Draft</option>
                      <option value="Under Review" ${status === 'Under Review' ? 'selected' : ''}>Under Review</option>
                      <option value="Approved" ${status === 'Approved' ? 'selected' : ''}>Approved</option>
                      <option value="Finalized" ${status === 'Finalized' ? 'selected' : ''}>Finalized</option>
                      <option value="Paid" ${status === 'Paid' ? 'selected' : ''}>Paid</option>
                    </select>
                  ` : `
                    <span class="px-2.5 py-1.5 rounded-lg text-xs font-bold border ${statusClass}">${escapeHtml(status)}</span>
                  `}

                  <!-- Switch To Button -->
                  <button onclick="handlePayrollPeriodChange('${per.id}'); closeModal();"
                    class="px-3 py-1.5 ${isCur ? 'bg-teal-700 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'} rounded-lg text-xs font-semibold transition">
                    ${isCur ? 'Currently Open' : 'Open Sheet'}
                  </button>

                  <!-- Set As Default (if not already current) -->
                  ${!isCur && canEdit('payroll') ? `
                    <button onclick="setPayrollPeriodAsDefault('${per.id}')" title="Set as primary default period"
                      class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition">
                      Set Default
                    </button>
                  ` : ''}

                  <!-- Edit Settings Button -->
                  ${canEdit('payroll') ? `
                    <button onclick="openEditPeriodModal('${per.id}')" title="Edit Period Configuration & Signatories"
                      class="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition">
                      <i data-lucide="settings-2" class="w-3.5 h-3.5"></i>
                    </button>
                    <button onclick="openNewPeriodModal('${comp.id}', '${per.id}')" title="Duplicate / Clone this Period"
                      class="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition">
                      <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : ''}

                  <!-- Delete Button -->
                  ${canEdit('payroll') && compPeriods.length > 1 ? `
                    <button onclick="deletePayrollPeriod('${per.id}', '${escapeHtml(per.month)}')" title="Delete Period"
                      class="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
            `;
  }).join('')}
        </div>
      `}

      <!-- Modal Footer -->
      <div class="pt-3 flex items-center justify-between border-t border-slate-100">
        <div class="text-[11px] text-slate-400">
          Total Cycles: <b class="text-slate-700">${compPeriods.length}</b> for ${escapeHtml(comp.name)}
        </div>
        <div class="flex items-center gap-2">
          ${canEdit('payroll') ? `
            <button onclick="openNewPeriodModal('${comp.id}')" class="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Add Period</span>
            </button>
          ` : ''}
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Close</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

// 2. Edit Period Modal
function openEditPeriodModal(periodId) {
  if (!canEdit('payroll')) {
    alert('You have read-only access to Corporate Payroll.');
    return;
  }
  const per = (payrollData?.periods || []).find(p => p.id === periodId) || activePayrollPeriod;
  if (!per) return;
  const comp = (payrollData?.companies || []).find(c => c.id === per.companyId) || { name: 'Company' };
  const c = document.getElementById('modalContent');

  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Edit Payroll Period Details</h3>
          <p class="text-[11px] text-slate-500">${escapeHtml(per.month)} &bull; ${escapeHtml(comp.name)}</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitEditPeriod(event, '${per.id}')" class="space-y-3.5">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Period Month &amp; Year *</label>
            <input type="text" id="editPeriodMonth" value="${escapeHtml(per.month || '')}" required
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Month Code *</label>
            <input type="text" id="editPeriodMonthCode" value="${escapeHtml(per.monthCode || 'Period')}" required
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono uppercase text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Exchange Rate (1 GBP in LKR) *</label>
            <input type="number" id="editPeriodRate" step="0.01" min="1" value="${per.exchangeRate || 440.0}" required
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Financial Year Period</label>
            <input type="text" id="editPeriodYearPeriod" value="${escapeHtml(per.yearPeriod || '2026-2027')}" required
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Cycle Status *</label>
            <select id="editPeriodStatus" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
              <option value="Draft" ${per.status === 'Draft' ? 'selected' : ''}>Draft</option>
              <option value="Under Review" ${per.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
              <option value="Approved" ${per.status === 'Approved' ? 'selected' : ''}>Approved</option>
              <option value="Finalized" ${per.status === 'Finalized' ? 'selected' : ''}>Finalized</option>
              <option value="Paid" ${per.status === 'Paid' ? 'selected' : ''}>Paid</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Remittance Letter Date</label>
            <input type="text" id="editPeriodLetterDate" value="${escapeHtml(per.letterDate || '30.09.2026')}" required
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Decimal / Rounding Mode</label>
            <select id="editPeriodIncludeDecimals" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-teal-500">
              <option value="false" ${!isPayrollDecimalsEnabled(per, comp) ? 'selected' : ''}>No Decimals (Rounded Whole Numbers)</option>
              <option value="true" ${isPayrollDecimalsEnabled(per, comp) ? 'selected' : ''}>Include Decimals (.00 Cents / Pence)</option>
            </select>
          </div>
        </div>

        <!-- Bank Letter & Signatory Overrides -->
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div class="font-bold text-slate-800 flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <i data-lucide="landmark" class="w-3.5 h-3.5 text-teal-600"></i>
              <span>Period Bank Remittance Details &amp; Signatories</span>
            </span>
            <span class="text-[10px] text-slate-400 font-normal">Overrides company defaults for this period</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Bank Name</label>
              <input type="text" id="editPeriodBankName" value="${escapeHtml(per.bankName || comp.bankName || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Bank Branch</label>
              <input type="text" id="editPeriodBankBranch" value="${escapeHtml(per.bankBranch || comp.bankBranch || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Branch Address</label>
              <textarea id="editPeriodBankAddress" rows="2" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">${escapeHtml(per.bankAddress || comp.bankAddress || '')}</textarea>
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Number</label>
              <input type="text" id="editPeriodDebitAcctNo" value="${escapeHtml(per.debitAccountNo || comp.debitAccountNo || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Debit Account Entity Name</label>
              <input type="text" id="editPeriodDebitAcctName" value="${escapeHtml(per.debitAccountName || comp.debitAccountName || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Authorized Signatory</label>
              <input type="text" id="editPeriodSignatory" value="${escapeHtml(per.authorizedSignatory || comp.authorizedSignatory || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
            </div>
            <div>
              <label class="block text-[11px] font-medium text-slate-600 mb-1">Prepared / Checked By</label>
              <input type="text" id="editPeriodCheckedBy" value="${escapeHtml(per.checkedBy || comp.checkedBy || '')}" class="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs">
            </div>
          </div>
        </div>

        <div class="pt-2">
          <label class="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
            <input type="checkbox" id="editPeriodSetActive" ${activePayrollPeriod?.id === per.id ? 'checked' : ''} class="rounded text-teal-600 focus:ring-teal-500">
            <span>Set as Current Active Period</span>
          </label>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold transition">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-white bg-teal-600 hover:bg-teal-700 font-semibold transition shadow-sm">Save Period Changes</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEditPeriod(e, periodId) {
  e.preventDefault();
  const payload = {
    id: periodId,
    month: document.getElementById('editPeriodMonth').value.trim(),
    monthCode: document.getElementById('editPeriodMonthCode').value.trim().toUpperCase(),
    exchangeRate: parseFloat(document.getElementById('editPeriodRate').value),
    yearPeriod: document.getElementById('editPeriodYearPeriod').value.trim(),
    status: document.getElementById('editPeriodStatus').value,
    letterDate: document.getElementById('editPeriodLetterDate').value.trim(),
    includeDecimals: document.getElementById('editPeriodIncludeDecimals') ? document.getElementById('editPeriodIncludeDecimals').value === 'true' : isPayrollDecimalsEnabled(),
    bankName: document.getElementById('editPeriodBankName').value.trim(),
    bankBranch: document.getElementById('editPeriodBankBranch').value.trim(),
    bankAddress: document.getElementById('editPeriodBankAddress').value.trim(),
    debitAccountNo: document.getElementById('editPeriodDebitAcctNo').value.trim(),
    debitAccountName: document.getElementById('editPeriodDebitAcctName').value.trim(),
    authorizedSignatory: document.getElementById('editPeriodSignatory').value.trim(),
    checkedBy: document.getElementById('editPeriodCheckedBy').value.trim(),
    setActive: document.getElementById('editPeriodSetActive').checked
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await refreshPayrollData();
      if (payload.setActive) {
        await handlePayrollPeriodChange(periodId);
      }
      alert(`Period "${payload.month}" updated successfully.`);
    } else {
      alert(data.error || 'Failed to update period');
    }
  } catch (err) {
    alert('Network error updating period: ' + err.message);
  }
}

// 3. New Period Modal (Enhanced with Staff Clone & Settings)
function openNewPeriodModal(targetCompanyId, cloneFromId) {
  if (!canEdit('payroll')) {
    alert('You have read-only access to Corporate Payroll.');
    return;
  }
  const compId = targetCompanyId || selectedPayrollCompanyId || activePayrollPeriod?.companyId || 'comp_apadmi';
  const comp = (payrollData?.companies || []).find(c => c.id === compId) || { name: 'Managed Company', code: 'CO' };
  const compPeriods = (payrollData?.periods || []).filter(p => p.companyId === compId);
  const c = document.getElementById('modalContent');

  // Suggest next month
  let defaultMonth = "October 2026";
  let defaultMonthCode = "Oct-26";
  if (compPeriods.length > 0) {
    const lastP = compPeriods[compPeriods.length - 1];
    if (lastP.month.toLowerCase().includes("september")) {
      defaultMonth = "October 2026";
      defaultMonthCode = "Oct-26";
    } else if (lastP.month.toLowerCase().includes("october")) {
      defaultMonth = "November 2026";
      defaultMonthCode = "Nov-26";
    }
  }

  const curRate = activePayrollPeriod ? activePayrollPeriod.exchangeRate : 440.0;
  const preferredCloneId = cloneFromId || (activePayrollPeriod && activePayrollPeriod.companyId === compId ? activePayrollPeriod.id : (getLatestCreatedPayrollPeriod(compPeriods)?.id || null));

  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">Create New Payroll Period</h3>
          <p class="text-[11px] text-slate-500">For <b>${escapeHtml(comp.name)}</b> (${escapeHtml(comp.code || 'CO')})</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitNewPeriod(event, '${compId}')" class="space-y-3.5">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Month &amp; Year *</label>
            <input type="text" id="newPeriodMonth" value="${defaultMonth}" required
              placeholder="e.g. October 2026"
              class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Month Code *</label>
            <input type="text" id="newPeriodMonthCode" value="${defaultMonthCode}" required
              placeholder="e.g. Oct-26"
              class="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono uppercase">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Exchange Rate (1 GBP in LKR) *</label>
            <input type="number" id="newPeriodRate" step="0.01" min="1" value="${curRate}" required
              class="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Financial Year Period</label>
            <input type="text" id="newPeriodYearPeriod" value="${escapeHtml(comp.payrollYearPeriod || '2026-2027')}" required
              class="w-full px-3 py-2 border border-slate-200 rounded-xl">
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Remittance Letter Date</label>
            <input type="text" id="newPeriodLetterDate" value="31.10.2026" required
              class="w-full px-3 py-2 border border-slate-200 rounded-xl">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Initial Status</label>
            <select id="newPeriodStatus" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold">
              <option value="Draft" selected>Draft</option>
              <option value="Under Review">Under Review</option>
              <option value="Approved">Approved</option>
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Decimal / Rounding Mode</label>
            <select id="newPeriodIncludeDecimals" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold">
              <option value="false" ${!isPayrollDecimalsEnabled(activePayrollPeriod, comp) ? 'selected' : ''}>No Decimals (Rounded)</option>
              <option value="true" ${isPayrollDecimalsEnabled(activePayrollPeriod, comp) ? 'selected' : ''}>Include Decimals (.00)</option>
            </select>
          </div>
        </div>

        <!-- Clone Roster Option -->
        <div class="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 space-y-2">
          <div class="font-bold flex items-center gap-1.5 text-teal-800">
            <i data-lucide="copy" class="w-3.5 h-3.5 text-teal-600"></i>
            <span>Staff Roster Pre-population</span>
          </div>
          <div>
            <label class="block text-[11px] font-medium text-teal-800 mb-1">Copy staff roster &amp; banking records from:</label>
            <select id="newPeriodCloneSelect" class="w-full p-2 bg-white border border-teal-300 rounded-lg text-xs font-semibold text-slate-800">
              <option value="">-- Start with Blank Sheet (No staff) --</option>
              ${compPeriods.map(p => `
                <option value="${p.id}" ${p.id === preferredCloneId ? 'selected' : ''}>
                  ${escapeHtml(p.month)} (${p.employeeCount || 0} Staff members)
                </option>
              `).join('')}
            </select>
            <p class="text-[11px] text-teal-700/80 mt-1">Staff names, bank account numbers, TIN, NIC, and contracted GBP salaries will be automatically duplicated.</p>
          </div>
        </div>

        <div class="pt-1">
          <label class="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
            <input type="checkbox" id="newPeriodSetActive" checked class="rounded text-teal-600 focus:ring-teal-500">
            <span>Set as current active period immediately</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            Create Period
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitNewPeriod(e, compId) {
  e.preventDefault();
  const month = document.getElementById('newPeriodMonth').value.trim();
  const monthCode = document.getElementById('newPeriodMonthCode').value.trim().toUpperCase();
  const rate = parseFloat(document.getElementById('newPeriodRate').value);
  const yearPeriod = document.getElementById('newPeriodYearPeriod').value.trim();
  const letterDate = document.getElementById('newPeriodLetterDate').value.trim();
  const status = document.getElementById('newPeriodStatus').value;
  const includeDecimals = document.getElementById('newPeriodIncludeDecimals') ? document.getElementById('newPeriodIncludeDecimals').value === 'true' : isPayrollDecimalsEnabled();
  const cloneFromId = document.getElementById('newPeriodCloneSelect').value;
  const setActive = document.getElementById('newPeriodSetActive').checked;

  const targetCompId = compId || selectedPayrollCompanyId || activePayrollPeriod?.companyId || 'comp_apadmi';

  const payload = {
    companyId: targetCompId,
    month: month,
    monthCode: monthCode,
    exchangeRate: rate,
    yearPeriod: yearPeriod,
    letterDate: letterDate,
    status: status,
    includeDecimals: includeDecimals,
    cloneFromId: cloneFromId || null,
    cloneFromPeriodId: cloneFromId || null,
    setActive: setActive
  };

  try {
    const res = await fetch('/api/payroll/period', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const data = await res.json();
      closeModal();
      selectedPayrollCompanyId = targetCompId;
      await refreshPayrollData();
      if (data.period && setActive) {
        await handlePayrollPeriodChange(data.period.id);
      }
      alert(`Payroll period "${month}" created successfully.`);
    } else {
      const err = await res.json();
      alert('Error creating period: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// 4. Quick Period Status Toggle
async function handleQuickPeriodStatusChange(periodId, newStatus) {
  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ id: periodId, status: newStatus })
    });
    const data = await res.json();
    if (data.success) {
      await refreshPayrollData();
    } else {
      alert(data.error || 'Failed to update period status');
    }
  } catch (err) {
    alert('Network error: ' + err.message);
  }
}

// 5. Set Period as Primary Default Active Period
async function setPayrollPeriodAsDefault(periodId) {
  try {
    const res = await fetch('/api/payroll/period', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({ id: periodId, setActive: true })
    });
    const data = await res.json();
    if (data.success) {
      await refreshPayrollData();
      await handlePayrollPeriodChange(periodId);
      closeModal();
    } else {
      alert(data.error || 'Failed to set default period');
    }
  } catch (err) {
    alert('Network error: ' + err.message);
  }
}

// 6. Delete Payroll Period with Safety Guard
async function deletePayrollPeriod(periodId, periodMonth) {
  if (!canEdit('payroll')) return;
  const periods = payrollData?.periods || [];
  if (periods.length <= 1) {
    alert('Cannot delete the only remaining payroll period in the system.');
    return;
  }
  if (!confirm(`Are you sure you want to delete payroll period "${periodMonth}" and all staff rows in it? This cannot be undone.`)) {
    return;
  }
  try {
    const res = await fetch(`/api/payroll/period?id=${encodeURIComponent(periodId)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    const data = await res.json();
    if (data.success) {
      closeModal();
      await refreshPayrollData();
      if (data.activePeriodId) {
        await handlePayrollPeriodChange(data.activePeriodId);
      }
      alert(`Payroll period "${periodMonth}" deleted successfully.`);
    } else {
      alert(data.error || 'Failed to delete period');
    }
  } catch (err) {
    alert('Network error deleting period: ' + err.message);
  }
}

// 7. Employee Add/Edit Modals
function openAddEmployeeModal() {
  openEmployeeModal(null);
}

function openEditEmployeeModal(empId) {
  const emp = (activePayrollPeriod?.employees || []).find(e => e.id === empId);
  if (!emp) return;
  openEmployeeModal(emp);
}

function openEmployeeModal(emp) {
  const isEdit = !!emp;
  const c = document.getElementById('modalContent');
  const nextNo = (activePayrollPeriod?.employees?.length || 0) + 1;
  const comp = (payrollData?.companies || []).find(c => c.id === activePayrollPeriod?.companyId) || { name: 'APADMI SL (PRIVATE) LIMITED', currencyMode: 'dual' };
  const isSingle = (comp.currencyMode === 'single');
  const foreignCurr = comp.foreignCurrency || 'GBP';

  c.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Staff Member' : 'Add New Staff Member'}</h3>
          <p class="text-[11px] text-slate-500">${escapeHtml(activePayrollPeriod?.month || '')} &bull; ${escapeHtml(comp.name)}</p>
        </div>
        <button onclick="closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <form onsubmit="submitEmployee(event, '${isEdit ? emp.id : ''}')" class="space-y-3">
        <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Row No</label>
            <input type="number" id="empNoInput" value="${isEdit ? emp.no : nextNo}" required
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div class="md:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Full Legal Name (Official)</label>
            <input type="text" id="empNameInput" value="${isEdit ? escapeHtml(emp.name) : ''}" required
              placeholder="e.g. MS PIRIYATHARSHINI SENTHIL KUMARAN"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-semibold"
              oninput="if(!document.getElementById('empShortNameInput').dataset.customModified){document.getElementById('empShortNameInput').value = this.value.toLowerCase().replace(/\\b[a-z]/g, c => c.toUpperCase());}">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Calling / Short Name</label>
            <input type="text" id="empShortNameInput" value="${isEdit ? escapeHtml(emp.shortName || emp.name || '') : ''}"
              placeholder="e.g. Piriyatharshini"
              title="Used in Staff Cost Summary recharge & employee chips"
              oninput="this.dataset.customModified = 'true'"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-medium">
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div class="md:col-span-2">
            <label class="block font-semibold text-slate-700 mb-1">Designation / Position</label>
            <input type="text" id="empPositionInput" value="${isEdit ? escapeHtml(emp.position) : ''}" required
              placeholder="e.g. Senior Software Engineer"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          <div>
            ${isSingle ? `
              <label class="block font-semibold text-slate-700 mb-1">Monthly Basic (LKR) *</label>
              <input type="number" id="empLkrSalaryInput" step="0.01" min="0" value="${isEdit ? (emp.lkrSalary || emp.lkrGross || 0) : 100000}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-bold">
            ` : `
              <label class="block font-semibold text-slate-700 mb-1">Contract Base (${foreignCurr}) *</label>
              <input type="number" id="empGbpSalaryInput" step="0.01" min="0" value="${isEdit ? emp.gbpSalary : 1000}" required
                class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-bold">
            `}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-${isSingle ? '2' : '3'} gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Working Days</label>
            <input type="text" id="empWorkDaysInput" value="${isEdit ? escapeHtml(emp.workDays || '') : ''}"
              placeholder="e.g. 22 or 17 D"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          ${isSingle ? '' : `
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Pro-Rated Base (${foreignCurr}) <span class="text-[10px] font-normal text-slate-400">(Optional)</span></label>
            <input type="number" id="empEarnedGbpInput" step="0.01" min="0" value="${isEdit && emp.earnedGbp && Number(emp.earnedGbp) !== Number(emp.gbpSalary) ? emp.earnedGbp : ''}"
              placeholder="Blank = Full Contract Base"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
          `}
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Date Joined</label>
            <input type="text" id="empDateJoinedInput" value="${isEdit ? escapeHtml(emp.dateJoined || '') : ''}"
              placeholder="e.g. 01.07.2023"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank Account Number</label>
            <input type="text" id="empBankAccInput" value="${isEdit ? escapeHtml(emp.bankAccountNo || '') : ''}" required
              placeholder="e.g. 8003180429"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Bank &amp; Branch</label>
            <input type="text" id="empBankBranchInput" value="${isEdit ? escapeHtml(emp.bankBranch || '') : ''}" required
              placeholder="e.g. Commercial Bank - Colombo 07"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">National ID / Passport</label>
            <input type="text" id="empIdNoInput" value="${isEdit ? escapeHtml(emp.idNo || '') : ''}"
              placeholder="e.g. 199321400215"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">TIN Number</label>
            <input type="text" id="empTinNoInput" value="${isEdit ? escapeHtml(emp.tinNo || '') : ''}"
              placeholder="e.g. 210815418"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg font-mono">
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">EPF Registration No</label>
            <input type="text" id="empEpfNoInput" value="${isEdit ? escapeHtml(emp.epfNo || '') : ''}"
              placeholder="e.g. 01"
              class="w-full px-3 py-1.5 border border-slate-200 rounded-lg">
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div>
            <label class="block font-semibold text-slate-800 mb-1 flex items-center justify-between">
              <span>Fixed Allowance (LKR)</span>
              <span class="text-[9px] text-teal-600 font-bold uppercase">Fixed Allow.</span>
            </label>
            <input type="number" id="empFixedAllowanceInput" step="0.01" min="0"
              value="${isEdit && emp.fixedAllowance ? emp.fixedAllowance : ''}"
              placeholder="e.g. 20000"
              class="w-full px-3 py-1.5 border border-teal-200 focus:border-teal-500 rounded-lg font-mono font-bold text-teal-800 bg-white">
            <p class="text-[10px] text-slate-500 mt-1">Adds to total remittance &amp; staff cost summary (No EPF/ETF).</p>
          </div>
          <div>
            <label class="block font-semibold text-slate-800 mb-1 flex items-center justify-between">
              <span>Special Allowance (LKR)</span>
              <span class="text-[9px] text-teal-600 font-bold uppercase">Special Allow.</span>
            </label>
            <input type="number" id="empSpecialAllowanceInput" step="0.01" min="0"
              value="${isEdit && emp.specialAllowance ? emp.specialAllowance : ''}"
              placeholder="e.g. 25000"
              class="w-full px-3 py-1.5 border border-teal-200 focus:border-teal-500 rounded-lg font-mono font-bold text-teal-800 bg-white">
            <p class="text-[10px] text-slate-500 mt-1">Adds to total remittance &amp; staff cost summary (No EPF/ETF).</p>
          </div>
          <div>
            <label class="block font-semibold text-slate-800 mb-1 flex items-center justify-between">
              <span>APIT Tax (LKR)</span>
              <span class="text-[9px] text-red-600 font-bold uppercase">IRD Tax</span>
            </label>
            <input type="number" id="empApitInput" step="0.01" min="0"
              value="${isEdit && emp.apit !== undefined && emp.apit !== null ? Number(emp.apit) : 0}"
              placeholder="0"
              class="w-full px-3 py-1.5 border border-red-200 focus:border-red-500 rounded-lg font-mono font-bold text-red-700 bg-white">
            <p class="text-[10px] text-slate-500 mt-1">Editable in table &amp; settings (subtracts from net remittance).</p>
          </div>
          <div>
            <label class="block font-semibold text-slate-800 mb-1 flex items-center justify-between">
              <span>Other Deductions (LKR)</span>
              <span class="text-[9px] text-amber-600 font-bold uppercase">Deduction</span>
            </label>
            <input type="number" id="empOtherDeductionsInput" step="0.01" min="0"
              value="${isEdit && emp.otherDeductions !== undefined && emp.otherDeductions !== null ? (emp.otherDeductions || '') : (isEdit && (emp.advance || emp.loan) ? ((emp.advance || 0) + (emp.loan || 0)) : '')}"
              placeholder="e.g. 15000"
              class="w-full px-3 py-1.5 border border-amber-200 focus:border-amber-500 rounded-lg font-mono font-bold text-amber-700 bg-white">
            <p class="text-[10px] text-slate-500 mt-1">Advances, loans, or custom deductions subtracted from net pay.</p>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition">
            Cancel
          </button>
          <button type="submit" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-xs transition">
            ${isEdit ? 'Save Changes' : 'Add Staff'}
          </button>
        </div>
      </form>
    </div>
  `;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

async function submitEmployee(e, empId) {
  e.preventDefault();
  const comp = (payrollData?.companies || []).find(c => c.id === activePayrollPeriod?.companyId) || { currencyMode: 'dual' };
  const isSingle = (comp.currencyMode === 'single');

  let gbpSalary = 0;
  let earnedGbp = 0;
  let lkrSalary = 0;
  let earnedLkr = 0;

  if (isSingle) {
    lkrSalary = parseFloat(document.getElementById('empLkrSalaryInput').value) || 0;
    const earnedEl = document.getElementById('empEarnedLkrInput');
    const earnedInput = earnedEl ? earnedEl.value.trim() : '';
    earnedLkr = earnedInput ? parseFloat(earnedInput) : lkrSalary;
  } else {
    gbpSalary = parseFloat(document.getElementById('empGbpSalaryInput').value) || 0;
    const earnedEl = document.getElementById('empEarnedGbpInput');
    const earnedInput = earnedEl ? earnedEl.value.trim() : '';
    earnedGbp = earnedInput ? parseFloat(earnedInput) : gbpSalary;
  }

  const apitVal = document.getElementById('empApitInput').value.trim();
  const otherDedInput = document.getElementById('empOtherDeductionsInput');
  const otherDedVal = otherDedInput ? otherDedInput.value.trim() : '';
  const fixedInput = document.getElementById('empFixedAllowanceInput');
  const fixedVal = fixedInput ? fixedInput.value.trim() : '';
  const specVal = document.getElementById('empSpecialAllowanceInput').value.trim();

  const payload = {
    periodId: activePayrollPeriod.id,
    no: parseInt(document.getElementById('empNoInput').value, 10),
    name: document.getElementById('empNameInput').value.trim(),
    shortName: (document.getElementById('empShortNameInput')?.value.trim()) || document.getElementById('empNameInput').value.trim(),
    position: document.getElementById('empPositionInput').value.trim(),
    gbpSalary: gbpSalary,
    earnedGbp: earnedGbp,
    lkrSalary: lkrSalary,
    earnedLkr: earnedLkr,
    workDays: document.getElementById('empWorkDaysInput').value.trim(),
    bankAccountNo: document.getElementById('empBankAccInput').value.trim(),
    bankBranch: document.getElementById('empBankBranchInput').value.trim(),
    idNo: document.getElementById('empIdNoInput').value.trim(),
    tinNo: document.getElementById('empTinNoInput').value.trim(),
    dateJoined: document.getElementById('empDateJoinedInput').value.trim(),
    epfNo: document.getElementById('empEpfNoInput').value.trim(),
    apit: apitVal !== '' ? parseFloat(apitVal) : null,
    otherDeductions: otherDedVal !== '' ? parseFloat(otherDedVal) : 0.0,
    fixedAllowance: fixedVal !== '' ? parseFloat(fixedVal) : 0.0,
    specialAllowance: specVal !== '' ? parseFloat(specVal) : 0.0
  };

  const isEdit = !!empId;
  if (isEdit) payload.id = empId;

  try {
    const res = await fetch('/api/payroll/employee', {
      method: isEdit ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal();
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error saving staff member: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

async function updateEmployeeApitInline(empId, val) {
  const apitNum = val.trim() === '' ? null : parseFloat(val);
  try {
    const res = await fetch('/api/payroll/employee', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        periodId: activePayrollPeriod.id,
        id: empId,
        apit: apitNum
      })
    });
    if (res.ok) {
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating APIT: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

async function updateEmployeeOtherDeductionsInline(empId, val) {
  const dedNum = val.trim() === '' ? 0.0 : parseFloat(val);
  try {
    const res = await fetch('/api/payroll/employee', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        periodId: activePayrollPeriod.id,
        id: empId,
        otherDeductions: dedNum
      })
    });
    if (res.ok) {
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating Other Deductions: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

async function updateEmployeeAllowanceInline(empId, field, val, currMode = 'lkr') {
  if (field !== 'fixedAllowance' && field !== 'specialAllowance') return;
  let numVal = val.trim() === '' ? 0.0 : (parseFloat(val) || 0.0);
  if (currMode === 'foreign') {
    const rate = Number(activePayrollPeriod?.exchangeRate) || 440.0;
    numVal = Math.round(numVal * rate * 100) / 100;
  }
  try {
    const res = await fetch('/api/payroll/employee', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        periodId: activePayrollPeriod.id,
        id: empId,
        [field]: numVal
      })
    });
    if (res.ok) {
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating allowance: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

async function updateEmployeeWorkDaysInline(empId, val) {
  try {
    const res = await fetch('/api/payroll/employee', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        periodId: activePayrollPeriod.id,
        id: empId,
        workDays: (val || '').trim()
      })
    });
    if (res.ok) {
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error updating Working Days: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

async function deleteEmployee(empId) {
  if (!confirm('Are you sure you want to remove this staff member from the current period?')) return;
  try {
    const res = await fetch(`/api/payroll/employee?periodId=${encodeURIComponent(activePayrollPeriod.id)}&id=${encodeURIComponent(empId)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authToken}` }
    });
    if (res.ok) {
      await refreshPayrollData();
    } else {
      const err = await res.json();
      alert('Error removing employee: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    alert('Connection error: ' + err.message);
  }
}

// --------------// 1. Print Master Salary Sheet (A4 Landscape)
function printMasterSalarySheet() {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const isSingle = (currentComp.currencyMode === 'single');
  const foreignCurr = currentComp.foreignCurrency || 'GBP';
  const dec = getPayrollDecimals(p, currentComp);

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>SALARY SHEET - ${escapeHtml(p.month)} - ${escapeHtml(currentComp.name)}</title>
      <style>
        @page {
          size: A4 landscape;
          margin: 6mm 8mm;
        }
        body {
          font-family: Calibri, Arial, sans-serif;
          margin: 0;
          padding: 0;
          color: #000;
          background: #fff;
          font-size: 8pt;
        }
        .print-sheet-wrapper {
          width: 281mm;
          margin: 0 auto;
        }
        @media print {
          .print-sheet-wrapper {
            width: 100%;
            margin: 0;
          }
        }
        .header-title {
          font-weight: 400;
          font-size: 10pt;
          margin: 6px 0 3px 0;
          text-align: left;
          page-break-after: avoid;
          break-after: avoid;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 8px;
        }
        thead {
          display: table-header-group;
        }
        tr {
          page-break-inside: avoid;
          break-inside: avoid;
        }
        th, td {
          border: 1px solid #777;
          padding: 3px 4px;
          font-size: 7.5pt;
        }
        th {
          background-color: #f1f5f9 !important;
          font-weight: 700;
          text-align: center;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .totals-row td {
          font-weight: 400;
          background-color: #f8fafc !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .signoff {
          display: flex;
          justify-content: space-between;
          margin: 6px 0 10px 0;
          font-size: 8pt;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .lkr-page-break {
          page-break-before: always;
          break-before: page;
        }
        .lkr-page-break .header-title {
          margin-top: 0 !important;
        }
        .text-right { text-align: right; }
        .text-left { text-align: left; }
        .text-center { text-align: center; }
        .bold { font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="print-sheet-wrapper">

      ${isSingle ? `
        <!-- SINGLE CURRENCY: LKR SALARY SHEET -->
        <div class="header-title">SALARY SHEET (IN LKR) - ${p.month.toUpperCase()} - ${escapeHtml(currentComp.name)}</div>
        <table>
          <thead>
            <tr>
              <th style="width: 25px;">No</th>
              <th class="text-left" style="width: 160px;">Employee Name</th>
              <th class="text-left" style="width: 130px;">POSITION</th>
              <th>Basic Salary (LKR)</th>
              <th>Fixed Allowance</th>
              <th>Special Allowance</th>
              <th>Working Days</th>
              <th>Earned Salary (LKR)</th>
              <th>EPF 8%</th>
              <th>EPF 12%</th>
              <th>ETF 3%</th>
              <th>APIT (LKR)</th>
              <th>Other Deductions</th>
              <th>Net Remittance (LKR)</th>
              <th>BANK ACCOUNT NO</th>
              <th>TIN NO</th>
              <th>IDNO</th>
              <th>Date Joined</th>
            </tr>
          </thead>
          <tbody>
            ${emps.map(e => `
              <tr>
                <td class="text-center">${e.no}</td>
                <td class="text-left bold">${escapeHtml((e.name || '').toUpperCase())}</td>
                <td class="text-left">${escapeHtml(e.position)}</td>
                <td class="text-right">${formatMoney(e.lkrSalary || e.lkrGross || 0, dec)}</td>
                <td class="text-right">${e.fixedAllowance ? formatMoney(e.fixedAllowance, dec) : '-'}</td>
                <td class="text-right">${e.specialAllowance ? formatMoney(e.specialAllowance, dec) : '-'}</td>
                <td class="text-center bold">${escapeHtml(e.workDays || '')}</td>
                <td class="text-right bold">${formatMoney(e.totalGrossLkr ?? ((Number(e.lkrGross || e.earnedLkr || e.lkrSalary || 0)) + Number(e.fixedAllowance || 0) + Number(e.specialAllowance || 0)), dec)}</td>
                <td class="text-right">${formatMoney(e.epf8Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.epf12Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.etf3Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.apit, dec)}</td>
                <td class="text-right">${e.otherDeductions ? formatMoney(e.otherDeductions, dec) : '-'}</td>
                <td class="text-right bold">${formatMoney(e.netSalaryLkr, dec)}</td>
                <td class="text-left" style="font-family: monospace;">${escapeHtml(e.bankAccountNo)}${e.bankCode ? `(${escapeHtml(e.bankCode)})` : ''}</td>
                <td class="text-center">${escapeHtml(e.tinNo || '-')}</td>
                <td class="text-center">${escapeHtml(e.idNo || '-')}</td>
                <td class="text-center">${escapeHtml(e.dateJoined || '-')}</td>
              </tr>
            `).join('')}
            <tr class="totals-row">
              <td colspan="3" class="text-center bold">TOTAL</td>
              <td class="text-right">${formatMoney(totals.sumLkrGross || 0, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumFixedAllowanceLkr || 0, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumSpecialAllowanceLkr || 0, dec)}</td>
              <td></td>
              <td class="text-right">${formatMoney(totals.sumTotalGrossLkr ?? ((Number(totals.sumLkrGross || 0)) + Number(totals.sumFixedAllowanceLkr || 0) + Number(totals.sumSpecialAllowanceLkr || 0)), dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEpf8Lkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEpf12Lkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEtf3Lkr, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumApitLkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumOtherDeductionsLkr || 0, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumNetSalaryLkr, dec)}</td>
              <td colspan="4"></td>
            </tr>
          </tbody>
        </table>

        <!-- Signoff -->
        <div class="signoff">
          <div>
            <div class="bold">Checked by: ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}</div>
            <div>${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
          </div>
          <div class="text-right">
            <div class="bold">Authorized by: ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
            <div>${escapeHtml(p.authorizedCompany || currentComp.authorizedCompany || currentComp.name || 'Spillburg Holdings (Pvt) Ltd.')}</div>
          </div>
        </div>
      ` : `
        <!-- DUAL CURRENCY: TABLE 1 (${foreignCurr}) -->
        <div id="foreignCurrencySection">
        <div class="header-title">SALARY SHEET (IN ${foreignCurr}) - ${p.month.toUpperCase()}</div>
        <table>
          <thead>
            <tr>
              <th style="width: 25px;">No</th>
              <th class="text-left" style="width: 160px;">Employee Name</th>
              <th class="text-left" style="width: 130px;">POSITION</th>
              <th>${foreignCurr} Salary</th>
              <th>Fixed Allow. (${foreignCurr})</th>
              <th>Special Allow. (${foreignCurr})</th>
              <th>Working Days</th>
              <th>Earned Salary (${foreignCurr})</th>
              <th>EPF (12% )</th>
              <th>ETF(3% )</th>
              <th>Total Employer Cost (${foreignCurr})</th>
              <th>BANK ACCOUNT NO</th>
              <th>TIN NO</th>
              <th>IDNO</th>
              <th>Date Joined</th>
            </tr>
          </thead>
          <tbody>
            ${emps.map(e => `
              <tr>
                <td class="text-center">${e.no}</td>
                <td class="text-left bold">${escapeHtml((e.name || '').toUpperCase())}</td>
                <td class="text-left">${escapeHtml(e.position)}</td>
                <td class="text-right">${formatMoney(e.gbpSalary, dec)}</td>
                <td class="text-right">${e.fixedAllowanceGbp ? formatMoney(e.fixedAllowanceGbp, dec) : '-'}</td>
                <td class="text-right">${e.specialAllowanceGbp ? formatMoney(e.specialAllowanceGbp, dec) : '-'}</td>
                <td class="text-center bold">${escapeHtml(e.workDays || '')}</td>
                <td class="text-right bold">${formatMoney(e.totalEarnedGbp ?? (Number(e.earnedGbp || 0) + Number(e.fixedAllowanceGbp || 0) + Number(e.specialAllowanceGbp || 0)), dec)}</td>
                <td class="text-right">${formatMoney(e.epf12Gbp, dec)}</td>
                <td class="text-right">${formatMoney(e.etf3Gbp, dec)}</td>
                <td class="text-right bold">${formatMoney(e.totalGbp, dec)}</td>
                <td class="text-left" style="font-family: monospace;">${escapeHtml(e.bankAccountNo)}${e.bankCode ? `(${escapeHtml(e.bankCode)})` : ''}</td>
                <td class="text-center">${escapeHtml(e.tinNo || '-')}</td>
                <td class="text-center">${escapeHtml(e.idNo || '-')}</td>
                <td class="text-center">${escapeHtml(e.dateJoined || '-')}</td>
              </tr>
            `).join('')}
            <tr class="totals-row">
              <td colspan="3" class="text-center bold">TOTAL</td>
              <td class="text-right">${formatMoney(totals.sumGbpSalary, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumFixedAllowanceGbp || 0, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumSpecialAllowanceGbp || 0, dec)}</td>
              <td></td>
              <td class="text-right">${formatMoney(totals.sumTotalEarnedGbp ?? (Number(totals.sumEarnedGbp || 0) + Number(totals.sumFixedAllowanceGbp || 0) + Number(totals.sumSpecialAllowanceGbp || 0)), dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEpf12Gbp, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEtf3Gbp, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumTotalGbp, dec)}</td>
              <td colspan="4"></td>
            </tr>
          </tbody>
        </table>

        <!-- Signoff -->
        <div class="signoff">
          <div>
            <div class="bold">Checked by: ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}</div>
            <div>${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
          </div>
          <div class="text-right">
            <div class="bold">Authorized by: ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
            <div>${escapeHtml(p.authorizedCompany || currentComp.authorizedCompany || currentComp.name || 'Spillburg Holdings (Pvt) Ltd.')}</div>
          </div>
        </div>
        </div>

        <!-- TABLE 2: LKR SALARY SHEET -->
        <div id="lkrCurrencySection">
        <div class="header-title" style="margin-top: 10px;">SALARY SHEET (IN LKR) - ${p.month.toUpperCase()} @ ${formatMoney(p.exchangeRate, 2)}</div>
        <table>
          <thead>
            <tr>
              <th style="width: 25px;">No</th>
              <th class="text-left" style="width: 160px;">Employee Name</th>
              <th class="text-left" style="width: 130px;">POSITION</th>
              <th>${foreignCurr} Salary</th>
              <th>Working Days</th>
              <th>Earned Base (${foreignCurr})</th>
              <th>Basic Salary (LKR)</th>
              <th>Fixed Allowance</th>
              <th>Special Allowance</th>
              <th>Earned Salary (LKR)</th>
              <th>EPF 8%</th>
              <th>EPF12%</th>
              <th>ETF 3%</th>
              <th>APIT (LKR)</th>
              <th>Other Deductions</th>
              <th>Net Remittance (LKR)</th>
            </tr>
          </thead>
          <tbody>
            ${emps.map(e => `
              <tr>
                <td class="text-center">${e.no}</td>
                <td class="text-left bold">${escapeHtml((e.name || '').toUpperCase())}</td>
                <td class="text-left">${escapeHtml(e.position)}</td>
                <td class="text-right">${formatMoney(e.gbpSalary, dec)}</td>
                <td class="text-center bold">${escapeHtml(e.workDays || '')}</td>
                <td class="text-right bold">${formatMoney(e.earnedGbp, dec)}</td>
                <td class="text-right bold">${formatMoney(e.lkrGross, dec)}</td>
                <td class="text-right">${e.fixedAllowance ? formatMoney(e.fixedAllowance, dec) : '-'}</td>
                <td class="text-right">${e.specialAllowance ? formatMoney(e.specialAllowance, dec) : '-'}</td>
                <td class="text-right bold">${formatMoney(e.totalGrossLkr ?? ((Number(e.lkrGross || 0)) + Number(e.fixedAllowance || 0) + Number(e.specialAllowance || 0)), dec)}</td>
                <td class="text-right">${formatMoney(e.epf8Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.epf12Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.etf3Lkr, dec)}</td>
                <td class="text-right">${formatMoney(e.apit, dec)}</td>
                <td class="text-right">${e.otherDeductions ? formatMoney(e.otherDeductions, dec) : '-'}</td>
                <td class="text-right bold">${formatMoney(e.netSalaryLkr, dec)}</td>
              </tr>
            `).join('')}
            <tr class="totals-row">
              <td colspan="3" class="text-center bold">TOTAL</td>
              <td class="text-right">${formatMoney(totals.sumGbpSalary, dec)}</td>
              <td></td>
              <td class="text-right">${formatMoney(totals.sumEarnedGbp, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumLkrGross, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumFixedAllowanceLkr || 0, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumSpecialAllowanceLkr || 0, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumTotalGrossLkr ?? ((Number(totals.sumLkrGross || 0)) + Number(totals.sumFixedAllowanceLkr || 0) + Number(totals.sumSpecialAllowanceLkr || 0)), dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEpf8Lkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEpf12Lkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumEtf3Lkr, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumApitLkr, dec)}</td>
              <td class="text-right">${formatMoney(totals.sumOtherDeductionsLkr || 0, dec)}</td>
              <td class="text-right bold">${formatMoney(totals.sumNetSalaryLkr, dec)}</td>
            </tr>
          </tbody>
        </table>
        </div>
      `}
      </div>

      <script>
        function applyDualCurrencyPageBreak() {
          var foreignEl = document.getElementById('foreignCurrencySection');
          var lkrEl = document.getElementById('lkrCurrencySection');
          if (!foreignEl || !lkrEl) return;

          lkrEl.classList.remove('lkr-page-break');

          // A4 landscape height (210mm) minus top/bottom margins (6mm x 2 = 12mm) = 198mm usable.
          // Use 194mm as a safe printable-page height threshold to account for row borders/rounding.
          var ruler = document.createElement('div');
          ruler.style.position = 'absolute';
          ruler.style.visibility = 'hidden';
          ruler.style.height = '194mm';
          ruler.style.width = '1px';
          document.body.appendChild(ruler);
          var singlePageMaxPx = ruler.getBoundingClientRect().height || 733;
          document.body.removeChild(ruler);

          var foreignHeight = foreignEl.getBoundingClientRect().height;
          var lkrHeight = lkrEl.getBoundingClientRect().height;

          // If the foreign currency sheet splits onto 2+ pages (exceeds 1 page height),
          // add a page break after it so the LKR sheet begins on a fresh page.
          // Also break cleanly before LKR if both fit individually on 1 page but together overflow page 1.
          var foreignSplitsPages = foreignHeight > singlePageMaxPx;
          var combinedNeedsSecondPage = (foreignHeight + lkrHeight) > singlePageMaxPx && lkrHeight <= singlePageMaxPx;

          if (foreignSplitsPages || combinedNeedsSecondPage) {
            lkrEl.classList.add('lkr-page-break');
          }
        }

        window.addEventListener('beforeprint', applyDualCurrencyPageBreak);
        window.onload = function() {
          applyDualCurrencyPageBreak();
          setTimeout(function() {
            applyDualCurrencyPageBreak();
            window.print();
          }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

// 2. Print Official Bank Request Letter (A4 Portrait with Full Letterhead Background on Single Page)
function printBankRequestLetter() {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const activeLhUrl = getActiveLetterheadUrl();
  const dec = getPayrollDecimals(p, currentComp);

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Bank Remittance Request - ${escapeHtml(p.month)} - Spillburg Holdings</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 0;
        }
        * {
          box-sizing: border-box;
        }
        body {
          font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
          margin: 0;
          padding: 0;
          background: #fff;
          color: #000;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        /* Full-page exact letterhead background: preserves top logo padding, subtle center watermark, and complete bottom footer */
        .letterhead-bg {
          position: fixed;
          top: 0;
          left: 0;
          width: 210mm;
          height: 297mm;
          z-index: -1;
          pointer-events: none;
        }
        .letterhead-bg img {
          width: 210mm;
          height: 297mm;
          display: block;
        }

        /* Browser print engine repeats thead & tfoot across printed pages */
        .print-layout-table {
          width: 100%;
          border-collapse: collapse;
          border: none;
        }
        .print-layout-table > thead > tr > td {
          height: 40mm;
          padding: 0;
          border: none;
        }
        .print-layout-table > tfoot > tr > td {
          height: 26mm;
          padding: 0;
          border: none;
        }
        .print-layout-table > tbody > tr > td {
          padding: 0 16mm;
          border: none;
          vertical-align: top;
        }

        .doc-content {
          font-size: 8.5pt;
          line-height: 1.35;
          color: #111;
        }
        .date {
          margin-bottom: 2mm;
          font-weight: 600;
        }
        .recipient {
          margin-bottom: 2mm;
          line-height: 1.25;
        }
        .salutation {
          margin-bottom: 2mm;
        }
        .subject {
          font-weight: bold;
          text-decoration: underline;
          margin-bottom: 2.5mm;
          font-size: 8.5pt;
        }
        .staff-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 2mm;
          font-size: 7.8pt;
        }
        .staff-table th {
          border-bottom: 1.5px solid #111;
          border-top: none;
          border-left: none;
          border-right: none;
          padding: 2px 3px;
          font-weight: bold;
          text-align: left;
          background: transparent;
          line-height: 1.2;
        }
        .staff-table td {
          border: none;
          padding: 1.8px 3px;
          color: #111;
          line-height: 1.2;
        }
        .staff-table .total-row td {
          font-weight: bold;
          border-top: 1.5px solid #000;
          padding-top: 3px;
        }
        .double-underline {
          text-decoration: underline;
          text-decoration-style: double;
        }
        .debit-note {
          text-align: justify;
          margin-top: 2.5mm;
          line-height: 1.35;
          font-size: 7.8pt;
          page-break-inside: avoid;
        }
        .signoff-block {
          margin-top: 3mm;
          line-height: 1.3;
          page-break-inside: avoid;
        }
        .signature-space {
          height: 16mm;
        }
        .signatory-name {
          font-weight: bold;
          font-size: 8.5pt;
        }
        .signatory-title {
          font-size: 7.5pt;
          color: #333;
        }

        /* Interactive On-screen Toolbar (Hidden during print) */
        .no-print-toolbar {
          background: #1e293b;
          color: white;
          padding: 10px 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-family: sans-serif;
          font-size: 13px;
        }
        @media print {
          .no-print-toolbar {
            display: none !important;
          }
        }
        body.no-letterhead .letterhead-bg {
          display: none !important;
        }
      </style>
    </head>
    <body class="${bankLetterheadEnabled ? '' : 'no-letterhead'}">
      <div class="no-print-toolbar">
        <div style="display: flex; align-items: center; gap: 8px;">
          <strong>Spillburg Holdings</strong>
          <span style="opacity: 0.8; font-size: 12px;">&bull; Bank Remittance Request (${escapeHtml(currentComp.name)})</span>
        </div>
        <div style="display: flex; gap: 14px; align-items: center;">
          <label style="cursor: pointer; display: flex; align-items: center; gap: 6px; font-weight: 500;">
            <input type="checkbox" id="toggleLh" ${bankLetterheadEnabled ? 'checked' : ''} onchange="document.body.classList.toggle('no-letterhead', !this.checked)">
            <span>Use Letterhead</span>
          </label>
          <button onclick="window.print()" style="background: #0d9488; color: white; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 12px;">Print</button>
          <button onclick="window.close()" style="background: #475569; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 12px;">Close</button>
        </div>
      </div>

      <div class="letterhead-bg">
        <img src="${escapeHtml(activeLhUrl)}" alt="Company Letterhead">
      </div>

      <table class="print-layout-table">
        <thead>
          <tr>
            <td></td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <div class="doc-content">
                <div class="date">${escapeHtml(p.letterDate || '31.10.2026')}</div>

                <div class="recipient">
                  <div>The Manager</div>
                  <div style="font-weight: 600;">${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')},</div>
                  <div>${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')},</div>
                  <div>${(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha,\nColombo 08.').split('\n').map(l => escapeHtml(l)).join('<br>')}</div>
                </div>

                <div class="salutation">Dear Sir,</div>

                <div class="subject">SALARY FOR STAFF MEMBERS OF ${escapeHtml(currentComp.name || 'APADMI SL (PRIVATE) LIMITED').toUpperCase()}</div>

                <table class="staff-table">
                  <thead>
                    <tr>
                      <th style="width: 33%; text-align: left;">Name</th>
                      <th style="width: 16%; text-align: left;">ID Number</th>
                      <th style="width: 17%; text-align: left;">A/C Number</th>
                      <th style="width: 20%; text-align: left;">Bank/ Branch</th>
                      <th style="width: 14%; text-align: right;">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${emps.map((e, idx) => `
                      <tr>
                        <td style="font-weight: 600;">${idx + 1}.${escapeHtml((e.name || '').toUpperCase())}</td>
                        <td>${escapeHtml(e.idNo)}</td>
                        <td style="font-family: monospace;">${escapeHtml(e.bankAccountNo)}</td>
                        <td>${escapeHtml(e.bankBranch)}</td>
                        <td style="text-align: right; font-weight: 600;">${formatMoney(e.netSalaryLkr, dec)}</td>
                      </tr>
                    `).join('')}

                    <tr class="total-row">
                      <td colspan="4" style="text-align: right; padding-right: 15px;">Total</td>
                      <td style="text-align: right;" class="double-underline">
                        Rs ${formatMoney(totals.sumNetSalaryLkr, dec)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div class="debit-note">
                  Please be kind enough to remit the respective amount for above mentioned staff members in their respective bank accounts. Kindly debit the amounts from the A/C Number ${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')} of ${escapeHtml(p.debitAccountName || currentComp.debitAccountName || 'Spillburg Holdings (Private) Limited')} and credit the same to the above A/C holders with immediate effects.
                </div>

                <div class="signoff-block">
                  <div>Thank You,</div>
                  <div style="margin-top: 1.5mm;">Yours faithfully,</div>
                  <div class="signature-space"></div>
                  <div class="signatory-name">${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}</div>
                  <div class="signatory-title">${escapeHtml(p.authorizedTitle || currentComp.authorizedTitle || 'Director')}${(p.authorizedCompany || currentComp.authorizedCompany) ? ' &middot; ' + escapeHtml(p.authorizedCompany || currentComp.authorizedCompany) : ''}</div>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

// 3. Print Single Payslip (Supports 1 Slip / Page Portrait OR 2 Slips Side-by-Side Landscape)
function printSinglePayslip(empId, layoutMode) {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const empIndex = emps.findIndex(e => e.id === empId);
  const emp = emps[empIndex] || emps[0];
  if (!emp) return;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || { name: 'APADMI SL' };

  // For side-by-side mode: pair with adjacent employee in period roster
  const partnerIndex = (empIndex % 2 === 0) ? empIndex + 1 : empIndex - 1;
  const partnerEmp = (partnerIndex >= 0 && partnerIndex < emps.length) ? emps[partnerIndex] : null;
  const empLeft = (empIndex % 2 === 0) ? emp : partnerEmp;
  const empRight = (empIndex % 2 === 0) ? partnerEmp : emp;

  const mode = layoutMode || payslipPrintLayout || '2_per_page';

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Payslip - ${escapeHtml((emp.name || '').toUpperCase())} - ${escapeHtml(p.month)}</title>
      <style>
        @page {
          size: ${mode === '2_per_page' ? 'A4 landscape' : 'A4 portrait'};
          margin: 0;
        }
        * { box-sizing: border-box; }
        body {
          font-family: Calibri, Arial, sans-serif;
          margin: 0;
          padding: 0;
          background: #fff;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        /* 2 Slips Side by Side (A4 Landscape: 297mm x 210mm) */
        .payslip-sheet-side-by-side {
          width: 297mm;
          height: 210mm;
          max-height: 210mm;
          display: flex;
          flex-direction: row;
          justify-content: space-between;
          align-items: center;
          page-break-after: always;
          break-after: page;
          padding: 8mm 12mm;
          box-sizing: border-box;
          position: relative;
        }
        .payslip-half {
          width: 130mm;
          display: flex;
          justify-content: center;
          align-items: center;
        }
        .vertical-cut-divider {
          width: 10mm;
          height: 185mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #94a3b8;
        }
        .cut-line-top, .cut-line-bottom {
          flex: 1;
          width: 0;
          border-right: 1px dashed #94a3b8;
        }
        .cut-label-vert {
          font-size: 7.5pt;
          font-family: sans-serif;
          font-weight: bold;
          color: #64748b;
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          letter-spacing: 1px;
          padding: 8px 0;
        }

        /* 1 Slip per page (A4 Portrait: 210mm x 297mm) */
        .payslip-page-1up {
          min-height: 260mm;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          padding-top: 20mm;
          page-break-after: always;
          break-after: page;
          box-sizing: border-box;
        }

        .payslip-voucher {
          width: 76mm;
          max-width: 76mm;
          min-height: 180mm;
          border: 1.5px solid #111;
          padding: 3mm 4mm;
          font-size: 7.5pt;
          box-sizing: border-box;
          margin: 0 auto;
          background: #fff;
        }
        table {
          width: 100%;
          border-collapse: collapse;
        }
        td {
          padding: 3.2px 5px;
          border: 1px solid #475569;
          font-size: 7.5pt;
          line-height: 1.25;
        }

        /* Interactive On-screen Toolbar */
        .no-print-toolbar {
          background: #1e293b;
          color: white;
          padding: 10px 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-family: sans-serif;
          font-size: 13px;
        }
        @media print {
          .no-print-toolbar {
            display: none !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="no-print-toolbar">
        <div style="display: flex; align-items: center; gap: 8px;">
          <strong>Payslip:</strong>
          <span style="opacity: 0.9;">${escapeHtml(emp.name)} (${escapeHtml(p.month)})</span>
        </div>
        <div style="display: flex; gap: 10px; align-items: center;">
          <button id="btn1Up" onclick="switchSingleLayout('1_per_page')" style="background: ${mode === '1_per_page' ? '#0d9488' : '#334155'}; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">1 Slip / Page (Portrait)</button>
          <button id="btn2Up" onclick="switchSingleLayout('2_per_page')" style="background: ${mode === '2_per_page' ? '#0d9488' : '#334155'}; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">2 Slips / Page (Side by Side)</button>
          <button onclick="window.print()" style="background: #0d9488; color: white; border: none; padding: 5px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 12px;">Print</button>
          <button onclick="window.close()" style="background: #475569; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px;">Close</button>
        </div>
      </div>

      <div id="payslipContainer">
        ${mode === '2_per_page' ? `
          <div class="payslip-sheet-side-by-side">
            <div class="payslip-half">
              ${empLeft ? generatePayslipHtml(empLeft, p) : ''}
            </div>
            <div class="vertical-cut-divider">
              <div class="cut-line-top"></div>
              <div class="cut-label-vert">✂ CUT HERE</div>
              <div class="cut-line-bottom"></div>
            </div>
            <div class="payslip-half">
              ${empRight ? generatePayslipHtml(empRight, p) : ''}
            </div>
          </div>
        ` : `
          <div class="payslip-page-1up">
            ${generatePayslipHtml(emp, p)}
          </div>
        `}
      </div>

      <script>
        const slipSingle = ${JSON.stringify(generatePayslipHtml(emp, p))};
        const slipLeft = ${JSON.stringify(empLeft ? generatePayslipHtml(empLeft, p) : '')};
        const slipRight = ${JSON.stringify(empRight ? generatePayslipHtml(empRight, p) : '')};

        function switchSingleLayout(newMode) {
          document.getElementById('btn1Up').style.background = (newMode === '1_per_page' ? '#0d9488' : '#334155');
          document.getElementById('btn2Up').style.background = (newMode === '2_per_page' ? '#0d9488' : '#334155');
          if (newMode === '2_per_page') {
            document.getElementById('payslipContainer').innerHTML = \`
              <div class="payslip-sheet-side-by-side">
                <div class="payslip-half">\${slipLeft}</div>
                <div class="vertical-cut-divider">
                  <div class="cut-line-top"></div>
                  <div class="cut-label-vert">✂ CUT HERE</div>
                  <div class="cut-line-bottom"></div>
                </div>
                <div class="payslip-half">\${slipRight}</div>
              </div>
            \`;
          } else {
            document.getElementById('payslipContainer').innerHTML = \`
              <div class="payslip-page-1up">\${slipSingle}</div>
            \`;
          }
        }
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

// 4. Batch Print All Payslips (Supports 1 Slip / Page Portrait OR 2 Slips Side-by-Side Landscape)
function printAllPayslips(layoutMode) {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || { name: 'APADMI SL' };

  const mode = layoutMode || payslipPrintLayout || '2_per_page';

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  // Pre-generate 1-up pages HTML (A4 portrait per employee)
  const html1Up = emps.map(emp => `
    <div class="payslip-page-1up">
      ${generatePayslipHtml(emp, p)}
    </div>
  `).join('');

  // Pre-generate 2-up side-by-side pages HTML (A4 landscape with 2 employees side-by-side)
  let html2Up = '';
  for (let i = 0; i < emps.length; i += 2) {
    const emp1 = emps[i];
    const emp2 = (i + 1 < emps.length) ? emps[i + 1] : null;
    html2Up += `
      <div class="payslip-sheet-side-by-side">
        <div class="payslip-half">
          ${generatePayslipHtml(emp1, p)}
        </div>
        <div class="vertical-cut-divider">
          <div class="cut-line-top"></div>
          <div class="cut-label-vert">✂ CUT HERE</div>
          <div class="cut-line-bottom"></div>
        </div>
        <div class="payslip-half">
          ${emp2 ? generatePayslipHtml(emp2, p) : ''}
        </div>
      </div>
    `;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>All Payslips - ${escapeHtml(p.month)} - ${escapeHtml(currentComp.name)}</title>
      <style>
        @page {
          size: ${mode === '2_per_page' ? 'A4 landscape' : 'A4 portrait'};
          margin: 0;
        }
        * { box-sizing: border-box; }
        body {
          font-family: Calibri, Arial, sans-serif;
          margin: 0;
          padding: 0;
          background: #fff;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        /* 2 Slips Side by Side (A4 Landscape: 297mm x 210mm) */
        .payslip-sheet-side-by-side {
          width: 297mm;
          height: 210mm;
          max-height: 210mm;
          display: flex;
          flex-direction: row;
          justify-content: space-between;
          align-items: center;
          page-break-after: always;
          break-after: page;
          padding: 8mm 12mm;
          box-sizing: border-box;
          position: relative;
        }
        .payslip-half {
          width: 130mm;
          display: flex;
          justify-content: center;
          align-items: center;
        }
        .vertical-cut-divider {
          width: 10mm;
          height: 185mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #94a3b8;
        }
        .cut-line-top, .cut-line-bottom {
          flex: 1;
          width: 0;
          border-right: 1px dashed #94a3b8;
        }
        .cut-label-vert {
          font-size: 7.5pt;
          font-family: sans-serif;
          font-weight: bold;
          color: #64748b;
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          letter-spacing: 1px;
          padding: 8px 0;
        }

        /* 1 Slip per page (A4 Portrait: 210mm x 297mm) */
        .payslip-page-1up {
          min-height: 260mm;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          padding-top: 20mm;
          page-break-after: always;
          break-after: page;
          box-sizing: border-box;
        }

        .payslip-voucher {
          width: 76mm;
          max-width: 76mm;
          min-height: 180mm;
          border: 1.5px solid #111;
          padding: 3mm 4mm;
          font-size: 7.5pt;
          box-sizing: border-box;
          margin: 0 auto;
          background: #fff;
        }
        table {
          width: 100%;
          border-collapse: collapse;
        }
        td {
          padding: 3.2px 5px;
          border: 1px solid #475569;
          font-size: 7.5pt;
          line-height: 1.25;
        }

        /* Interactive On-screen Toolbar */
        .no-print-toolbar {
          background: #1e293b;
          color: white;
          padding: 10px 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-family: sans-serif;
          font-size: 13px;
        }
        @media print {
          .no-print-toolbar {
            display: none !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="no-print-toolbar">
        <div style="display: flex; align-items: center; gap: 8px;">
          <strong>All Payslips</strong>
          <span style="opacity: 0.9;">&bull; ${escapeHtml(currentComp.name)} - ${escapeHtml(p.month)} (${emps.length} Staff)</span>
        </div>
        <div style="display: flex; gap: 10px; align-items: center;">
          <span style="font-size: 11px; opacity: 0.8;">Layout:</span>
          <button id="btn1Up" onclick="switchAllLayout('1_per_page')" style="background: ${mode === '1_per_page' ? '#0d9488' : '#334155'}; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">1 Slip / Page (Portrait)</button>
          <button id="btn2Up" onclick="switchAllLayout('2_per_page')" style="background: ${mode === '2_per_page' ? '#0d9488' : '#334155'}; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">2 Slips / Page (Side by Side)</button>
          <button onclick="window.print()" style="background: #0d9488; color: white; border: none; padding: 5px 14px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 12px;">Print</button>
          <button onclick="window.close()" style="background: #475569; color: white; border: none; padding: 5px 12px; border-radius: 6px; cursor: pointer; font-size: 12px;">Close</button>
        </div>
      </div>

      <div id="payslipsContainer">
        ${mode === '2_per_page' ? html2Up : html1Up}
      </div>

      <script>
        const content1Up = ${JSON.stringify(html1Up)};
        const content2Up = ${JSON.stringify(html2Up)};
        function switchAllLayout(newMode) {
          document.getElementById('btn1Up').style.background = (newMode === '1_per_page' ? '#0d9488' : '#334155');
          document.getElementById('btn2Up').style.background = (newMode === '2_per_page' ? '#0d9488' : '#334155');
          document.getElementById('payslipsContainer').innerHTML = (newMode === '2_per_page' ? content2Up : content1Up);
        }
        window.onload = function() {
          setTimeout(function() { window.print(); }, 500);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

// ---------------- EXPORT HANDLERS ----------------
function exportPayrollExcel() {
  if (!activePayrollPeriod) return;
  const incDec = isPayrollDecimalsEnabled() ? 'true' : 'false';
  window.location.href = `/api/payroll/export-xlsx?periodId=${encodeURIComponent(activePayrollPeriod.id)}&includeDecimals=${incDec}`;
}

function exportPayrollCsv() {
  if (!activePayrollPeriod) return;
  const incDec = isPayrollDecimalsEnabled() ? 'true' : 'false';
  window.location.href = `/api/payroll/export-csv?periodId=${encodeURIComponent(activePayrollPeriod.id)}&includeDecimals=${incDec}`;
}

// ---------------- STAFF COST SUMMARY PRINT & EXPORT ----------------
function printStaffCostSummary() {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const totals = p.totals || {};
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const activeLhUrl = getActiveLetterheadUrl();
  const isSingleLkr = (currentComp.currencyMode === 'single') || (p.currencyMode === 'single') || (!currentComp.foreignCurrency && currentComp.baseCurrency === 'LKR') || (currentComp.foreignCurrency === 'LKR');
  const foreignCurr = isSingleLkr ? 'LKR' : (currentComp.foreignCurrency || 'GBP');
  const currSign = isSingleLkr ? 'Rs.' : (foreignCurr === 'GBP' ? '\u00A3' : (foreignCurr === 'USD' ? '$' : (foreignCurr === 'EUR' ? '\u20AC' : foreignCurr + ' ')));
  const rate = Number(p.exchangeRate) || (isSingleLkr ? 1 : 440);
  const dec = getPayrollDecimals(p, currentComp);

  let sumBasic = 0, sumFixedAllow = 0, sumSpecialAllow = 0, sumOtherDed = 0, sumEpf12 = 0, sumEtf3 = 0, sumTotalCost = 0;

  const empRows = emps.map((e, idx) => {
    const calc = getEmployeeCalculatedFields(e, rate);
    const empCost = isSingleLkr ? calc.totalEmployerLkr : calc.totalEmployerGbp;
    const empBasic = isSingleLkr ? calc.lkrGross : calc.basicGbp;
    const empFixed = isSingleLkr ? calc.fixedAllowanceLkr : calc.fixedAllowanceGbp;
    const empSpecial = isSingleLkr ? calc.specialAllowanceLkr : calc.specialAllowanceGbp;
    const empOtherDed = isSingleLkr ? calc.otherDeductionsLkr : calc.otherDeductionsGbp;
    const empEpf12 = isSingleLkr ? calc.epf12Lkr : calc.epf12Gbp;
    const empEtf3 = isSingleLkr ? calc.etf3Lkr : calc.etf3Gbp;

    sumBasic += empBasic;
    sumFixedAllow += empFixed;
    sumSpecialAllow += empSpecial;
    sumOtherDed += empOtherDed;
    sumEpf12 += empEpf12;
    sumEtf3 += empEtf3;
    sumTotalCost += empCost;

    const rawName = e.shortName || e.name || '';
    const formattedName = rawName.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());

    return {
      no: e.no || (idx + 1),
      name: formattedName,
      totalEmployerCost: empCost
    };
  });

  if (isSingleLkr) {
    if (totals.sumLkrGross !== undefined) sumBasic = Number(totals.sumLkrGross);
    if (totals.sumFixedAllowanceLkr !== undefined) sumFixedAllow = Number(totals.sumFixedAllowanceLkr);
    if (totals.sumSpecialAllowanceLkr !== undefined) sumSpecialAllow = Number(totals.sumSpecialAllowanceLkr);
    if (totals.sumOtherDeductionsLkr !== undefined) sumOtherDed = Number(totals.sumOtherDeductionsLkr);
    if (totals.sumEpf12Lkr !== undefined) sumEpf12 = Number(totals.sumEpf12Lkr);
    if (totals.sumEtf3Lkr !== undefined) sumEtf3 = Number(totals.sumEtf3Lkr);
    sumTotalCost = Math.round((sumBasic + sumFixedAllow + sumSpecialAllow + sumEpf12 + sumEtf3 - sumOtherDed) * 100) / 100;
  } else {
    if (totals.sumEarnedGbp !== undefined) sumBasic = Number(totals.sumEarnedGbp);
    else if (totals.sumGbpSalary !== undefined) sumBasic = Number(totals.sumGbpSalary);
    if (totals.sumFixedAllowanceGbp !== undefined) sumFixedAllow = Number(totals.sumFixedAllowanceGbp);
    if (totals.sumSpecialAllowanceGbp !== undefined) sumSpecialAllow = Number(totals.sumSpecialAllowanceGbp);
    if (totals.sumOtherDeductionsGbp !== undefined) sumOtherDed = Number(totals.sumOtherDeductionsGbp);
    if (totals.sumEpf12Gbp !== undefined) sumEpf12 = Number(totals.sumEpf12Gbp);
    if (totals.sumEtf3Gbp !== undefined) sumEtf3 = Number(totals.sumEtf3Gbp);
    sumTotalCost = Math.round((sumBasic + sumFixedAllow + sumSpecialAllow + sumEpf12 + sumEtf3 - sumOtherDed) * 100) / 100;
  }

  const defaultBankCharges = isSingleLkr ? 0.00 : 50.00;
  const bankCharges = p.bankCharges !== undefined ? Number(p.bankCharges) : defaultBankCharges;
  const withBankCharges = sumTotalCost + bankCharges;
  const invoiceNo = document.getElementById('staffCostInvoiceNoInput')?.value || p.invoiceNo || (isSingleLkr ? `SBH-${p.monthCode || 'OCT26'}` : 'SBH007');
  const invoiceDate = p.letterDate || p.date || '31.10.2026';
  const periodMonth = (p.month || 'September 2026').toUpperCase();

  // Read the live state of the letterhead tickbox directly from the DOM
  const isLetterhead = document.getElementById('toggleStaffCostLetterheadPreview')
    ? document.getElementById('toggleStaffCostLetterheadPreview').checked
    : staffCostLetterheadEnabled;

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Staff Cost Summary - Recharge Invoice ${escapeHtml(invoiceNo)}</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 0;
        }
        * { box-sizing: border-box; }
        html, body {
          margin: 0;
          padding: 0;
          background: #fff;
          color: #000;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 8pt;
          line-height: 1.3;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .a4-print-sheet {
          position: relative;
          width: 210mm;
          height: 297mm;
          max-height: 297mm;
          margin: 0 auto;
          padding: 10mm 15mm 32mm 15mm; /* 32mm bottom padding prevents content from overlapping footer */
          box-sizing: border-box;
          overflow: hidden;
          page-break-inside: avoid;
          page-break-after: avoid;
        }
        .page-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 4mm;
        }
        .page-footer {
          position: absolute;
          bottom: 0;
          left: 0;
          width: 100%;
          padding: 0 15mm 6mm 15mm;
          pointer-events: none;
        }
        table { border-collapse: collapse; }
        .double-bottom { border-bottom: 3px double #000; }
        .single-top { border-top: 1.2px solid #000; }
        .single-bottom { border-bottom: 1.2px solid #000; }
      </style>
    </head>
    <body>
      ${isLetterhead ? `
        <div style="position: fixed; top: 0; left: 0; width: 210mm; height: 297mm; z-index: -1; pointer-events: none;">
          <img src="${escapeHtml(activeLhUrl)}" alt="Company Letterhead" style="width: 210mm; height: 297mm; display: block;">
        </div>
      ` : ''}
      <div class="a4-print-sheet" style="${isLetterhead ? 'padding: 48mm 16mm 38mm 16mm;' : 'padding: 12mm 16mm 15mm 16mm;'}">

        <!-- Company Title & Invoice No (Positioned Below Header Space) -->
        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 4mm;">
          <div>
            ${currentComp.parentGroup ? `
              <div style="font-size: 11pt; font-weight: bold; color: #000; letter-spacing: 0.2px;">${escapeHtml(currentComp.parentGroup).toUpperCase()}</div>
              <div style="font-size: 8pt; font-weight: bold; margin-top: 3px;">${escapeHtml(currentComp.name).toUpperCase()}</div>
            ` : `
              <div style="font-size: 11pt; font-weight: bold; color: #000; letter-spacing: 0.2px;">${escapeHtml(currentComp.name).toUpperCase()}</div>
            `}
            <div style="font-size: 8pt; font-weight: bold; margin-top: 1px;">STAFF COST SUMMARY</div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: bold; font-size: 8.5pt; letter-spacing: 0.2px;">
              INVOICE NO ${escapeHtml(invoiceNo)}
            </div>
          </div>
        </div>

        <!-- Period and Intro Text -->
        <div style="margin-top: 3mm; margin-bottom: 3mm; font-size: 8pt;">
          <div style="font-weight: bold; margin-bottom: 1px;">Period: ${escapeHtml(periodMonth)}</div>
          <div>Month of ${escapeHtml(p.month || 'September 2026')} salary spreadsheet, the employer contributions in ${escapeHtml(foreignCurr)} (${escapeHtml(currSign)}) would be as follows:</div>
        </div>

        <!-- Table 1: 3 Columns matching Reference PDF (compact width, brought closer to employee column) -->
        <div style="width: 125mm; max-width: 125mm; margin-bottom: 3.5mm;">
          <table style="width: 100%; font-size: 7.5pt;">
            <thead>
              <tr class="single-top single-bottom">
                <th style="width: 10mm; text-align: left; padding: 2px 4px; font-weight: bold;">No.</th>
                <th style="text-align: left; padding: 2px 4px; font-weight: bold;">Employee</th>
                <th style="width: 44mm; text-align: right; padding: 2px 4px; font-weight: bold;">Total Employer Cost (${escapeHtml(currSign)})</th>
              </tr>
            </thead>
            <tbody>
              ${empRows.map((r, i) => `
                <tr style="border-bottom: 1px solid #e5e7eb;">
                  <td style="padding: 1.5px 4px;">${r.no}</td>
                  <td style="padding: 1.5px 4px; font-weight: bold;">${escapeHtml(r.name)}</td>
                  <td style="padding: 1.5px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(r.totalEmployerCost, dec)}</td>
                </tr>
              `).join('')}
              <tr class="single-top double-bottom" style="font-weight: bold;">
                <td colspan="2" style="padding: 2.5px 4px; font-size: 8pt;">Total</td>
                <td style="padding: 2.5px 4px; text-align: right; font-size: 8pt; font-variant-numeric: tabular-nums;">${formatMoney(sumTotalCost, dec)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Table 2: Summary Statement matching Reference PDF (same width 125mm as Table 1) -->
        <div style="width: 125mm; max-width: 125mm; margin-bottom: 3.5mm;">
          <div style="font-weight: bold; font-size: 8pt; margin-bottom: 1px;">Summary Statement</div>
          <div style="font-weight: bold; font-size: 7.2pt; margin-bottom: 2px;">${escapeHtml(periodMonth)} Salary &amp; Employer Contributions (${escapeHtml(foreignCurr)})</div>
          <table style="width: 100%; font-size: 7.2pt;">
            <thead>
              <tr class="single-top single-bottom">
                <th style="text-align: left; padding: 1.8px 4px; font-weight: bold;">Description</th>
                <th style="text-align: right; padding: 1.8px 4px; font-weight: bold; width: 44mm;">Amount (${escapeHtml(currSign)})</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="padding: 1.4px 4px;">Total Basic Salaries</td>
                <td style="padding: 1.4px 4px; text-align: right; font-weight: bold; font-variant-numeric: tabular-nums;">${formatMoney(sumBasic, dec)}</td>
              </tr>
              ${sumFixedAllow > 0 ? `
              <tr>
                <td style="padding: 1.4px 4px;">Total Fixed Allowances</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumFixedAllow, dec)}</td>
              </tr>
              ` : ''}
              ${sumSpecialAllow > 0 ? `
              <tr>
                <td style="padding: 1.4px 4px;">Total Special Allowances</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumSpecialAllow, dec)}</td>
              </tr>
              ` : ''}
              <tr>
                <td style="padding: 1.4px 4px;">Employer EPF (12%)</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumEpf12, dec)}</td>
              </tr>
              <tr style="${sumOtherDed > 0 ? '' : 'border-bottom: 1px solid #000;'}">
                <td style="padding: 1.4px 4px;">Employer ETF (3%)</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumEtf3, dec)}</td>
              </tr>
              ${sumOtherDed > 0 ? `
              <tr style="border-bottom: 1px solid #000;">
                <td style="padding: 1.4px 4px;">Less: Other Deductions</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">(${formatMoney(sumOtherDed, dec)})</td>
              </tr>
              ` : ''}
              <tr style="border-bottom: 1.5px solid #000; font-weight: bold;">
                <td style="padding: 2px 4px;">Total Employer Cost</td>
                <td style="padding: 2px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(sumTotalCost, dec)}</td>
              </tr>
              <tr>
                <td colspan="2" style="padding-top: 2.5px; font-weight: bold; font-size: 7.2pt;">ADD</td>
              </tr>
              <tr style="border-bottom: 1px solid #000;">
                <td style="padding: 1.4px 4px;">Bank charges</td>
                <td style="padding: 1.4px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(bankCharges, dec)}</td>
              </tr>
              <tr class="double-bottom" style="font-weight: bold;">
                <td style="padding: 2px 4px;">With Bank charges</td>
                <td style="padding: 2px 4px; text-align: right; font-variant-numeric: tabular-nums;">${formatMoney(withBankCharges, dec)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Certification Statement -->
        <div style="font-size: 7.5pt; line-height: 1.3; margin-bottom: 4mm;">
          <div style="font-weight: bold; margin-bottom: 1px;">Certification</div>
          <div>${currentComp.parentGroup
      ? `We hereby confirm that the above staff costs were incurred on behalf of ${escapeHtml(currentComp.parentGroup)} and are being recharged accordingly.`
      : `We hereby confirm that the above staff costs were incurred on behalf of ${escapeHtml(currentComp.name)}.`
    }</div>
        </div>

        <!-- Signatures (Official Lines with generous space for signing & stamp) -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4mm; padding-right: 10mm;">
          <!-- Left: Prepared By / Checked By (Accountant) -->
          <div style="display: flex; align-items: flex-start; gap: 8px;">
            <div style="font-weight: bold; font-size: 7.8pt; line-height: 1.4; padding-top: 1px;">
              <div style="height: 16px;">Prepared By</div>
              <div style="margin-top: 4px;">Checked By</div>
            </div>
            <div style="width: 55mm; text-align: center;">
              <div style="font-weight: bold; font-size: 8pt; height: 16px; line-height: 16px; text-align: left; padding-left: 6px;">
                ${escapeHtml(p.checkedBy || currentComp.checkedBy || 'Hemanthi Basnayake')}
              </div>
              <!-- Generous space for physical signature & stamp -->
              <div style="height: 16mm;"></div>
              <div style="border-top: 1px dotted #000; width: 100%;"></div>
              <div style="font-size: 7.2pt; font-weight: bold; margin-top: 2px;">${escapeHtml(p.checkedTitle || currentComp.checkedTitle || 'Accountant')}</div>
            </div>
          </div>

          <!-- Right: Authorized By (Director) -->
          <div style="display: flex; align-items: flex-start; gap: 8px;">
            <div style="font-weight: bold; font-size: 7.8pt; line-height: 1.4; padding-top: 1px;">
              <div style="height: 16px;">Authorized By</div>
            </div>
            <div style="width: 55mm; text-align: center;">
              <div style="font-weight: bold; font-size: 8pt; height: 16px; line-height: 16px; text-align: right; padding-right: 6px;">
                ${escapeHtml(p.authorizedSignatory || currentComp.authorizedSignatory || 'Shaameel Mohideen')}
              </div>
              <!-- Generous space for physical signature & stamp -->
              <div style="height: 16mm;"></div>
              <div style="border-top: 1px dotted #000; width: 100%;"></div>
              <div style="font-size: 7.2pt; font-weight: bold; margin-top: 2px;">${escapeHtml(p.authorizedTitle || currentComp.authorizedTitle || 'Director')}</div>
            </div>
          </div>
        </div>

        <!-- Date & Bank Details -->
        <div style="font-size: 7.5pt; line-height: 1.35; margin-bottom: 0;">
          <div><strong>Date</strong> : ${escapeHtml(invoiceDate)}</div>
          <div><strong>Beneficiary</strong>: ${escapeHtml(p.debitAccountName || currentComp.debitAccountName || 'Spillburg Holdings (Private) Limited')}</div>
          <div style="display: grid; grid-template-columns: 20mm 1fr; gap: 1px;">
            <span><strong>Bank</strong></span><span>: ${escapeHtml(p.bankName || currentComp.bankName || 'Nations Trust Bank PLC')}</span>
            <span><strong>Branch</strong></span><span>: ${escapeHtml(p.bankBranch || currentComp.bankBranch || 'Borella Branch')}</span>
            <span><strong>Address</strong></span><span>: ${escapeHtml(p.bankAddress || currentComp.bankAddress || '67 D.S. Senanayake Mawatha, Colombo 08.').replace(/\n/g, ' ')}</span>
            <span><strong>Ac No</strong></span><span>: <strong>${escapeHtml(p.debitAccountNo || currentComp.debitAccountNo || '1001 5000 7554')}</strong></span>
            ${currentComp.swiftCode ? `<span><strong>Swift Code</strong></span><span>: <strong>${escapeHtml(currentComp.swiftCode)}</strong></span>` : ''}
          </div>
        </div>

      </div>

      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

function exportStaffCostCsv() {
  const p = activePayrollPeriod;
  if (!p) return;
  const emps = p.employees || [];
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const isSingleLkr = (currentComp.currencyMode === 'single') || (p.currencyMode === 'single') || (!currentComp.foreignCurrency && currentComp.baseCurrency === 'LKR') || (currentComp.foreignCurrency === 'LKR');
  const currCode = isSingleLkr ? 'LKR' : (currentComp.foreignCurrency || 'GBP');
  const rate = Number(p.exchangeRate) || (isSingleLkr ? 1 : 440);
  const dec = getPayrollDecimals(p, currentComp);

  let csvContent = `No,Employee,Total Employer Cost (${currCode})\n`;
  let totalCost = 0;

  emps.forEach((e, idx) => {
    const calc = getEmployeeCalculatedFields(e, rate);
    const empCost = isSingleLkr ? calc.totalEmployerLkr : calc.totalEmployerGbp;
    totalCost += empCost;
    const rawName = e.shortName || e.name || '';
    const formattedName = rawName.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());
    csvContent += `${e.no || (idx + 1)},"${formattedName.replace(/"/g, '""')}",${empCost.toFixed(dec)}\n`;
  });

  csvContent += `Total,,${totalCost.toFixed(dec)}\n`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Staff_Cost_Summary_${currCode}_${(p.month || 'period').replace(/\s+/g, '_')}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function getOverlayDomOrState(elId, fallbackVal) {
  const el = document.getElementById(elId);
  return el ? el.value : (fallbackVal ?? '');
}

function printEpfFormC() {
  const p = activePayrollPeriod;
  if (!p) return;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const state = buildEpfFormState(p, currentComp);

  const employerText = getOverlayDomOrState('epf_c_employer', state.employerText);
  const regNo = getOverlayDomOrState('epf_c_reg_no', state.epfRegNo);
  const monthYear = getOverlayDomOrState('epf_c_month_year', state.monthStr);
  const totalContrib = getOverlayDomOrState('epf_c_total_contrib', state.totalContribStr);
  const surcharges = getOverlayDomOrState('epf_c_surcharges', state.epfSurchargesStr);
  const totalRemittance = getOverlayDomOrState('epf_c_total_remittance', state.totalRemittanceStr);
  const chequeNo = getOverlayDomOrState('epf_c_cheque_no', state.epfChequeNo);
  const bankBranch = getOverlayDomOrState('epf_c_bank_branch', state.bankBranchText);
  const totalTot = getOverlayDomOrState('epf_c_total_tot', state.totalTotStr);
  const totalEr = getOverlayDomOrState('epf_c_total_er', state.totalErStr);
  const totalEe = getOverlayDomOrState('epf_c_total_ee', state.totalEeStr);
  const phone = getOverlayDomOrState('epf_c_phone', state.phoneStr);
  const dateVal = getOverlayDomOrState('epf_c_date', state.remittanceDate);

  let rowFieldsHtml = '';
  for (let i = 0; i < 35; i++) {
    const r = state.rows[i] || null;
    const name = getOverlayDomOrState(`epf_c_name_${i}`, r ? r.name : '');
    const nic = getOverlayDomOrState(`epf_c_nic_${i}`, r ? r.idNo : '');
    const mem = getOverlayDomOrState(`epf_c_mem_${i}`, r ? r.memberNo : '');
    const tot = getOverlayDomOrState(`epf_c_tot_${i}`, r ? r.epf20 : '');
    const er = getOverlayDomOrState(`epf_c_er_${i}`, r ? r.epf12 : '');
    const ee = getOverlayDomOrState(`epf_c_ee_${i}`, r ? r.epf8 : '');
    const earn = getOverlayDomOrState(`epf_c_earn_${i}`, r ? r.totalEarnings : '');

    if (!name && !nic && !mem && !tot && !er && !ee && !earn) continue;

    const pName = getEpfFieldPos(`epf_c_name_${i}`);
    const pNic = getEpfFieldPos(`epf_c_nic_${i}`);
    const pMem = getEpfFieldPos(`epf_c_mem_${i}`);
    const pTot = getEpfFieldPos(`epf_c_tot_${i}`);
    const pEr = getEpfFieldPos(`epf_c_er_${i}`);
    const pEe = getEpfFieldPos(`epf_c_ee_${i}`);
    const pEarn = getEpfFieldPos(`epf_c_earn_${i}`);

    rowFieldsHtml += `
      <div class="field" style="left: ${pName.left}; top: ${pName.top}; width: ${pName.width}; height: ${pName.height}; font-size: 6.8pt; font-weight: 400; font-family: Arial, Helvetica, sans-serif; padding-left: 2px;">${escapeHtml((name || '').toUpperCase())}</div>
      <div class="field" style="left: ${pNic.left}; top: ${pNic.top}; width: ${pNic.width}; height: ${pNic.height}; justify-content: center; font-size: 6.5pt;">${escapeHtml(nic)}</div>
      <div class="field" style="left: ${pMem.left}; top: ${pMem.top}; width: ${pMem.width}; height: ${pMem.height}; justify-content: center; font-size: 6.5pt;">${escapeHtml(mem)}</div>
      <div class="field" style="left: ${pTot.left}; top: ${pTot.top}; width: ${pTot.width}; height: ${pTot.height}; justify-content: flex-end; padding-right: 3px; font-size: 6.5pt; font-weight: bold;">${escapeHtml(tot)}</div>
      <div class="field" style="left: ${pEr.left}; top: ${pEr.top}; width: ${pEr.width}; height: ${pEr.height}; justify-content: flex-end; padding-right: 3px; font-size: 6.5pt;">${escapeHtml(er)}</div>
      <div class="field" style="left: ${pEe.left}; top: ${pEe.top}; width: ${pEe.width}; height: ${pEe.height}; justify-content: flex-end; padding-right: 3px; font-size: 6.5pt;">${escapeHtml(ee)}</div>
      <div class="field" style="left: ${pEarn.left}; top: ${pEarn.top}; width: ${pEarn.width}; height: ${pEarn.height}; justify-content: flex-end; padding-right: 3px; font-size: 6.5pt;">${escapeHtml(earn)}</div>
    `;
  }

  // Header & Summary Field positions
  const pEmployer = getEpfFieldPos('epf_c_employer');
  const pReg = getEpfFieldPos('epf_c_reg_no');
  const pMonth = getEpfFieldPos('epf_c_month_year');
  const pContrib = getEpfFieldPos('epf_c_total_contrib');
  const pSurch = getEpfFieldPos('epf_c_surcharges');
  const pRemit = getEpfFieldPos('epf_c_total_remittance');
  const pCheque = getEpfFieldPos('epf_c_cheque_no');
  const pBank = getEpfFieldPos('epf_c_bank_branch');
  const pTot = getEpfFieldPos('epf_c_total_tot');
  const pEr = getEpfFieldPos('epf_c_total_er');
  const pEe = getEpfFieldPos('epf_c_total_ee');
  const pPhone = getEpfFieldPos('epf_c_phone');
  const pDate = getEpfFieldPos('epf_c_date');

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Central Bank of Sri Lanka - EPF Form C</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 0;
        }
        * { box-sizing: border-box; }
        html, body {
          margin: 0;
          padding: 0;
          width: 210mm;
          height: 297mm;
          background: #fff;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .print-sheet {
          position: relative;
          width: 210mm;
          height: 271.7mm;
          margin: 0 auto;
          background-image: url('/public/form_c_page1.png');
          background-size: 100% 100%;
          background-repeat: no-repeat;
          overflow: hidden;
        }
        .field {
          position: absolute;
          box-sizing: border-box;
          font-family: 'Courier New', Courier, monospace;
          color: #000;
          overflow: hidden;
          white-space: nowrap;
          display: flex;
          align-items: center;
          line-height: 1;
        }
      </style>
    </head>
    <body>
      <div class="print-sheet">
        <!-- Top Left Employer Name & Address (M-13 Box) -->
        <div class="field" style="left: ${pEmployer.left}; top: ${pEmployer.top}; width: ${pEmployer.width}; height: ${pEmployer.height}; font-size: 8pt; font-weight: 400; font-family: Arial, Helvetica, sans-serif; white-space: pre-line; line-height: 1.35; display: flex; flex-direction: column; justify-content: flex-start; align-items: flex-start; padding: 2px 4px;">${escapeHtml(employerText)}</div>

        <!-- Row 1: Reg No -->
        <div class="field" style="left: ${pReg.left}; top: ${pReg.top}; width: ${pReg.width}; height: ${pReg.height}; justify-content: center; font-size: 8.5pt; font-weight: bold;">${escapeHtml(regNo)}</div>
        <!-- Row 2: Month and Year -->
        <div class="field" style="left: ${pMonth.left}; top: ${pMonth.top}; width: ${pMonth.width}; height: ${pMonth.height}; justify-content: center; font-size: 8.5pt; font-weight: bold;">${escapeHtml(monthYear)}</div>

        <!-- Remittance Box in the full amount cell from 74.0% to 89.2% -->
        <div class="field" style="left: ${pContrib.left}; top: ${pContrib.top}; width: ${pContrib.width}; height: ${pContrib.height}; justify-content: flex-end; padding-right: 6px; font-size: 8pt; font-weight: bold;">${escapeHtml(totalContrib)}</div>
        <div class="field" style="left: ${pSurch.left}; top: ${pSurch.top}; width: ${pSurch.width}; height: ${pSurch.height}; justify-content: flex-end; padding-right: 6px; font-size: 8pt;">${escapeHtml(surcharges)}</div>
        <div class="field" style="left: ${pRemit.left}; top: ${pRemit.top}; width: ${pRemit.width}; height: ${pRemit.height}; justify-content: flex-end; padding-right: 6px; font-size: 8.5pt; font-weight: 400;">${escapeHtml(totalRemittance)}</div>

        <!-- Cheque No and Bank Branch on dotted lines (bank/branch displayed as two lines) -->
        <div class="field" style="left: ${pCheque.left}; top: ${pCheque.top}; width: ${pCheque.width}; height: ${pCheque.height}; font-size: 7.5pt; font-weight: bold;">${escapeHtml(chequeNo)}</div>
        <div class="field" style="left: ${pBank.left}; top: ${pBank.top}; width: ${pBank.width}; height: ${pBank.height}; font-size: 7.5pt; font-weight: 600; white-space: pre-line; line-height: 1.25; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;">${escapeHtml(bankBranch)}</div>

        ${rowFieldsHtml}

        <!-- Total Row at top: 85.3% (Total Earnings cumulative total removed as there is no statutory box for it) -->
        <div class="field" style="left: ${pTot.left}; top: ${pTot.top}; width: ${pTot.width}; height: ${pTot.height}; justify-content: flex-end; padding-right: 3px; font-weight: 400; font-size: 7pt;">${escapeHtml(totalTot)}</div>
        <div class="field" style="left: ${pEr.left}; top: ${pEr.top}; width: ${pEr.width}; height: ${pEr.height}; justify-content: flex-end; padding-right: 3px; font-weight: 400; font-size: 7pt;">${escapeHtml(totalEr)}</div>
        <div class="field" style="left: ${pEe.left}; top: ${pEe.top}; width: ${pEe.width}; height: ${pEe.height}; justify-content: flex-end; padding-right: 3px; font-weight: 400; font-size: 7pt;">${escapeHtml(totalEe)}</div>

        <!-- Clean bottom contact details without overlapping pre-printed text -->
        <div class="field" style="left: ${pPhone.left}; top: ${pPhone.top}; width: ${pPhone.width}; height: ${pPhone.height}; font-size: 7.5pt; font-weight: 600;">${escapeHtml(phone)}</div>
        <div class="field" style="left: ${pDate.left}; top: ${pDate.top}; width: ${pDate.width}; height: ${pDate.height}; font-size: 7.5pt; font-weight: 600;">${escapeHtml(dateVal)}</div>
      </div>
      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}

function printEtfFormR4() {
  const p = activePayrollPeriod;
  if (!p) return;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const state = buildEtfFormState(p, currentComp);

  const employer = getOverlayDomOrState('etf_r4_employer', state.employerText);
  const empNo = getOverlayDomOrState('etf_r4_emp_no', state.etfRegNo);
  const monthYear = getOverlayDomOrState('etf_r4_month_year', state.monthStr);
  const empCount = getOverlayDomOrState('etf_r4_emp_count', state.empCountStr);
  const contrib = getOverlayDomOrState('etf_r4_contrib', state.contribStr);
  const surcharge = getOverlayDomOrState('etf_r4_surcharge', state.etfSurchargeStr);
  const charges = getOverlayDomOrState('etf_r4_charges', state.etfBankChargesStr);
  const total = getOverlayDomOrState('etf_r4_total', state.totalRemittanceStr);
  const chequeNo = getOverlayDomOrState('etf_r4_cheque', state.etfChequeNo);
  const bankBranch = getOverlayDomOrState('etf_r4_bank_branch', state.bankBranchText);
  const totRs = getOverlayDomOrState('etf_r4_tot_rs', state.totRsStr);
  const totCts = getOverlayDomOrState('etf_r4_tot_cts', state.totCtsStr);
  const clarification = getOverlayDomOrState('etf_r4_clarification', state.clarificationStr);
  const phone = getOverlayDomOrState('etf_r4_phone', state.phoneStr);
  const email = getOverlayDomOrState('etf_r4_email', state.emailStr);
  const dateVal = getOverlayDomOrState('etf_r4_date', state.remittanceDate);

  let rowFieldsHtml = '';
  for (let r = 0; r < 15; r++) {
    const rowState = state.rows[r] || null;
    const name = getOverlayDomOrState(`etf_r4_name_${r}`, rowState ? rowState.name : '');
    const nic = getOverlayDomOrState(`etf_r4_nic_${r}`, rowState ? rowState.nic : '');
    const mem = getOverlayDomOrState(`etf_r4_mem_${r}`, rowState ? rowState.memberNo : '');
    const rs = getOverlayDomOrState(`etf_r4_rs_${r}`, rowState ? rowState.rs : '');
    const cts = getOverlayDomOrState(`etf_r4_cts_${r}`, rowState ? rowState.cts : '');

    if (!name && !nic && !mem && !rs && !cts) continue;

    const pName = getEtfFieldPos(`etf_r4_name_${r}`);
    const pNic = getEtfFieldPos(`etf_r4_nic_${r}`);
    const pMem = getEtfFieldPos(`etf_r4_mem_${r}`);
    const pRs = getEtfFieldPos(`etf_r4_rs_${r}`);
    const pCts = getEtfFieldPos(`etf_r4_cts_${r}`);

    rowFieldsHtml += `
      <div class="field" style="left: ${pName.left}; top: ${pName.top}; width: ${pName.width}; height: ${pName.height}; font-size: 7.5pt; font-weight: 400; font-family: Arial, Helvetica, sans-serif;">${escapeHtml((name || '').toUpperCase())}</div>
      <div class="field" style="left: ${pNic.left}; top: ${pNic.top}; width: ${pNic.width}; height: ${pNic.height}; justify-content: center; font-size: 7.5pt;">${escapeHtml(nic)}</div>
      <div class="field" style="left: ${pMem.left}; top: ${pMem.top}; width: ${pMem.width}; height: ${pMem.height}; justify-content: center; font-size: 7.5pt;">${escapeHtml(mem)}</div>
      <div class="field" style="left: ${pRs.left}; top: ${pRs.top}; width: ${pRs.width}; height: ${pRs.height}; justify-content: flex-end; font-size: 8pt; font-weight: bold;">${escapeHtml(rs)}</div>
      <div class="field" style="left: ${pCts.left}; top: ${pCts.top}; width: ${pCts.width}; height: ${pCts.height}; justify-content: center; font-size: 8pt;">${escapeHtml(cts)}</div>
    `;
  }

  // Header & Summary Field positions
  const pEmployer = getEtfFieldPos('etf_r4_employer');
  const pEmpNo = getEtfFieldPos('etf_r4_emp_no');
  const pMonthYear = getEtfFieldPos('etf_r4_month_year');
  const pEmpCount = getEtfFieldPos('etf_r4_emp_count');
  const pContrib = getEtfFieldPos('etf_r4_contrib');
  const pSurcharge = getEtfFieldPos('etf_r4_surcharge');
  const pCharges = getEtfFieldPos('etf_r4_charges');
  const pTotal = getEtfFieldPos('etf_r4_total');
  const pCheque = getEtfFieldPos('etf_r4_cheque');
  const pBank = getEtfFieldPos('etf_r4_bank_branch');
  const pTotRs = getEtfFieldPos('etf_r4_tot_rs');
  const pTotCts = getEtfFieldPos('etf_r4_tot_cts');
  const pClarification = getEtfFieldPos('etf_r4_clarification');
  const pPhone = getEtfFieldPos('etf_r4_phone');
  const pEmail = getEtfFieldPos('etf_r4_email');
  const pDate = getEtfFieldPos('etf_r4_date');

  const printWin = window.open('', '_blank');
  if (!printWin) {
    alert('Please allow popups to open the print view.');
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Employees' Trust Fund Board - ETF Form R-4</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 0;
        }
        * { box-sizing: border-box; }
        html, body {
          margin: 0;
          padding: 0;
          width: 210mm;
          height: 297mm;
          background: #fff;
          overflow: hidden;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .print-sheet {
          position: relative;
          width: 210mm;
          height: 243.1mm;
          margin: 26.9mm auto;
          background-image: url('/public/form_r4_page1.png');
          background-size: 100% 100%;
          background-repeat: no-repeat;
          page-break-inside: avoid;
          page-break-after: avoid;
          break-inside: avoid;
          break-after: avoid;
          overflow: hidden;
        }
        .field {
          position: absolute;
          box-sizing: border-box;
          font-family: 'Courier New', Courier, monospace;
          color: #000;
          overflow: hidden;
          white-space: nowrap;
          display: flex;
          align-items: center;
          line-height: 1;
        }
      </style>
    </head>
    <body>
      <div class="print-sheet">
        <div class="field" style="left: ${pEmployer.left}; top: ${pEmployer.top}; width: ${pEmployer.width}; height: ${pEmployer.height}; white-space: pre-wrap; font-size: 8pt; font-weight: 400; font-family: Arial, Helvetica, sans-serif; align-items: flex-start; line-height: 1.35; padding: 2px 4px;">${escapeHtml(employer)}</div>
        <div class="field" style="left: ${pEmpNo.left}; top: ${pEmpNo.top}; width: ${pEmpNo.width}; height: ${pEmpNo.height}; justify-content: center; font-size: 8.5pt; font-weight: bold;">${escapeHtml(empNo)}</div>
        <div class="field" style="left: ${pMonthYear.left}; top: ${pMonthYear.top}; width: ${pMonthYear.width}; height: ${pMonthYear.height}; justify-content: center; font-size: 8.5pt; font-weight: bold;">${escapeHtml(monthYear)}</div>
        <div class="field" style="left: ${pEmpCount.left}; top: ${pEmpCount.top}; width: ${pEmpCount.width}; height: ${pEmpCount.height}; justify-content: center; font-size: 8.5pt; font-weight: bold;">${escapeHtml(empCount)}</div>

        <div class="field" style="left: ${pContrib.left}; top: ${pContrib.top}; width: ${pContrib.width}; height: ${pContrib.height}; justify-content: flex-end; font-size: 8pt; font-weight: bold;">${escapeHtml(contrib)}</div>
        <div class="field" style="left: ${pSurcharge.left}; top: ${pSurcharge.top}; width: ${pSurcharge.width}; height: ${pSurcharge.height}; justify-content: flex-end; font-size: 8pt;">${escapeHtml(surcharge)}</div>
        <div class="field" style="left: ${pCharges.left}; top: ${pCharges.top}; width: ${pCharges.width}; height: ${pCharges.height}; justify-content: flex-end; font-size: 8pt;">${escapeHtml(charges)}</div>
        <div class="field" style="left: ${pTotal.left}; top: ${pTotal.top}; width: ${pTotal.width}; height: ${pTotal.height}; justify-content: flex-end; font-size: 8pt; font-weight: 400;">${escapeHtml(total)}</div>
        <div class="field" style="left: ${pCheque.left}; top: ${pCheque.top}; width: ${pCheque.width}; height: ${pCheque.height}; font-size: 7.5pt;">${escapeHtml(chequeNo)}</div>
        <div class="field" style="left: ${pBank.left}; top: ${pBank.top}; width: ${pBank.width}; height: ${pBank.height}; white-space: pre-wrap; font-size: 7.5pt; align-items: flex-start; line-height: 1.2;">${escapeHtml(bankBranch)}</div>

        ${rowFieldsHtml}

        <div class="field" style="left: ${pTotRs.left}; top: ${pTotRs.top}; width: ${pTotRs.width}; height: ${pTotRs.height}; justify-content: flex-end; font-size: 8pt; font-weight: 400;">${escapeHtml(totRs)}</div>
        <div class="field" style="left: ${pTotCts.left}; top: ${pTotCts.top}; width: ${pTotCts.width}; height: ${pTotCts.height}; justify-content: center; font-size: 8pt; font-weight: 400;">${escapeHtml(totCts)}</div>

        <div class="field" style="left: ${pClarification.left}; top: ${pClarification.top}; width: ${pClarification.width}; height: ${pClarification.height}; white-space: pre-wrap; font-size: 7pt; align-items: flex-start;">${escapeHtml(clarification)}</div>

        <div class="field" style="left: ${pPhone.left}; top: ${pPhone.top}; width: ${pPhone.width}; height: ${pPhone.height}; font-size: 7.5pt;">${escapeHtml(phone)}</div>
        <div class="field" style="left: ${pEmail.left}; top: ${pEmail.top}; width: ${pEmail.width}; height: ${pEmail.height}; font-size: 7.5pt;">${escapeHtml(email)}</div>
        <div class="field" style="left: ${pDate.left}; top: ${pDate.top}; width: ${pDate.width}; height: ${pDate.height}; font-size: 7.5pt;">${escapeHtml(dateVal)}</div>
      </div>
      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
}


function exportEtfFormR4Csv() {
  const p = activePayrollPeriod;
  if (!p) return;
  const currentComp = (payrollData?.companies || []).find(c => c.id === p.companyId) || (payrollData?.companies && payrollData.companies[0]) || { name: 'APADMI SL (PRIVATE) LIMITED' };
  const state = buildEtfFormState(p, currentComp);
  const regNo = getOverlayDomOrState('etf_r4_emp_no', state.etfRegNo);
  const chequeNo = getOverlayDomOrState('etf_r4_cheque', state.etfChequeNo);

  const rows = [];
  rows.push(["EMPLOYEES' TRUST FUND BOARD - ETF FORM R-4 (ADVICE OF REMITTANCE)"]);
  rows.push([`Employer ETF Reg No: ${regNo}`, `Period: ${p.month || ''}`]);
  rows.push([`Employer Name: ${currentComp.name || ''}`, `Cheque No: ${chequeNo}`]);
  rows.push([]);
  rows.push(["Serial No.", "Member Name", "National Identity Card No.", "Member No.", "Contribution (Rs.)", "Contribution (Cts.)"]);

  let sumEtf3 = 0;
  let serialIdx = 0;
  for (let r = 0; r < 15; r++) {
    const rowState = state.rows[r] || null;
    const name = getOverlayDomOrState(`etf_r4_name_${r}`, rowState ? rowState.name : '').trim();
    const nic = getOverlayDomOrState(`etf_r4_nic_${r}`, rowState ? rowState.nic : '').trim();
    const mem = getOverlayDomOrState(`etf_r4_mem_${r}`, rowState ? rowState.memberNo : '').trim();
    const rsStr = getOverlayDomOrState(`etf_r4_rs_${r}`, rowState ? rowState.rs : '').trim();
    const ctsStr = getOverlayDomOrState(`etf_r4_cts_${r}`, rowState ? rowState.cts : '').trim();

    if (!name && !nic && !mem && !rsStr && !ctsStr) continue;
    serialIdx++;
    const rsNum = parseFloat(rsStr.replace(/,/g, '')) || 0;
    const ctsNum = (parseFloat(ctsStr.replace(/,/g, '')) || 0) / 100;
    sumEtf3 += rsNum + ctsNum;

    rows.push([String(serialIdx).padStart(2, '0'), name.toUpperCase(), nic, mem, rsStr, ctsStr]);
  }

  const totalRs = Math.floor(sumEtf3);
  const totalCts = Math.round((sumEtf3 - totalRs) * 100);
  rows.push([]);
  rows.push(["TOTAL", "", "", "", totalRs, String(totalCts).padStart(2, '0')]);

  const csvContent = "\uFEFF" + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ETF_Form_R4_${(p.month || 'payroll').replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}


function appendTaskUpdatePrefix(notesTextareaId) {
  const notesEl = document.getElementById(notesTextareaId);
  if (!notesEl) return;
  const val = notesEl.value.trimEnd();
  if (!val) {
    notesEl.value = 'Notes - ';
  } else {
    notesEl.value = val + '\nUpdate - ';
  }
  notesEl.focus();
  notesEl.setSelectionRange(notesEl.value.length, notesEl.value.length);
}

function undoGeneratedTaskNotes(notesTextareaId, undoBtnId) {
  const notesEl = document.getElementById(notesTextareaId);
  const undoBtn = undoBtnId ? document.getElementById(undoBtnId) : null;
  if (notesEl && typeof notesEl.dataset.prevNotes === 'string') {
    notesEl.value = notesEl.dataset.prevNotes;
    delete notesEl.dataset.prevNotes;
    notesEl.focus();
  }
  if (undoBtn) {
    undoBtn.classList.add('hidden');
  }
}

// Auto-generate detailed action notes from task title in Zaharan's tracker style
async function generateTaskNotes(titleInputId, notesTextareaId, workstreamSelectId, requesterSelectId, btnId, undoBtnId, mode = 'auto') {
  const titleEl = document.getElementById(titleInputId);
  const notesEl = document.getElementById(notesTextareaId);
  const btnEl = document.getElementById(btnId);
  const undoBtn = undoBtnId ? document.getElementById(undoBtnId) : null;

  const title = (titleEl ? titleEl.value : '').trim();
  if (!title) {
    alert('Please enter a Task / Procurement Title first to generate notes.');
    if (titleEl) titleEl.focus();
    return;
  }

  let workstream = '';
  let wsEl = null;
  if (workstreamSelectId) {
    wsEl = document.getElementById(workstreamSelectId);
    if (wsEl) {
      workstream = wsEl.value === '__CREATE_NEW__' ? (document.getElementById(workstreamSelectId + 'Custom')?.value || '') : wsEl.value;
    }
  }

  let requestedBy = '';
  if (requesterSelectId) {
    const reqEl = document.getElementById(requesterSelectId);
    if (reqEl) {
      requestedBy = reqEl.value === '__CREATE_NEW__' ? (document.getElementById(requesterSelectId + 'Custom')?.value || '') : reqEl.value;
    }
  }

  const existingNotes = notesEl ? notesEl.value.trim() : '';

  const originalBtnHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = `
      <i data-lucide="loader-2" class="w-3.5 h-3.5 text-emerald-700 animate-spin"></i>
      <span>Generating...</span>
    `;
    if (window.lucide) lucide.createIcons();
  }

  try {
    const res = await fetch('/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        title: title,
        workstream: workstream || 'Office Operations',
        requestedBy: requestedBy || (currentUser ? currentUser.fullName : 'Mr. Shameel'),
        existingNotes: existingNotes,
        mode: mode
      })
    });
    const data = await res.json();
    if (data.success && data.notes) {
      if (notesEl) {
        if (notesEl.value.trim() && notesEl.value.trim() !== data.notes.trim()) {
          notesEl.dataset.prevNotes = notesEl.value;
          if (undoBtn) undoBtn.classList.remove('hidden');
        }
        notesEl.value = data.notes;
        notesEl.focus();
      }
      // Auto-select suggested workstream if the dropdown is currently on default
      if (wsEl && data.suggestedWorkstream && ['Office Operations', 'Operational Task', ''].includes(workstream)) {
        if (wsEl.tagName === 'SELECT') {
          const matchingOpt = Array.from(wsEl.options).find(o => o.value.toLowerCase() === data.suggestedWorkstream.toLowerCase());
          if (matchingOpt) wsEl.value = matchingOpt.value;
        } else if (wsEl.tagName === 'INPUT') {
          wsEl.value = data.suggestedWorkstream;
        }
      }
      if (btnEl) {
        btnEl.innerHTML = `
          <i data-lucide="check" class="w-3.5 h-3.5 text-emerald-700"></i>
          <span>Generated!</span>
        `;
        if (window.lucide) lucide.createIcons();
        setTimeout(() => {
          if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = originalBtnHtml;
            if (window.lucide) lucide.createIcons();
          }
        }, 1800);
      }
    } else {
      alert(data.error || 'Failed to generate notes.');
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = originalBtnHtml;
        if (window.lucide) lucide.createIcons();
      }
    }
  } catch (err) {
    alert('Error connecting to AI note generator: ' + err.message);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = originalBtnHtml;
      if (window.lucide) lucide.createIcons();
    }
  }
}


// ---------------- GLOBAL COMMAND PALETTE (CTRL+K / CMD+K) ----------------
let cmdPaletteSelectedIdx = 0;
let cmdPaletteResults = [];

function openGlobalCommandPalette() {
  let modal = document.getElementById('globalCommandPaletteModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'globalCommandPaletteModal';
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[99999] flex items-start justify-center pt-16 md:pt-24 px-4 fade-in';
    modal.onclick = (e) => {
      if (e.target === modal) closeGlobalCommandPalette();
    };
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col" onclick="e.stopPropagation()">
        <!-- Search Input Header -->
        <div class="p-3.5 border-b border-slate-200 flex items-center gap-3 bg-slate-50">
          <i data-lucide="search" class="w-5 h-5 text-purple-600 shrink-0"></i>
          <input type="text" id="cmdPaletteInput" placeholder="Search tasks, client files, tax records, or ask SpillburgAI..." oninput="handleCommandPaletteInput(this.value)" onkeydown="handleCommandPaletteKeydown(event)" class="w-full bg-transparent border-none text-sm text-slate-900 focus:outline-none font-medium placeholder:text-slate-400">
          <kbd class="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-mono text-slate-500 shadow-2xs shrink-0">ESC to close</kbd>
        </div>

        <!-- Dynamic Results List -->
        <div id="cmdPaletteResultsList" class="max-h-[380px] overflow-y-auto p-2 divide-y divide-slate-100"></div>

        <!-- Footer / Shortcuts -->
        <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
          <div class="flex items-center gap-3">
            <span><strong>&uarr; &darr;</strong> navigate</span>
            <span><strong>Enter</strong> select</span>
            <span><strong>ESC</strong> close</span>
          </div>
          <span class="text-purple-600 font-semibold flex items-center gap-1">
            <i data-lucide="sparkles" class="w-3 h-3"></i> SpillburgAI Global Palette
          </span>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  } else {
    modal.classList.remove('hidden');
  }

  const inp = document.getElementById('cmdPaletteInput');
  if (inp) {
    inp.value = '';
    setTimeout(() => inp.focus(), 50);
  }
  handleCommandPaletteInput('');
  if (window.lucide) lucide.createIcons();
}

function closeGlobalCommandPalette() {
  const modal = document.getElementById('globalCommandPaletteModal');
  if (modal) modal.classList.add('hidden');
}

function handleCommandPaletteInput(q) {
  const listEl = document.getElementById('cmdPaletteResultsList');
  if (!listEl) return;
  const cleanQ = (q || '').trim().toLowerCase();
  cmdPaletteResults = [];
  cmdPaletteSelectedIdx = 0;

  // 1. Navigation options
  const navOptions = [
    { title: "Operations Tracker", subtitle: "Deliverables, follow-ups & team checklists", icon: "check-square", action: () => switchView('operations') },
    { title: "Customer Files Database", subtitle: "Archived physical files, cupboards & boxes", icon: "folder", action: () => switchView('customer-files') },
    { title: "Financial & Tax Register", subtitle: "TINs, IRD PINs, SSIDs & compliance checklists", icon: "file-text", action: () => switchView('financial-files') },
    { title: "Corporate Payroll & Slips", subtitle: "APADMI, Spillburg Vacation, EPF & ETF returns", icon: "calculator", action: () => switchView('payroll') },
    { title: "SpillburgAI Assistant", subtitle: "Corporate intelligence & task automation chat", icon: "sparkles", action: () => switchView('spillburg-ai') }
  ];

  if (!cleanQ) {
    cmdPaletteResults = navOptions;
  } else {
    // Dynamic 'Ask AI' option first if query looks like a question or command
    cmdPaletteResults.push({
      title: `Ask SpillburgAI: "${q}"`,
      subtitle: "Query live databases or analyze with Gemini AI",
      icon: "sparkles",
      isAi: true,
      action: () => {
        switchView('spillburg-ai');
        setTimeout(() => {
          const inp = document.getElementById('spillburgAiInput');
          if (inp) {
            inp.value = q;
            sendSpillburgAiMessage();
          }
        }, 150);
      }
    });

    // Match Customer Files
    if (typeof customerRecords !== 'undefined' && Array.isArray(customerRecords)) {
      customerRecords.forEach(c => {
        const name = (c['Company Name'] || '').toLowerCase();
        const reg = (c['Registration No'] || '').toLowerCase();
        if (name.includes(cleanQ) || reg.includes(cleanQ)) {
          cmdPaletteResults.push({
            title: c['Company Name'],
            subtitle: `Customer File: ${c['Cupboard']} -> ${c['Box No']} (Reg: ${c['Registration No'] || 'N/A'})`,
            icon: "folder",
            action: () => {
              switchView('customer-files');
              setTimeout(() => {
                const inp = document.getElementById('customerSearchInput');
                if (inp) { inp.value = c['Company Name']; handleCustomerFilter(); }
              }, 100);
            }
          });
        }
      });
    }

    // Match Financial Files
    if (typeof financialRecords !== 'undefined' && Array.isArray(financialRecords)) {
      financialRecords.forEach(f => {
        const name = (f.entityName || '').toLowerCase();
        const tin = (f.tinNo || '').toLowerCase();
        if (name.includes(cleanQ) || tin.includes(cleanQ)) {
          cmdPaletteResults.push({
            title: f.entityName,
            subtitle: `Financial DB: TIN ${f.tinNo || 'N/A'} · IRD PIN ${f.irdPin || 'N/A'} · ${f.filingStatus || 'Pending'}`,
            icon: "file-text",
            action: () => {
              switchView('financial-files');
              setTimeout(() => {
                const inp = document.getElementById('finSearchInput');
                if (inp) { inp.value = f.entityName; handleFinancialFilter(); }
              }, 100);
            }
          });
        }
      });
    }

    // Match Operations Tasks
    if (typeof operationsTasks !== 'undefined' && Array.isArray(operationsTasks)) {
      operationsTasks.forEach(t => {
        const title = (t.title || '').toLowerCase();
        const assignee = (t.assignedTo || '').toLowerCase();
        const no = String(t.no || '');
        if (title.includes(cleanQ) || assignee.includes(cleanQ) || no === cleanQ) {
          cmdPaletteResults.push({
            title: `#${t.no} ${t.title}`,
            subtitle: `Task: ${t.assignedTo} · [${t.status}] · ${t.workstream || 'Operations'}`,
            icon: "check-square",
            action: () => {
              switchView('operations');
              setTimeout(() => {
                const inp = document.getElementById('opsSearchInput');
                if (inp) { inp.value = '#' + t.no; handleOperationsFilter(); }
              }, 100);
            }
          });
        }
      });
    }

    // Navigation matches
    navOptions.forEach(n => {
      if (n.title.toLowerCase().includes(cleanQ)) {
        cmdPaletteResults.push(n);
      }
    });
  }

  renderCommandPaletteResults();
}

function renderCommandPaletteResults() {
  const listEl = document.getElementById('cmdPaletteResultsList');
  if (!listEl) return;
  const items = cmdPaletteResults.slice(0, 10);
  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="p-8 text-center text-slate-400 text-xs">
        No matches found. Press Enter to ask SpillburgAI or refine your search.
      </div>
    `;
    return;
  }

  listEl.innerHTML = items.map((it, idx) => {
    const isSelected = idx === cmdPaletteSelectedIdx;
    return `
      <div onclick="executeCommandPaletteItem(${idx})" class="p-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${isSelected ? 'bg-purple-50 text-purple-900 border border-purple-200' : 'hover:bg-slate-50 text-slate-700'}">
        <div class="w-8 h-8 rounded-lg ${it.isAi ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'} flex items-center justify-center shrink-0">
          <i data-lucide="${it.icon || 'circle'}" class="w-4 h-4"></i>
        </div>
        <div class="flex-1 min-w-0">
          <div class="font-semibold text-xs truncate">${escapeHtml(it.title)}</div>
          <div class="text-[11px] text-slate-400 truncate">${escapeHtml(it.subtitle || '')}</div>
        </div>
        ${isSelected ? '<kbd class="text-[10px] bg-purple-200 text-purple-800 px-1.5 py-0.5 rounded font-mono font-bold">↵</kbd>' : ''}
      </div>
    `;
  }).join('');
  if (window.lucide) lucide.createIcons();
}

function executeCommandPaletteItem(idx) {
  const item = cmdPaletteResults[idx];
  if (item && typeof item.action === 'function') {
    closeGlobalCommandPalette();
    item.action();
  }
}

function handleCommandPaletteKeydown(e) {
  const max = Math.min(cmdPaletteResults.length, 10);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (max > 0) {
      cmdPaletteSelectedIdx = (cmdPaletteSelectedIdx + 1) % max;
      renderCommandPaletteResults();
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (max > 0) {
      cmdPaletteSelectedIdx = (cmdPaletteSelectedIdx - 1 + max) % max;
      renderCommandPaletteResults();
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    executeCommandPaletteItem(cmdPaletteSelectedIdx);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeGlobalCommandPalette();
  }
}

// Global Ctrl+K / Cmd+K listener
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openGlobalCommandPalette();
  }
});
