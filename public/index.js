// ----------------------------------------------------
// STATE MANAGEMENT
// ----------------------------------------------------
let chatModels = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-3.5-flash'
];

let embeddingModels = [
  'text-embedding-004',
  'gemini-embedding-2'
];

let testResults = {}; // Key: "model:sdk:keyType" -> Value: { success, text, error, status, latencyMs }
let isBulkRunning = false;
let cancelRequested = false;

// ----------------------------------------------------
// DOM ELEMENTS
// ----------------------------------------------------
const inputs = {
  newFreeKey: document.getElementById('newFreeKey'),
  oldFreeKey: document.getElementById('oldFreeKey'),
  paidKey: document.getElementById('paidKey'),
  testPrompt: document.getElementById('testPrompt'),
  delayInput: document.getElementById('delayInput'),
  sdkSelect: document.getElementById('sdkSelect'),
  keySelect: document.getElementById('keySelect'),
  modelSelect: document.getElementById('modelSelect'),
  searchSelect: document.getElementById('searchSelect')
};

const buttons = {
  saveKeys: document.getElementById('saveKeysBtn'),
  clearKeys: document.getElementById('clearKeysBtn'),
  refreshModels: document.getElementById('refreshModelsBtn'),
  runSingle: document.getElementById('runSingleBtn'),
  runAll: document.getElementById('runAllBtn'),
  runGenerative: document.getElementById('runGenerativeBtn'),
  runEmbedding: document.getElementById('runEmbeddingBtn'),
  cancelRun: document.getElementById('cancelRunBtn')
};

const progress = {
  container: document.getElementById('progressContainer'),
  statusText: document.getElementById('progressStatusText'),
  percent: document.getElementById('progressPercent'),
  bar: document.getElementById('progressBar')
};

const matrixBody = document.getElementById('matrixBody');
const embeddingMatrixBody = document.getElementById('embeddingMatrixBody');
const successRateLabel = document.getElementById('successRateLabel');

// Modal Elements
const modal = {
  overlay: document.getElementById('detailsModal'),
  closeBtn: document.getElementById('closeModalBtn'),
  title: document.getElementById('modalTitle'),
  model: document.getElementById('modalModel'),
  sdk: document.getElementById('modalSDK'),
  key: document.getElementById('modalKey'),
  latency: document.getElementById('modalLatency'),
  status: document.getElementById('modalStatus'),
  output: document.getElementById('modalOutput')
};

// ----------------------------------------------------
// INITIALIZATION
// ----------------------------------------------------
window.addEventListener('DOMContentLoaded', async () => {
  // 1. Load keys from localStorage or fallback to .env
  await loadCredentials();

  // 2. Build initial model list UI
  rebuildModelDropdown();
  rebuildMatrixTable();

  // 3. Setup event listeners
  buttons.saveKeys.addEventListener('click', saveKeysToStorage);
  buttons.clearKeys.addEventListener('click', clearKeysFromStorage);
  buttons.refreshModels.addEventListener('click', fetchModelsFromAPI);
  buttons.runSingle.addEventListener('click', handleRunSingle);
  buttons.runAll.addEventListener('click', handleRunAll);
  buttons.runGenerative.addEventListener('click', handleRunGenerative);
  buttons.runEmbedding.addEventListener('click', handleRunEmbedding);
  buttons.cancelRun.addEventListener('click', handleCancelRun);
  modal.closeBtn.addEventListener('click', closeModal);
  modal.overlay.addEventListener('click', (e) => {
    if (e.target === modal.overlay) closeModal();
  });

  // 4. Handle header checkbox cascade
  document.querySelectorAll('.search-filter').forEach(searchCheckbox => {
    searchCheckbox.addEventListener('change', (e) => {
      const keyType = e.target.dataset.keyType;
      const searchVal = e.target.dataset.search;
      const isChecked = e.target.checked;
      
      // Select all sdk checkboxes under this keyType and search option and sync them
      document.querySelectorAll(`.sdk-filter[data-key-type="${keyType}"][data-search="${searchVal}"]`).forEach(sdkBox => {
        sdkBox.checked = isChecked;
      });
    });
  });
});

