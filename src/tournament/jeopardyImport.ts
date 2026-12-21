export interface ImportedCategory {
    name: string;
    clues: { question: string; answer: string }[];
}

function parsePair(line: string, lineNumber: number): { question: string; answer: string } {
    const parts = line.split('|');
    const question = parts[0]?.trim(), answer = parts[1]?.trim();
    if (parts.length !== 2 || !question || !answer) throw new Error(`Line ${lineNumber} must contain one question | answer pair.`);
    if (question.length > 400 || answer.length > 200) {
        throw new Error(`Line ${lineNumber} exceeds the 400-character question or 200-character answer limit.`);
    }
    return { question, answer };
}

/** One category name followed by five question | answer lines, in ascending value order. */
export function parseJeopardyCategory(text: string): ImportedCategory {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length !== 6) throw new Error('Enter one category name followed by exactly five question | answer lines.');
    const name = lines[0]!;
    if (name.length > 80) throw new Error('Category names must be at most 80 characters.');
    const clues = lines.slice(1).map((line, index) => parsePair(line, index + 2));
    return { name, clues };
}

export function parseJeopardyBoard(text: string): { categories: ImportedCategory[]; final: { category: string; question: string; answer: string } } {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length !== 74) throw new Error('Enter 12 categories with five question | answer lines each, followed by a Final Jeopardy category and one question | answer line (74 nonblank lines).');
    const categories = Array.from({ length: 12 }, (_, index) => {
        try {
            return parseJeopardyCategory(lines.slice(index * 6, index * 6 + 6).join('\n'));
        } catch (error) {
            throw new Error(`Category ${index + 1}: ${error instanceof Error ? error.message : 'Invalid category.'}`);
        }
    });
    const category = lines[72]!;
    if (category.length > 80) throw new Error('Final Jeopardy category name must be at most 80 characters.');
    return { categories, final: { category, ...parsePair(lines[73]!, 74) } };
}
