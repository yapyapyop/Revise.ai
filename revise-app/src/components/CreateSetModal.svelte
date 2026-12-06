<!-- src/components/CreateSetModal.svelte -->
<script>
    import { onMount, onDestroy } from 'svelte';
    import { parseStudyData } from '../lib/parser.js';
    import { readSheet } from 'read-excel-file/browser';

    export let onClose;
    export let onCreateSet;

    let activeTab = 'blank'; // 'blank' | 'spreadsheet' | 'json'

    // Metadata Form State
    let title = '';
    let description = '';
    let tagsInput = '';
    let importText = '';
    let jsonText = '';

    // ✨ LIVE REACTIVE PARSER: Auto-detects Kahoot, CSV, TSV, JSON in real time! ✨
    $: parseResult = parseStudyData(importText);

    // Auto-populate Title, Description & Tags if extracted from Kahoot or Revise JSON
    $: if (parseResult.title && (!title.trim() || title === 'Untitled Set')) {
        title = parseResult.title;
    }
    $: if (parseResult.tags?.length > 0 && !tagsInput.trim() && parseResult.count > 0) {
        tagsInput = parseResult.tags.join(', ');
    }
    $: if (parseResult.description && !description.trim() && parseResult.count > 0) {
        description = parseResult.description;
    }

    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
    });

    onDestroy(() => {
        window.removeEventListener('keydown', handleKeydown);
    });

    function handleKeydown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
        }
    }

    function createSetObject(questionsArray, defaultTitle = 'Untitled Set') {
        const finalTitle = title.trim() || defaultTitle;
        const tags = tagsInput.split(',').map(t => t.trim()).filter(Boolean);

        return {
            id: 'set_' + Date.now(),
            title: finalTitle,
            description: description.trim(),
            tags: tags.length > 0 ? tags : ['Custom'],
            createdAt: Date.now(),
            updatedAt: Date.now(),
            questions: questionsArray,
            lastConfig: {
                mode: 'elimination',
                order: 'random'
            }
        };
    }

    // 1. Create Blank Set
    function handleCreateBlank() {
        if (!title.trim()) {
            alert('Please enter a set title.');
            return;
        }

        const newSet = createSetObject([
            {
                question: '',
                correct: '',
                wrong: ['']
            }
        ], title.trim());

        onCreateSet(newSet, true); // Opens Question Manager
    }

    // 2. Import from Smart Text / Spreadsheet / Kahoot Paste
    function handleImportParsedData() {
        if (parseResult.count === 0) {
            alert('Could not find valid questions. Check your formatting.');
            return;
        }

        const newSet = createSetObject(
            parseResult.questions, 
            parseResult.title || title.trim() || 'Imported Set'
        );
        onCreateSet(newSet, false); // Opens Set Overview
    }

    // 3. File Upload (.json or .csv/.txt)
    async function handleFileUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        const fileName = file.name.toLowerCase();

        // ✨ IF EXCEL (.xlsx), UNZIP IT WITH readSheet! ✨
        if (fileName.endsWith('.xlsx')) {
            try {
                const rows = await readSheet(file);
                
                // Convert 2D rows array into clean RFC-4180 CSV
                const csvString = rows.map(row =>
                    row.map(cell => {
                        if (cell === null || cell === undefined) return '';
                        const str = String(cell);
                        return (str.includes(',') || str.includes('"') || str.includes('\n'))
                            ? `"${str.replace(/"/g, '""')}"`
                            : str;
                    }).join(',')
                ).join('\n');

                // Put the clean CSV straight into the paste box & trigger live detection!
                importText = csvString;
                e.target.value = '';
            } catch (err) {
                alert('Error reading Excel file: ' + err.message);
            }
            return;
        }

        // Otherwise, read as plain text (.json, .csv, .tsv, .txt)
        const reader = new FileReader();
        reader.onload = (event) => {
            importText = event.target.result;
            if (!title.trim() && !fileName.includes('kahoot')) {
                title = file.name.replace(/\.[^/.]+$/, '');
            }
            e.target.value = '';
        };
        reader.readAsText(file);
    }