// Helper: Sleep
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ----------------------------------------------------
// CREDENTIALS HANDLING
// ----------------------------------------------------
async function loadCredentials() {
  // Check LocalStorage first
  const newFree = localStorage.getItem('gemini_key_new_free') || '';
  const oldFree = localStorage.getItem('gemini_key_old_free') || '';
  const paid = localStorage.getItem('gemini_key_paid') || '';

  inputs.newFreeKey.value = newFree;
  inputs.oldFreeKey.value = oldFree;
  inputs.paidKey.value = paid;

  // If local storage is empty, try to fetch default keys from .env on backend
  if (!newFree && !oldFree && !paid) {
    try {
      const response = await fetch('/api/default-keys');
      const data = await response.json();
      if (data.success && data.keys) {
        if (data.keys.newFreeKey) inputs.newFreeKey.value = data.keys.newFreeKey;
        if (data.keys.oldFreeKey) inputs.oldFreeKey.value = data.keys.oldFreeKey;
        if (data.keys.paidKey) inputs.paidKey.value = data.keys.paidKey;
        
        // Show status feedback
        if (data.keys.newFreeKey || data.keys.oldFreeKey || data.keys.paidKey) {
          showNotification('Default keys loaded from backend environment (.env)', 'success');
        }
      }
    } catch (e) {
      console.warn('Failed to load default keys from server:', e);
    }
  }
}

function saveKeysToStorage() {
  localStorage.setItem('gemini_key_new_free', inputs.newFreeKey.value.trim());
  localStorage.setItem('gemini_key_old_free', inputs.oldFreeKey.value.trim());
  localStorage.setItem('gemini_key_paid', inputs.paidKey.value.trim());
  showNotification('Credentials saved successfully!', 'success');
  rebuildMatrixTable(); // Refresh UI in case keys status changed
}

function clearKeysFromStorage() {
  inputs.newFreeKey.value = '';
  inputs.oldFreeKey.value = '';
  inputs.paidKey.value = '';
  localStorage.removeItem('gemini_key_new_free');
  localStorage.removeItem('gemini_key_old_free');
  localStorage.removeItem('gemini_key_paid');
  showNotification('Credentials cleared.', 'warning');
  rebuildMatrixTable();
}

function togglePasswordVisibility(inputId) {
  const input = document.getElementById(inputId);
  if (input.type === 'password') {
    input.type = 'text';
  } else {
    input.type = 'password';
  }
}

