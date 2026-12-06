<!-- src/components/QuestionManager.svelte -->
<!-- src/components/QuestionManager.svelte -->
<script>
    import { onMount, onDestroy } from 'svelte';
    import { readSheet } from 'read-excel-file/browser';
    import { parseStudyData } from '../lib/parser.js';
    import ConfirmModal from './ConfirmModal.svelte';

    export let currentSet;
    export let canDeleteSet = false;
    export let onClose;
    export let onSave;
    export let onDeleteSet;

    let localQuestions = [];
    let syncedSetId = null;
    let expandedIndex = null;
    let showAdvancedModal = false;
    let activeDialog = null;

    // Advanced Options UI Feedback
    let appendOnImport = false;
    let statusMessage = '';
    let statusType = 'success'; // 'success' | 'error'

    // Fix: Keep localQuestions reactively synchronized with currentSet
    $: if (currentSet && currentSet.id !== syncedSetId) {
        syncedSetId = currentSet.id;
        localQuestions = JSON.parse(JSON.stringify(currentSet.questions || []));
        expandedIndex = localQuestions.length > 0 ? 0 : null;
    }

    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
    });

    onDestroy(() => {
        window.removeEventListener('keydown', handleKeydown);
    });

    function handleKeydown(e) {
        if (activeDialog) return;

        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            handleSave();
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            if (showAdvancedModal) {
                showAdvancedModal = false;
            } else {
                onClose();
            }
        }
    }

    // Fix: Notifications stay permanent until dismissed or replaced (no setTimeout)
    function showStatus(msg, type = 'success') {
        statusMessage = msg;
        statusType = type;
    }

    function toggleExpand(index) {
        expandedIndex = expandedIndex === index ? null : index;
    }

    function addQuestion() {
        localQuestions = [
            ...localQuestions,
            { question: '', correct: '', wrong: [''] }
        ];
        expandedIndex = localQuestions.length - 1;
    }

    function deleteQuestion(index, e) {
        e.stopPropagation();
        activeDialog = {
            title: 'Delete Question',
            message: `Delete question #${index + 1}?`,
            confirmLabel: 'Delete',
            isDestructive: true,
            onConfirm: () => {
                localQuestions = localQuestions.filter((_, i) => i !== index);
                if (expandedIndex === index) expandedIndex = null;
                activeDialog = null;
            },
            onCancel: () => activeDialog = null
        };
    }

    function addWrongAnswer(qIndex) {
        localQuestions[qIndex].wrong = [...localQuestions[qIndex].wrong, ''];
        localQuestions = localQuestions;
    }

    function removeWrongAnswer(qIndex, wIndex) {
        localQuestions[qIndex].wrong = localQuestions[qIndex].wrong.filter((_, i) => i !== wIndex);
        localQuestions = localQuestions;
    }

    function handleSave() {
        onSave(localQuestions);
        onClose();
    }

    // Import handlers
    function applyImportedQuestions(parsedQuestions) {
        if (appendOnImport) {
            localQuestions = [...localQuestions, ...parsedQuestions];
            showStatus(`Appended ${parsedQuestions.length} cards to editor.`);
        } else {
            localQuestions = parsedQuestions;
            expandedIndex = localQuestions.length > 0 ? 0 : null;
            showStatus(`Loaded ${parsedQuestions.length} cards into editor.`);
        }
    }

    async function handleFileUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        const fileName = file.name.toLowerCase();

        if (fileName.endsWith('.xlsx')) {
            try {
                const rows = await readSheet(file);
                const csvString = rows.map(row =>
                    row.map(cell => {
                        if (cell === null || cell === undefined) return '';
                        const str = String(cell);
                        return (str.includes(',') || str.includes('"') || str.includes('\n'))
                            ? `"${str.replace(/"/g, '""')}"`
                            : str;
                    }).join(',')
                ).join('\n');

                const result = parseStudyData(csvString);
                if (result.count > 0) {
                    applyImportedQuestions(result.questions);
                } else {
                    showStatus('Could not detect valid questions in Excel file.', 'error');
                }
            } catch (err) {
                showStatus('Error reading Excel file: ' + err.message, 'error');
            }
            e.target.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            const result = parseStudyData(event.target.result);
            if (result.count > 0) {
                applyImportedQuestions(result.questions);
            } else {
                showStatus('Could not detect valid questions in file.', 'error');
            }
            e.target.value = '';
        };
        reader.readAsText(file);
    }

    function handlePasteData() {
        activeDialog = {
            title: 'Paste Questions or Notes',
            message: 'Paste Kahoot rows, spreadsheet notes, or Revise JSON below:',
            confirmLabel: appendOnImport ? 'Append Cards' : 'Replace Cards',
            isInput: true,
            inputPlaceholder: 'Paste rows or JSON here...',
            onConfirm: (text) => {
                const result = parseStudyData(text);
                if (result.count > 0) {
                    applyImportedQuestions(result.questions);
                    activeDialog = null;
                } else {
                    showStatus('Could not parse valid questions from text.', 'error');
                    activeDialog = null;
                }
            },
            onCancel: () => activeDialog = null
        };
    }

    // Export handlers
    function buildExportPayload() {
        return {
            revise_version: '1.2',
            title: currentSet?.title || 'Practice Set',
            description: currentSet?.description || '',
            tags: currentSet?.tags || [],
            lastConfig: currentSet?.lastConfig || { mode: 'elimination', order: 'random' },
            questions: localQuestions
        };
    }

    function handleDownloadJson() {
        const payload = buildExportPayload();
        const json = JSON.stringify(payload, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const slug = (currentSet?.title || 'revise-set')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug || 'revise-set'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showStatus('Downloaded set JSON.');
    }

    function handleCopyJson() {
        const payload = buildExportPayload();
        const json = JSON.stringify(payload, null, 2);
        navigator.clipboard.writeText(json).then(() => {
            showStatus('Copied full set JSON to clipboard.');
        }).catch(() => {
            showStatus('Failed to copy to clipboard.', 'error');
        });
    }

    function handleClearAll() {
        activeDialog = {
            title: 'Clear All Cards',
            message: 'Are you sure you want to delete ALL cards in this set? Click Save Questions afterward to make it permanent.',
            confirmLabel: 'Clear All',
            isDestructive: true,
            onConfirm: () => {
                localQuestions = [];
                expandedIndex = null;
                activeDialog = null;
                showAdvancedModal = false;
            },
            onCancel: () => activeDialog = null
        };
    }

    function handleDeleteCurrentSet() {
        activeDialog = {
            title: 'Delete Study Set',
            message: `Permanently delete "${currentSet?.title}"? This cannot be undone.`,
            confirmLabel: 'Delete Set',
            isDestructive: true,
            onConfirm: () => {
                activeDialog = null;
                showAdvancedModal = false;
                onDeleteSet(currentSet);
            },
            onCancel: () => activeDialog = null
        };
    }
</script>

<!-- MAIN QUESTION MANAGER MODAL -->
<div class="workbench-overlay" on:click={(e) => e.target === e.currentTarget && onClose()}>
    <div class="workbench-modal">
        
        <!-- HEADER -->
        <div class="workbench-header">
            <div class="header-left">
                <span class="workbench-title">Questions</span>
                <span class="workbench-counter">({localQuestions.length})</span>
            </div>
            <div class="header-right">
                <button class="subtle-text-btn" on:click={() => { statusMessage = ''; showAdvancedModal = true; }}>
                    Advanced options
                </button>
                <button class="ghost-close-btn" on:click={onClose}>×</button>
            </div>
        </div>

        <!-- ACCORDION WORKBENCH LIST -->
        <div class="workbench-list">
            {#each localQuestions as q, index}
                {@const isExpanded = expandedIndex === index}
                <div class="workbench-item" class:is-expanded={isExpanded}>
                    
                    <div class="item-header" on:click={() => toggleExpand(index)}>
                        <div class="item-meta">
                            <span class="item-num">{index + 1}</span>
                            <span class="item-preview">{q.question || 'Untitled Question'}</span>
                        </div>
                        <div class="item-controls">
                            <button class="ghost-trash-btn" title="Delete Question" on:click={(e) => deleteQuestion(index, e)}>
                                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                                    <polyline points="3 6 5 6 21 6"></polyline>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                            </button>
                            <span class="chevron">{isExpanded ? '▲' : '▼'}</span>
                        </div>
                    </div>

                    {#if isExpanded}
                        <div class="item-editor">
                            <div class="field-row">
                                <textarea 
                                    class="clean-textarea" 
                                    rows="2" 
                                    placeholder="Type question here..."
                                    bind:value={q.question}
                                ></textarea>
                            </div>

                            <div class="answer-edit-row">
                                <span class="row-symbol correct">✓</span>
                                <input 
                                    type="text" 
                                    class="clean-input" 
                                    placeholder="Correct answer..."
                                    bind:value={q.correct} 
                                />
                            </div>

                            <div class="wrong-answers-stack">
                                {#each q.wrong as wrongAns, wIdx}
                                    <div class="answer-edit-row">
                                        <span class="row-symbol wrong">✕</span>
                                        <input 
                                            type="text" 
                                            class="clean-input" 
                                            placeholder="Incorrect answer..."
                                            bind:value={q.wrong[wIdx]} 
                                        />
                                        {#if q.wrong.length > 1}
                                            <button class="ghost-trash-btn" title="Remove Option" on:click={() => removeWrongAnswer(index, wIdx)}>
                                                <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                                                    <polyline points="3 6 5 6 21 6"></polyline>
                                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                                </svg>
                                            </button>
                                        {/if}
                                    </div>
                                {/each}
                            </div>

                            <button class="inline-add-btn" on:click={() => addWrongAnswer(index)}>
                                + Add distractor
                            </button>
                        </div>
                    {/if}
                </div>
            {:else}
                <div class="empty-editor-state">
                    No cards in this set yet. Click <strong>+ New Question</strong> below or use <strong>Advanced options</strong> to import.
                </div>
            {/each}
        </div>

        <!-- FOOTER -->
        <div class="workbench-footer">
            <button class="primary-action-add" on:click={addQuestion}>
                + New Question
            </button>
            
            <button class="btn btn-primary" on:click={handleSave}>
                Save Questions <span class="keycap-hint">Ctrl+↵</span>
            </button>
        </div>

    </div>
</div>

<!-- REDESIGNED ADVANCED OPTIONS SUB-MODAL -->
{#if showAdvancedModal}
    <div class="workbench-overlay" style="z-index: 1200;" on:click={(e) => e.target === e.currentTarget && (showAdvancedModal = false)}>
        <div class="workbench-modal" style="max-width: 540px;">
            
            <div class="workbench-header">
                <span class="workbench-title">Advanced options</span>
                <button class="ghost-close-btn" on:click={() => showAdvancedModal = false}>×</button>
            </div>

            <div class="advanced-body">
                
                <!-- Inline Status Feedback (Replaces ugly browser alerts!) -->
                {#if statusMessage}
                    <div class="inline-status" class:is-error={statusType === 'error'}>
                        {statusType === 'success' ? '✓ ' : ''}{statusMessage}
                    </div>
                {/if}

                <!-- SECTION 1: IMPORT -->
                <div class="adv-section">
                    <div class="adv-section-head">
                        <h4 class="adv-heading">Import into this set</h4>
                        <label class="append-toggle">
                            <input type="checkbox" bind:checked={appendOnImport} />
                            <span>Append to existing cards</span>
                        </label>
                    </div>
                    <p class="adv-desc">Supports Kahoot .xlsx, spreadsheets, or Revise JSON files.</p>
                    
                    <div class="adv-actions">
                        <label for="advFileUpload" class="btn btn-secondary adv-btn">
                            Upload file (.xlsx, .csv, .json)
                        </label>
                        <input 
                            type="file" 
                            id="advFileUpload" 
                            accept=".xlsx,.csv,.tsv,.json,.txt" 
                            style="display: none;" 
                            on:change={handleFileUpload}
                        >
                        <button class="btn btn-secondary adv-btn" on:click={handlePasteData}>
                            Paste text / JSON
                        </button>
                    </div>
                </div>

                <!-- SECTION 2: EXPORT (Preserves Title, Description, Tags!) -->
                <div class="adv-section">
                    <h4 class="adv-heading">Export set</h4>
                    <p class="adv-desc">Preserves set title, description, tags, and all questions.</p>
                    
                    <div class="adv-actions">
                        <button class="btn btn-secondary adv-btn" on:click={handleDownloadJson}>
                            Download JSON
                        </button>
                        <button class="btn btn-secondary adv-btn" on:click={handleCopyJson}>
                            Copy to clipboard
                        </button>
                    </div>
                </div>

                <!-- SECTION 3: DANGER ZONE -->
                <div class="adv-section danger-zone">
                    <h4 class="adv-heading danger-heading">Danger zone</h4>
                    
                    <div class="danger-row">
                        <span class="danger-label">Remove all cards from this set</span>
                        <button class="quiet-danger-btn" on:click={handleClearAll}>
                            Clear all cards
                        </button>
                    </div>

                    {#if canDeleteSet}
                        <div class="danger-row">
                            <span class="danger-label">Permanently delete "{currentSet?.title}"</span>
                            <button class="quiet-danger-btn" on:click={handleDeleteCurrentSet}>
                                Delete set
                            </button>
                        </div>
                    {/if}
                </div>

            </div>

            <div class="workbench-footer" style="justify-content: flex-end;">
                <button class="btn btn-secondary" style="padding: 8px 18px;" on:click={() => showAdvancedModal = false}>
                    Done
                </button>
            </div>

        </div>
    </div>
{/if}

<!-- CONFIRM / INPUT DIALOG -->
{#if activeDialog}
    <ConfirmModal 
        title={activeDialog.title}
        message={activeDialog.message}
        confirmLabel={activeDialog.confirmLabel}
        isDestructive={activeDialog.isDestructive}
        isInput={activeDialog.isInput}
        inputPlaceholder={activeDialog.inputPlaceholder}
        onConfirm={activeDialog.onConfirm}
        onCancel={activeDialog.onCancel}
    />
{/if}

<style>
    .workbench-overlay {
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        background: var(--overlay-bg);
        display: flex; align-items: center; justify-content: center;
        z-index: 1000; padding: 20px;
    }

    .workbench-modal {
        background: var(--bg-card);
        border: 1px solid var(--border-primary);
        width: 100%; max-width: 760px; max-height: 85vh;
        display: flex; flex-direction: column;
        box-shadow: 0 10px 40px var(--shadow-light);
        text-align: left;
    }

    .workbench-header {
        display: flex; justify-content: space-between; align-items: center;
        padding: 18px 24px; border-bottom: 1px solid var(--border-primary);
    }

    .workbench-title {
        font-family: inherit; font-size: 1.15em; font-weight: 700; color: var(--text-primary);
    }

    .workbench-counter {
        font-family: monospace; font-size: 0.9em; color: var(--text-secondary); margin-left: 6px;
    }

    .header-right { display: flex; align-items: center; gap: 18px; }

    .subtle-text-btn {
        background: none; border: none; font-family: inherit; font-size: 0.92em;
        color: var(--text-secondary); cursor: pointer; transition: color 0.15s ease;
    }
    .subtle-text-btn:hover { color: var(--text-primary); }

    .ghost-close-btn {
        background: none; border: none; color: var(--text-secondary);
        font-size: 1.4em; cursor: pointer; line-height: 1; transition: color 0.15s ease;
    }
    .ghost-close-btn:hover { color: var(--incorrect-color); }

    .workbench-list {
        overflow-y: auto; padding: 16px 24px; display: flex; flex-direction: column; gap: 10px; flex: 1;
    }

    .empty-editor-state {
        padding: 40px 20px; text-align: center; color: var(--text-secondary); font-size: 0.95em;
    }

    .workbench-item {
        border: 1px solid var(--border-primary); background: var(--bg-secondary); transition: border-color 0.15s ease;
    }
    .workbench-item.is-expanded { background: var(--bg-card); border-color: var(--accent-color); }

    .item-header {
        display: flex; justify-content: space-between; align-items: center;
        padding: 14px 16px; cursor: pointer; user-select: none;
    }
    .item-header:hover { background: var(--bg-option-hover); }

    .item-meta { display: flex; align-items: center; gap: 12px; flex: 1; overflow: hidden; }
    .item-num { font-family: inherit; font-size: 0.9em; font-weight: 500; color: var(--text-secondary); }
    .item-preview {
        font-size: 0.95em; color: var(--text-primary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 12px;
    }

    .item-controls { display: flex; align-items: center; gap: 14px; }

    .ghost-trash-btn {
        background: none; border: none; color: var(--text-secondary); opacity: 0.6;
        cursor: pointer; display: flex; align-items: center; padding: 4px; transition: all 0.15s ease;
    }
    .ghost-trash-btn:hover { opacity: 1; color: var(--incorrect-color); }

    .chevron { font-size: 0.7em; color: var(--text-secondary); }

    .item-editor {
        padding: 18px; border-top: 1px solid var(--border-primary);
        display: flex; flex-direction: column; gap: 14px; background: var(--bg-card);
    }

    .clean-textarea {
        width: 100%; background: var(--bg-primary); border: 1px solid var(--border-secondary);
        color: var(--text-primary); padding: 10px 12px; font-family: inherit;
        font-size: 0.95em; line-height: 1.4; box-sizing: border-box; resize: vertical;
    }
    .clean-textarea:focus, .clean-input:focus { outline: none; border-color: var(--accent-color); }

    .answer-edit-row { display: flex; align-items: center; gap: 10px; }
    .row-symbol { font-family: monospace; font-size: 1.1em; font-weight: 700; width: 18px; text-align: center; flex-shrink: 0; }
    .row-symbol.correct { color: var(--correct-color); }
    .row-symbol.wrong { color: var(--incorrect-color); opacity: 0.8; }

    .clean-input {
        flex: 1; background: var(--bg-primary); border: 1px solid var(--border-secondary);
        color: var(--text-primary); padding: 9px 12px; font-family: inherit; font-size: 0.95em; box-sizing: border-box;
    }

    .wrong-answers-stack { display: flex; flex-direction: column; gap: 8px; }

    .inline-add-btn {
        background: none; border: none; font-family: inherit; font-size: 0.92em; font-weight: 500;
        color: var(--accent-color); cursor: pointer; text-align: left; padding: 6px 0 6px 28px; margin-top: 2px;
    }
    .inline-add-btn:hover { text-decoration: underline; color: var(--accent-hover); }

    .workbench-footer {
        display: flex; justify-content: space-between; align-items: center;
        padding: 16px 24px; border-top: 1px solid var(--border-primary); background: var(--bg-secondary);
    }

    .primary-action-add {
        background: none; border: none; font-family: inherit; font-size: 1.05em; font-weight: 600;
        color: var(--text-primary); cursor: pointer; padding: 6px 0; transition: color 0.15s ease;
    }
    .primary-action-add:hover { color: var(--accent-color); text-decoration: underline; }

    .keycap-hint { font-family: monospace; font-size: 0.85em; margin-left: 6px; opacity: 0.7; }

    /* REDESIGNED ADVANCED OPTIONS PANEL */
    .advanced-body {
        padding: 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 24px;
        overflow-y: auto;
    }

    .inline-status {
        font-size: 0.88em;
        padding: 8px 12px;
        background: rgba(59, 102, 64, 0.12);
        border: 1px solid var(--correct-color);
        color: var(--correct-color);
    }
    .inline-status.is-error {
        background: rgba(163, 93, 72, 0.12);
        border-color: var(--incorrect-color);
        color: var(--incorrect-color);
    }

    .adv-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .adv-section-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
    }

    .adv-heading {
        font-size: 0.95em;
        font-weight: 700;
        color: var(--text-primary);
        margin: 0;
    }

    .adv-desc {
        font-size: 0.84em;
        color: var(--text-secondary);
        margin: 0;
    }

    .append-toggle {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.82em;
        color: var(--text-secondary);
        cursor: pointer;
    }

    .adv-actions {
        display: flex;
        gap: 10px;
        margin-top: 4px;
        flex-wrap: wrap;
    }

    .adv-btn {
        padding: 8px 16px;
        font-size: 0.88em;
    }

    /* DANGER ZONE */
    .danger-zone {
        padding-top: 18px;
        border-top: 1px solid var(--border-primary);
    }

    .danger-heading {
        color: var(--incorrect-color);
        margin-bottom: 4px;
    }

    .danger-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 6px 0;
    }

    .danger-label {
        font-size: 0.88em;
        color: var(--text-secondary);
    }

    .quiet-danger-btn {
        background: transparent;
        border: 1px solid var(--border-secondary);
        color: var(--incorrect-color);
        padding: 5px 12px;
        font-size: 0.84em;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
    }

    .quiet-danger-btn:hover {
        background: var(--incorrect-color);
        border-color: var(--incorrect-color);
        color: #ffffff;
    }
</style>