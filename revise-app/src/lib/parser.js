// src/lib/parser.js

function parseDelimitedLine(line) {
    // If copied from Excel/Sheets (Tab-Separated), split strictly by tabs!
    if (line.includes('\t')) {
        return line.split('\t').map(c => {
            let clean = c.trim();
            // Strip wrapping quotes if Excel added them around a multiline cell
            if (clean.startsWith('"') && clean.endsWith('"')) {
                clean = clean.slice(1, -1).replace(/""/g, '"');
            }
            return clean;
        });
    }

    // Otherwise, parse as RFC-4180 CSV (respecting commas inside quotes!)
    const cells = [];
    let currentCell = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        const nextChar = line[i + 1];

        if (char === '"') {
            if (inQuotes && nextChar === '"') {
                currentCell += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            cells.push(currentCell.trim());
            currentCell = '';
        } else {
            currentCell += char;
        }
    }
    cells.push(currentCell.trim());

    return cells;
}

export function parseStudyData(rawInput) {
    if (!rawInput || !rawInput.trim()) {
        return { questions: [], title: '', detectedType: 'None', count: 0 };
    }

    const trimmedForJsonCheck = rawInput.trim();

    // 1. JSON DETECTION
    if (trimmedForJsonCheck.startsWith('{') || trimmedForJsonCheck.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmedForJsonCheck);
            if (parsed.questions && Array.isArray(parsed.questions)) {
                return {
                    questions: parsed.questions,
                    title: parsed.title || '',
                    description: parsed.description || '',
                    tags: parsed.tags || [],
                    detectedType: 'Revise Set JSON',
                    count: parsed.questions.length
                };
            }
            if (Array.isArray(parsed)) {
                return {
                    questions: parsed,
                    title: '',
                    description: '',
                    tags: [],
                    detectedType: 'Raw Questions JSON',
                    count: parsed.length
                };
            }
        } catch (e) {}
    }

    // 2. SPREADSHEET & TEXT PARSING
    // ✨ FIX: Split into lines BEFORE trimming so leading tabs on Row 1 are preserved! ✨
    const lines = rawInput.split(/\r?\n/).filter(line => line.trim().length > 0);
    const questions = [];
    let extractedTitle = '';
    let isKahootFormat = false;

    // Scan top 5 rows for Kahoot Title
    for (let i = 0; i < Math.min(lines.length, 5); i++) {
        const row = parseDelimitedLine(lines[i]);
        const titleCell = row.find(c => c && c.toLowerCase().includes('kahoot! quiz template'));
        if (titleCell) {
            isKahootFormat = true;
            const titleParts = titleCell.split(/—|-/);
            if (titleParts.length > 1) {
                extractedTitle = titleParts[1].trim();
            }
        }
    }

    for (const line of lines) {
        const parts = parseDelimitedLine(line);
        if (parts.length === 0 || !parts.some(p => p.length > 0)) continue;

        const firstCol = (parts[0] || '').toLowerCase();
        const secondCol = (parts[1] || '').toLowerCase();
        
        // Skip Kahoot header / title rows
        if (
            firstCol.includes('kahoot!') || 
            secondCol.includes('kahoot!') ||
            firstCol.includes('question - max') || 
            secondCol.includes('question - max') ||
            (firstCol === 'question' && secondCol.includes('answer'))
        ) {
            continue;
        }

        // FORMAT A: KAHOOT TEMPLATE
        if (parts.length >= 7 || (isKahootFormat && parts.length >= 6)) {
            const hasLeadingIndex = !isNaN(parseInt(parts[0])) || parts[0] === '';
            const qText = hasLeadingIndex ? parts[1] : parts[0];
            const optOffset = hasLeadingIndex ? 2 : 1;

            const options = [
                parts[optOffset],
                parts[optOffset + 1],
                parts[optOffset + 2],
                parts[optOffset + 3]
            ].filter(Boolean);

            // Correct number (1-4) is at the end
            const correctNum = parseInt(parts[parts.length - 1] || parts[optOffset + 5]);

            if (qText && options.length >= 2 && !isNaN(correctNum) && correctNum >= 1 && correctNum <= options.length) {
                const correctIndex = correctNum - 1;
                const correct = options[correctIndex];
                const wrong = options.filter((_, idx) => idx !== correctIndex);

                questions.push({
                    question: qText,
                    correct: correct,
                    wrong: wrong
                });
                isKahootFormat = true;
                continue;
            }
        }

        // FORMAT B: 5-COLUMN STANDARD MCQ
        if (parts.length >= 5) {
            questions.push({
                question: parts[0],
                correct: parts[1],
                wrong: [parts[2], parts[3], parts[4]].filter(Boolean)
            });
            continue;
        }

        // FORMAT C: 2-COLUMN FLASHCARDS
        if (parts.length >= 2 && parts[0] && parts[1]) {
            questions.push({
                question: parts[0],
                correct: parts[1],
                wrong: []
            });
            continue;
        }
    }

    let detectedType = 'Unknown Format';
    if (isKahootFormat) detectedType = 'Kahoot Quiz Template';
    else if (questions.length > 0 && questions[0].wrong.length > 0) detectedType = 'Multiple Choice Spreadsheet';
    else if (questions.length > 0) detectedType = '2-Column Flashcards';

    return {
        questions,
        title: extractedTitle,
        description: isKahootFormat ? 'Imported from Kahoot Quiz template.' : '',
        tags: isKahootFormat ? ['Kahoot', 'Exam Review'] : ['Imported'],
        detectedType,
        count: questions.length
    };
}