// Simple Toast Notification
function showNotification(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast-notice ${type}`;
  toast.innerText = message;
  document.body.appendChild(toast);
  
  // Style and inject animation
  Object.assign(toast.style, {
    position: 'fixed',
    bottom: '24px',
    right: '24px',
    padding: '12px 24px',
    borderRadius: '8px',
    color: '#fff',
    fontSize: '0.9rem',
    fontWeight: '500',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    zIndex: '2000',
    opacity: '0',
    transform: 'translateY(20px)',
    transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
  });

  if (type === 'success') toast.style.background = 'hsl(145, 80%, 42%)';
  else if (type === 'warning') toast.style.background = 'hsl(38, 95%, 50%)';
  else if (type === 'error') toast.style.background = 'hsl(355, 85%, 55%)';
  else toast.style.background = 'hsl(210, 85%, 55%)';

  // Trigger animation
  setTimeout(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  }, 10);

  // Remove toast
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(20px)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ----------------------------------------------------
// DYNAMIC MODEL POOL
// ----------------------------------------------------
async function fetchModelsFromAPI() {
  // We will use the Paid Key first if available, otherwise Old Free, otherwise New Free
  const keyToUse = inputs.paidKey.value.trim() || inputs.oldFreeKey.value.trim() || inputs.newFreeKey.value.trim();
  
  if (!keyToUse) {
    showNotification('Provide at least one API Key to fetch models list.', 'error');
    return;
  }

  buttons.refreshModels.innerText = '⌛';
  buttons.refreshModels.disabled = true;

  try {
    const response = await fetch('/api/list-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: keyToUse })
    });
    
    const data = await response.json();
    if (data.success && data.models && data.models.length > 0) {
      // Find chat models (supportedMethods includes generateContent)
      const fetchedChat = data.models
        .filter(m => m.supportedMethods.includes('generateContent') && !m.name.includes('embedding'))
        .map(m => m.name);

      // Find embedding models (supportedMethods includes embedContent, or has embedding in the name)
      const fetchedEmbed = data.models
        .filter(m => m.supportedMethods.includes('embedContent') || m.name.includes('embedding'))
        .map(m => m.name);

      chatModels = Array.from(new Set([...chatModels, ...fetchedChat]));
      embeddingModels = Array.from(new Set([...embeddingModels, ...fetchedEmbed]));
      
      rebuildModelDropdown();
      rebuildMatrixTable();
      showNotification(`Successfully fetched ${data.models.length} models!`, 'success');
    } else {
      showNotification(data.error || 'Failed to retrieve models from the API.', 'error');
    }
  } catch (err) {
    console.error(err);
    showNotification('Server error fetching models list.', 'error');
  } finally {
    buttons.refreshModels.innerText = '🔄';
    buttons.refreshModels.disabled = false;
  }
}

function rebuildModelDropdown() {
  inputs.modelSelect.innerHTML = '';
  
  // Chat Models Group
  const chatGroup = document.createElement('optgroup');
  chatGroup.label = 'Chat / Generative Models';
  chatModels.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.innerText = m;
    chatGroup.appendChild(opt);
  });
  inputs.modelSelect.appendChild(chatGroup);

  // Embedding Models Group
  const embedGroup = document.createElement('optgroup');
  embedGroup.label = 'Embedding Models';
  embeddingModels.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.innerText = m;
    embedGroup.appendChild(opt);
  });
  inputs.modelSelect.appendChild(embedGroup);
}

// ----------------------------------------------------
// RENDER COMPATIBILITY MATRIX TABLE
// ----------------------------------------------------
function rebuildMatrixTable() {
  renderTableRows(chatModels, matrixBody);
  renderTableRows(embeddingModels, embeddingMatrixBody);
  updateOverallStats();
}

function renderTableRows(models, tbody) {
  tbody.innerHTML = '';
  
  models.forEach(model => {
    const row = document.createElement('tr');
    
    // Model ID cell with checkbox
    const modelCell = document.createElement('td');
    modelCell.className = 'col-model';
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'row-filter-checkbox';
    checkbox.dataset.rowModel = model;
    checkbox.checked = true;
    
    const label = document.createTextNode(' ' + model);
    
    modelCell.appendChild(checkbox);
    modelCell.appendChild(label);
    row.appendChild(modelCell);
    
    // SDK + Key Type + Search Combinations (12 columns)
    const combinations = [
      { keyType: 'newFree', search: false, sdk: 'old' },
      { keyType: 'newFree', search: false, sdk: 'new' },
      { keyType: 'newFree', search: true,  sdk: 'old' },
      { keyType: 'newFree', search: true,  sdk: 'new' },

      { keyType: 'oldFree', search: false, sdk: 'old' },
      { keyType: 'oldFree', search: false, sdk: 'new' },
      { keyType: 'oldFree', search: true,  sdk: 'old' },
      { keyType: 'oldFree', search: true,  sdk: 'new' },

      { keyType: 'paid',    search: false, sdk: 'old' },
      { keyType: 'paid',    search: false, sdk: 'new' },
      { keyType: 'paid',    search: true,  sdk: 'old' },
      { keyType: 'paid',    search: true,  sdk: 'new' }
    ];
    
    combinations.forEach(combo => {
      const cell = document.createElement('td');
      cell.className = 'result-cell';
      cell.dataset.model = model;
      cell.dataset.sdk = combo.sdk;
      cell.dataset.keyType = combo.keyType;
      cell.dataset.search = combo.search;
      
      const cacheKey = `${model}:${combo.sdk}:${combo.keyType}:${combo.search}`;
      const result = testResults[cacheKey];
      
      // Render status badge inside cell
      cell.appendChild(createCellBadge(result));
      
      // Click handler
      cell.addEventListener('click', () => handleCellClick(model, combo.sdk, combo.keyType, combo.search));
      
      row.appendChild(cell);
    });
    
    tbody.appendChild(row);
  });
}

function createCellBadge(result) {
  const container = document.createElement('div');
  
  if (!result) {
    container.className = 'cell-badge empty';
    container.innerHTML = '<span class="status-symbol">-</span><span class="latency">Not run</span>';
    return container;
  }
  
  if (result.success) {
    container.className = 'cell-badge success';
    container.innerHTML = `<span class="status-symbol">✓ Success</span><span class="latency">${result.latencyMs}ms</span>`;
  } else {
    if (result.status === 429) {
      container.className = 'cell-badge warning';
      container.innerHTML = `<span class="status-symbol">⚠️ 429 Limit</span><span class="latency">${result.latencyMs}ms</span>`;
    } else {
      container.className = 'cell-badge error';
      container.innerHTML = `<span class="status-symbol">✗ Error</span><span class="latency">${result.latencyMs}ms</span>`;
    }
  }
  
  return container;
}

// ----------------------------------------------------
// TESTING RUNNERS (SINGLE & BULK)
// ----------------------------------------------------
async function executeTest(sdk, keyType, model, prompt, useSearch) {
  // Get active key from inputs
  let apiKey = '';
  if (keyType === 'newFree') apiKey = inputs.newFreeKey.value.trim();
  else if (keyType === 'oldFree') apiKey = inputs.oldFreeKey.value.trim();
  else if (keyType === 'paid') apiKey = inputs.paidKey.value.trim();
  
  if (!apiKey) {
    return {
      success: false,
      error: 'API key is missing or not provided in the inputs.',
      status: 400,
      latencyMs: 0
    };
  }

  try {
    const response = await fetch('/api/run-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sdk, apiKey, model, prompt, useSearch })
    });
    return await response.json();
  } catch (err) {
    return {
      success: false,
      error: err.message || String(err),
      status: 500,
      latencyMs: 0
    };
  }
}

async function handleRunSingle() {
  if (isBulkRunning) return;
  
  const sdk = inputs.sdkSelect.value;
  const keyType = inputs.keySelect.value; // 'newFree', 'oldFree', 'paid'
  const model = inputs.modelSelect.value;
  const prompt = inputs.testPrompt.value.trim();
  const useSearch = inputs.searchSelect.checked;

  // Find corresponding API Key value
  let apiKey = '';
  if (keyType === 'newFree') apiKey = inputs.newFreeKey.value.trim();
  else if (keyType === 'oldFree') apiKey = inputs.oldFreeKey.value.trim();
  else if (keyType === 'paid') apiKey = inputs.paidKey.value.trim();

  if (!apiKey) {
    showNotification('Selected API key field is empty.', 'error');
    return;
  }

  buttons.runSingle.disabled = true;
  buttons.runSingle.innerText = 'Running Test...';

  const cacheKey = `${model}:${sdk}:${keyType}:${useSearch}`;
  
  // Highlight cell in UI
  const cell = document.querySelector(`td[data-model="${model}"][data-sdk="${sdk}"][data-key-type="${keyType}"][data-search="${useSearch}"]`);
  if (cell) {
    cell.innerHTML = '<div class="cell-badge warning"><span class="status-symbol">⏳ Running</span></div>';
  }

  const result = await executeTest(sdk, keyType, model, prompt, useSearch);
  testResults[cacheKey] = result;
  
  rebuildMatrixTable();
  buttons.runSingle.disabled = false;
  buttons.runSingle.innerText = 'Execute Single Test';
  
  if (result.success) {
    showNotification(`Test succeeded for ${model}! Output: "${result.text.substring(0, 20)}..."`, 'success');
  } else {
    showNotification(`Test failed for ${model}: ${result.error}`, 'error');
  }
}

async function handleRunAll() {
  await handleRunBulk([...chatModels, ...embeddingModels]);
}

async function handleRunGenerative() {
  await handleRunBulk(chatModels);
}

async function handleRunEmbedding() {
  await handleRunBulk(embeddingModels);
}

async function handleRunBulk(modelsToRun) {
  if (isBulkRunning) return;
  
  isBulkRunning = true;
  cancelRequested = false;
  
  // Disable all run buttons
  buttons.runAll.disabled = true;
  buttons.runGenerative.disabled = true;
  buttons.runEmbedding.disabled = true;
  buttons.cancelRun.disabled = false;
  progress.container.classList.remove('hidden');

  // Build the list of active combinations to run
  const combinations = [];
  const keyTypes = ['newFree', 'oldFree', 'paid'];
  const sdks = ['old', 'new'];
  const prompt = inputs.testPrompt.value.trim();
  const delay = parseInt(inputs.delayInput.value) || 1000;

  // Let's filter out combinations where the API key is not entered
  const activeKeys = {
    newFree: inputs.newFreeKey.value.trim(),
    oldFree: inputs.oldFreeKey.value.trim(),
    paid: inputs.paidKey.value.trim()
  };

  modelsToRun.forEach(model => {
    const isRowChecked = document.querySelector(`input[type="checkbox"][data-row-model="${model}"]`)?.checked ?? true;

    keyTypes.forEach(keyType => {
      [false, true].forEach(search => {
        sdks.forEach(sdk => {
          // Only check combinations if the API key is entered
          if (activeKeys[keyType]) {
            const isSearchChecked = document.querySelector(`input[type="checkbox"].search-filter[data-key-type="${keyType}"][data-search="${search}"]`)?.checked ?? true;
            const isSdkChecked = document.querySelector(`input[type="checkbox"].sdk-filter[data-key-type="${keyType}"][data-search="${search}"][data-sdk="${sdk}"]`)?.checked ?? true;

            const isEnabled = isRowChecked && isSearchChecked && isSdkChecked;
            combinations.push({ model, keyType, sdk, search, isEnabled });
          }
        });
      });
    });
  });

  // Filter enabled combinations for running
  const enabledCombinations = combinations.filter(c => c.isEnabled);
  const totalTests = enabledCombinations.length;
  let completedTests = 0;

  // Reset disabled combinations to null so they render as Not Tested '-'
  combinations.forEach(c => {
    if (!c.isEnabled) {
      const cacheKey = `${c.model}:${c.sdk}:${c.keyType}:${c.search}`;
      testResults[cacheKey] = null;
    }
  });

  // Re-render matrix to clear unselected columns/rows
  rebuildMatrixTable();

  if (totalTests === 0) {
    showNotification('No active combinations to run (all selected rows/columns are unchecked or keys are missing).', 'warning');
    isBulkRunning = false;
    buttons.runAll.disabled = false;
    buttons.runGenerative.disabled = false;
    buttons.runEmbedding.disabled = false;
    buttons.cancelRun.disabled = true;
    progress.container.classList.add('hidden');
    return;
  }

  for (let i = 0; i < totalTests; i++) {
    if (cancelRequested) {
      showNotification('Bulk execution cancelled by user.', 'warning');
      break;
    }

    const { model, keyType, sdk, search } = enabledCombinations[i];
    
    // Update progress bar
    progress.statusText.innerText = `Testing: ${model} (${sdk.toUpperCase()} SDK) search=${search} on ${keyType}... (${completedTests + 1}/${totalTests})`;
    progress.percent.innerText = `${Math.round((completedTests / totalTests) * 100)}%`;
    progress.bar.style.width = `${(completedTests / totalTests) * 100}%`;

    // Highlight active cell in matrix
    const cell = document.querySelector(`td[data-model="${model}"][data-sdk="${sdk}"][data-key-type="${keyType}"][data-search="${search}"]`);
    if (cell) {
      cell.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      cell.innerHTML = '<div class="cell-badge warning"><span class="status-symbol">⏳ Running</span></div>';
    }

    const cacheKey = `${model}:${sdk}:${keyType}:${search}`;
    const result = await executeTest(sdk, keyType, model, prompt, search);
    testResults[cacheKey] = result;
    
    // Re-render cell immediately
    if (cell) {
      cell.innerHTML = '';
      cell.appendChild(createCellBadge(result));
    }
    
    completedTests++;
    updateOverallStats();

    // Respect delay between calls (except on the very last call)
    if (i < totalTests - 1) {
      await sleep(delay);
    }
  }

  // Update progress final
  progress.statusText.innerText = `Completed: ${completedTests}/${totalTests} tests run.`;
  progress.percent.innerText = '100%';
  progress.bar.style.width = '100%';

  isBulkRunning = false;
  buttons.runAll.disabled = false;
  buttons.runGenerative.disabled = false;
  buttons.runEmbedding.disabled = false;
  buttons.cancelRun.disabled = true;
  
  // Rebuild table to sync clean click handlers
  rebuildMatrixTable();
  showNotification('Bulk combination testing complete!', 'success');
}

function handleCancelRun() {
  if (!isBulkRunning) return;
  cancelRequested = true;
  buttons.cancelRun.disabled = true;
  buttons.cancelRun.innerText = 'Stopping...';
  
  setTimeout(() => {
    buttons.cancelRun.innerText = 'Stop Run';
  }, 1500);
}

// ----------------------------------------------------
// STATS SUMMARY
// ----------------------------------------------------
function updateOverallStats() {
  const keys = Object.keys(testResults);
  if (keys.length === 0) {
    successRateLabel.innerHTML = 'Success Rate: <span class="text-muted">--</span>';
    return;
  }

  let successCount = 0;
  keys.forEach(key => {
    if (testResults[key].success) successCount++;
  });

  const rate = Math.round((successCount / keys.length) * 100);
  successRateLabel.innerHTML = `Success Rate: <span class="success-rate">${rate}%</span> (${successCount}/${keys.length} passed)`;
}

// ----------------------------------------------------
// DETAILS MODAL
// ----------------------------------------------------
function handleCellClick(modelName, sdkType, keyTypeName, searchEnabled) {
  const cacheKey = `${modelName}:${sdkType}:${keyTypeName}:${searchEnabled}`;
  const result = testResults[cacheKey];

  if (!result) return; // Not run yet, do nothing

  // Map SDK name nicely
  const sdkLabel = sdkType === 'new' ? 'New SDK (@google/genai)' : 'Old SDK (@google/generative-ai)';
  
  // Map Key Type name nicely
  let keyLabel = 'New Free Key';
  if (keyTypeName === 'oldFree') keyLabel = 'Old Free Key';
  else if (keyTypeName === 'paid') keyLabel = 'Paid Key';

  const searchLabel = searchEnabled ? 'With Search Grounding' : 'No Search';

  modal.title.innerText = 'Test Case Result Details';
  modal.model.innerText = `${modelName} (${searchLabel})`;
  modal.sdk.innerText = sdkLabel;
  modal.key.innerText = keyLabel;
  modal.latency.innerText = `${result.latencyMs}ms`;

  if (result.success) {
    modal.status.className = 'meta-value badge badge-success';
    modal.status.innerText = 'SUCCESS';
    modal.output.innerText = result.text;
  } else {
    if (result.status === 429) {
      modal.status.className = 'meta-value badge badge-warning';
      modal.status.innerText = 'HTTP 429 RATE LIMIT';
    } else {
      modal.status.className = 'meta-value badge badge-error';
      modal.status.innerText = `ERROR (HTTP ${result.status || 500})`;
    }
    modal.output.innerText = result.error;
  }

  modal.overlay.classList.remove('hidden');
}

function closeModal() {
  modal.overlay.classList.add('hidden');
}