</script>

<div class="modal-overlay" on:click={(e) => e.target === e.currentTarget && onClose()}>
    <div class="create-modal">
        
        <!-- HEADER -->
        <div class="modal-header">
            <h2 class="modal-title">Create Study Set</h2>
            <button class="ghost-close-btn" on:click={onClose}>×</button>
        </div>

        <!-- TABS -->
        <div class="source-tabs">
            <button 
                class="tab-btn" 
                class:active={activeTab === 'blank'}
                on:click={() => activeTab = 'blank'}
            >
                Blank set
            </button>
            <button 
                class="tab-btn" 
                class:active={activeTab === 'import'}
                on:click={() => activeTab = 'import'}
            >
                Paste notes / spreadsheet / Kahoot
            </button>
        </div>

        <!-- MODAL BODY -->
        <div class="modal-body">
            
            <!-- Metadata Fields -->
            <div class="meta-fields">
                <div class="field-row">
                    <label class="field-label">Set Title</label>
                    <input 
                        type="text" 
                        class="clean-input" 
                        placeholder="e.g. Network Defensive Security"
                        bind:value={title} 
                    />
                </div>

                <div class="field-row-split">
                    <div class="split-col">
                        <label class="field-label">Tags (Optional)</label>
                        <input 
                            type="text" 
                            class="clean-input" 
                            placeholder="Networking, Exam 2"
                            bind:value={tagsInput} 
                        />
                    </div>
                    <div class="split-col">
                        <label class="field-label">Description (Optional)</label>
                        <input 
                            type="text" 
                            class="clean-input" 
                            placeholder="Chapters 4-7..."
                            bind:value={description} 
                        />
                    </div>
                </div>
            </div>

            <!-- TAB 1: BLANK SET -->
            {#if activeTab === 'blank'}
                <div class="tab-content">
                    <p class="tab-explainer">
                        Create an empty deck and add questions manually using the Question Manager.
                    </p>
                    <div class="action-footer">
                        <button class="btn btn-secondary" on:click={onClose}>Cancel</button>
                        <button class="btn btn-primary" on:click={handleCreateBlank}>
                            Create & Add Questions →
                        </button>
                    </div>
                </div>

            <!-- TAB 2: UNIFIED IMPORT & KAHOOT PASTE -->
            {:else if activeTab === 'import'}
                <div class="tab-content">
                    <p class="tab-explainer">
                        Paste cells directly from Excel, Google Sheets, or a <strong>Kahoot export spreadsheet</strong>. It will auto-detect the correct answers and distractors automatically!
                    </p>
                    
                    <textarea 
                        class="clean-textarea" 
                        rows="7" 
                        placeholder="Paste Kahoot export rows or Term | Definition here..."
                        bind:value={importText}
                    ></textarea>

                    <!-- ✨ LIVE DETECTION PILL ✨ -->
                    {#if parseResult.count > 0}
                        <div class="detection-pill success">
                            <span class="pill-icon">✓</span>
                            <span>Detected: <strong>{parseResult.detectedType}</strong> · {parseResult.count} {parseResult.count === 1 ? 'card' : 'cards'} ready</span>
                        </div>
                    {:else if importText.trim().length > 0}
                        <div class="detection-pill warning">
                            <span>Scanning format... Make sure your rows contain questions and answers.</span>
                        </div>
                    {/if}

                    <div class="upload-row">
    <label for="jsonUploadField" class="btn btn-secondary" style="font-size: 0.9em; padding: 8px 14px;">
        Upload file (.xlsx, .csv, .json)
    </label>
    <input 
        type="file" 
        id="jsonUploadField" 
        accept=".xlsx,.json,.csv,.tsv,.txt" 
        style="display: none;" 
        on:change={handleFileUpload} 
    />
</div>

                    <div class="action-footer">
                        <button class="btn btn-secondary" on:click={onClose}>Cancel</button>
                        <button 
                            class="btn btn-primary" 
                            disabled={parseResult.count === 0}
                            on:click={handleImportParsedData}
                        >
                            Import {parseResult.count > 0 ? `${parseResult.count} Cards` : 'Deck'} →
                        </button>
                    </div>
                </div>
            {/if}

        </div>

    </div>
</div>

<style>
    /* ... keep your existing modal styles ... */
    .modal-overlay {
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        background: var(--overlay-bg);
        display: flex; align-items: center; justify-content: center;
        z-index: 1100; padding: 24px; box-sizing: border-box;
    }
    .create-modal {
        background: var(--bg-card);
        border: 1px solid var(--border-primary);
        width: 100%; max-width: 660px;
        display: flex; flex-direction: column;
        box-shadow: 0 16px 48px var(--shadow-light); box-sizing: border-box;
    }
    .modal-header {
        display: flex; justify-content: space-between; align-items: center;
        padding: 18px 24px; border-bottom: 1px solid var(--border-primary);
        background: var(--bg-secondary);
    }
    .modal-title { font-size: 1.15em; font-weight: 700; color: var(--text-primary); margin: 0; }
    .ghost-close-btn { background: none; border: none; color: var(--text-secondary); font-size: 1.4em; line-height: 1; cursor: pointer; }
    .ghost-close-btn:hover { color: var(--incorrect-color); }
    .source-tabs { display: flex; border-bottom: 1px solid var(--border-primary); background: var(--bg-card); }
    .tab-btn { flex: 1; background: transparent; border: none; border-bottom: 2px solid transparent; padding: 12px; font-size: 0.9em; font-family: inherit; color: var(--text-secondary); cursor: pointer; transition: all 0.15s ease; }
    .tab-btn:hover { color: var(--text-primary); background: var(--bg-secondary); }
    .tab-btn.active { color: var(--text-primary); font-weight: 600; border-bottom-color: var(--accent-color); background: var(--bg-secondary); }
    .modal-body { padding: 24px; display: flex; flex-direction: column; gap: 18px; text-align: left; }
    .meta-fields { display: flex; flex-direction: column; gap: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--border-primary); }
    .field-row { display: flex; flex-direction: column; gap: 6px; }
    .field-row-split { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .split-col { display: flex; flex-direction: column; gap: 6px; }
    .field-label { font-size: 0.84em; font-weight: 600; color: var(--text-secondary); }
    .clean-input { background: var(--bg-primary); border: 1px solid var(--border-secondary); color: var(--text-primary); padding: 9px 12px; font-family: inherit; font-size: 0.95em; width: 100%; box-sizing: border-box; }
    .clean-textarea { background: var(--bg-primary); border: 1px solid var(--border-secondary); color: var(--text-primary); padding: 10px 12px; font-family: monospace; font-size: 0.85em; width: 100%; box-sizing: border-box; resize: vertical; line-height: 1.4; }
    .clean-input:focus, .clean-textarea:focus { outline: none; border-color: var(--accent-color); }
    .tab-content { display: flex; flex-direction: column; gap: 14px; }
    .tab-explainer { font-size: 0.88em; color: var(--text-secondary); line-height: 1.5; margin: 0; }
    .upload-row { display: flex; align-items: center; }
    .detection-pill { font-size: 0.86em; padding: 8px 12px; display: flex; align-items: center; gap: 8px; border: 1px solid transparent; }
    .detection-pill.success { background: rgba(59, 102, 64, 0.12); border-color: var(--correct-color); color: var(--correct-color); }
    .detection-pill.warning { background: rgba(163, 93, 72, 0.1); border-color: var(--incorrect-color); color: var(--incorrect-color); }
    .pill-icon { font-weight: bold; }
    .action-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
</style>